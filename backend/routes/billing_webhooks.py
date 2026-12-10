from __future__ import annotations

"""
Verified billing webhook routes for ReDOCX.

Security model:
- The frontend never grants paid plans.
- Checkout success pages never grant paid plans.
- Only a verified payment-provider webhook can activate, cancel, or mark a
  subscription past-due.
- Provider events are recorded idempotently before entitlement updates so
  repeated webhook delivery cannot duplicate work.

Route:
    POST /api/v1/billing/webhooks/{provider_name}

Supported provider names are resolved by backend.billing_provider:
    static, generic, stripe, paystack, flutterwave

The generic provider allows any additional gateway that can send a JSON webhook
with an HMAC signature and standard metadata fields such as user_id and
 target_plan.
"""

from dataclasses import asdict, replace
from datetime import datetime, timezone
import hashlib
import logging
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Request
from psycopg.types.json import Jsonb

from backend.billing_policy import payment_grace_days, renewal_period
from backend.billing_provider import (
    BillingProviderError,
    BillingSubscriptionState,
    BillingWebhookEvent,
    PaystackBillingProvider,
    StripeBillingProvider,
    WebhookVerificationError,
    cancel_provider_subscription,
    expected_checkout_amount_kobo,
    paystack_compensating_refund_reference,
    paystack_payment_outcome,
    parse_timestamp,
    retrieve_provider_subscription,
    stripe_invoice_period,
    stripe_invoice_subscription_id,
    verify_provider_webhook,
)
from backend.database import get_db
from backend.account_lifecycle import (
    ACCOUNT_ACCESS_RESTRICTED_STATUSES,
    PURGED_STATUS,
    get_account_lifecycle,
    lock_account_lifecycle,
)
from backend.subscriptions import (
    create_organization,
    normalize_organization_name,
    paid_subscription_sql,
    upsert_organization_member,
    upsert_organization_subscription,
    upsert_user_subscription,
)

router = APIRouter(prefix="/billing/webhooks", tags=["billing-webhooks"])
logger = logging.getLogger(__name__)

PAID_PLANS = {"personal", "business", "enterprise"}
ORGANIZATION_PLANS = {"business", "enterprise"}


class BillingWebhookProcessingError(RuntimeError):
    pass


def _json_safe_event_payload(event: BillingWebhookEvent) -> dict[str, Any]:
    if event.provider == "paystack":
        data = event.raw.get("data") or {}
        transaction = data.get("transaction") or {}
        if not isinstance(transaction, dict):
            transaction = {}
        refs = (data.get("transaction_reference"), transaction.get("reference"), data.get("reference"))
        exact = event.provider_reference if event.provider_reference in refs else None
        return {"amount": event.amount, "currency": event.currency, "seats": event.max_accounts,
                "correlation_reference": exact}
    payload = asdict(event)
    for key in ("current_period_start", "current_period_end"):
        if payload[key] is not None:
            payload[key] = payload[key].isoformat()
    return payload


def _event_status_for_action(action: str) -> str:
    if action == "activate":
        return "active"
    if action == "cancel":
        return "cancelled"
    if action == "past_due":
        return "past_due"
    return "inactive"


def _normalize_user_id(value: str | None) -> str:
    normalized = (value or "").strip()
    if not normalized:
        raise BillingWebhookProcessingError(
            "Verified billing event is missing user_id. Ensure checkout metadata includes user_id."
        )
    return normalized


def _normalize_plan(value: str | None) -> str:
    normalized = (value or "").strip().lower()
    if normalized not in PAID_PLANS:
        raise BillingWebhookProcessingError(
            "Verified billing event is missing a paid target_plan. Ensure checkout metadata includes target_plan."
        )
    return normalized


def first_non_empty_text(*values: Any) -> str | None:
    for value in values:
        normalized = str(value or "").strip()
        if normalized:
            return normalized
    return None


def _checkout_identity_predicate(event: BillingWebhookEvent) -> tuple[str, tuple[Any, ...]]:
    """Build a typed checkout-ledger correlation predicate.

    Do not express optional Python values as bare bound-parameter NULL tests.
    psycopg sends each placeholder as a distinct
    PostgreSQL parameter, and a parameter used only in an IS NULL check has no
    type context. PostgreSQL then raises IndeterminateDatatype before the
    entitlement transaction can start.

    The branches below preserve the original precedence: subscription ID and
    checkout reference are strong identifiers; customer ID is only used when
    both stronger identifiers are absent.
    """
    clauses: list[str] = []
    params: list[Any] = []

    if event.provider_subscription_id:
        clauses.append("provider_subscription_id = %s")
        params.append(event.provider_subscription_id)

    if event.provider_reference:
        clauses.append("(provider_reference = %s OR provider_session_id = %s)")
        params.extend((event.provider_reference, event.provider_reference))

    if (
        event.provider != "paystack"
        and not event.provider_subscription_id
        and not event.provider_reference
        and event.provider_customer_id
    ):
        clauses.append("provider_customer_id = %s")
        params.append(event.provider_customer_id)

    return " OR ".join(clauses), tuple(params)


def _subscription_identity_predicate(
    event: BillingWebhookEvent,
    *,
    owner_column: Literal["user_id", "organization_id"],
    owner_value: str | int | None,
) -> tuple[str, tuple[Any, ...]]:
    """Build the mutually-exclusive identity predicate for status mutations."""
    if event.provider_subscription_id:
        return "provider_subscription_id = %s", (event.provider_subscription_id,)
    if event.provider == "paystack":
        return "FALSE", ()
    if event.provider_customer_id:
        return "provider_customer_id = %s", (event.provider_customer_id,)
    if owner_value is not None:
        # owner_column is constrained by Literal and never comes from request data.
        return f"{owner_column} = %s", (owner_value,)
    return "FALSE", ()


def _activation_resets_plan_change_state(event: BillingWebhookEvent) -> bool:
    """Identify verified events that explicitly resume or replace plan state.

    A generic payment-success event clears dunning counters, but must not erase
    a previously scheduled cancellation or an open dispute suspension. New
    provider subscription IDs are handled independently by the subscription
    upsert SQL.
    """
    event_type = str(event.event_type or "").strip().lower()
    return event_type in {
        "checkout.session.completed",
        "customer.subscription.created",
        "customer.subscription.updated",
        "subscription.create",
        "subscription.created",
        "subscription.active",
    }


def _organization_name_for_event(event: BillingWebhookEvent, owner_user_id: str) -> str:
    if event.organization_name and event.organization_name.strip():
        return normalize_organization_name(event.organization_name)
    if event.email and event.email.strip():
        return normalize_organization_name(
            f"{event.email.split('@', 1)[0]}'s ReDOCX Team"
        )
    return normalize_organization_name(f"{owner_user_id}'s ReDOCX Team")


def _insert_provider_event(conn, event: BillingWebhookEvent) -> int | None:
    """
    Insert a verified provider event.

    Returns the new ledger row id. Returns None when this provider/event_id was
    already processed or is already being processed.
    """

    event_id = event.event_id
    if event.provider == "paystack":
        event_id = "sha256:" + hashlib.sha256(event.event_id.encode()).hexdigest()
    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO billing_provider_events (
                provider,
                provider_event_id,
                event_type,
                action,
                event_status,
                user_id,
                target_plan,
                organization_id,
                provider_customer_id,
                provider_subscription_id,
                provider_reference,
                payload,
                processing_status
            )
            SELECT %s::text, %s::text, %s::text, %s::text, %s::text, %s::text,
                   %s::text, %s::bigint, %s::text, %s::text, %s::text, %s::jsonb, 'processing'
            WHERE NOT EXISTS (
                SELECT 1 FROM billing_provider_events
                WHERE provider = %s AND provider_event_id = %s
            )
            ON CONFLICT (provider, provider_event_id) DO NOTHING
            RETURNING id
            """,
            (
                event.provider,
                event_id,
                event.event_type,
                event.action,
                event.status,
                event.user_id,
                event.plan,
                event.organization_id,
                event.provider_customer_id,
                event.provider_subscription_id,
                event.provider_reference,
                Jsonb(_json_safe_event_payload(event)),
                event.provider,
                event.event_id,
            ),
        )
        row = cur.fetchone()

    return int(row[0]) if row else None


def _organization_billing_handoff_table_exists(conn) -> bool:
    with conn.cursor() as cur:
        cur.execute("SELECT to_regclass('organization_billing_handoffs')")
        row = cur.fetchone()
    return bool(row and row[0])


def _handoff_identity_row(conn, event: BillingWebhookEvent):
    if not _organization_billing_handoff_table_exists(conn):
        return None

    clauses: list[str] = []
    params: list[Any] = [event.provider]
    if event.provider_subscription_id:
        clauses.append("handoff.new_provider_subscription_id = %s")
        params.append(event.provider_subscription_id)
    if event.provider_reference:
        clauses.append("handoff.authorization_reference = %s")
        params.append(event.provider_reference)
    if not clauses:
        return None

    with conn.cursor() as cur:
        cur.execute(
            f"""
            SELECT handoff.id, handoff.organization_id,
                   handoff.new_owner_user_id, handoff.plan,
                   handoff.max_accounts, handoff.provider,
                   handoff.effective_at, handoff.status,
                   handoff.authorization_reference,
                   handoff.new_provider_customer_id,
                   handoff.new_provider_subscription_id,
                   organization.name
            FROM organization_billing_handoffs AS handoff
            JOIN organizations AS organization
              ON organization.id = handoff.organization_id
            WHERE handoff.provider = %s
              AND ({' OR '.join(clauses)})
            ORDER BY handoff.id DESC
            LIMIT 1
            """,
            tuple(params),
        )
        return cur.fetchone()


def _normalize_utc_datetime(value: Any) -> datetime | None:
    if not isinstance(value, datetime):
        return None
    if value.tzinfo is None or value.utcoffset() is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _prepare_ownership_handoff_event(
    conn, event: BillingWebhookEvent
) -> tuple[BillingWebhookEvent, dict[str, Any] | None, int | None]:
    """Gate successor-payer events until the already-paid period has ended."""
    row = _handoff_identity_row(conn, event)
    if row is None:
        return event, None, None

    handoff_id = int(row[0])
    effective_at = _normalize_utc_datetime(row[6])
    now = datetime.now(timezone.utc)
    new_subscription_id = str(row[10] or "").strip()
    matches_successor_subscription = bool(
        new_subscription_id
        and event.provider_subscription_id
        and new_subscription_id == str(event.provider_subscription_id).strip()
    )

    # Setup/direct-debit authorization callbacks never mutate entitlement. The
    # authenticated return endpoint verifies the authorization and creates the
    # future recurring subscription separately.
    if not matches_successor_subscription:
        return event, None, handoff_id

    if effective_at is not None and effective_at > now:
        if event.action in {"cancel", "past_due", "suspend", "revoke"}:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE organization_billing_handoffs
                    SET status = 'failed',
                        last_error = %s,
                        updated_at = NOW()
                    WHERE id = %s
                      AND status <> 'activated'
                    """,
                    (
                        f"Future successor subscription reported {event.action} before its start date.",
                        handoff_id,
                    ),
                )
            return event, {
                "subscription_scope": "ownership_handoff",
                "ignored": True,
                "reason": "The successor payer subscription failed before the ownership handoff effective date; the existing paid period was left unchanged.",
                "organization_id": int(row[1]),
            }, handoff_id

        if event.action == "activate":
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE organization_billing_handoffs
                    SET status = 'scheduled',
                        authorized_at = COALESCE(authorized_at, NOW()),
                        last_error = NULL,
                        updated_at = NOW()
                    WHERE id = %s
                      AND status <> 'activated'
                    """,
                    (handoff_id,),
                )
            return event, {
                "subscription_scope": "ownership_handoff",
                "ignored": True,
                "reason": "The new owner's recurring subscription is authorized but cannot replace the current paid entitlement before current_period_end.",
                "organization_id": int(row[1]),
                "effective_at": effective_at.isoformat(),
            }, handoff_id

    if event.action == "activate":
        # At the boundary, use the provider's current subscription state for the
        # authoritative successor billing period. This avoids inventing a month
        # boundary locally and keeps provider renewal semantics authoritative.
        state = retrieve_provider_subscription(
            event.provider, str(event.provider_subscription_id)
        )
        provider_period_end = _normalize_utc_datetime(state.current_period_end)
        if provider_period_end is None or provider_period_end <= now:
            raise BillingWebhookProcessingError(
                "The successor provider subscription does not yet expose a future paid period."
            )
        event = replace(
            event,
            provider_customer_id=(
                event.provider_customer_id or state.provider_customer_id
            ),
            current_period_start=(
                event.current_period_start
                or state.current_period_start
                or effective_at
            ),
            current_period_end=provider_period_end,
        )

    return event, None, handoff_id


def _mark_ownership_handoff_activated(conn, handoff_id: int | None) -> None:
    if handoff_id is None:
        return
    with conn.cursor() as cur:
        cur.execute(
            """
            UPDATE organization_billing_handoffs
            SET status = 'activated',
                activated_at = COALESCE(activated_at, NOW()),
                last_error = NULL,
                updated_at = NOW()
            WHERE id = %s
              AND status <> 'activated'
            """,
            (handoff_id,),
        )


def _hydrate_event_identity(conn, event: BillingWebhookEvent) -> BillingWebhookEvent:
    """Fill missing webhook metadata from the server-side checkout ledger."""
    references = [
        event.provider_reference,
        event.provider_subscription_id,
        event.provider_customer_id,
    ]
    if not any(references) and not event.email:
        return event

    row = None
    identity_sql, identity_params = _checkout_identity_predicate(event)
    if identity_sql:
        with conn.cursor() as cur:
            cur.execute(
                f"""
                SELECT user_id, target_plan, organization_id, organization_name,
                       provider_customer_id, provider_subscription_id,
                       provider_reference
                FROM billing_checkout_sessions
                WHERE provider = %s
                  AND ({identity_sql})
                ORDER BY
                    CASE status WHEN 'completed' THEN 1 WHEN 'created' THEN 2 ELSE 3 END,
                    updated_at DESC,
                    id DESC
                LIMIT 1
                """,
                (event.provider, *identity_params),
            )
            row = cur.fetchone()

    if row is None:
        handoff_row = _handoff_identity_row(conn, event)
        if handoff_row is not None:
            return replace(
                event,
                user_id=event.user_id or handoff_row[2],
                plan=event.plan or handoff_row[3],
                organization_id=event.organization_id or handoff_row[1],
                organization_name=event.organization_name or handoff_row[11],
                provider_customer_id=event.provider_customer_id or handoff_row[9],
                provider_subscription_id=(
                    event.provider_subscription_id or handoff_row[10]
                ),
                provider_reference=event.provider_reference or handoff_row[8],
                max_accounts=event.max_accounts or int(handoff_row[4]),
            )

    if row is None and event.email and event.provider != "paystack":
        filters = [
            "provider = %s",
            "LOWER(email) = LOWER(%s)",
            "status IN ('started', 'created', 'completed')",
            "created_at >= NOW() - INTERVAL '24 hours'",
        ]
        params: list[Any] = [event.provider, event.email]
        if event.plan is not None:
            filters.append("target_plan = %s")
            params.append(event.plan)
        if event.user_id is not None:
            filters.append("user_id = %s")
            params.append(event.user_id)

        with conn.cursor() as cur:
            cur.execute(
                f"""
                SELECT user_id, target_plan, organization_id, organization_name,
                       provider_customer_id, provider_subscription_id,
                       provider_reference
                FROM billing_checkout_sessions
                WHERE {' AND '.join(filters)}
                ORDER BY updated_at DESC, id DESC
                LIMIT 2
                """,
                tuple(params),
            )
            candidates = cur.fetchall()

        # Email (and plan/user when supplied) is deliberately only a last-resort
        # Paystack subscription.create correlation. Never guess if ambiguous.
        if len(candidates) == 1:
            row = candidates[0]

    if row is None:
        return event
    return replace(
        event,
        user_id=event.user_id or row[0],
        plan=event.plan or row[1],
        organization_id=event.organization_id or row[2],
        organization_name=event.organization_name or row[3],
        provider_customer_id=event.provider_customer_id or row[4],
        provider_subscription_id=event.provider_subscription_id or row[5],
        # The checkout reference is the stable correlation key shared with the
        # browser callback and charge.success event. Prefer it over weaker
        # Paystack fields such as an email token.
        provider_reference=(
            row[6] or event.provider_reference
            if event.provider == "paystack"
            else event.provider_reference or row[6]
        ),
    )


def _mark_checkout_completed(conn, event: BillingWebhookEvent) -> None:
    # Initial Paystack settlement writes its checkout directly. A renewal
    # must never overwrite the original transaction reference.
    if event.provider == "paystack":
        return
    identity_sql, identity_params = _checkout_identity_predicate(event)
    if not identity_sql:
        return

    with conn.cursor() as cur:
        cur.execute(
            f"""
            UPDATE billing_checkout_sessions
            SET status = 'completed',
                provider_customer_id = COALESCE(%s, provider_customer_id),
                provider_subscription_id = COALESCE(%s, provider_subscription_id),
                provider_reference = COALESCE(%s, provider_reference),
                updated_at = NOW()
            WHERE provider = %s
              AND ({identity_sql})
            """,
            (
                event.provider_customer_id,
                event.provider_subscription_id,
                event.provider_reference,
                event.provider,
                *identity_params,
            ),
        )


def _mark_provider_event(
    conn,
    event_row_id: int,
    *,
    processing_status: Literal["processed", "ignored", "failed"],
    message: str | None = None,
) -> None:
    with conn.cursor() as cur:
        cur.execute(
            """
            UPDATE billing_provider_events
            SET processing_status = %s,
                processing_message = %s,
                processed_at = CASE
                    WHEN %s::text IN ('processed', 'ignored') THEN NOW()
                    ELSE processed_at
                END,
                updated_at = NOW()
            WHERE id = %s
            """,
            (processing_status, message, processing_status, event_row_id),
        )


def _update_period_fields(
    conn,
    *,
    table_name: Literal["user_subscriptions", "organization_subscriptions"],
    owner_column: Literal["user_id", "organization_id"],
    owner_value: str | int,
    event: BillingWebhookEvent,
) -> None:
    if event.current_period_start is None and event.current_period_end is None:
        return

    with conn.cursor() as cur:
        cur.execute(
            f"""
            UPDATE {table_name}
            SET current_period_start = COALESCE(%s, current_period_start),
                current_period_end = COALESCE(%s, current_period_end),
                updated_at = NOW()
            WHERE {owner_column} = %s
            """,
            (event.current_period_start, event.current_period_end, owner_value),
        )


def _activate_personal_subscription(conn, event: BillingWebhookEvent) -> dict[str, Any]:
    user_id = _normalize_user_id(event.user_id)

    upsert_user_subscription(
        conn,
        user_id=user_id,
        plan="personal",
        account_count=1,
        status="active",
        provider=event.provider,
        provider_customer_id=event.provider_customer_id,
        # A Paystack transaction reference identifies a payment, not a
        # subscription. Persist only a real provider subscription code so later
        # cancellation/reconciliation calls never target the wrong resource.
        provider_subscription_id=event.provider_subscription_id,
        reset_plan_change_state=_activation_resets_plan_change_state(event),
    )
    _update_period_fields(
        conn,
        table_name="user_subscriptions",
        owner_column="user_id",
        owner_value=user_id,
        event=event,
    )

    # A Business/Enterprise -> Personal transition must not leave a second paid
    # organization entitlement attached to the same provider subscription.
    with conn.cursor() as cur:
        if event.organization_id is not None and event.provider != "paystack":
            cur.execute(
                """
                UPDATE organization_subscriptions
                SET status = 'inactive',
                    provider = NULL,
                    provider_customer_id = NULL,
                    provider_subscription_id = NULL,
                    cancel_at_period_end = FALSE,
                    pending_plan = NULL,
                    plan_change_effective_at = NULL,
                    grace_period_end = NULL,
                    access_revoked_at = NULL,
                    access_revocation_reason = NULL,
                    updated_at = NOW()
                WHERE organization_id = %s
                """,
                (event.organization_id,),
            )

    return {
        "subscription_scope": "user",
        "user_id": user_id,
        "plan": "personal",
    }


def _resolve_or_create_organization(conn, event: BillingWebhookEvent, *, owner_user_id: str) -> int:
    """Resolve one stable organization for a provider subscription.

    Stripe can deliver several activation-shaped events for the same plan
    change. Personal -> Business/Enterprise checkout metadata has no
    organization_id yet, so blindly creating an organization on every event
    would duplicate the workspace. Serialize resolution by the strongest
    provider/customer identity, then reuse the subscription or checkout ledger
    association before creating anything.
    """
    lock_identity = first_non_empty_text(
        event.provider_reference,
        event.provider_subscription_id,
        event.provider_customer_id,
        event.user_id,
    ) or event.event_id
    with conn.cursor() as cur:
        cur.execute(
            "SELECT pg_advisory_xact_lock(hashtext(%s))",
            (f"billing-organization:{event.provider}:{lock_identity}",),
        )

    if event.provider_subscription_id:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT organization_id
                FROM organization_subscriptions
                WHERE provider = %s
                  AND provider_subscription_id = %s
                LIMIT 1
                """,
                (event.provider, event.provider_subscription_id),
            )
            row = cur.fetchone()
        if row is not None:
            resolved_id = int(row[0])
            if event.organization_id is not None and resolved_id != int(event.organization_id):
                raise BillingWebhookProcessingError(
                    "Verified billing metadata conflicts with the organization "
                    "already attached to this provider subscription."
                )
            return resolved_id

    if event.organization_id is not None:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id
                FROM organizations
                WHERE id = %s
                """,
                (event.organization_id,),
            )
            row = cur.fetchone()
        if row is None:
            raise BillingWebhookProcessingError(
                f"Billing event references organization_id={event.organization_id}, but it does not exist."
            )
        return int(event.organization_id)

    checkout_row_id: int | None = None
    checkout_row = None
    identity_sql, identity_params = _checkout_identity_predicate(event)
    if identity_sql:
        with conn.cursor() as cur:
            cur.execute(
                f"""
                SELECT id, organization_id
                FROM billing_checkout_sessions
                WHERE provider = %s
                  AND ({identity_sql})
                ORDER BY updated_at DESC, id DESC
                LIMIT 1
                """,
                (event.provider, *identity_params),
            )
            checkout_row = cur.fetchone()
    if checkout_row is not None:
        checkout_row_id = int(checkout_row[0])
        if checkout_row[1] is not None:
            return int(checkout_row[1])

    organization_id = create_organization(
        conn,
        name=_organization_name_for_event(event, owner_user_id),
        owner_user_id=owner_user_id,
    )
    if checkout_row_id is not None:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE billing_checkout_sessions
                SET organization_id = %s,
                    updated_at = NOW()
                WHERE id = %s
                  AND organization_id IS NULL
                """,
                (organization_id, checkout_row_id),
            )
    return organization_id


def _resolved_organization_seat_count(
    conn,
    *,
    organization_id: int,
    event: BillingWebhookEvent,
) -> int:
    """Preserve purchased seats when provider renewal events omit checkout metadata."""
    if event.max_accounts is not None:
        return int(event.max_accounts)

    with conn.cursor() as cur:
        cur.execute(
            "SELECT max_accounts FROM organization_subscriptions WHERE organization_id = %s",
            (organization_id,),
        )
        row = cur.fetchone()
    if row is not None and row[0] is not None:
        return int(row[0])

    # New Business/Enterprise purchases default to one seat only when a legacy
    # provider event lacks seat metadata. Modern ReDOCX checkout always supplies it.
    return 1


def _activate_organization_subscription(conn, event: BillingWebhookEvent, *, plan: str) -> dict[str, Any]:
    owner_user_id = _normalize_user_id(event.user_id)
    organization_id = _resolve_or_create_organization(
        conn,
        event,
        owner_user_id=owner_user_id,
    )

    upsert_organization_member(
        conn,
        organization_id=organization_id,
        user_id=owner_user_id,
        role="owner",
        status="active",
    )
    purchased_seats = _resolved_organization_seat_count(
        conn,
        organization_id=organization_id,
        event=event,
    )
    upsert_organization_subscription(
        conn,
        organization_id=organization_id,
        plan=plan,  # type: ignore[arg-type]
        max_accounts=purchased_seats,
        status="active",
        provider=event.provider,
        provider_customer_id=event.provider_customer_id,
        provider_subscription_id=event.provider_subscription_id,
        reset_plan_change_state=_activation_resets_plan_change_state(event),
    )
    _update_period_fields(
        conn,
        table_name="organization_subscriptions",
        owner_column="organization_id",
        owner_value=organization_id,
        event=event,
    )

    # Keep independent Personal billing visible even while organization access
    # is the user's effective entitlement.
    if event.provider != "paystack":
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE user_subscriptions
                SET plan = 'free',
                    account_count = 1,
                    status = 'active',
                    provider = NULL,
                    provider_customer_id = NULL,
                    provider_subscription_id = NULL,
                    current_period_start = NULL,
                    current_period_end = NULL,
                    cancel_at_period_end = FALSE,
                    pending_plan = NULL,
                    plan_change_effective_at = NULL,
                    grace_period_end = NULL,
                    payment_failure_count = 0,
                    access_revoked_at = NULL,
                    access_revocation_reason = NULL,
                    updated_at = NOW()
                WHERE user_id = %s
                """,
                (owner_user_id,),
            )

    return {
        "subscription_scope": "organization",
        "organization_id": organization_id,
        "owner_user_id": owner_user_id,
        "plan": plan,
    }


def _activation_owner_user_ids(
    conn,
    event: BillingWebhookEvent,
) -> set[str]:
    user_ids: set[str] = set()
    if event.user_id and str(event.user_id).strip():
        user_ids.add(str(event.user_id).strip())

    if event.provider_subscription_id:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT user_id
                FROM user_subscriptions
                WHERE provider = %s
                  AND provider_subscription_id = %s

                UNION

                SELECT organizations.owner_user_id
                FROM organization_subscriptions
                JOIN organizations
                  ON organizations.id =
                     organization_subscriptions.organization_id
                WHERE organization_subscriptions.provider = %s
                  AND organization_subscriptions.provider_subscription_id = %s
                """,
                (
                    event.provider,
                    event.provider_subscription_id,
                    event.provider,
                    event.provider_subscription_id,
                ),
            )
            user_ids.update(
                str(row[0]).strip()
                for row in cur.fetchall()
                if row and str(row[0] or "").strip()
            )

    if event.organization_id is not None:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT owner_user_id
                FROM organizations
                WHERE id = %s
                """,
                (event.organization_id,),
            )
            row = cur.fetchone()
        if row and str(row[0] or "").strip():
            user_ids.add(str(row[0]).strip())

    return user_ids


def _deletion_lifecycle_blocking_activation(
    conn,
    event: BillingWebhookEvent,
) -> dict[str, Any] | None:
    for user_id in sorted(_activation_owner_user_ids(conn, event)):
        lifecycle = get_account_lifecycle(conn, user_id)
        lifecycle_status = (
            str(lifecycle.get("status") or "").strip().lower()
            if lifecycle
            else ""
        )
        if lifecycle_status in {*ACCOUNT_ACCESS_RESTRICTED_STATUSES, PURGED_STATUS}:
            return lifecycle
    return None


def _activate_subscription(conn, event: BillingWebhookEvent) -> dict[str, Any]:
    if _deletion_lifecycle_blocking_activation(conn, event) is not None:
        return {
            "subscription_scope": "none",
            "ignored": True,
            "reason": (
                "Subscription activation was ignored because the owning "
                "account is pending deletion or has already been purged."
            ),
        }

    plan = _normalize_plan(event.plan)

    if plan == "personal":
        return _activate_personal_subscription(conn, event)

    if plan in ORGANIZATION_PLANS:
        return _activate_organization_subscription(conn, event, plan=plan)

    raise BillingWebhookProcessingError(f"Unsupported paid plan: {plan}.")


def _update_subscription_status_rows(
    conn,
    event: BillingWebhookEvent,
    *,
    table_name: Literal["user_subscriptions", "organization_subscriptions"],
    owner_column: Literal["user_id", "organization_id"],
    owner_value: str | int | None,
    status: str,
    policy: Literal["cancel", "payment_grace", "suspend", "revoke", "restore"],
) -> int:
    grace_hours = 24 * payment_grace_days()
    identity_sql, identity_params = _subscription_identity_predicate(
        event, owner_column=owner_column, owner_value=owner_value
    )
    with conn.cursor() as cur:
        cur.execute(
            f"""
            UPDATE {table_name}
            SET status = CASE WHEN %s::text = 'restore' AND cancel_at_period_end
                                   THEN 'cancelled' ELSE %s END,
                current_period_start = CASE WHEN %s::text IN ('payment_grace', 'cancel') THEN current_period_start
                    ELSE COALESCE(%s, current_period_start) END,
                current_period_end = CASE
                    WHEN %s::text = 'revoke' THEN LEAST(COALESCE(current_period_end, NOW()), NOW())
                    WHEN %s::text IN ('payment_grace', 'cancel') THEN current_period_end
                    ELSE COALESCE(%s, current_period_end)
                END,
                cancel_at_period_end = CASE
                    WHEN %s::text IN ('cancel', 'revoke') THEN TRUE
                    ELSE cancel_at_period_end
                END,
                grace_period_end = CASE
                    WHEN %s::text = 'payment_grace' THEN current_period_end + make_interval(hours => %s)
                    WHEN %s::text IN ('cancel', 'restore', 'revoke', 'suspend') THEN NULL
                    ELSE grace_period_end
                END,
                payment_failure_count = CASE
                    WHEN %s::text = 'payment_grace' THEN payment_failure_count + 1
                    WHEN %s::text = 'restore' THEN 0
                    ELSE payment_failure_count
                END,
                access_revoked_at = CASE
                    WHEN %s::text IN ('suspend', 'revoke') THEN NOW()
                    WHEN %s::text = 'restore' THEN NULL
                    ELSE access_revoked_at
                END,
                access_revocation_reason = CASE
                    WHEN %s::text = 'suspend' THEN 'payment_dispute_opened'
                    WHEN %s::text = 'revoke' THEN 'refund_or_chargeback'
                    WHEN %s::text = 'restore' THEN NULL
                    ELSE access_revocation_reason
                END,
                last_provider_event_at = NOW(),
                updated_at = NOW()
            WHERE provider = %s
              AND ({identity_sql})
              AND (%s::text <> 'payment_grace' OR (
                    NOT cancel_at_period_end AND status IN ('active', 'past_due')
                    AND access_revoked_at IS NULL
                    AND (%s::timestamptz IS NULL OR current_period_end IS NULL
                         OR %s::timestamptz >= current_period_end)
              ))
            """,
            (
                policy,
                status,
                policy,
                event.current_period_start,
                policy,
                policy,
                event.current_period_end,
                policy,
                policy,
                grace_hours,
                policy,
                policy,
                policy,
                policy,
                policy,
                policy,
                policy,
                policy,
                event.provider,
                *identity_params,
                policy,
                event.current_period_start,
                event.current_period_start,
            ),
        )
        return int(cur.rowcount or 0)


def _set_subscription_status(
    conn,
    event: BillingWebhookEvent,
    *,
    status: str,
    policy: Literal["cancel", "payment_grace", "suspend", "revoke", "restore"],
) -> dict[str, Any]:
    user_count = _update_subscription_status_rows(
        conn,
        event,
        table_name="user_subscriptions",
        owner_column="user_id",
        owner_value=event.user_id,
        status=status,
        policy=policy,
    )
    organization_count = _update_subscription_status_rows(
        conn,
        event,
        table_name="organization_subscriptions",
        owner_column="organization_id",
        owner_value=event.organization_id,
        status=status,
        policy=policy,
    )

    return {
        "subscription_scope": "status_update",
        "status": status,
        "policy": policy,
        "grace_days": payment_grace_days() if policy == "payment_grace" else 0,
        "user_rows_updated": user_count,
        "organization_rows_updated": organization_count,
    }


def _provider_subscription_ids_for_revocation(
    conn,
    event: BillingWebhookEvent,
) -> list[str]:
    direct = str(event.provider_subscription_id or "").strip()
    if direct:
        return [direct]
    if event.provider == "paystack":
        return []

    conditions: list[str] = []
    params: list[Any] = [event.provider]
    if event.provider_customer_id:
        conditions.append("provider_customer_id = %s")
        params.append(event.provider_customer_id)
    elif event.organization_id is not None:
        conditions.append("organization_id = %s")
        params.append(event.organization_id)

    subscription_ids: set[str] = set()
    if conditions:
        with conn.cursor() as cur:
            cur.execute(
                f"""
                SELECT provider_subscription_id
                FROM organization_subscriptions
                WHERE provider = %s
                  AND provider_subscription_id IS NOT NULL
                  AND ({' OR '.join(conditions)})
                """,
                tuple(params),
            )
            subscription_ids.update(
                str(row[0]).strip()
                for row in cur.fetchall()
                if row and str(row[0] or "").strip()
            )

    user_conditions: list[str] = []
    user_params: list[Any] = [event.provider]
    if event.provider_customer_id:
        user_conditions.append("us.provider_customer_id = %s")
        user_params.append(event.provider_customer_id)
    elif event.user_id:
        user_conditions.append("us.user_id = %s")
        user_params.append(event.user_id)

    if user_conditions:
        with conn.cursor() as cur:
            cur.execute(
                f"""
                SELECT us.provider_subscription_id
                FROM user_subscriptions us
                WHERE us.provider = %s
                  AND us.provider_subscription_id IS NOT NULL
                  AND ({' OR '.join(user_conditions)})
                UNION
                SELECT os.provider_subscription_id
                FROM organization_subscriptions os
                JOIN organizations o ON o.id = os.organization_id
                WHERE os.provider = %s
                  AND os.provider_subscription_id IS NOT NULL
                  AND o.owner_user_id = %s
                """,
                (
                    *user_params,
                    event.provider,
                    event.user_id or "",
                ),
            )
            subscription_ids.update(
                str(row[0]).strip()
                for row in cur.fetchall()
                if row and str(row[0] or "").strip()
            )

    return sorted(subscription_ids)


def _stop_provider_renewal_for_revocation(
    conn,
    event: BillingWebhookEvent,
) -> list[dict[str, Any]]:
    """Prevent a refunded or lost-dispute subscription from renewing."""
    if event.action != "revoke" or event.provider not in {"stripe", "paystack"}:
        return []

    changes: list[dict[str, Any]] = []
    for subscription_id in _provider_subscription_ids_for_revocation(conn, event):
        try:
            change = cancel_provider_subscription(event.provider, subscription_id)
        except BillingProviderError as exc:
            raise BillingWebhookProcessingError(
                "Entitlement revocation was not completed because provider renewal "
                "could not be stopped. The provider should retry this webhook."
            ) from exc
        changes.append(
            {
                "provider": change.provider,
                "provider_subscription_id": change.provider_subscription_id,
                "status": change.status,
                "current_period_end": (
                    change.current_period_end.isoformat()
                    if change.current_period_end is not None
                    else None
                ),
            }
        )
    return changes


def _validate_paystack_seat_purchase_amount(event: BillingWebhookEvent) -> None:
    """Validate server-priced Paystack seat purchases before granting entitlement."""
    if (
        event.provider != "paystack"
        or event.action != "activate"
        or event.plan not in ORGANIZATION_PLANS
        or event.max_accounts is None
        or event.amount is None
    ):
        return

    try:
        expected_amount = expected_checkout_amount_kobo(event.plan, event.max_accounts)
        verified_amount = int(event.amount)
    except (TypeError, ValueError) as exc:
        raise BillingWebhookProcessingError(
            "Paystack seat purchase is missing a valid amount or seat count."
        ) from exc

    currency = str(event.currency or "").strip().upper()
    if verified_amount != expected_amount or currency != "NGN":
        raise BillingWebhookProcessingError(
            "Paystack seat purchase amount does not match the verified plan and seat count."
        )


def settle_paystack_checkout(conn, payment: BillingWebhookEvent, checkout_id: int) -> dict[str, Any]:
    """Apply a verified initial payment using only the stored purchase contract."""
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT user_id, target_plan, email, organization_id, organization_name,
                   status, metadata, provider_reference, paystack_plan_code,
                   paystack_amount_kobo, paystack_settled_at, provider_subscription_id
            FROM billing_checkout_sessions
            WHERE id = %s AND provider = 'paystack' AND operation = 'checkout'
            FOR UPDATE
            """,
            (checkout_id,),
        )
        row = cur.fetchone()
    if not row:
        raise BillingWebhookProcessingError("Paystack checkout record is unavailable.")
    (user_id, plan, email, organization_id, name, status, metadata, reference, plan_code,
     amount, settled_at, subscription_id) = row
    if payment.provider_reference != reference or paystack_payment_outcome(payment.status) != "success":
        raise BillingWebhookProcessingError("The Paystack payment has not been verified for this checkout.")
    if payment.user_id and payment.user_id != user_id:
        raise BillingWebhookProcessingError("Paystack payment belongs to a different account.")
    if email and (payment.email or "").strip().lower() != email.strip().lower():
        raise BillingWebhookProcessingError("Paystack payment belongs to a different customer.")
    # Historical initial charges may omit the separately supplied seat quantity.
    # Only a one-seat plan can safely use the historical default.
    seats = 1 if plan == "personal" else (metadata or {}).get("seat_count", 1)
    if isinstance(seats, bool) or not isinstance(seats, int):
        raise BillingWebhookProcessingError("The saved Paystack seat quantity is invalid.")
    expected = amount if amount is not None else expected_checkout_amount_kobo(plan, seats)
    if (type(payment.amount) is not int or payment.amount != expected
            or str(payment.currency or "").upper() != "NGN"):
        raise BillingWebhookProcessingError("The Paystack amount does not match the saved purchase.")

    if settled_at is not None:
        return {"confirmed": True, "duplicate": True, "seat_count": seats,
                "provider_subscription_id": subscription_id, "organization_id": organization_id}

    lifecycle = get_account_lifecycle(conn, user_id)
    if lifecycle and lifecycle["status"] in {*ACCOUNT_ACCESS_RESTRICTED_STATUSES, PURGED_STATUS}:
        return {"ignored": True, "reason": "account_deactivation_pending"}
    if status == "cancelled":
        return {"ignored": True, "reason": "payment_refunded"}

    from backend.billing_integrity import claim_initial_subscription
    paystack = PaystackBillingProvider()
    # A signed subscription.create event may provide exact checkout correlation,
    # even when the verified transaction lacks its subscription code. Require
    # a unique matching reference, identity and customer and re-fetch the SUB.
    if not payment.provider_subscription_id:
        with conn.cursor() as cur:
            cur.execute("""SELECT DISTINCT provider_subscription_id FROM billing_provider_events
                WHERE provider='paystack' AND event_type IN ('subscription.create','subscription.created')
                  AND provider_reference=%s AND user_id=%s AND provider_customer_id=%s
                  AND payload->>'correlation_reference'=provider_reference
                  AND provider_subscription_id IS NOT NULL LIMIT 2""",
                (reference,user_id,payment.provider_customer_id))
            evidence=cur.fetchall()
        if len(evidence)==1:
            payment=replace(payment,provider_subscription_id=evidence[0][0])
    subscription = paystack.checkout_subscription(payment, plan_code)
    claim_initial_subscription(conn, checkout_id, subscription.provider_subscription_id, user_id, organization_id)
    event = replace(
        payment, user_id=user_id, plan=plan, email=email, organization_id=organization_id,
        organization_name=name, max_accounts=seats if plan in ORGANIZATION_PLANS else None,
        provider_subscription_id=subscription.provider_subscription_id,
        current_period_end=subscription.current_period_end,
    )
    duplicate_subscription = _different_live_paystack_binding(conn, event)
    if status == "expired" or duplicate_subscription or _activation_period_lock_result(conn, event):
        if duplicate_subscription == event.provider_subscription_id:
            raise BillingWebhookProcessingError("Paystack returned a subscription shared by multiple checkouts.")
        paystack.stop_and_refund_checkout(
            replace(payment, provider_subscription_id=subscription.provider_subscription_id), plan_code,
        )
        with conn.cursor() as cur:
            cur.execute("UPDATE billing_checkout_sessions SET status='cancelled',checkout_url=NULL,updated_at=NOW() WHERE id=%s", (checkout_id,))
        return {"ignored": True, "reason": "payment_refunded"}
    if subscription.cancel_at_period_end or str(subscription.status).lower() not in {"active", "attention"}:
        raise BillingWebhookProcessingError("Paystack has not confirmed an active recurring subscription.")
    if not subscription.current_period_end or subscription.current_period_end <= datetime.now(tz=timezone.utc):
        raise BillingWebhookProcessingError("Paystack has not confirmed the paid period.")

    result = _activate_subscription(conn, event)
    if result.get("ignored"):
        return result
    with conn.cursor() as cur:
        cur.execute(
            """
            UPDATE billing_checkout_sessions SET status='completed',
                paystack_settled_at=NOW(), checkout_url=NULL, updated_at=NOW(),
                recovery_next_at=NULL, recovery_error=NULL,
                provider_subscription_id=%s, provider_customer_id=%s,
                organization_id=COALESCE(%s, organization_id)
            WHERE id=%s
            """,
            (event.provider_subscription_id, event.provider_customer_id, result.get("organization_id"), checkout_id),
        )
    return {**result, "confirmed": True, "seat_count": seats,
            "provider_subscription_id": event.provider_subscription_id}


def _different_live_paystack_binding(conn, event: BillingWebhookEvent) -> str | None:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT provider_subscription_id
            FROM billing_checkout_sessions
            WHERE provider='paystack' AND operation='checkout'
              AND provider_reference <> %s AND provider_subscription_id=%s
              AND paystack_settled_at IS NOT NULL
            UNION ALL
            SELECT provider_subscription_id FROM user_subscriptions
            WHERE user_id=%s AND provider='paystack' AND provider_subscription_id<>%s
              AND NOT cancel_at_period_end
            UNION ALL
            SELECT s.provider_subscription_id FROM organization_subscriptions s
            JOIN organizations o ON o.id = s.organization_id
            WHERE o.owner_user_id=%s AND s.provider='paystack' AND s.provider_subscription_id<>%s
              AND NOT s.cancel_at_period_end
            LIMIT 1
            """,
            (event.provider_reference, event.provider_subscription_id,
             event.user_id, event.provider_subscription_id, event.user_id, event.provider_subscription_id),
        )
        row = cur.fetchone()
    return row[0] if row else None


def _paystack_event_is_purged(conn, event: BillingWebhookEvent) -> bool:
    if event.user_id:
        if event.user_id.startswith("deleted:"):
            return True
        lifecycle = get_account_lifecycle(conn, event.user_id)
        if lifecycle and lifecycle["status"] == PURGED_STATUS:
            return True
    # A new account using the same email can share a Paystack customer code.
    # Its explicit subject or exact checkout must take precedence over that code.
    identifiers = (
        ("reference", event.provider_reference),
        ("subscription", event.provider_subscription_id),
    )
    with conn.cursor() as cur:
        for kind, value in identifiers:
            if value:
                cur.execute(
                    "SELECT 1 FROM billing_purged_paystack_keys WHERE kind=%s AND digest=%s",
                    (kind, hashlib.sha256(value.encode()).hexdigest()),
                )
                if cur.fetchone():
                    return True
    return False


def _paystack_initial_checkout_id(conn, event: BillingWebhookEvent) -> tuple[int, str] | None:
    if not event.provider_reference:
        return None
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT id, user_id FROM billing_checkout_sessions
            WHERE provider='paystack' AND operation='checkout' AND provider_reference=%s
            ORDER BY id DESC LIMIT 2
            """,
            (event.provider_reference,),
        )
        rows = cur.fetchall()
    if len(rows) > 1:
        raise BillingWebhookProcessingError("The Paystack transaction has more than one checkout record.")
    return rows[0] if rows else None


def _paystack_event_already_recorded(conn, event: BillingWebhookEvent) -> bool:
    key = "sha256:" + hashlib.sha256(event.event_id.encode()).hexdigest()
    with conn.cursor() as cur:
        cur.execute(
            "SELECT 1 FROM billing_provider_events WHERE provider='paystack' AND provider_event_id IN (%s, %s)",
            (event.event_id, key),
        )
        return cur.fetchone() is not None


def _native_renewal_binding(conn, event: BillingWebhookEvent):
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT u.user_id, u.plan, NULL::bigint, u.account_count, u.current_period_start,
                   u.cancel_at_period_end, u.access_revoked_at, u.current_period_end, u.provider_customer_id, u.pending_plan
            FROM user_subscriptions u WHERE u.provider=%s AND u.provider_subscription_id=%s
            UNION ALL
            SELECT o.owner_user_id, s.plan, s.organization_id, s.max_accounts, s.current_period_start,
                   s.cancel_at_period_end, s.access_revoked_at, s.current_period_end, s.provider_customer_id, s.pending_plan
            FROM organization_subscriptions s JOIN organizations o ON o.id=s.organization_id
            WHERE s.provider=%s AND s.provider_subscription_id=%s
            """,
            (event.provider, event.provider_subscription_id, event.provider, event.provider_subscription_id),
        )
        rows = cur.fetchall()
    return rows[0] if len(rows) == 1 else None


def _bind_paystack_renewal(conn, event: BillingWebhookEvent) -> BillingWebhookEvent | None:
    if event.event_type != "invoice.update" or not event.provider_subscription_id:
        # The final invoice identifies both the exact subscription and cycle.
        return None
    row = _native_renewal_binding(conn, event)
    if row is None:
        return None
    user_id, plan, organization_id, seats, start, cancelled, revoked_at, end, customer_id, _ = row
    if cancelled or revoked_at or _deletion_lifecycle_blocking_activation(conn, event):
        return None
    from backend.billing_integrity import current_identity
    if not current_identity(user_id):
        raise BillingProviderError("Renewal payer identity requires review.")
    invoice = event.raw.get("data") or {}
    transaction = invoice.get("transaction")
    transaction = transaction if isinstance(transaction, dict) else {}
    if invoice.get("paid") not in (True, 1):
        return None
    native_end = (
        parse_timestamp((invoice.get("subscription") or {}).get("next_payment_date"))
        if isinstance(invoice.get("subscription"), dict) else None
    ) or event.current_period_end
    paid_at = parse_timestamp(invoice.get("paid_at") or transaction.get("paid_at") or transaction.get("paidAt"))
    if paid_at and ((start and paid_at <= start) or (end and paid_at < end)):
        return None
    expected = expected_checkout_amount_kobo(plan, seats)
    customer = event.provider_customer_id or customer_id
    currency = str(event.currency or "").upper()
    if (not paid_at or not currency) and event.provider_reference:
        receipt = PaystackBillingProvider().verify_transaction(event.provider_reference)
        if (
            paystack_payment_outcome(receipt.status) != "success"
            or receipt.amount != expected or str(receipt.currency or "").upper() != "NGN"
            or (customer and receipt.provider_customer_id != customer)
        ):
            raise BillingWebhookProcessingError("Paystack renewal payment could not be verified.")
        paid_at, customer, currency = receipt.current_period_start, receipt.provider_customer_id, "NGN"
    if type(event.amount) is not int or event.amount != expected or currency != "NGN":
        raise BillingWebhookProcessingError("Paystack renewal amount does not match the current plan.")
    if not paid_at or paid_at > datetime.now(timezone.utc):
        raise BillingWebhookProcessingError("Paystack has not supplied the verified renewal payment time.")
    if (customer_id and customer != customer_id) or (start and paid_at <= start):
        return None
    if end and paid_at < end:
        return None

    period_start, period_end = renewal_period(paid_at, "paystack")
    if end and native_end != period_end:
        from backend.billing_collection import register_fixed_renewal

        if not customer:
            raise BillingWebhookProcessingError("The renewal is missing a verified Paystack customer.")
        register_fixed_renewal(
            conn, provider="paystack", subscription_id=event.provider_subscription_id,
            customer=customer, payer=user_id, organization_id=organization_id, plan=plan,
            start=period_start, end=period_end,
        )
    return replace(
        event, user_id=user_id, plan=plan, organization_id=organization_id,
        provider_customer_id=customer, current_period_start=period_start, current_period_end=period_end,
        max_accounts=seats if plan in ORGANIZATION_PLANS else None,
    )


def _apply_stripe_renewal(conn, event: BillingWebhookEvent) -> dict[str, Any] | None:
    if not event.provider_subscription_id:
        return None
    row = _native_renewal_binding(conn, event)
    if not row:
        return None
    user_id, plan, org_id, seats, start, cancelled, revoked_at, end, customer_id, pending_plan = row
    if event.event_type not in {"invoice.paid", "invoice.payment_succeeded"}:
        if event.action == "activate":
            return {"ignored": True, "reason": "Waiting for a verified Stripe invoice payment."}
        return None
    lock_account_lifecycle(conn, user_id)
    invoice = (event.raw.get("data") or {}).get("object") or {}
    invoice_start, invoice_end = stripe_invoice_period(invoice)
    paid_at = parse_timestamp((invoice.get("status_transitions") or {}).get("paid_at"))
    if (
        cancelled or revoked_at or invoice.get("status") != "paid"
        or invoice.get("billing_reason") not in {"subscription_create", "subscription_cycle"}
        or (customer_id and event.provider_customer_id != customer_id)
        or not paid_at or paid_at > datetime.now(timezone.utc) or not invoice_start or not invoice_end
        or (start and paid_at <= start)
        or (end and invoice_start < end)
        or _deletion_lifecycle_blocking_activation(conn, event)
    ):
        return {"ignored": True, "reason": "No new paid Stripe period matches this subscription."}
    stripe = StripeBillingProvider()
    native = None
    if pending_plan in PAID_PLANS or (event.plan in PAID_PLANS and event.plan != plan):
        native = stripe.retrieve_subscription(event.provider_subscription_id)
        if native.plan in PAID_PLANS and native.plan != plan:
            plan = native.plan
            items = (native.raw.get("items") or {}).get("data") or []
            if items:
                seats = int(items[0].get("quantity") or seats)
    period_start, period_end = paid_at, invoice_end
    if end and paid_at > end:
        period_start, period_end = renewal_period(paid_at, "stripe")
        if period_end != invoice_end:
            native = native or stripe.retrieve_subscription(event.provider_subscription_id)
            if (native.raw.get("billing_mode") or {}).get("type") == "flexible":
                if (
                    native.plan != plan or native.cancel_at_period_end or not native.provider_customer_id
                    or native.raw.get("discount") or native.raw.get("discounts")
                    or (native.raw.get("automatic_tax") or {}).get("enabled")
                    or invoice.get("currency") != "ngn"
                    or invoice.get("amount_paid") != expected_checkout_amount_kobo(plan, seats)
                    or native.raw.get("schedule") or (org_id is None) != (plan == "personal")
                ):
                    raise BillingWebhookProcessingError("The next Stripe renewal needs schedule verification.")
                from backend.billing_collection import register_fixed_renewal

                register_fixed_renewal(
                    conn, provider="stripe", subscription_id=event.provider_subscription_id,
                    customer=native.provider_customer_id, payer=user_id, organization_id=org_id, plan=plan,
                    start=period_start, end=period_end,
                )
            else:
                stripe.defer_paid_renewal(event.provider_subscription_id, invoice["id"], period_end)
    return apply_verified_billing_event(conn, replace(
        event, user_id=user_id, plan=plan, organization_id=org_id,
        current_period_start=period_start, current_period_end=period_end,
        max_accounts=seats if plan in ORGANIZATION_PLANS else None,
    ))


def reconcile_paid_renewal(conn, state: BillingSubscriptionState) -> None:
    """Apply the same receipt validation when a webhook was missed."""
    if state.cancel_at_period_end or state.raw.get("redocx_collection"):
        return
    if state.provider == "paystack":
        invoice = state.raw.get("most_recent_invoice") or {}
        if invoice.get("paid") not in (True, 1):
            return
        transaction = invoice.get("transaction")
        transaction = transaction if isinstance(transaction, dict) else {}
        event = BillingWebhookEvent(
            provider="paystack", event_id=f"reconcile:{invoice.get('invoice_code')}",
            event_type="invoice.update", action="activate", status="paid",
            provider_subscription_id=state.provider_subscription_id,
            provider_customer_id=state.provider_customer_id,
            provider_reference=first_non_empty_text(
                invoice.get("transaction_reference"), transaction.get("reference")
            ),
            current_period_end=state.current_period_end,
            amount=invoice.get("amount"), currency=invoice.get("currency") or transaction.get("currency"),
            raw={"data": invoice},
        )
        _apply_paystack_renewal(conn, event)
    elif state.provider == "stripe":
        invoice = StripeBillingProvider().renewal_invoice(state)
        if invoice.get("status") != "paid" or stripe_invoice_subscription_id(invoice) != state.provider_subscription_id:
            return
        event = BillingWebhookEvent(
            provider="stripe", event_id=f"reconcile:{invoice['id']}", event_type="invoice.paid",
            action="activate", plan=state.plan, status="paid", provider_subscription_id=state.provider_subscription_id,
            provider_customer_id=state.provider_customer_id, raw={"data": {"object": invoice}},
        )
        _apply_stripe_renewal(conn, event)


def _activation_period_lock_result(
    conn, event: BillingWebhookEvent
) -> dict[str, Any] | None:
    """Keep a paid plan immutable until its current provider period ends."""
    if event.action != "activate":
        return None
    target_plan = str(event.plan or "").strip().lower()
    if target_plan not in PAID_PLANS:
        return None

    row = None
    if event.organization_id is not None:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT plan, status, current_period_end, provider_subscription_id
                FROM organization_subscriptions
                WHERE organization_id = %s
                LIMIT 1
                """,
                (event.organization_id,),
            )
            row = cur.fetchone()

    if row is None and event.user_id:
        with conn.cursor() as cur:
            cur.execute(
                f"""
                SELECT os.plan, os.status, os.current_period_end,
                       os.provider_subscription_id
                FROM organization_members om
                JOIN organization_subscriptions os
                  ON os.organization_id = om.organization_id
                WHERE om.user_id = %s
                  AND om.status = 'active'
                  AND os.plan IN ('business', 'enterprise')
                  AND ({paid_subscription_sql("os")})
                ORDER BY CASE os.plan WHEN 'enterprise' THEN 2 ELSE 1 END DESC,
                         os.updated_at DESC
                LIMIT 1
                """,
                (event.user_id,),
            )
            row = cur.fetchone()

        if row is None:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT plan, status, current_period_end, provider_subscription_id
                    FROM user_subscriptions
                    WHERE user_id = %s
                      AND plan = 'personal'
                    LIMIT 1
                    """,
                    (event.user_id,),
                )
                row = cur.fetchone()

    if row is None:
        return None

    current_plan = str(row[0] or "").strip().lower()
    current_status = str(row[1] or "").strip().lower()
    current_period_end = _normalize_utc_datetime(row[2])
    provider_subscription_id = str(row[3] or "").strip()
    if (
        current_plan not in PAID_PLANS
        or current_plan == target_plan
        or not provider_subscription_id
        or current_status not in {"active", "past_due", "cancelled"}
    ):
        return None

    now = datetime.now(timezone.utc)
    if current_period_end is not None and current_period_end <= now:
        return None

    return {
        "subscription_scope": "period_lock",
        "ignored": True,
        "reason": (
            "Verified provider activation was ignored because the existing paid plan "
            "is locked until current_period_end."
        ),
        "current_plan": current_plan,
        "target_plan": target_plan,
        "current_period_end": (
            current_period_end.isoformat() if current_period_end is not None else None
        ),
    }


def apply_verified_billing_event(conn, event: BillingWebhookEvent) -> dict[str, Any]:
    if event.action == "ignore":
        return {
            "subscription_scope": "none",
            "ignored": True,
            "reason": f"No entitlement action mapped for event_type={event.event_type}.",
        }

    if event.action == "activate":
        _validate_paystack_seat_purchase_amount(event)
        result = _activate_subscription(conn, event)
        if not result.get("ignored"):
            _mark_checkout_completed(conn, event)
        return result

    if event.action == "cancel":
        return _set_subscription_status(
            conn,
            event,
            status="cancelled",
            policy="cancel",
        )

    if event.action == "past_due":
        return _set_subscription_status(
            conn,
            event,
            status="past_due",
            policy="payment_grace",
        )

    if event.action == "suspend":
        return _set_subscription_status(
            conn,
            event,
            status="past_due",
            policy="suspend",
        )

    if event.action == "revoke":
        return _set_subscription_status(
            conn,
            event,
            status="cancelled",
            policy="revoke",
        )

    if event.action == "restore":
        return _set_subscription_status(
            conn,
            event,
            status="active",
            policy="restore",
        )

    raise BillingWebhookProcessingError(f"Unsupported billing webhook action: {event.action}.")


def process_verified_billing_event(event: BillingWebhookEvent) -> dict[str, Any]:
    """Persist and apply one provider-verified event idempotently.

    Signed webhooks and authenticated server-to-server callback verification use
    this single entitlement mutation path. Any failure rolls the entire database
    transaction back so provider retry remains safe. Never issue compensating SQL
    inside an already-aborted PostgreSQL transaction.
    """
    try:
        from backend.billing_collection import route_event
        if event.provider == "paystack":
            return _process_paystack_event(event)
        event, collection_result = route_event(event)
        if collection_result is not None:
            with get_db() as conn:
                event_row_id = _insert_provider_event(conn, event)
                if event_row_id is None:
                    return {**collection_result, "duplicate": True}
                _mark_provider_event(conn, event_row_id,
                    processing_status="ignored" if collection_result.get("ignored") else "processed",
                    message=collection_result.get("message"))
            return {**collection_result, "duplicate": False}
        with get_db() as conn:
            event = _hydrate_event_identity(conn, event)
            if event.action == "activate":
                activation_identity = first_non_empty_text(
                    event.provider_reference,
                    event.provider_subscription_id,
                    event.user_id,
                    event.email,
                    event.event_id,
                )
                with conn.cursor() as cur:
                    cur.execute(
                        "SELECT pg_advisory_xact_lock(hashtext(%s))",
                        (f"billing-activation:{event.provider}:{activation_identity}",),
                    )
                # A concurrent subscription.create/charge.success pair may have
                # populated the checkout with the real subscription code while we
                # waited for the lock. Re-hydrate before writing entitlement state.
                event = _hydrate_event_identity(conn, event)

            event_row_id = _insert_provider_event(conn, event)
            if event_row_id is None:
                return {
                    "success": True,
                    "duplicate": True,
                    "provider": event.provider,
                    "provider_event_id": event.event_id,
                    "message": "Billing event was already received.",
                }

            event, handoff_result, handoff_id = _prepare_ownership_handoff_event(
                conn, event
            )
            if handoff_result is not None:
                result = handoff_result
                provider_cancellations: list[dict[str, Any]] = []
            else:
                period_lock_result = _activation_period_lock_result(conn, event)
                if period_lock_result is not None:
                    result = period_lock_result
                    provider_cancellations = []
                else:
                    provider_cancellations = _stop_provider_renewal_for_revocation(
                        conn, event
                    )
                    result = (
                        _apply_stripe_renewal(conn, event) if event.provider == "stripe" and handoff_id is None else None
                    )
                    if result is None:
                        result = apply_verified_billing_event(conn, event)
                    if handoff_id is not None and event.action == "activate" and not result.get("ignored"):
                        _mark_ownership_handoff_activated(conn, handoff_id)
                    if provider_cancellations:
                        result = {
                            **result,
                            "provider_cancellations": provider_cancellations,
                        }

            _mark_provider_event(
                conn,
                event_row_id,
                processing_status="ignored" if result.get("ignored") else "processed",
                message=result.get("reason"),
            )

        return {
            "success": True,
            "duplicate": False,
            "provider": event.provider,
            "provider_event_id": event.event_id,
            "event_type": event.event_type,
            "action": event.action,
            "result": result,
        }
    except Exception:
        logger.exception(
            "Verified billing event processing failed provider=%s event_id=%s "
            "event_type=%s action=%s reference_present=%s",
            event.provider,
            event.event_id,
            event.event_type,
            event.action,
            bool(event.provider_reference),
        )
        raise


def _process_paystack_event(event: BillingWebhookEvent) -> dict[str, Any]:
    from backend.billing_collection import route_event

    with get_db() as conn:
        raw_event = event
        initial = _paystack_initial_checkout_id(conn, event)
        if initial:
            with conn.cursor() as cur:
                cur.execute("SELECT organization_id,target_plan FROM billing_checkout_sessions WHERE id=%s", (initial[0],))
                org,plan = cur.fetchone()
            event = replace(event, user_id=initial[1], organization_id=org, plan=plan)
        elif event.provider_subscription_id:
            binding = _native_renewal_binding(conn,event)
            if binding:
                event = replace(event,user_id=binding[0],plan=binding[1],organization_id=binding[2],max_accounts=binding[3])
            else:
                handoff = _handoff_identity_row(conn,event)
                if handoff:
                    event = replace(event,user_id=handoff[2],organization_id=handoff[1],plan=handoff[3])
                else:
                    event = _hydrate_event_identity(conn,event)
        if _paystack_event_is_purged(conn, event):
            return {"success": True, "ignored": True}
        for owner in sorted(_activation_owner_user_ids(conn, event)):
            if not owner.startswith("deleted:"):
                lock_account_lifecycle(conn, owner)
        if _paystack_event_is_purged(conn, event):
            return {"success": True, "ignored": True}
        with conn.cursor() as cur:
            cur.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", (f"paystack-event:{event.event_id}",))
        is_initial_charge = event.event_type == "charge.success" and initial is not None
        if _paystack_event_already_recorded(conn, event) and not is_initial_charge:
            return {"success": True, "duplicate": True}
        if event.event_type == "refund.processed" and event.provider_reference:
            refund = event.raw.get("data") or {}
            if refund.get("refund_reference") == paystack_compensating_refund_reference(event.provider_reference):
                return {"success": True, "ignored": True}
        event, collection_result = route_event(event, conn=conn)
        if _paystack_event_is_purged(conn, event):
            return {"success": True, "ignored": True}
        if collection_result is None and not initial and not event.user_id and not event.organization_id and not event.provider_subscription_id:
            return {"success": True, "ignored": True}
        if collection_result is not None:
            result = collection_result
        elif is_initial_charge:
            payment = PaystackBillingProvider().verify_transaction(raw_event.provider_reference)
            if paystack_payment_outcome(payment.status) == "reversed":
                result = {"ignored": True, "reason": "Paystack reports that this payment was reversed."}
            else:
                from backend.billing_integrity import record_initial_receipt, current_identity
                record_initial_receipt(payment, initial[0])
                if not current_identity(initial[1]):
                    # Return an error so Paystack retries. The verified receipt
                    # is already durable and will be visible to maintenance.
                    raise BillingProviderError("Historical billing identity requires review.")
                result = settle_paystack_checkout(conn, payment, initial[0])
            if result.get("confirmed"):
                event = replace(event, provider_subscription_id=result.get("provider_subscription_id"),
                                organization_id=result.get("organization_id"), max_accounts=result.get("seat_count"))
        elif _deletion_lifecycle_blocking_activation(conn, event):
            if event.action == "activate" and event.event_type in {"charge.success", "invoice.update"}:
                _refund_restricted_paystack_renewal(conn, event)
            result = {"ignored": True, "reason": "Account deactivation is in progress."}
        elif event.event_type in {"subscription.create", "subscription.created"}:
            # This event establishes a provider subscription, while an initial
            # charge establishes the purchased amount and completes the order.
            event, handoff_result, handoff_id = _prepare_ownership_handoff_event(conn, event)
            if handoff_id is None:
                result = {"ignored": True, "reason": "Waiting for the verified checkout payment."}
            else:
                result = handoff_result or apply_verified_billing_event(conn, event)
                if not result.get("ignored"):
                    _mark_ownership_handoff_activated(conn, handoff_id)
        elif event.action == "activate":
            event, handoff_result, handoff_id = _prepare_ownership_handoff_event(conn, event)
            if handoff_result is not None:
                result = handoff_result
            elif handoff_id is not None:
                result = apply_verified_billing_event(conn, event)
                if not result.get("ignored"):
                    _mark_ownership_handoff_activated(conn, handoff_id)
            else:
                event, result = _apply_paystack_renewal(conn, event)
        else:
            event = _hydrate_event_identity(conn, event) if initial else event
            if event.event_type == "refund.processed" and event.action == "revoke":
                event = _validate_paystack_refund(conn, event, initial)
            _stop_provider_renewal_for_revocation(conn, event)
            result = apply_verified_billing_event(conn, event)

        # Checkout settlement is independently idempotent. Insert the provider
        # event only when entitlement or payment handling completed in this transaction.
        if _paystack_event_is_purged(conn, event):
            return {"success": True, "ignored": True}
        event_row = _insert_provider_event(conn, event)
        if event_row:
            _mark_provider_event(conn, event_row,
                processing_status="ignored" if result.get("ignored") else "processed",
                message=result.get("reason") or result.get("message"))
        return {"success": True, "duplicate": event_row is None, "result": result}


def _apply_paystack_renewal(conn, event: BillingWebhookEvent):
    bound = _bind_paystack_renewal(conn, event)
    if bound is None:
        return event, {"ignored": True, "reason": "No current Paystack subscription matches this payment."}
    return bound, apply_verified_billing_event(conn, bound)


def _validate_paystack_refund(conn, event, initial):
    """A refund must identify the affected subscription and the original charge."""
    if initial:
        with conn.cursor() as cur:
            cur.execute("SELECT paystack_settled_at, status FROM billing_checkout_sessions WHERE id=%s", (initial[0],))
            checkout = cur.fetchone()
        if not checkout or (checkout[0] is None and checkout[1] != "completed"):
            return replace(event, action="ignore")
    if not event.provider_reference:
        return replace(event, action="ignore")
    payment = PaystackBillingProvider().verify_transaction(event.provider_reference)
    amount = event.amount
    # The provider's refund notification may encode integer minor units as text.
    if isinstance(amount, str) and amount.isdigit():
        amount = int(amount)
    if type(amount) is not int or type(payment.amount) is not int or amount != payment.amount:
        return replace(event, action="ignore")
    binding = event.provider_subscription_id or payment.provider_subscription_id
    if not binding:
        return replace(event, action="ignore")
    return replace(event, provider_subscription_id=binding)


def _refund_restricted_paystack_renewal(conn, event: BillingWebhookEvent) -> None:
    if not event.provider_reference or not event.provider_subscription_id or not event.user_id:
        return
    lifecycle = get_account_lifecycle(conn, event.user_id)
    if not lifecycle:
        return
    requested_at = parse_timestamp((lifecycle.get("metadata") or {}).get("deactivation_requested_at"))
    requested_at = requested_at or lifecycle.get("deactivated_at")
    if not requested_at:
        return
    paystack = PaystackBillingProvider()
    payment = paystack.verify_transaction(event.provider_reference)
    if paystack_payment_outcome(payment.status) != "success":
        return
    if (payment.provider_customer_id != event.provider_customer_id
            or payment.provider_subscription_id not in {None, event.provider_subscription_id}):
        raise BillingWebhookProcessingError("The Paystack renewal could not be matched for refund.")
    paid_at = payment.current_period_start
    if paid_at is None:
        raise BillingWebhookProcessingError("Paystack did not confirm when this renewal was charged.")
    if paid_at >= requested_at:
        paystack.refund_unfulfilled_checkout(payment)


@router.post("/{provider_name}")
async def handle_billing_webhook(provider_name: str, request: Request) -> dict[str, Any]:
    raw_body = await request.body()

    try:
        event = verify_provider_webhook(provider_name, raw_body, request.headers)
    except WebhookVerificationError as exc:
        raise HTTPException(
            status_code=401,
            detail={
                "error": "invalid_webhook_signature",
                "message": str(exc),
            },
        ) from exc
    except BillingProviderError as exc:
        raise HTTPException(
            status_code=400,
            detail={
                "error": "invalid_billing_webhook",
                "message": str(exc),
            },
        ) from exc

    try:
        return process_verified_billing_event(event)
    except BillingWebhookProcessingError as exc:
        raise HTTPException(
            status_code=422,
            detail={
                "error": "billing_webhook_processing_failed",
                "message": str(exc),
            },
        ) from exc
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception(
            "Billing webhook processing failed provider=%s event_id=%s event_type=%s",
            provider_name,
            getattr(event, "event_id", ""),
            getattr(event, "event_type", ""),
        )
        raise HTTPException(
            status_code=500,
            detail={
                "error": "billing_webhook_failed",
                "message": "Could not process billing webhook.",
            },
        ) from exc


__all__ = [
    "BillingWebhookProcessingError",
    "apply_verified_billing_event",
    "process_verified_billing_event",
    "router",
]

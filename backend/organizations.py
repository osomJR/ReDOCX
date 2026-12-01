from __future__ import annotations

"""
Organization and team-management API.

Responsibilities:
- create organizations
- view organizations the authenticated user belongs to
- view an organization and its subscription
- invite members by email
- accept email invitations
- change member roles
- soft-remove members by setting status = 'removed'

Notes:
- Personal subscriptions remain user-level in user_subscriptions.
- Business/Enterprise subscriptions are organization-level in organization_subscriptions.
- Email invitations are stored as organization_members.user_id = 'invite:{email}' while pending.
- A pending invite grants no entitlement until the invited user accepts it and the row is converted
  to the authenticated Auth0 subject from current_user.user_id.
"""

from datetime import datetime, timezone
from typing import Any, Literal
import os
import re
import time
from urllib.parse import quote
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Path
from pydantic import BaseModel, field_validator
from requests import RequestException
import requests

from backend.auth0_dependencies import AuthenticatedUser, get_current_user, require_scopes
from backend.billing_provider import (
    BillingProviderError,
    cancel_provider_subscription,
    initialize_provider_handoff_authorization,
    finalize_provider_handoff_authorization,
)
from backend.billing_schema import BillingSchemaError, assert_billing_schema_ready
from backend.database import get_db
from backend.subscriptions import normalize_organization_name, paid_subscription_sql
from backend.team_communications import (
    dispatch_account_realtime_event_by_email,
    dispatch_organization_member_revocation,
    dispatch_organization_realtime_event,
    revoke_organization_member_communications,
)
from backend.account_lifecycle import create_pending_account_deletion, resolve_restore_deadline


router = APIRouter(prefix="/organizations", tags=["organizations"])

OrganizationRole = Literal["owner", "admin", "member"]
OrganizationMemberStatus = Literal["active", "invited", "removed"]

VALID_ROLES = {"owner", "admin", "member"}
VALID_MEMBER_STATUSES = {"active", "invited", "removed"}

INVITE_USER_ID_PREFIX = "invite:"
EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

AUTH0_MANAGEMENT_TOKEN_ENV = "AUTH0_MANAGEMENT_API_TOKEN"
AUTH0_MANAGEMENT_TOKEN_FALLBACK_ENV = "AUTH0_MGMT_API_TOKEN"
AUTH0_PROFILE_TIMEOUT_SECONDS = float(os.getenv("AUTH0_PROFILE_TIMEOUT_SECONDS", "3"))
AUTH0_PROFILE_CACHE_TTL_SECONDS = int(os.getenv("AUTH0_PROFILE_CACHE_TTL_SECONDS", "300"))

BUSINESS_DEFAULT_MAX_ACCOUNTS = 1
BUSINESS_MAX_ACCOUNTS = 19
ENTERPRISE_DEFAULT_MAX_ACCOUNTS = 1

# In-memory best-effort profile cache. This prevents repeatedly calling Auth0
# Management API for the same member list during normal page refreshes.
_AUTH0_PROFILE_CACHE: dict[str, tuple[float, dict[str, Any]]] = {}


class CreateOrganizationRequest(BaseModel):
    name: str

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        return normalize_organization_name(value)


class UpdateOrganizationRequest(BaseModel):
    name: str

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        return normalize_organization_name(value)


class InviteMemberRequest(BaseModel):
    email: str
    role: OrganizationRole = "member"

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        return normalize_email(value)

    @field_validator("role")
    @classmethod
    def validate_role(cls, value: str) -> str:
        return normalize_role(value)


class UpdateMemberRequest(BaseModel):
    role: OrganizationRole | None = None
    status: OrganizationMemberStatus | None = None

    @field_validator("role")
    @classmethod
    def validate_role(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return normalize_role(value)

    @field_validator("status")
    @classmethod
    def validate_status(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return normalize_member_status(value)


class TransferOwnershipRequest(BaseModel):
    new_owner_user_id: str
    reason: str | None = None

    @field_validator("new_owner_user_id")
    @classmethod
    def validate_new_owner_user_id(cls, value: str) -> str:
        return normalize_user_id(value)

    @field_validator("reason")
    @classmethod
    def normalize_reason(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        return normalized or None


class UpdateOrganizationSubscriptionRequest(BaseModel):
    plan: Literal["business", "enterprise"]
    # Seat-priced organization plans may start at one seat. Business is capped
    # at 19 seats; Enterprise can be configured above one without a product cap.
    max_accounts: int | None = None
    status: Literal["active", "inactive", "cancelled", "past_due"] = "active"
    provider: str | None = None
    provider_customer_id: str | None = None
    provider_subscription_id: str | None = None
    current_period_start: datetime | None = None
    current_period_end: datetime | None = None

    @field_validator("plan")
    @classmethod
    def validate_plan(cls, value: str) -> str:
        normalized = (value or "").strip().lower()
        if normalized not in {"business", "enterprise"}:
            raise ValueError("plan must be one of: business, enterprise.")
        return normalized

    @field_validator("max_accounts")
    @classmethod
    def validate_max_accounts(cls, value: int | None) -> int | None:
        if value is None:
            return None
        if isinstance(value, bool) or not isinstance(value, int) or value < 1:
            raise ValueError("max_accounts must be an integer greater than or equal to 1.")
        return value

    @field_validator("status")
    @classmethod
    def validate_subscription_status(cls, value: str) -> str:
        normalized = (value or "").strip().lower()
        if normalized not in {"active", "inactive", "cancelled", "past_due"}:
            raise ValueError("status must be one of: active, inactive, cancelled, past_due.")
        return normalized

    @field_validator("provider", "provider_customer_id", "provider_subscription_id")
    @classmethod
    def normalize_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        return normalized or None

    def resolved_max_accounts(self) -> int:
        return resolve_organization_subscription_max_accounts(
            self.plan,
            self.max_accounts,
        )

    def validate_plan_account_range(self) -> None:
        self.resolved_max_accounts()


def normalize_email(value: str) -> str:
    normalized = (value or "").strip().lower()
    if not normalized or not EMAIL_PATTERN.match(normalized):
        raise ValueError("A valid email address is required.")
    return normalized


def normalize_user_id(user_id: str) -> str:
    normalized = (user_id or "").strip()
    if not normalized:
        raise ValueError("user_id is required.")
    return normalized


def normalize_role(role: str) -> OrganizationRole:
    normalized = (role or "").strip().lower()
    if normalized not in VALID_ROLES:
        raise ValueError("role must be one of: owner, admin, member.")
    return normalized  # type: ignore[return-value]


def normalize_member_status(status: str) -> OrganizationMemberStatus:
    normalized = (status or "").strip().lower()
    if normalized not in VALID_MEMBER_STATUSES:
        raise ValueError("status must be one of: active, invited, removed.")
    return normalized  # type: ignore[return-value]


def resolve_organization_subscription_max_accounts(
    plan: str,
    requested_max_accounts: int | None = None,
) -> int:
    normalized_plan = (plan or "").strip().lower()

    if normalized_plan == "business":
        resolved = (
            BUSINESS_DEFAULT_MAX_ACCOUNTS
            if requested_max_accounts is None
            else requested_max_accounts
        )
        if resolved < 1 or resolved > BUSINESS_MAX_ACCOUNTS:
            raise ValueError(
                f"business subscriptions require max_accounts between 1 and {BUSINESS_MAX_ACCOUNTS}."
            )
        return resolved

    if normalized_plan == "enterprise":
        resolved = (
            ENTERPRISE_DEFAULT_MAX_ACCOUNTS
            if requested_max_accounts is None
            else requested_max_accounts
        )
        if resolved < 1:
            raise ValueError(
                "enterprise subscriptions require max_accounts greater than or equal to 1."
            )
        return resolved

    raise ValueError("plan must be one of: business, enterprise.")


def invited_user_id_for_email(email: str) -> str:
    return f"{INVITE_USER_ID_PREFIX}{normalize_email(email)}"


def lock_invitation_organization(conn, organization_id: int) -> None:
    # Acquire the same lock used by billing collection before any row locks.
    from backend.billing_collection import lock_membership
    lock_membership(conn, organization_id)
    with conn.cursor() as cur:
        cur.execute("SELECT id FROM organizations WHERE id=%s FOR UPDATE", (organization_id,))
        if cur.fetchone() is None:
            raise HTTPException(404, detail="Organization was not found.")
        cur.execute("SELECT id FROM organization_subscriptions WHERE organization_id=%s FOR UPDATE", (organization_id,))
        cur.fetchone()
        cur.execute("""UPDATE organization_members SET status='removed'
            WHERE organization_id=%s AND status='invited' AND invitation_expires_at <= clock_timestamp()""", (organization_id,))


def verified_invitation_email(current_user: AuthenticatedUser) -> str | None:
    if current_user.claims.get("email_verified") is not True:
        return None
    return current_user_email(current_user)


def current_user_email(current_user: AuthenticatedUser) -> str | None:
    email = current_user.claims.get("email")
    if not isinstance(email, str) or not email.strip():
        return None
    return normalize_email(email)


def resolve_member_identifier(member_user_id: str) -> str:
    """
    Resolve a route path value to the stored organization_members.user_id.

    Supports:
    - Auth0 subject values, e.g. auth0|abc123 or google-oauth2|123456
    - raw invited email values, e.g. user@example.com
    - stored invitation IDs, e.g. invite:user@example.com
    """

    raw = (member_user_id or "").strip()
    if not raw:
        raise HTTPException(
            status_code=422,
            detail={
                "error": "invalid_member",
                "message": "member_user_id is required.",
            },
        )

    if raw.startswith(INVITE_USER_ID_PREFIX):
        return invited_user_id_for_email(raw.removeprefix(INVITE_USER_ID_PREFIX))

    if "@" in raw:
        return invited_user_id_for_email(raw)

    return raw


def user_public_payload(current_user: AuthenticatedUser) -> dict[str, Any]:
    return {
        "id": current_user.user_id,
        "name": current_user.claims.get("name"),
        "email": current_user.claims.get("email"),
        "picture": current_user.claims.get("picture"),
    }


def first_non_empty_text(*values: Any) -> str | None:
    for value in values:
        if isinstance(value, str) and value.strip():
            return value.strip()
    return None


def current_user_profile(current_user: AuthenticatedUser) -> dict[str, Any]:
    email = first_non_empty_text(current_user.claims.get("email"))

    return {
        "user_id": current_user.user_id,
        "name": first_non_empty_text(
            current_user.claims.get("name"),
            current_user.claims.get("nickname"),
            current_user.claims.get("preferred_username"),
        ),
        "email": normalize_email(email) if email else None,
        "picture": first_non_empty_text(current_user.claims.get("picture")),
    }


def invitation_profile(email: str) -> dict[str, Any]:
    normalized_email = normalize_email(email)

    return {
        "name": normalized_email.split("@", 1)[0],
        "email": normalized_email,
        "picture": None,
    }


def update_current_member_profile_snapshots(
    conn,
    current_user: AuthenticatedUser,
) -> None:
    """
    Persist the authenticated user's safe display profile on any active team rows.

    This makes member lists stable without exposing Auth0 subject IDs. It also
    backfills older accepted rows the next time that member loads team data.
    """

    profile = current_user_profile(current_user)
    name = first_non_empty_text(profile.get("name"))
    email = first_non_empty_text(profile.get("email"))
    picture = first_non_empty_text(profile.get("picture"))

    if not any([name, email, picture]):
        return

    with conn.cursor() as cur:
        cur.execute(
            """
            UPDATE organization_members
            SET member_name = COALESCE(%s, member_name),
                member_email = COALESCE(%s, member_email),
                member_picture = COALESCE(%s, member_picture),
                updated_at = NOW()
            WHERE user_id = %s
              AND status = 'active'
            """,
            (name, email, picture, current_user.user_id),
        )


def normalize_auth0_domain(value: str | None) -> str | None:
    if not isinstance(value, str) or not value.strip():
        return None

    normalized = value.strip()
    normalized = normalized.removeprefix("https://").removeprefix("http://")
    return normalized.rstrip("/") or None


def get_auth0_management_token() -> str | None:
    token = first_non_empty_text(
        os.getenv(AUTH0_MANAGEMENT_TOKEN_ENV),
        os.getenv(AUTH0_MANAGEMENT_TOKEN_FALLBACK_ENV),
    )
    return token


def get_cached_auth0_profile(user_id: str) -> dict[str, Any] | None:
    cached = _AUTH0_PROFILE_CACHE.get(user_id)
    if cached is None:
        return None

    cached_at, profile = cached
    if time.time() - cached_at > AUTH0_PROFILE_CACHE_TTL_SECONDS:
        _AUTH0_PROFILE_CACHE.pop(user_id, None)
        return None

    return profile


def cache_auth0_profile(user_id: str, profile: dict[str, Any]) -> dict[str, Any]:
    _AUTH0_PROFILE_CACHE[user_id] = (time.time(), profile)
    return profile


def fetch_auth0_user_profile(user_id: str) -> dict[str, Any] | None:
    """
    Best-effort Auth0 Management API profile lookup.

    Required backend env vars:
    - AUTH0_DOMAIN
    - AUTH0_MANAGEMENT_API_TOKEN or AUTH0_MGMT_API_TOKEN

    The token needs Auth0 Management API permission to read users. If this is
    not configured, the endpoint still works and returns membership fields with
    profile values set to null where unavailable.
    """

    normalized_user_id = normalize_user_id(user_id)
    cached = get_cached_auth0_profile(normalized_user_id)
    if cached is not None:
        return cached

    domain = normalize_auth0_domain(os.getenv("AUTH0_DOMAIN"))
    token = get_auth0_management_token()

    if not domain or not token:
        return None

    url = (
        f"https://{domain}/api/v2/users/{quote(normalized_user_id, safe='')}"
        "?fields=user_id,name,email,picture,nickname,preferred_username"
        "&include_fields=true"
    )

    try:
        response = requests.get(
            url,
            headers={"Authorization": f"Bearer {token}"},
            timeout=AUTH0_PROFILE_TIMEOUT_SECONDS,
        )
        if response.status_code == 404:
            return cache_auth0_profile(normalized_user_id, {})
        response.raise_for_status()
        payload = response.json()
    except (RequestException, ValueError):
        return None

    if not isinstance(payload, dict):
        return None

    return cache_auth0_profile(normalized_user_id, payload)


def build_member_profile_map(
    member_rows: list[Any],
    current_user: AuthenticatedUser,
) -> dict[str, dict[str, Any]]:
    profiles: dict[str, dict[str, Any]] = {
        current_user.user_id: current_user_profile(current_user)
    }

    for row in member_rows:
        user_id = row[2]
        status = row[4]

        if not isinstance(user_id, str) or not user_id.strip():
            continue
        if user_id in profiles:
            continue
        if user_id.startswith(INVITE_USER_ID_PREFIX):
            continue
        if status != "active":
            continue

        profile = fetch_auth0_user_profile(user_id)
        if profile is not None:
            profiles[user_id] = profile

    return profiles


def row_to_organization_summary(row) -> dict[str, Any]:
    return {
        "id": row[0],
        "name": row[1],
        "owner_user_id": row[2],
        "member": {
            "role": row[3],
            "status": row[4],
            "joined_at": row[5],
        },
        "subscription": {
            "plan": row[6],
            "max_accounts": row[7],
            "status": row[8],
            "active_members": row[9],
        },
        "created_at": row[10],
        "updated_at": row[11],
    }


def row_to_member(
    row,
    profile: dict[str, Any] | None = None,
) -> dict[str, Any]:
    user_id = row[2]
    is_email_invitation = isinstance(user_id, str) and user_id.startswith(
        INVITE_USER_ID_PREFIX
    )
    invited_email = (
        user_id.removeprefix(INVITE_USER_ID_PREFIX)
        if is_email_invitation
        else None
    )

    snapshot_name = row[10] if len(row) > 10 and isinstance(row[10], str) else None
    snapshot_email = row[11] if len(row) > 11 and isinstance(row[11], str) else None
    snapshot_picture = row[12] if len(row) > 12 and isinstance(row[12], str) else None

    profile = profile or {}
    profile_email = profile.get("email") if isinstance(profile.get("email"), str) else None
    profile_name = first_non_empty_text(
        profile.get("name"),
        profile.get("nickname"),
        profile.get("preferred_username"),
    )
    profile_picture = (
        profile.get("picture") if isinstance(profile.get("picture"), str) else None
    )

    # Pending invitations show the invited email. Accepted members show the
    # persisted safe snapshot first, then best-effort Auth0 profile data.
    email = invited_email or first_non_empty_text(snapshot_email, profile_email)
    name = first_non_empty_text(snapshot_name, profile_name)

    if not name and invited_email:
        name = invited_email.split("@", 1)[0]

    return {
        "id": row[0],
        "organization_id": row[1],
        "user_id": user_id,
        "role": row[3],
        "status": row[4],
        "invited_by_user_id": row[5],
        "invited_at": row[6],
        "joined_at": row[7],
        "created_at": row[8],
        "updated_at": row[9],
        "is_email_invitation": is_email_invitation,
        "name": name,
        "email": email,
        "picture": first_non_empty_text(snapshot_picture, profile_picture),
    }


def row_to_subscription(row) -> dict[str, Any] | None:
    if row is None:
        return None

    return {
        "id": row[0],
        "organization_id": row[1],
        "plan": row[2],
        "max_accounts": row[3],
        "status": row[4],
        "provider": row[5],
        "provider_customer_id": row[6],
        "provider_subscription_id": row[7],
        "current_period_start": row[8],
        "current_period_end": row[9],
        "active_members": row[10],
        "created_at": row[11],
        "updated_at": row[12],
    }


def _handoff_row_to_public(row) -> dict[str, Any] | None:
    if row is None:
        return None
    return {
        "id": int(row[0]),
        "organization_id": int(row[1]),
        "previous_owner_user_id": row[2],
        "new_owner_user_id": row[3],
        "plan": row[4],
        "max_accounts": int(row[5]),
        "provider": row[6],
        "effective_at": row[7],
        "status": row[8],
        "authorization_required": row[8] in {"authorization_required", "authorization_pending"},
        "new_provider_subscription_id": row[9],
        "authorized_at": row[10],
        "activated_at": row[11],
        "last_error": row[12],
        "created_at": row[13],
        "updated_at": row[14],
    }


def _handoff_row_to_internal(row) -> dict[str, Any] | None:
    if row is None:
        return None
    return {
        "id": int(row[0]),
        "organization_id": int(row[1]),
        "previous_owner_user_id": row[2],
        "new_owner_user_id": row[3],
        "plan": row[4],
        "max_accounts": int(row[5]),
        "provider": row[6],
        "effective_at": row[7],
        "status": row[8],
        "new_provider_subscription_id": row[9],
        "authorized_at": row[10],
        "activated_at": row[11],
        "last_error": row[12],
        "created_at": row[13],
        "updated_at": row[14],
        "new_owner_email": row[15],
        "authorization_reference": row[16],
        "new_provider_customer_id": row[17],
        "old_provider_customer_id": row[18],
        "old_provider_subscription_id": row[19],
    }


def _get_open_billing_handoff(conn, organization_id: int, *, for_update: bool = False):
    suffix = " FOR UPDATE" if for_update else ""
    with conn.cursor() as cur:
        # Handoff state is not an entitlement extension. Once the old paid period
        # ends, an unfinished handoff becomes historical and must not block a
        # normal new subscription or a later ownership transfer.
        cur.execute(
            """
            UPDATE organization_billing_handoffs
            SET status = 'expired', updated_at = NOW()
            WHERE organization_id = %s
              AND status IN ('authorization_required', 'authorization_pending', 'scheduled')
              AND effective_at <= NOW()
            """,
            (organization_id,),
        )
        cur.execute(
            f"""
            SELECT id, organization_id, previous_owner_user_id, new_owner_user_id,
                   plan, max_accounts, provider, effective_at, status,
                   new_provider_subscription_id, authorized_at, activated_at,
                   last_error, created_at, updated_at, new_owner_email,
                   authorization_reference, new_provider_customer_id,
                   old_provider_customer_id, old_provider_subscription_id
            FROM organization_billing_handoffs
            WHERE organization_id = %s
              AND status IN ('authorization_required', 'authorization_pending', 'scheduled')
            ORDER BY id DESC
            LIMIT 1{suffix}
            """,
            (organization_id,),
        )
        return cur.fetchone()


def _team_handoff_return_url() -> str:
    configured = str(os.getenv("BILLING_HANDOFF_RETURN_URL", "") or "").strip()
    if configured:
        return configured
    for name in ("FRONTEND_URL", "APP_BASE_URL", "NEXT_PUBLIC_APP_URL"):
        base = str(os.getenv(name, "") or "").strip().rstrip("/")
        if base:
            return f"{base}/team/settings"
    raise HTTPException(
        status_code=503,
        detail={
            "error": "billing_handoff_return_url_missing",
            "message": "Ownership billing authorization is temporarily unavailable because the frontend return URL is not configured.",
        },
    )


def _member_email_for_handoff(conn, organization_id: int, user_id: str) -> str:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT member_email
            FROM organization_members
            WHERE organization_id = %s
              AND user_id = %s
              AND status = 'active'
            """,
            (organization_id, user_id),
        )
        row = cur.fetchone()
    email = first_non_empty_text(row[0] if row else None)
    if not email:
        profile = fetch_auth0_user_profile(user_id) or {}
        email = first_non_empty_text(profile.get("email"))
    if not email:
        raise HTTPException(
            status_code=409,
            detail={
                "error": "new_owner_email_required",
                "message": "The new owner needs a verified email profile before billing ownership can be transferred.",
            },
        )
    try:
        return normalize_email(email)
    except ValueError as exc:
        raise HTTPException(
            status_code=409,
            detail={
                "error": "new_owner_email_required",
                "message": "The new owner needs a valid email profile before billing ownership can be transferred.",
            },
        ) from exc


def _organization_subscription_for_handoff(conn, organization_id: int) -> dict[str, Any] | None:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT plan, max_accounts, status, provider, provider_customer_id,
                   provider_subscription_id, current_period_end, cancel_at_period_end
            FROM organization_subscriptions
            WHERE organization_id = %s
            """,
            (organization_id,),
        )
        row = cur.fetchone()
    if row is None:
        return None
    return {
        "plan": str(row[0] or "").strip().lower(),
        "max_accounts": int(row[1]) if row[1] is not None else 1,
        "status": str(row[2] or "").strip().lower(),
        "provider": str(row[3] or "").strip().lower(),
        "provider_customer_id": row[4],
        "provider_subscription_id": str(row[5] or "").strip(),
        "current_period_end": row[6],
        "cancel_at_period_end": bool(row[7]),
    }


def _future_period_end(value: Any) -> datetime | None:
    if not isinstance(value, datetime):
        return None
    normalized = value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    return normalized if normalized > datetime.now(tz=timezone.utc) else None


def get_active_membership(conn, organization_id: int, user_id: str) -> dict[str, Any] | None:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT id, organization_id, user_id, role, status
            FROM organization_members
            WHERE organization_id = %s
              AND user_id = %s
              AND status = 'active'
            """,
            (organization_id, user_id),
        )
        row = cur.fetchone()

    if row is None:
        return None

    return {
        "id": row[0],
        "organization_id": row[1],
        "user_id": row[2],
        "role": row[3],
        "status": row[4],
    }


def require_active_member(conn, organization_id: int, current_user: AuthenticatedUser) -> dict[str, Any]:
    membership = get_active_membership(conn, organization_id, current_user.user_id)
    if membership is None:
        raise HTTPException(
            status_code=403,
            detail={
                "error": "organization_access_denied",
                "message": "You are not an active member of this organization.",
            },
        )
    return membership


def require_admin_or_owner(conn, organization_id: int, current_user: AuthenticatedUser) -> dict[str, Any]:
    membership = require_active_member(conn, organization_id, current_user)
    if membership["role"] not in {"owner", "admin"}:
        raise HTTPException(
            status_code=403,
            detail={
                "error": "organization_admin_required",
                "message": "Only organization owners or admins can perform this action.",
            },
        )
    return membership


def require_owner(conn, organization_id: int, current_user: AuthenticatedUser) -> dict[str, Any]:
    membership = require_active_member(conn, organization_id, current_user)
    if membership["role"] != "owner":
        raise HTTPException(
            status_code=403,
            detail={
                "error": "organization_owner_required",
                "message": "Only the organization owner can perform this action.",
            },
        )
    return membership


def get_member_for_update(conn, organization_id: int, member_user_id: str) -> dict[str, Any]:
    resolved_member_user_id = resolve_member_identifier(member_user_id)

    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT id, organization_id, user_id, role, status, invited_by_user_id
            FROM organization_members
            WHERE organization_id = %s
              AND user_id = %s
            """,
            (organization_id, resolved_member_user_id),
        )
        row = cur.fetchone()

    if row is None:
        raise HTTPException(
            status_code=404,
            detail={
                "error": "member_not_found",
                "message": "Organization member was not found.",
            },
        )

    return {
        "id": row[0],
        "organization_id": row[1],
        "user_id": row[2],
        "role": row[3],
        "status": row[4],
        "invited_by_user_id": row[5],
    }


def active_owner_count(conn, organization_id: int) -> int:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT COUNT(*)
            FROM organization_members
            WHERE organization_id = %s
              AND role = 'owner'
              AND status = 'active'
            """,
            (organization_id,),
        )
        row = cur.fetchone()

    return int(row[0] if row else 0)




def invited_member_count(conn, organization_id: int) -> int:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT COUNT(*)
            FROM organization_members
            WHERE organization_id = %s
              AND status = 'invited' AND invitation_expires_at > clock_timestamp()
            """,
            (organization_id,),
        )
        row = cur.fetchone()

    return int(row[0] if row else 0)


def get_active_organization_subscription(conn, organization_id: int) -> dict[str, Any] | None:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT plan, status, current_period_end,
                   provider, provider_subscription_id
            FROM organization_subscriptions
            WHERE organization_id = %s
              AND (
                status = 'active'
                OR (
                    status = 'cancelled'
                    AND current_period_end > NOW()
                )
              )
              AND plan IN ('business', 'enterprise')
            LIMIT 1
            """,
            (organization_id,),
        )
        row = cur.fetchone()

    if row is None:
        return None

    return {
        "plan": row[0],
        "status": row[1],
        "current_period_end": row[2],
        "provider": row[3],
        "provider_subscription_id": row[4],
    }


def cancel_organization_subscription_for_account_deletion(
    subscription: dict[str, Any],
) -> dict[str, Any]:
    provider = str(subscription.get("provider") or "").strip().lower()
    provider_subscription_id = str(
        subscription.get("provider_subscription_id") or ""
    ).strip()
    stored_period_end = subscription.get("current_period_end")

    if not provider and not provider_subscription_id:
        return {
            "provider": None,
            "provider_subscription_id": None,
            "status": "not_required",
            "current_period_end": stored_period_end,
        }
    if provider in {"manual", "static", "admin"} and not provider_subscription_id:
        return {
            "provider": provider,
            "provider_subscription_id": None,
            "status": "not_required",
            "current_period_end": stored_period_end,
        }
    if not provider or not provider_subscription_id:
        raise HTTPException(
            status_code=409,
            detail={
                "error": "external_subscription_reference_missing",
                "message": (
                    "Owner exit cannot continue because the organization billing "
                    "subscription is missing its provider reference. Please contact support."
                ),
            },
        )

    try:
        result = cancel_provider_subscription(
            provider,
            provider_subscription_id,
        )
    except BillingProviderError as exc:
        raise HTTPException(
            status_code=502,
            detail={
                "error": "external_subscription_cancellation_failed",
                "message": (
                    "Owner exit was not started because ReDOCX could not stop "
                    "the organization subscription from renewing. Please retry."
                ),
            },
        ) from exc

    return {
        "provider": result.provider,
        "provider_subscription_id": result.provider_subscription_id,
        "status": result.status,
        "current_period_end": result.current_period_end or stored_period_end,
    }


def assert_owner_can_exit_as_sole_member(conn, organization_id: int) -> None:
    active_members = active_member_count(conn, organization_id)
    invited_members = invited_member_count(conn, organization_id)

    if active_members > 1 or invited_members > 0:
        raise HTTPException(
            status_code=409,
            detail={
                "error": "ownership_transfer_or_member_removal_required",
                "message": (
                    "Transfer ownership to another active member, or remove every active member "
                    "and pending invitation before the owner can leave this subscription."
                ),
                "active_members": active_members,
                "invited_members": invited_members,
            },
        )


def insert_ownership_transfer_audit(
    conn,
    *,
    organization_id: int,
    previous_owner_user_id: str,
    new_owner_user_id: str,
    transferred_by_user_id: str,
    reason: str | None = None,
) -> None:
    with conn.cursor() as cur:
        cur.execute("SELECT to_regclass('organization_ownership_transfers')")
        row = cur.fetchone()
        if not row or not row[0]:
            return

        cur.execute(
            """
            INSERT INTO organization_ownership_transfers (
                organization_id,
                previous_owner_user_id,
                new_owner_user_id,
                transferred_by_user_id,
                reason
            )
            VALUES (%s, %s, %s, %s, %s)
            """,
            (
                organization_id,
                previous_owner_user_id,
                new_owner_user_id,
                transferred_by_user_id,
                reason,
            ),
        )

def get_organization_owner_user_id(conn, organization_id: int) -> str:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT owner_user_id
            FROM organizations
            WHERE id = %s
            """,
            (organization_id,),
        )
        row = cur.fetchone()

    if row is None:
        raise HTTPException(
            status_code=404,
            detail={
                "error": "organization_not_found",
                "message": "Organization was not found.",
            },
        )

    return normalize_user_id(row[0])


def ensure_organization_owner_membership(conn, organization_id: int) -> str:
    """
    Ensure the subscribing plan owner is always an active owner member.

    This protects both fresh subscriptions and existing organizations whose owner
    membership may have been accidentally changed before this policy existed.
    """

    owner_user_id = get_organization_owner_user_id(conn, organization_id)

    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO organization_members (
                organization_id,
                user_id,
                role,
                status,
                joined_at
            )
            VALUES (%s, %s, 'owner', 'active', NOW())
            ON CONFLICT (organization_id, user_id) DO UPDATE SET
                role = 'owner',
                status = 'active',
                joined_at = COALESCE(organization_members.joined_at, NOW()),
                updated_at = NOW()
            """,
            (organization_id, owner_user_id),
        )

    return owner_user_id


def get_active_subscription_limit(conn, organization_id: int) -> int | None:
    """
    Return the organization's active subscription seat limit.

    Organizations can exist before checkout. Once a paid plan is attached,
    invitations and acceptance require current entitlement to that plan.
    """

    with conn.cursor() as cur:
        cur.execute(
            f"""
            SELECT os.max_accounts, ({paid_subscription_sql("os")})
            FROM organization_subscriptions os
            WHERE os.organization_id = %s
            """,
            (organization_id,),
        )
        row = cur.fetchone()

    if row is None:
        return None
    if not row[1]:
        raise HTTPException(
            403,
            detail={"error": "active_subscription_required",
                    "message": "Renew the organization subscription to continue using paid team features."},
        )

    return int(row[0]) if row[0] is not None else None


def active_member_count(conn, organization_id: int) -> int:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT COUNT(*)
            FROM organization_members
            WHERE organization_id = %s
              AND status = 'active'
            """,
            (organization_id,),
        )
        row = cur.fetchone()

    return int(row[0] if row else 0)


def reserved_member_count(
    conn,
    organization_id: int,
    *,
    exclude_user_id: str | None = None,
) -> int:
    """
    Count seats reserved by active members plus pending invitations.

    Pending invitations reserve seats so an organization cannot invite past its
    subscribed account count and then exceed the limit when invitees accept.
    """

    with conn.cursor() as cur:
        if exclude_user_id:
            cur.execute(
                """
                SELECT COUNT(*)
                FROM organization_members
                WHERE organization_id = %s
                  AND (status='active' OR (status='invited' AND invitation_expires_at>clock_timestamp()))
                  AND user_id <> %s
                """,
                (organization_id, exclude_user_id),
            )
        else:
            cur.execute(
                """
                SELECT COUNT(*)
                FROM organization_members
                WHERE organization_id = %s
                  AND (status='active' OR (status='invited' AND invitation_expires_at>clock_timestamp()))
                """,
                (organization_id,),
            )

        row = cur.fetchone()

    return int(row[0] if row else 0)


def assert_invite_seat_available(
    conn,
    organization_id: int,
    *,
    invited_user_id: str,
) -> None:
    assert_collection_allows_admission(conn, organization_id)
    max_accounts = get_active_subscription_limit(conn, organization_id)

    if max_accounts is None:
        return

    reserved_accounts = reserved_member_count(
        conn,
        organization_id,
        exclude_user_id=invited_user_id,
    )

    if reserved_accounts >= max_accounts:
        raise HTTPException(
            status_code=409,
            detail={
                "error": "seat_limit_reached",
                "message": (
                    "This organization has reached its subscribed seat limit. "
                    "Remove a member/invitation or purchase additional seats from Billing before inviting another member."
                ),
                "max_accounts": max_accounts,
                "reserved_accounts": reserved_accounts,
            },
        )


def assert_acceptance_seat_available(
    conn,
    organization_id: int,
    *,
    accepting_user_id: str,
) -> None:
    assert_collection_allows_admission(conn, organization_id)
    max_accounts = get_active_subscription_limit(conn, organization_id)

    if max_accounts is None:
        return

    # Only active members consume accepted seats here. Invited placeholders do
    # not block acceptance because accepting converts one invited row into one
    # active row for the same person. Exclude the accepting user defensively so
    # a stale duplicate row cannot block an idempotent acceptance.
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT COUNT(*)
            FROM organization_members
            WHERE organization_id = %s
              AND status = 'active'
              AND user_id <> %s
            """,
            (organization_id, accepting_user_id),
        )
        row = cur.fetchone()

    active_accounts = int(row[0] if row else 0)

    if active_accounts >= max_accounts:
        raise HTTPException(
            status_code=409,
            detail={
                "error": "seat_limit_reached",
                "message": (
                    "This organization has reached its subscribed seat limit. "
                    "Remove a member or purchase additional seats from Billing before accepting another invitation."
                ),
                "max_accounts": max_accounts,
                "active_accounts": active_accounts,
            },
        )


def assert_collection_allows_admission(conn, organization_id: int) -> None:
    from backend.billing_collection import schema_ready, lock_membership
    if not schema_ready(conn):
        return
    lock_membership(conn, organization_id)
    with conn.cursor() as cur:
        cur.execute("SELECT billing_collection_admission_blocked(%s)", (organization_id,))
        if cur.fetchone()[0]:
            raise HTTPException(409, detail={
                "error": "renewal_payment_pending",
                "message": "Renewal payment is pending. The owner can check its status in Billing before adding members.",
            })


def assert_subscription_can_cover_active_members(
    conn,
    organization_id: int,
    *,
    max_accounts: int,
) -> int:
    active_accounts = active_member_count(conn, organization_id)

    if max_accounts < active_accounts:
        raise HTTPException(
            status_code=409,
            detail={
                "error": "max_accounts_below_active_members",
                "message": (
                    "max_accounts cannot be lower than the current number of active organization members."
                ),
                "max_accounts": max_accounts,
                "active_members": active_accounts,
            },
        )

    return active_accounts


def assert_can_modify_member(
    *,
    actor_membership: dict[str, Any],
    target_member: dict[str, Any],
    organization_owner_user_id: str | None = None,
    requested_role: str | None = None,
    requested_status: str | None = None,
) -> None:
    actor_role = actor_membership["role"]
    target_user_id = target_member["user_id"]
    owner_user_id = normalize_user_id(organization_owner_user_id) if organization_owner_user_id else None
    target_is_plan_owner = bool(owner_user_id and target_user_id == owner_user_id)

    # The subscribing/plan owner is permanent. They cannot be demoted or removed,
    # even by themselves or another owner-level legacy row.
    if target_is_plan_owner:
        if requested_status == "removed" or (
            requested_role is not None and requested_role != "owner"
        ):
            raise HTTPException(
                status_code=403,
                detail={
                    "error": "plan_owner_immutable",
                    "message": "The plan owner cannot be changed to admin/member or removed from the organization.",
                },
            )

    # Admins may invite members, but only the plan owner can change accepted
    # member roles or remove members from the organization.
    if actor_role != "owner" and (requested_role is not None or requested_status == "removed"):
        raise HTTPException(
            status_code=403,
            detail={
                "error": "organization_owner_required",
                "message": "Only the organization owner can change member roles or remove members.",
            },
        )

    # Do not allow creating additional owners through member role updates. The
    # subscriber/plan owner remains the single permanent owner.
    if requested_role == "owner" and not target_is_plan_owner:
        raise HTTPException(
            status_code=403,
            detail={
                "error": "plan_owner_immutable",
                "message": "Only the subscribing plan owner can have the owner role.",
            },
        )

    # Invited email placeholders must be accepted by the invited user before becoming active.
    if (
        requested_status == "active"
        and isinstance(target_member["user_id"], str)
        and target_member["user_id"].startswith(INVITE_USER_ID_PREFIX)
    ):
        raise HTTPException(
            status_code=409,
            detail={
                "error": "invitation_acceptance_required",
                "message": "Email invitations must be accepted by the invited user before becoming active.",
            },
        )


def assert_can_remove_or_cancel_member(
    *,
    actor_membership: dict[str, Any],
    target_member: dict[str, Any],
    organization_owner_user_id: str | None = None,
) -> None:
    """
    Enforce removal/cancellation policy.

    - Owners can remove active admins/members and cancel any pending invitation.
    - Admins can only cancel pending invitations that were created by admins,
      not invitations created by the plan owner.
    - Members cannot remove members or cancel invitations.
    - The subscribing plan owner can never be removed through this endpoint.
    """

    actor_role = actor_membership["role"]
    target_user_id = target_member["user_id"]
    target_status = target_member["status"]
    owner_user_id = (
        normalize_user_id(organization_owner_user_id)
        if organization_owner_user_id
        else None
    )

    if owner_user_id and target_user_id == owner_user_id:
        raise HTTPException(
            status_code=403,
            detail={
                "error": "plan_owner_immutable",
                "message": "The plan owner cannot be removed from the organization.",
            },
        )

    if actor_role == "owner":
        return

    if actor_role == "admin" and target_status == "invited":
        invited_by_user_id = target_member.get("invited_by_user_id")

        if not invited_by_user_id:
            raise HTTPException(
                status_code=403,
                detail={
                    "error": "invitation_cancel_denied",
                    "message": "Admins can only cancel invitations created by admins.",
                },
            )

        if owner_user_id and invited_by_user_id == owner_user_id:
            raise HTTPException(
                status_code=403,
                detail={
                    "error": "owner_invitation_cancel_denied",
                    "message": "Admins cannot cancel invitations created by the organization owner.",
                },
            )

        return

    raise HTTPException(
        status_code=403,
        detail={
            "error": "organization_owner_required",
            "message": "Only the organization owner can remove active members. Admins can only cancel pending invitations created by admins.",
        },
    )


@router.post("")
def create_organization(
    payload: CreateOrganizationRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    owner_profile = current_user_profile(current_user)

    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO organizations (name, owner_user_id)
                    VALUES (%s, %s)
                    RETURNING id, name, owner_user_id, created_at, updated_at
                    """,
                    (payload.name, current_user.user_id),
                )
                organization = cur.fetchone()

                if organization is None:
                    raise RuntimeError("Failed to create organization.")

                organization_id = organization[0]

                cur.execute(
                    """
                    INSERT INTO organization_members (
                        organization_id,
                        user_id,
                        member_name,
                        member_email,
                        member_picture,
                        role,
                        status,
                        joined_at
                    )
                    VALUES (%s, %s, %s, %s, %s, 'owner', 'active', NOW())
                    ON CONFLICT (organization_id, user_id) DO UPDATE SET
                        member_name = COALESCE(EXCLUDED.member_name, organization_members.member_name),
                        member_email = COALESCE(EXCLUDED.member_email, organization_members.member_email),
                        member_picture = COALESCE(EXCLUDED.member_picture, organization_members.member_picture),
                        role = 'owner',
                        status = 'active',
                        joined_at = COALESCE(organization_members.joined_at, NOW()),
                        updated_at = NOW()
                    RETURNING id, organization_id, user_id, role, status,
                              invited_by_user_id, invited_at, joined_at,
                              created_at, updated_at,
                              member_name, member_email, member_picture
                    """,
                    (
                        organization_id,
                        current_user.user_id,
                        owner_profile.get("name"),
                        owner_profile.get("email"),
                        owner_profile.get("picture"),
                    ),
                )
                member = cur.fetchone()

        return {
            "success": True,
            "organization": {
                "id": organization[0],
                "name": organization[1],
                "owner_user_id": organization[2],
                "created_at": organization[3],
                "updated_at": organization[4],
            },
            "member": row_to_member(member),
        }

    except HTTPException:
        raise
    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail={
                "error": "invalid_organization",
                "message": str(exc),
            },
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail={
                "error": "organization_create_failed",
                "message": "Could not create organization.",
            },
        ) from exc


@router.get("/me")
def list_my_organizations(
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    email = verified_invitation_email(current_user)
    invited_user_id = invited_user_id_for_email(email) if email else None

    try:
        with get_db() as conn:

            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT
                        o.id,
                        o.name,
                        o.owner_user_id,
                        om.role,
                        om.status,
                        om.joined_at,
                        os.plan,
                        os.max_accounts,
                        os.status AS subscription_status,
                        (
                            SELECT COUNT(*)
                            FROM organization_members active_om
                            WHERE active_om.organization_id = o.id
                              AND active_om.status = 'active'
                        ) AS active_members,
                        o.created_at,
                        o.updated_at
                    FROM organization_members om
                    JOIN organizations o
                      ON o.id = om.organization_id
                    LEFT JOIN organization_subscriptions os
                      ON os.organization_id = o.id
                    WHERE om.user_id = %s
                      AND om.status = 'active'
                    ORDER BY o.updated_at DESC, o.id DESC
                    """,
                    (current_user.user_id,),
                )
                active_rows = cur.fetchall()

                invite_rows = []
                if invited_user_id is not None:
                    cur.execute(
                        f"""
                        SELECT
                            o.id,
                            o.name,
                            o.owner_user_id,
                            om.role,
                            om.status,
                            om.joined_at,
                            os.plan,
                            os.max_accounts,
                            os.status AS subscription_status,
                            (
                                SELECT COUNT(*)
                                FROM organization_members active_om
                                WHERE active_om.organization_id = o.id
                                  AND active_om.status = 'active'
                            ) AS active_members,
                            o.created_at,
                            o.updated_at, om.id, om.invited_at, om.invitation_expires_at
                        FROM organization_members om
                        JOIN organizations o
                          ON o.id = om.organization_id
                        LEFT JOIN organization_subscriptions os
                          ON os.organization_id = o.id
                        WHERE om.user_id = %s
                          AND om.status = 'invited'
                          AND om.invitation_expires_at > clock_timestamp()
                          AND os.plan IN ('business','enterprise')
                          AND ({paid_subscription_sql("os")})
                        ORDER BY om.invited_at DESC NULLS LAST, o.id DESC
                        """,
                        (invited_user_id,),
                    )
                    invite_rows = cur.fetchall()

        return {
            "success": True,
            "user": user_public_payload(current_user),
            "organizations": [row_to_organization_summary(row) for row in active_rows],
            "invitations": [{**row_to_organization_summary(row), "invitation_id":row[12], "invited_at":row[13], "expires_at":row[14]} for row in invite_rows],
        }

    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail={
                "error": "organizations_load_failed",
                "message": "Could not load organizations.",
            },
        ) from exc


@router.get("/{organization_id}")
def get_organization(
    organization_id: int = Path(..., ge=1),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    try:
        with get_db() as conn:
            update_current_member_profile_snapshots(conn, current_user)
            require_active_member(conn, organization_id, current_user)
            get_active_subscription_limit(conn, organization_id)

            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT id, name, owner_user_id, created_at, updated_at
                    FROM organizations
                    WHERE id = %s
                    """,
                    (organization_id,),
                )
                organization = cur.fetchone()

                if organization is None:
                    raise HTTPException(
                        status_code=404,
                        detail={
                            "error": "organization_not_found",
                            "message": "Organization was not found.",
                        },
                    )

                cur.execute(
                    """
                    SELECT id, organization_id, user_id, role, status,
                           invited_by_user_id, invited_at, joined_at,
                           created_at, updated_at,
                           member_name, member_email, member_picture
                    FROM organization_members
                    WHERE organization_id = %s
                      AND status <> 'removed'
                    ORDER BY
                        CASE role
                            WHEN 'owner' THEN 1
                            WHEN 'admin' THEN 2
                            ELSE 3
                        END,
                        created_at ASC,
                        id ASC
                    """,
                    (organization_id,),
                )
                members = cur.fetchall()
                member_profiles = build_member_profile_map(members, current_user)

        return {
            "success": True,
            "organization": {
                "id": organization[0],
                "name": organization[1],
                "owner_user_id": organization[2],
                "created_at": organization[3],
                "updated_at": organization[4],
            },
            "members": [
                row_to_member(row, member_profiles.get(row[2])) for row in members
            ],
        }

    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail={
                "error": "organization_load_failed",
                "message": "Could not load organization.",
            },
        ) from exc


@router.patch("/{organization_id}")
def update_organization(
    payload: UpdateOrganizationRequest,
    organization_id: int = Path(..., ge=1),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """Rename an organization. Only its active owner may do this."""
    try:
        with get_db() as conn:
            require_owner(conn, organization_id, current_user)

            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE organizations
                    SET name = %s,
                        updated_at = NOW()
                    WHERE id = %s
                    RETURNING id, name, owner_user_id, created_at, updated_at
                    """,
                    (payload.name, organization_id),
                )
                row = cur.fetchone()

                if row is None:
                    raise HTTPException(
                        status_code=404,
                        detail={
                            "error": "organization_not_found",
                            "message": "Organization was not found.",
                        },
                    )

        organization = {
            "id": row[0],
            "name": row[1],
            "owner_user_id": row[2],
            "created_at": row[3],
            "updated_at": row[4],
        }
        dispatch_organization_realtime_event(
            organization_id=organization_id,
            event={
                "type": "organization.updated",
                "organization": organization,
                "actor": user_public_payload(current_user),
            },
        )
        return {"success": True, "organization": organization}

    except HTTPException:
        raise
    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail={"error": "invalid_organization_name", "message": str(exc)},
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail={
                "error": "organization_update_failed",
                "message": "Could not update organization.",
            },
        ) from exc


@router.post("/{organization_id}/members")
def invite_member_by_email(
    payload: InviteMemberRequest,
    organization_id: int = Path(..., ge=1),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    invited_user_id = invited_user_id_for_email(payload.email)
    invited_profile = invitation_profile(payload.email)

    try:
        with get_db() as conn:
            lock_invitation_organization(conn, organization_id)
            actor_membership = require_admin_or_owner(conn, organization_id, current_user)

            if payload.role == "owner":
                raise HTTPException(
                    status_code=403,
                    detail={
                        "error": "plan_owner_immutable",
                        "message": "Only the subscribing plan owner can have the owner role.",
                    },
                )

            if actor_membership["role"] != "owner" and payload.role == "admin":
                raise HTTPException(
                    status_code=403,
                    detail={
                        "error": "organization_owner_required",
                        "message": "Only the organization owner can invite admins.",
                    },
                )

            if payload.email == current_user_email(current_user):
                raise HTTPException(
                    status_code=409,
                    detail={
                        "error": "self_invite_not_allowed",
                        "message": "You are already represented by your authenticated account.",
                    },
                )

            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT id
                    FROM organizations
                    WHERE id = %s
                    """,
                    (organization_id,),
                )
                if cur.fetchone() is None:
                    raise HTTPException(
                        status_code=404,
                        detail={
                            "error": "organization_not_found",
                            "message": "Organization was not found.",
                        },
                    )

                if get_active_subscription_limit(conn, organization_id) is None:
                    raise HTTPException(403, detail={"error": "active_subscription_required", "message": "An active paid organization is required."})
                cur.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s,0))", (f"team-invite:{current_user.user_id}",))
                cur.execute("""SELECT count(*) FROM team_invitation_attempts
                    WHERE actor_user_id=%s AND created_at > clock_timestamp()-interval '1 hour'""", (current_user.user_id,))
                if int(cur.fetchone()[0]) >= 30:
                    raise HTTPException(429, detail={"error":"invitation_rate_limited","message":"Invitation limit reached. Try again later."}, headers={"Retry-After":"3600"})
                cur.execute("INSERT INTO team_invitation_attempts(actor_user_id,organization_id) VALUES (%s,%s)", (current_user.user_id,organization_id))
                cur.execute("DELETE FROM team_invitation_attempts WHERE actor_user_id=%s AND created_at < clock_timestamp()-interval '1 day'", (current_user.user_id,))
                assert_invite_seat_available(
                    conn,
                    organization_id,
                    invited_user_id=invited_user_id,
                )

                cur.execute("SELECT 1 FROM organization_members WHERE organization_id=%s AND status='active' AND lower(member_email)=%s", (organization_id,payload.email))
                if cur.fetchone():
                    raise HTTPException(409, detail={"error":"already_member","message":"This email is already represented in the organization."})
                cur.execute(
                    """
                    INSERT INTO organization_members (
                        organization_id,
                        user_id,
                        member_name,
                        member_email,
                        member_picture,
                        role,
                        status,
                        invited_by_user_id,
                        invited_at
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, 'invited', %s, NOW())
                    ON CONFLICT (organization_id, user_id) DO UPDATE SET
                        member_name = COALESCE(EXCLUDED.member_name, organization_members.member_name),
                        member_email = COALESCE(EXCLUDED.member_email, organization_members.member_email),
                        member_picture = COALESCE(EXCLUDED.member_picture, organization_members.member_picture),
                        role = EXCLUDED.role,
                        status = 'invited',
                        invited_by_user_id = EXCLUDED.invited_by_user_id,
                        invited_at = NOW(),
                        updated_at = NOW()
                    RETURNING id, organization_id, user_id, role, status,
                              invited_by_user_id, invited_at, joined_at,
                              created_at, updated_at,
                              member_name, member_email, member_picture
                    """,
                    (
                        organization_id,
                        invited_user_id,
                        invited_profile.get("name"),
                        invited_profile.get("email"),
                        invited_profile.get("picture"),
                        payload.role,
                        current_user.user_id,
                    ),
                )
                member = cur.fetchone()

                cur.execute(
                    """
                    SELECT
                        o.id,
                        o.name,
                        o.owner_user_id,
                        om.role,
                        om.status,
                        om.joined_at,
                        os.plan,
                        os.max_accounts,
                        os.status AS subscription_status,
                        (
                            SELECT COUNT(*)
                            FROM organization_members active_om
                            WHERE active_om.organization_id = o.id
                              AND active_om.status = 'active'
                        ) AS active_members,
                        o.created_at,
                        o.updated_at
                    FROM organization_members om
                    JOIN organizations o
                      ON o.id = om.organization_id
                    LEFT JOIN organization_subscriptions os
                      ON os.organization_id = o.id
                    WHERE om.organization_id = %s
                      AND om.user_id = %s
                    LIMIT 1
                    """,
                    (organization_id, invited_user_id),
                )
                invitation_summary_row = cur.fetchone()

        invitation = row_to_member(member)
        invitation_summary = (
            row_to_organization_summary(invitation_summary_row)
            if invitation_summary_row is not None
            else None
        )

        if invitation_summary is not None:
            dispatch_account_realtime_event_by_email(email=payload.email, event={"type":"organization.invitation.created", "organization_id":organization_id})

        return {
            "success": True,
            "invitation": invitation,
            "invitation_summary": invitation_summary,
            "message": "Invitation recorded. It will appear in the invitee’s account; realtime notification is best effort.",
        }

    except HTTPException:
        raise
    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail={
                "error": "invalid_invitation",
                "message": str(exc),
            },
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail={
                "error": "member_invite_failed",
                "message": "Could not invite organization member.",
            },
        ) from exc


@router.post("/{organization_id}/invitations/accept")
def accept_email_invitation(
    organization_id: int = Path(..., ge=1),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    email = verified_invitation_email(current_user)
    if email is None:
        raise HTTPException(
            status_code=409,
            detail={
                "error": "email_required",
                "message": "Your authenticated profile does not include an email address.",
            },
        )

    invited_user_id = invited_user_id_for_email(email)
    accepter_profile = current_user_profile(current_user)

    try:
        with get_db() as conn:
            lock_invitation_organization(conn, organization_id)
            update_current_member_profile_snapshots(conn, current_user)

            with conn.cursor() as cur:
                # Idempotency guard:
                # If the invite was already accepted, the pending invitation row may no
                # longer exist. In that case, return the active membership instead of
                # failing with invitation_not_found. This protects the UI from double
                # clicks, retries, and React/browser duplicate submissions.
                cur.execute(
                    """
                    SELECT id, organization_id, user_id, role, status,
                           invited_by_user_id, invited_at, joined_at,
                           created_at, updated_at,
                           member_name, member_email, member_picture
                    FROM organization_members
                    WHERE organization_id = %s
                      AND user_id = %s
                      AND status = 'active'
                    """,
                    (organization_id, current_user.user_id),
                )
                already_active_member = cur.fetchone()

                if already_active_member is not None:
                    return {
                        "success": True,
                        "member": row_to_member(already_active_member),
                        "already_accepted": True,
                    }

                cur.execute(
                    """
                    SELECT id, role
                    FROM organization_members
                    WHERE organization_id = %s
                      AND user_id = %s
                      AND status = 'invited'
                    """,
                    (organization_id, invited_user_id),
                )
                invite = cur.fetchone()

                if invite is None:
                    raise HTTPException(
                        status_code=404,
                        detail={
                            "error": "invitation_not_found",
                            "message": "No pending invitation was found for your email address.",
                        },
                    )

                invite_role = invite[1]

                if get_active_subscription_limit(conn, organization_id) is None:
                    raise HTTPException(403, detail={"error":"active_subscription_required","message":"An active paid organization is required."})
                assert_acceptance_seat_available(
                    conn,
                    organization_id,
                    accepting_user_id=current_user.user_id,
                )

                cur.execute(
                    """
                    SELECT id
                    FROM organization_members
                    WHERE organization_id = %s
                      AND user_id = %s
                    """,
                    (organization_id, current_user.user_id),
                )
                existing_membership = cur.fetchone()

                if existing_membership is not None:
                    cur.execute(
                        """
                        UPDATE organization_members
                        SET role = %s,
                            member_name = COALESCE(%s, member_name),
                            member_email = COALESCE(%s, member_email),
                            member_picture = COALESCE(%s, member_picture),
                            status = 'active',
                            joined_at = COALESCE(joined_at, NOW()),
                            updated_at = NOW()
                        WHERE organization_id = %s
                          AND user_id = %s
                        RETURNING id, organization_id, user_id, role, status,
                                  invited_by_user_id, invited_at, joined_at,
                                  created_at, updated_at,
                                  member_name, member_email, member_picture
                        """,
                        (
                            invite_role,
                            accepter_profile.get("name"),
                            accepter_profile.get("email"),
                            accepter_profile.get("picture"),
                            organization_id,
                            current_user.user_id,
                        ),
                    )
                    accepted_member = cur.fetchone()

                    cur.execute(
                        """
                        UPDATE organization_members
                        SET status = 'removed',
                            updated_at = NOW()
                        WHERE organization_id = %s
                          AND user_id = %s
                        """,
                        (organization_id, invited_user_id),
                    )
                else:
                    cur.execute(
                        """
                        UPDATE organization_members
                        SET user_id = %s,
                            member_name = COALESCE(%s, member_name),
                            member_email = COALESCE(%s, member_email),
                            member_picture = COALESCE(%s, member_picture),
                            status = 'active',
                            joined_at = NOW(),
                            updated_at = NOW()
                        WHERE organization_id = %s
                          AND user_id = %s
                          AND status = 'invited'
                        RETURNING id, organization_id, user_id, role, status,
                                  invited_by_user_id, invited_at, joined_at,
                                  created_at, updated_at,
                                  member_name, member_email, member_picture
                        """,
                        (
                            current_user.user_id,
                            accepter_profile.get("name"),
                            accepter_profile.get("email"),
                            accepter_profile.get("picture"),
                            organization_id,
                            invited_user_id,
                        ),
                    )
                    accepted_member = cur.fetchone()

                if accepted_member is None:
                    raise RuntimeError("Failed to accept invitation.")

        dispatch_organization_realtime_event(organization_id=organization_id, event={"type":"organization.invitation.accepted", "member":row_to_member(accepted_member)})
        dispatch_account_realtime_event_by_email(email=email, event={"type":"organization.invitation.accepted", "organization_id":organization_id})
        return {
            "success": True,
            "member": row_to_member(accepted_member),
            "already_accepted": False,
        }

    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail={
                "error": "invitation_accept_failed",
                "message": "Could not accept organization invitation.",
            },
        ) from exc


class InvitationReceiptRequest(BaseModel):
    invitation_id: int
    invited_at: datetime


@router.post("/{organization_id}/invitations/receipt")
def acknowledge_invitation_receipt(payload: InvitationReceiptRequest, organization_id: int = Path(..., ge=1), current_user: AuthenticatedUser = Depends(get_current_user)):
    email = verified_invitation_email(current_user)
    if email is None:
        raise HTTPException(403, detail="A verified email is required.")
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(f"""INSERT INTO team_invitation_receipts(invitation_id, invited_at, recipient_user_id)
                SELECT om.id, om.invited_at, %s FROM organization_members om
                JOIN organization_subscriptions os ON os.organization_id=om.organization_id
                WHERE om.id=%s AND om.organization_id=%s AND om.user_id=%s AND om.status='invited'
                AND om.invited_at=%s AND om.invitation_expires_at>clock_timestamp()
                AND os.plan IN ('business','enterprise') AND ({paid_subscription_sql('os')})
                ON CONFLICT DO NOTHING""", (current_user.user_id,payload.invitation_id,organization_id,invited_user_id_for_email(email),payload.invited_at))
    return {"success":True}


@router.post("/{organization_id}/invitations/deny")
def deny_email_invitation(
    organization_id: int = Path(..., ge=1),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    email = verified_invitation_email(current_user)
    if email is None:
        raise HTTPException(
            status_code=409,
            detail={
                "error": "email_required",
                "message": "Your authenticated profile does not include an email address.",
            },
        )

    invited_user_id = invited_user_id_for_email(email)

    try:
        with get_db() as conn:
            lock_invitation_organization(conn, organization_id)
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT id, organization_id, user_id, role, status,
                           invited_by_user_id, invited_at, joined_at,
                           created_at, updated_at,
                           member_name, member_email, member_picture
                    FROM organization_members
                    WHERE organization_id = %s
                      AND user_id = %s
                      AND status = 'invited'
                    """,
                    (organization_id, invited_user_id),
                )
                invite = cur.fetchone()

                if invite is None:
                    cur.execute(
                        """
                        SELECT id, organization_id, user_id, role, status,
                               invited_by_user_id, invited_at, joined_at,
                               created_at, updated_at,
                               member_name, member_email, member_picture
                        FROM organization_members
                        WHERE organization_id = %s
                          AND user_id = %s
                          AND status = 'removed'
                        """,
                        (organization_id, invited_user_id),
                    )
                    already_denied = cur.fetchone()

                    if already_denied is not None:
                        return {
                            "success": True,
                            "member": row_to_member(already_denied),
                            "already_denied": True,
                        }

                    raise HTTPException(
                        status_code=404,
                        detail={
                            "error": "invitation_not_found",
                            "message": "No pending invitation was found for your email address.",
                        },
                    )

                cur.execute(
                    """
                    UPDATE organization_members
                    SET status = 'removed',
                        updated_at = NOW()
                    WHERE id = %s AND status='invited'
                    RETURNING id, organization_id, user_id, role, status,
                              invited_by_user_id, invited_at, joined_at,
                              created_at, updated_at,
                              member_name, member_email, member_picture
                    """,
                    (invite[0],),
                )
                denied_member = cur.fetchone()

                if denied_member is None:
                    raise RuntimeError("Failed to deny invitation.")

        dispatch_account_realtime_event_by_email(email=email, event={"type":"organization.invitation.cancelled", "organization_id":organization_id})
        dispatch_organization_realtime_event(organization_id=organization_id, event={"type":"organization.member.removed", "member":row_to_member(denied_member), "invitation_cancelled":True})
        return {
            "success": True,
            "member": row_to_member(denied_member),
            "already_denied": False,
        }

    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail={
                "error": "invitation_deny_failed",
                "message": "Could not deny organization invitation.",
            },
        ) from exc


@router.patch("/{organization_id}/members/{member_user_id}")
def update_member(
    payload: UpdateMemberRequest,
    organization_id: int = Path(..., ge=1),
    member_user_id: str = Path(..., min_length=1),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    if payload.status == "invited":
        raise HTTPException(422, detail="Use the invitation endpoint to invite a member.")
    if payload.role is None and payload.status is None:
        raise HTTPException(
            status_code=422,
            detail={
                "error": "invalid_member_update",
                "message": "Provide at least one field to update: role or status.",
            },
        )

    try:
        revocation_payload: dict[str, Any] | None = None
        event_payload: dict[str, Any] | None = None

        with get_db() as conn:
            lock_invitation_organization(conn, organization_id)
            actor_membership = require_admin_or_owner(conn, organization_id, current_user)
            target_member = get_member_for_update(conn, organization_id, member_user_id)
            owner_user_id = ensure_organization_owner_membership(conn, organization_id)

            assert_can_modify_member(
                actor_membership=actor_membership,
                target_member=target_member,
                organization_owner_user_id=owner_user_id,
                requested_role=payload.role,
                requested_status=payload.status,
            )

            if (
                target_member["role"] == "owner"
                and payload.status == "removed"
                and active_owner_count(conn, organization_id) <= 1
            ):
                raise HTTPException(
                    status_code=409,
                    detail={
                        "error": "last_owner_required",
                        "message": "An organization must keep at least one active owner.",
                    },
                )

            if (
                target_member["role"] == "owner"
                and payload.role is not None
                and payload.role != "owner"
                and active_owner_count(conn, organization_id) <= 1
            ):
                raise HTTPException(
                    status_code=409,
                    detail={
                        "error": "last_owner_required",
                        "message": "Assign another owner before changing the last owner's role.",
                    },
                )

            update_role = payload.role if payload.role is not None else target_member["role"]
            update_status = (
                payload.status if payload.status is not None else target_member["status"]
            )

            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE organization_members
                    SET role = %s,
                        status = %s,
                        joined_at = CASE
                            WHEN %s = 'active' AND joined_at IS NULL THEN NOW()
                            ELSE joined_at
                        END,
                        updated_at = NOW()
                    WHERE organization_id = %s
                      AND user_id = %s
                    RETURNING id, organization_id, user_id, role, status,
                              invited_by_user_id, invited_at, joined_at,
                              created_at, updated_at,
                              member_name, member_email, member_picture
                    """,
                    (
                        update_role,
                        update_status,
                        update_status,
                        organization_id,
                        target_member["user_id"],
                    ),
                )
                member = cur.fetchone()

                if member is None:
                    raise RuntimeError("Failed to update member.")

            member_payload = row_to_member(member)
            was_active = target_member["status"] == "active"
            is_removed = update_status == "removed"

            if was_active and is_removed:
                revocation_payload = revoke_organization_member_communications(
                    conn,
                    organization_id=organization_id,
                    user_id=target_member["user_id"],
                    actor_user_id=current_user.user_id,
                    reason="membership_removed",
                )

            event_payload = {
                "type": (
                    "organization.member.removed"
                    if was_active and is_removed
                    else "organization.member.updated"
                ),
                "member": member_payload,
                "actor": user_public_payload(current_user),
            }

        if target_member["status"] == "invited" and update_status == "removed" and target_member["user_id"].startswith(INVITE_USER_ID_PREFIX):
            dispatch_account_realtime_event_by_email(email=target_member["user_id"][len(INVITE_USER_ID_PREFIX):], event={"type":"organization.invitation.cancelled", "organization_id":organization_id})

        revocation_delivered = (
            dispatch_organization_member_revocation(revocation_payload)
            if revocation_payload is not None
            else None
        )
        if event_payload is not None:
            dispatch_organization_realtime_event(
                organization_id=organization_id,
                event=event_payload,
                exclude_user_ids=(
                    {target_member["user_id"]}
                    if revocation_payload is not None
                    else set()
                ),
            )

        return {
            "success": True,
            "member": member_payload,
            "revocation": (
                {
                    "status": "delivered" if revocation_delivered else "queued",
                    "conversation_accesses_removed": revocation_payload[
                        "revoked_conversation_count"
                    ],
                    "call_accesses_removed": revocation_payload[
                        "revoked_call_count"
                    ],
                }
                if revocation_payload is not None
                else None
            ),
        }

    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail={
                "error": "member_update_failed",
                "message": "Could not update organization member.",
            },
        ) from exc


@router.post("/{organization_id}/transfer-ownership")
def transfer_organization_ownership(
    payload: TransferOwnershipRequest,
    organization_id: int = Path(..., ge=1),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """Transfer ReDOCX ownership while stopping the old payer's renewal first."""
    provider_cancellation = None
    billing_snapshot: dict[str, Any] | None = None
    new_owner_email = ""
    try:
        try:
            assert_billing_schema_ready()
        except BillingSchemaError as exc:
            raise HTTPException(
                status_code=503,
                detail={
                    "error": "billing_schema_not_ready",
                    "message": "Ownership transfer is temporarily unavailable until the billing schema is upgraded.",
                },
            ) from exc

        # Validate both owners and the paid-period snapshot before touching the provider.
        with get_db() as conn:
            actor_membership = require_owner(conn, organization_id, current_user)
            from backend.billing_collection import require_no_pending_collection
            require_no_pending_collection(organization_id)
            current_owner_user_id = ensure_organization_owner_membership(conn, organization_id)
            if current_user.user_id != current_owner_user_id or actor_membership["role"] != "owner":
                raise HTTPException(
                    status_code=403,
                    detail={
                        "error": "organization_owner_required",
                        "message": "Only the current subscribing plan owner can transfer ownership.",
                    },
                )
            if payload.new_owner_user_id == current_owner_user_id:
                raise HTTPException(
                    status_code=422,
                    detail={
                        "error": "invalid_ownership_transfer",
                        "message": "Choose a different active member as the new owner.",
                    },
                )
            target_member = get_member_for_update(conn, organization_id, payload.new_owner_user_id)
            if target_member["status"] != "active" or target_member["user_id"].startswith(INVITE_USER_ID_PREFIX):
                raise HTTPException(
                    status_code=409,
                    detail={
                        "error": "new_owner_must_be_active_member",
                        "message": "The new owner must be an active accepted member of the organization.",
                    },
                )
            if _get_open_billing_handoff(conn, organization_id) is not None:
                raise HTTPException(
                    status_code=409,
                    detail={
                        "error": "billing_handoff_pending",
                        "message": "Finish or expire the current ownership billing handoff before transferring ownership again.",
                    },
                )
            new_owner_email = _member_email_for_handoff(
                conn, organization_id, payload.new_owner_user_id
            )
            billing_snapshot = _organization_subscription_for_handoff(conn, organization_id)

        paid_handoff = False
        effective_at: datetime | None = None
        if billing_snapshot and billing_snapshot.get("plan") in {"business", "enterprise"}:
            effective_at = _future_period_end(billing_snapshot.get("current_period_end"))
            provider = str(billing_snapshot.get("provider") or "").strip().lower()
            provider_subscription_id = str(
                billing_snapshot.get("provider_subscription_id") or ""
            ).strip()
            has_provider_obligation = bool(provider_subscription_id) and str(
                billing_snapshot.get("status") or ""
            ).lower() in {"active", "past_due", "cancelled"}

            if has_provider_obligation and effective_at is None:
                raise HTTPException(
                    status_code=409,
                    detail={
                        "error": "billing_period_reconciliation_required",
                        "message": (
                            "Ownership cannot be transferred safely because the current paid period end is missing or elapsed. "
                            "Reconcile the provider subscription first."
                        ),
                    },
                )

            paid_handoff = bool(
                effective_at
                and provider in {"stripe", "paystack"}
                and provider_subscription_id
            )
            if paid_handoff and not billing_snapshot.get("cancel_at_period_end"):
                try:
                    provider_cancellation = cancel_provider_subscription(
                        provider, provider_subscription_id
                    )
                except BillingProviderError as exc:
                    raise HTTPException(
                        status_code=502,
                        detail={
                            "error": "ownership_transfer_renewal_stop_failed",
                            "message": (
                                "Ownership was not transferred because ReDOCX could not stop the current payer's renewal. "
                                "Please retry."
                            ),
                        },
                    ) from exc
                if provider_cancellation.current_period_end is not None:
                    candidate = _future_period_end(provider_cancellation.current_period_end)
                    if candidate is not None:
                        effective_at = candidate

        event_payload: dict[str, Any] | None = None
        handoff_payload: dict[str, Any] | None = None
        with get_db() as conn:
            # Re-check after the provider call so a concurrent membership mutation
            # cannot turn a successful provider cancellation into an unsafe transfer.
            from backend.billing_collection import lock_membership
            lock_membership(conn, organization_id)
            require_no_pending_collection(organization_id)
            actor_membership = require_owner(conn, organization_id, current_user)
            current_owner_user_id = ensure_organization_owner_membership(conn, organization_id)
            if current_user.user_id != current_owner_user_id or actor_membership["role"] != "owner":
                raise HTTPException(
                    status_code=409,
                    detail={
                        "error": "ownership_transfer_state_changed",
                        "message": "Organization ownership changed while the transfer was being prepared. Retry from the latest state.",
                    },
                )
            target_member = get_member_for_update(conn, organization_id, payload.new_owner_user_id)
            if target_member["status"] != "active":
                raise HTTPException(
                    status_code=409,
                    detail={
                        "error": "new_owner_must_be_active_member",
                        "message": "The new owner must still be an active organization member.",
                    },
                )
            if _get_open_billing_handoff(conn, organization_id, for_update=True) is not None:
                raise HTTPException(
                    status_code=409,
                    detail={
                        "error": "billing_handoff_pending",
                        "message": "A billing ownership handoff is already pending for this organization.",
                    },
                )

            with conn.cursor() as cur:
                if paid_handoff and billing_snapshot and effective_at is not None:
                    cur.execute(
                        """
                        UPDATE organization_subscriptions
                        SET status = 'cancelled',
                            current_period_end = COALESCE(%s, current_period_end),
                            cancel_at_period_end = TRUE,
                            pending_plan = NULL,
                            plan_change_effective_at = NULL,
                            updated_at = NOW()
                        WHERE organization_id = %s
                        """,
                        (effective_at, organization_id),
                    )
                    cur.execute(
                        """
                        INSERT INTO organization_billing_handoffs (
                            organization_id, previous_owner_user_id, new_owner_user_id,
                            new_owner_email, plan, max_accounts, provider,
                            old_provider_customer_id, old_provider_subscription_id,
                            effective_at, status, metadata
                        )
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                                'authorization_required', '{}'::jsonb)
                        RETURNING id, organization_id, previous_owner_user_id,
                                  new_owner_user_id, plan, max_accounts, provider,
                                  effective_at, status, new_provider_subscription_id,
                                  authorized_at, activated_at, last_error,
                                  created_at, updated_at
                        """,
                        (
                            organization_id,
                            current_owner_user_id,
                            payload.new_owner_user_id,
                            new_owner_email,
                            billing_snapshot["plan"],
                            billing_snapshot["max_accounts"],
                            billing_snapshot["provider"],
                            billing_snapshot.get("provider_customer_id"),
                            billing_snapshot["provider_subscription_id"],
                            effective_at,
                        ),
                    )
                    handoff_payload = _handoff_row_to_public(cur.fetchone())

                # Drop the old owner role first to satisfy the one-active-owner index.
                cur.execute(
                    """
                    UPDATE organization_members
                    SET role = 'member', updated_at = NOW()
                    WHERE organization_id = %s AND user_id = %s AND status = 'active'
                    """,
                    (organization_id, current_owner_user_id),
                )
                cur.execute(
                    """
                    UPDATE organization_members
                    SET role = 'owner', status = 'active',
                        joined_at = COALESCE(joined_at, NOW()), updated_at = NOW()
                    WHERE organization_id = %s AND user_id = %s AND status = 'active'
                    RETURNING id, organization_id, user_id, role, status,
                              invited_by_user_id, invited_at, joined_at,
                              created_at, updated_at, member_name, member_email, member_picture
                    """,
                    (organization_id, payload.new_owner_user_id),
                )
                new_owner_row = cur.fetchone()
                if new_owner_row is None:
                    raise RuntimeError("Failed to assign new owner.")
                cur.execute(
                    """
                    UPDATE organizations
                    SET owner_user_id = %s, updated_at = NOW()
                    WHERE id = %s
                    RETURNING id, name, owner_user_id, created_at, updated_at
                    """,
                    (payload.new_owner_user_id, organization_id),
                )
                organization_row = cur.fetchone()
                if organization_row is None:
                    raise RuntimeError("Failed to update organization owner.")

            insert_ownership_transfer_audit(
                conn,
                organization_id=organization_id,
                previous_owner_user_id=current_owner_user_id,
                new_owner_user_id=payload.new_owner_user_id,
                transferred_by_user_id=current_user.user_id,
                reason=payload.reason,
            )
            new_owner = row_to_member(new_owner_row)
            event_payload = {
                "type": "organization.ownership.transferred",
                "organization": {
                    "id": organization_row[0],
                    "name": organization_row[1],
                    "owner_user_id": organization_row[2],
                },
                "previous_owner_user_id": current_owner_user_id,
                "new_owner_user_id": payload.new_owner_user_id,
                "new_owner": new_owner,
                "billing_handoff": handoff_payload,
                "actor": user_public_payload(current_user),
            }

        if event_payload is not None:
            dispatch_organization_realtime_event(
                organization_id=organization_id, event=event_payload
            )
        return {
            "success": True,
            "transfer": event_payload,
            "billing_handoff": handoff_payload,
            "message": (
                "Ownership transferred. The old payer will not renew. The new owner must authorize the next renewal before the current paid period ends."
                if handoff_payload
                else "Ownership transferred."
            ),
        }

    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail={
                "error": "ownership_transfer_failed",
                "message": "Could not transfer organization ownership.",
            },
        ) from exc


@router.post("/{organization_id}/billing-handoff/authorize")
def authorize_organization_billing_handoff(
    organization_id: int = Path(..., ge=1),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """Start a zero-current-period-charge payer authorization for the new owner."""
    try:
        try:
            assert_billing_schema_ready()
        except BillingSchemaError as exc:
            raise HTTPException(
                status_code=503,
                detail={
                    "error": "billing_schema_not_ready",
                    "message": "Billing ownership handoff is temporarily unavailable.",
                },
            ) from exc

        with get_db() as conn:
            require_owner(conn, organization_id, current_user)
            row = _get_open_billing_handoff(conn, organization_id)
            handoff = _handoff_row_to_internal(row)
        if handoff is None:
            raise HTTPException(
                status_code=404,
                detail={
                    "error": "billing_handoff_not_found",
                    "message": "There is no pending billing ownership handoff for this organization.",
                },
            )
        if handoff["new_owner_user_id"] != current_user.user_id:
            raise HTTPException(
                status_code=403,
                detail={
                    "error": "billing_handoff_new_owner_required",
                    "message": "Only the new organization owner can authorize the next renewal.",
                },
            )
        effective_at = _future_period_end(handoff["effective_at"])
        if effective_at is None:
            with get_db() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        UPDATE organization_billing_handoffs
                        SET status = 'expired', updated_at = NOW()
                        WHERE id = %s AND status <> 'activated'
                        """,
                        (handoff["id"],),
                    )
            raise HTTPException(
                status_code=409,
                detail={
                    "error": "billing_handoff_expired",
                    "message": "The prior paid period has ended. Subscribe normally to start a new organization subscription.",
                },
            )
        if handoff["status"] == "scheduled" and handoff["new_provider_subscription_id"]:
            return {
                "success": True,
                "billing_handoff": _handoff_row_to_public(row),
                "authorization_url": None,
                "scheduled": True,
                "message": "The new owner's next renewal is already authorized and scheduled.",
            }

        result = initialize_provider_handoff_authorization(
            handoff["provider"],
            email=handoff["new_owner_email"],
            target_plan=handoff["plan"],
            seat_count=handoff["max_accounts"],
            organization_id=organization_id,
            new_owner_user_id=current_user.user_id,
            start_at=effective_at,
            return_url=_team_handoff_return_url(),
            idempotency_key=f"handoff:{handoff['id']}:authorize:{uuid4().hex}",
        )
        next_status = "scheduled" if result.status == "scheduled" else "authorization_pending"
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE organization_billing_handoffs
                    SET status = %s,
                        authorization_reference = COALESCE(%s, authorization_reference),
                        new_provider_customer_id = COALESCE(%s, new_provider_customer_id),
                        new_provider_subscription_id = COALESCE(%s, new_provider_subscription_id),
                        authorized_at = CASE WHEN %s = 'scheduled' THEN NOW() ELSE authorized_at END,
                        last_error = NULL,
                        updated_at = NOW()
                    WHERE id = %s
                    RETURNING id, organization_id, previous_owner_user_id,
                              new_owner_user_id, plan, max_accounts, provider,
                              effective_at, status, new_provider_subscription_id,
                              authorized_at, activated_at, last_error,
                              created_at, updated_at
                    """,
                    (
                        next_status,
                        result.provider_reference,
                        result.provider_customer_id,
                        result.provider_subscription_id,
                        next_status,
                        handoff["id"],
                    ),
                )
                updated = cur.fetchone()
        return {
            "success": True,
            "billing_handoff": _handoff_row_to_public(updated),
            "authorization_url": result.authorization_url,
            "scheduled": next_status == "scheduled",
            "authorization_method": (
                "paystack_direct_debit_or_saved_authorization"
                if handoff["provider"] == "paystack"
                else "stripe_setup"
            ),
            "message": (
                "Next-period renewal is authorized and scheduled. No charge was made for the current paid period."
                if next_status == "scheduled"
                else "Complete the provider authorization. No charge will be made for the current paid period."
            ),
        }
    except HTTPException:
        raise
    except BillingProviderError as exc:
        raise HTTPException(
            status_code=502,
            detail={
                "error": "billing_handoff_authorization_failed",
                "message": str(exc),
            },
        ) from exc


@router.post("/{organization_id}/billing-handoff/confirm")
def confirm_organization_billing_handoff(
    organization_id: int = Path(..., ge=1),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """Verify provider authorization and schedule the new payer at period expiry."""
    try:
        with get_db() as conn:
            require_owner(conn, organization_id, current_user)
            row = _get_open_billing_handoff(conn, organization_id)
            handoff = _handoff_row_to_internal(row)
        if handoff is None:
            raise HTTPException(
                status_code=404,
                detail={
                    "error": "billing_handoff_not_found",
                    "message": "There is no pending billing ownership handoff.",
                },
            )
        if handoff["new_owner_user_id"] != current_user.user_id:
            raise HTTPException(
                status_code=403,
                detail={
                    "error": "billing_handoff_new_owner_required",
                    "message": "Only the new organization owner can confirm payer authorization.",
                },
            )
        if handoff["status"] == "scheduled" and handoff["new_provider_subscription_id"]:
            return {
                "success": True,
                "billing_handoff": _handoff_row_to_public(row),
                "message": "Next-period renewal is already scheduled under the new owner.",
            }
        reference = str(handoff.get("authorization_reference") or "").strip()
        if not reference:
            raise HTTPException(
                status_code=409,
                detail={
                    "error": "billing_handoff_authorization_required",
                    "message": "Start the new-owner billing authorization first.",
                },
            )
        effective_at = _future_period_end(handoff["effective_at"])
        if effective_at is None:
            with get_db() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        "UPDATE organization_billing_handoffs SET status='expired', updated_at=NOW() WHERE id=%s",
                        (handoff["id"],),
                    )
            raise HTTPException(
                status_code=409,
                detail={
                    "error": "billing_handoff_expired",
                    "message": "The prior paid period has ended. Subscribe normally to continue.",
                },
            )
        try:
            future = finalize_provider_handoff_authorization(
                handoff["provider"],
                provider_reference=reference,
                email=handoff["new_owner_email"],
                target_plan=handoff["plan"],
                seat_count=handoff["max_accounts"],
                organization_id=organization_id,
                new_owner_user_id=current_user.user_id,
                start_at=effective_at,
                idempotency_key=f"handoff:{handoff['id']}:finalize",
            )
        except BillingProviderError as exc:
            message = str(exc)
            if "not complete" in message.lower() or "not active yet" in message.lower() or "not succeeded yet" in message.lower():
                raise HTTPException(
                    status_code=409,
                    detail={
                        "error": "billing_handoff_authorization_pending",
                        "message": "The provider has not finished the new-owner authorization yet. Retry confirmation shortly.",
                    },
                ) from exc
            raise

        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE organization_billing_handoffs
                    SET status = 'scheduled',
                        new_provider_customer_id = %s,
                        new_provider_subscription_id = %s,
                        authorized_at = COALESCE(authorized_at, NOW()),
                        last_error = NULL,
                        updated_at = NOW()
                    WHERE id = %s
                    RETURNING id, organization_id, previous_owner_user_id,
                              new_owner_user_id, plan, max_accounts, provider,
                              effective_at, status, new_provider_subscription_id,
                              authorized_at, activated_at, last_error,
                              created_at, updated_at
                    """,
                    (
                        future.provider_customer_id,
                        future.provider_subscription_id,
                        handoff["id"],
                    ),
                )
                updated = cur.fetchone()
        return {
            "success": True,
            "billing_handoff": _handoff_row_to_public(updated),
            "message": "Next-period renewal is scheduled under the new owner. No current-period charge was made.",
        }
    except HTTPException:
        raise
    except BillingProviderError as exc:
        raise HTTPException(
            status_code=502,
            detail={
                "error": "billing_handoff_confirmation_failed",
                "message": str(exc),
            },
        ) from exc


@router.post("/{organization_id}/leave")
def leave_organization(
    organization_id: int = Path(..., ge=1),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    try:
        event_payload: dict[str, Any] | None = None
        lifecycle_payload: dict[str, Any] | None = None
        revocation_payload: dict[str, Any] | None = None

        with get_db() as conn:
            membership = require_active_member(conn, organization_id, current_user)
            owner_user_id = ensure_organization_owner_membership(conn, organization_id)
            is_owner = current_user.user_id == owner_user_id or membership["role"] == "owner"

            if is_owner:
                assert_owner_can_exit_as_sole_member(conn, organization_id)
                subscription = get_active_organization_subscription(conn, organization_id)
                if subscription is None:
                    raise HTTPException(
                        status_code=409,
                        detail={
                            "error": "active_subscription_required",
                            "message": "A current paid Business or Enterprise period is required for owner exit.",
                        },
                    )
                external_cancellation = (
                    cancel_organization_subscription_for_account_deletion(
                        subscription
                    )
                )
                restore_deadline, used_fallback_deadline = resolve_restore_deadline(
                    external_cancellation.get("current_period_end")
                )

            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE organization_members
                    SET status = 'removed',
                        updated_at = NOW()
                    WHERE organization_id = %s
                      AND user_id = %s
                      AND status = 'active'
                    RETURNING id, organization_id, user_id, role, status,
                              invited_by_user_id, invited_at, joined_at,
                              created_at, updated_at,
                              member_name, member_email, member_picture
                    """,
                    (organization_id, current_user.user_id),
                )
                member = cur.fetchone()

                if member is None:
                    raise RuntimeError("Failed to leave organization.")

                if is_owner:
                    cur.execute(
                        """
                        UPDATE organization_subscriptions
                        SET status = 'cancelled',
                            current_period_end = COALESCE(%s, current_period_end),
                            updated_at = NOW()
                        WHERE organization_id = %s
                          AND status = 'active'
                        """,
                        (
                            external_cancellation.get("current_period_end"),
                            organization_id,
                        ),
                    )

            member_payload = row_to_member(member)
            revocation_payload = revoke_organization_member_communications(
                conn,
                organization_id=organization_id,
                user_id=current_user.user_id,
                actor_user_id=current_user.user_id,
                reason="membership_left",
            )
            event_payload = {
                "type": "organization.member.left",
                "member": member_payload,
                "actor": user_public_payload(current_user),
                "owner_exit": is_owner,
            }

            if is_owner:
                lifecycle = create_pending_account_deletion(
                    conn,
                    user_id=current_user.user_id,
                    reason="sole_owner_subscription_cancelled_for_account_deletion",
                    restore_deadline=restore_deadline,
                    metadata={
                        "organization_owner_exit": True,
                        "organizations": [
                            {
                                "organization_id": organization_id,
                                "organization_name": None,
                                "plan": subscription.get("plan"),
                                "provider": external_cancellation.get("provider"),
                                "provider_subscription_id": external_cancellation.get(
                                    "provider_subscription_id"
                                ),
                                "current_period_end": external_cancellation.get(
                                    "current_period_end"
                                ).isoformat()
                                if hasattr(
                                    external_cancellation.get(
                                        "current_period_end"
                                    ),
                                    "isoformat",
                                )
                                else None,
                            }
                        ],
                        "used_fallback_restore_deadline": used_fallback_deadline,
                        "external_cancellation_requested": external_cancellation.get(
                            "status"
                        )
                        != "not_required",
                        "external_cancellations": [
                            {
                                "provider": external_cancellation.get("provider"),
                                "provider_subscription_id": external_cancellation.get(
                                    "provider_subscription_id"
                                ),
                                "status": external_cancellation.get("status"),
                                "current_period_end": external_cancellation.get(
                                    "current_period_end"
                                ).isoformat()
                                if hasattr(
                                    external_cancellation.get(
                                        "current_period_end"
                                    ),
                                    "isoformat",
                                )
                                else None,
                            }
                        ],
                    },
                )
                lifecycle_payload = {
                    "status": lifecycle.get("status"),
                    "restore_deadline": lifecycle.get("restore_deadline"),
                    "purge_after": lifecycle.get("purge_after"),
                }

        revocation_delivered = (
            dispatch_organization_member_revocation(revocation_payload)
            if revocation_payload is not None
            else False
        )

        if event_payload is not None:
            dispatch_organization_realtime_event(
                organization_id=organization_id,
                event=event_payload,
                exclude_user_ids={current_user.user_id},
            )

        return {
            "success": True,
            "member": member_payload,
            "owner_exit": bool(lifecycle_payload),
            "account_lifecycle": lifecycle_payload,
            "revocation": {
                "status": "delivered" if revocation_delivered else "queued",
                "conversation_accesses_removed": revocation_payload[
                    "revoked_conversation_count"
                ],
                "call_accesses_removed": revocation_payload[
                    "revoked_call_count"
                ],
            },
        }

    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail={
                "error": "organization_leave_failed",
                "message": "Could not leave organization.",
            },
        ) from exc


@router.delete("/{organization_id}/members/{member_user_id}")
def remove_member(
    organization_id: int = Path(..., ge=1),
    member_user_id: str = Path(..., min_length=1),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    try:
        revocation_payload: dict[str, Any] | None = None

        with get_db() as conn:
            lock_invitation_organization(conn, organization_id)
            actor_membership = require_admin_or_owner(conn, organization_id, current_user)
            target_member = get_member_for_update(conn, organization_id, member_user_id)
            owner_user_id = ensure_organization_owner_membership(conn, organization_id)

            assert_can_remove_or_cancel_member(
                actor_membership=actor_membership,
                target_member=target_member,
                organization_owner_user_id=owner_user_id,
            )

            if (
                target_member["role"] == "owner"
                and active_owner_count(conn, organization_id) <= 1
            ):
                raise HTTPException(
                    status_code=409,
                    detail={
                        "error": "last_owner_required",
                        "message": "An organization must keep at least one active owner.",
                    },
                )

            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE organization_members
                    SET status = 'removed',
                        updated_at = NOW()
                    WHERE organization_id = %s
                      AND user_id = %s
                    RETURNING id, organization_id, user_id, role, status,
                              invited_by_user_id, invited_at, joined_at,
                              created_at, updated_at,
                              member_name, member_email, member_picture
                    """,
                    (organization_id, target_member["user_id"]),
                )
                member = cur.fetchone()

                if member is None:
                    raise RuntimeError("Failed to remove member.")

            member_payload = row_to_member(member)
            if target_member["status"] == "active":
                revocation_payload = revoke_organization_member_communications(
                    conn,
                    organization_id=organization_id,
                    user_id=target_member["user_id"],
                    actor_user_id=current_user.user_id,
                    reason="membership_removed",
                )

        if target_member["status"] == "invited" and target_member["user_id"].startswith(INVITE_USER_ID_PREFIX):
            dispatch_account_realtime_event_by_email(email=target_member["user_id"][len(INVITE_USER_ID_PREFIX):], event={"type":"organization.invitation.cancelled", "organization_id":organization_id})

        revocation_delivered = (
            dispatch_organization_member_revocation(revocation_payload)
            if revocation_payload is not None
            else None
        )

        dispatch_organization_realtime_event(
            organization_id=organization_id,
            event={
                "type": "organization.member.removed",
                "member": member_payload,
                "actor": user_public_payload(current_user),
                "invitation_cancelled": target_member["status"] == "invited",
            },
            exclude_user_ids={target_member["user_id"]},
        )

        return {
            "success": True,
            "member": member_payload,
            "revocation": (
                {
                    "status": "delivered" if revocation_delivered else "queued",
                    "conversation_accesses_removed": revocation_payload[
                        "revoked_conversation_count"
                    ],
                    "call_accesses_removed": revocation_payload[
                        "revoked_call_count"
                    ],
                }
                if revocation_payload is not None
                else None
            ),
        }

    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail={
                "error": "member_remove_failed",
                "message": "Could not remove organization member.",
            },
        ) from exc


@router.put("/{organization_id}/subscription")
@router.patch("/{organization_id}/subscription")
def upsert_organization_subscription(
    payload: UpdateOrganizationSubscriptionRequest,
    organization_id: int = Path(..., ge=1),
    current_user: AuthenticatedUser = Depends(
        require_scopes("write:organization_subscriptions")
    ),
):
    """
    Create or update an organization subscription.

    This is a platform-admin endpoint, not an organization-owner endpoint.
    The caller must have the Auth0 API permission/scope:
    write:organization_subscriptions
    """

    try:
        resolved_max_accounts = payload.resolved_max_accounts()

        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT id
                    FROM organizations
                    WHERE id = %s
                    """,
                    (organization_id,),
                )
                if cur.fetchone() is None:
                    raise HTTPException(
                        status_code=404,
                        detail={
                            "error": "organization_not_found",
                            "message": "Organization was not found.",
                        },
                    )

                ensure_organization_owner_membership(conn, organization_id)

                cur.execute(
                    """
                    SELECT plan, status, current_period_end, provider_subscription_id
                    FROM organization_subscriptions
                    WHERE organization_id = %s
                    FOR UPDATE
                    """,
                    (organization_id,),
                )
                existing_subscription = cur.fetchone()
                if existing_subscription is not None:
                    existing_plan = str(existing_subscription[0] or "").strip().lower()
                    existing_status = str(existing_subscription[1] or "").strip().lower()
                    existing_period_end = existing_subscription[2]
                    existing_provider_subscription_id = str(
                        existing_subscription[3] or ""
                    ).strip()
                    period_is_current = (
                        isinstance(existing_period_end, datetime)
                        and (
                            existing_period_end
                            if existing_period_end.tzinfo
                            else existing_period_end.replace(tzinfo=timezone.utc)
                        )
                        > datetime.now(timezone.utc)
                    )
                    ambiguous_live_period = bool(
                        existing_provider_subscription_id
                        and existing_status in {"active", "past_due", "cancelled"}
                        and existing_period_end is None
                    )
                    if (
                        payload.plan != existing_plan
                        and existing_plan in {"business", "enterprise"}
                        and existing_provider_subscription_id
                        and existing_status in {"active", "past_due", "cancelled"}
                        and (period_is_current or ambiguous_live_period)
                    ):
                        raise HTTPException(
                            status_code=409,
                            detail={
                                "error": "subscription_period_locked",
                                "message": (
                                    "The organization plan is locked until the current paid period ends. "
                                    "Use cancellation only to stop the next renewal."
                                ),
                                "current_plan": existing_plan,
                                "current_period_end": (
                                    existing_period_end.isoformat()
                                    if isinstance(existing_period_end, datetime)
                                    else None
                                ),
                            },
                        )

                assert_subscription_can_cover_active_members(
                    conn,
                    organization_id,
                    max_accounts=resolved_max_accounts,
                )

                cur.execute(
                    """
                    INSERT INTO organization_subscriptions (
                        organization_id,
                        plan,
                        max_accounts,
                        status,
                        provider,
                        provider_customer_id,
                        provider_subscription_id,
                        current_period_start,
                        current_period_end
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (organization_id) DO UPDATE SET
                        plan = EXCLUDED.plan,
                        max_accounts = EXCLUDED.max_accounts,
                        status = EXCLUDED.status,
                        provider = EXCLUDED.provider,
                        provider_customer_id = EXCLUDED.provider_customer_id,
                        provider_subscription_id = EXCLUDED.provider_subscription_id,
                        current_period_start = EXCLUDED.current_period_start,
                        current_period_end = EXCLUDED.current_period_end,
                        updated_at = NOW()
                    RETURNING
                        id,
                        organization_id,
                        plan,
                        max_accounts,
                        status,
                        provider,
                        provider_customer_id,
                        provider_subscription_id,
                        current_period_start,
                        current_period_end,
                        (
                            SELECT COUNT(*)
                            FROM organization_members om
                            WHERE om.organization_id = organization_subscriptions.organization_id
                              AND om.status = 'active'
                        ) AS active_members,
                        created_at,
                        updated_at
                    """,
                    (
                        organization_id,
                        payload.plan,
                        resolved_max_accounts,
                        payload.status,
                        payload.provider,
                        payload.provider_customer_id,
                        payload.provider_subscription_id,
                        payload.current_period_start,
                        payload.current_period_end,
                    ),
                )
                subscription = cur.fetchone()

                if subscription is None:
                    raise RuntimeError("Failed to upsert organization subscription.")

        return {
            "success": True,
            "subscription": row_to_subscription(subscription),
        }

    except HTTPException:
        raise
    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail={
                "error": "invalid_subscription",
                "message": str(exc),
            },
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail={
                "error": "subscription_update_failed",
                "message": "Could not update organization subscription.",
            },
        ) from exc


@router.get("/{organization_id}/subscription")
def get_organization_subscription(
    organization_id: int = Path(..., ge=1),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    try:
        with get_db() as conn:
            require_active_member(conn, organization_id, current_user)

            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT
                        os.id,
                        os.organization_id,
                        os.plan,
                        os.max_accounts,
                        os.status,
                        os.provider,
                        os.provider_customer_id,
                        os.provider_subscription_id,
                        os.current_period_start,
                        os.current_period_end,
                        (
                            SELECT COUNT(*)
                            FROM organization_members om
                            WHERE om.organization_id = os.organization_id
                              AND om.status = 'active'
                        ) AS active_members,
                        os.created_at,
                        os.updated_at
                    FROM organization_subscriptions os
                    WHERE os.organization_id = %s
                    """,
                    (organization_id,),
                )
                subscription = cur.fetchone()

            handoff_row = _get_open_billing_handoff(conn, organization_id)

        return {
            "success": True,
            "subscription": row_to_subscription(subscription),
            "billing_handoff": _handoff_row_to_public(handoff_row),
        }

    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail={
                "error": "subscription_load_failed",
                "message": "Could not load organization subscription.",
            },
        ) from exc

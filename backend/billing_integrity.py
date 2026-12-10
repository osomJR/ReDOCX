"""Paystack initial payment evidence and billable-identity guard.

No new charges are initiated here. Use the existing finite maintenance command.
Never infer absence of a subscription from a timeout or a missing transaction.
"""
from __future__ import annotations

import hashlib
import logging
import os
from datetime import datetime, timedelta, timezone
from urllib.parse import quote

import requests
from fastapi import HTTPException

from backend.account_lifecycle import account_operation, get_account_lifecycle
from backend.billing_provider import (
    BillingProviderError, PaystackBillingProvider, paystack_payment_outcome,
    parse_timestamp, metadata_from, paystack_plan_code, expected_checkout_amount_kobo,
)
from backend.database import get_db

log = logging.getLogger(__name__)


def _fingerprint(value):
    return hashlib.sha256(str(value).encode()).hexdigest()[:12]


def env_flag(name, default=False):
    return os.getenv(name, 'true' if default else 'false').strip().lower() in {'true','1','yes'}


def auth0_identity(user_id):
    """Return canonical creation time, or None only on a definitive 404."""
    from backend.routes.account import get_auth0_management_credentials, get_auth0_management_token
    try:
        domain, _, _ = get_auth0_management_credentials()
        response = requests.get(f'https://{domain}/api/v2/users/{quote(user_id, safe="")}',
            headers={'Authorization': f'Bearer {get_auth0_management_token()}'},
            timeout=float(os.getenv('AUTH0_TIMEOUT_SECONDS','5')))
        if response.status_code == 404:
            return None
        response.raise_for_status()
        data = response.json()
        if data.get('user_id') != user_id:
            raise ValueError('unexpected subject')
        created = parse_timestamp(data.get('created_at'))
        if created is None:
            raise ValueError('missing creation timestamp')
        return created
    except (requests.RequestException, ValueError, TypeError, AttributeError, HTTPException) as exc:
        raise BillingProviderError('Canonical billing identity could not be verified.') from exc


def current_identity(user_id):
    """Fail closed for confirmed missing/recreated identities, not network errors.

    A block persists until an operator reconciles the old financial generation.
    A successful Auth0 lookup does not silently undo a deletion block.
    """
    if not user_id or user_id.startswith('deleted:'):
        return False
    with get_db() as conn, conn.cursor() as cur:
        cur.execute('SELECT auth0_created_at,blocked_at FROM billing_identity_guard WHERE user_id=%s', (user_id,))
        previous = cur.fetchone()
    if previous and previous[1]:
        return False
    created = auth0_identity(user_id)
    reason = None
    if created is None:
        reason = 'identity_missing'
    elif previous and previous[0] and previous[0] != created:
        reason = 'identity_generation_changed'
    else:
        # Migration bootstrap: unresolved checkouts predating this Auth0 account
        # cannot automatically be inherited by a recreated social identity.
        with get_db() as conn, conn.cursor() as cur:
            cur.execute('''SELECT 1 FROM billing_checkout_sessions c
                WHERE c.user_id=%s AND c.provider='paystack' AND c.operation='checkout'
                AND c.created_at < %s::timestamptz - INTERVAL '2 minutes'
                AND ( (c.paystack_settled_at IS NULL AND c.status IN ('created','started','failed')
                        AND (c.paystack_submitted_at IS NOT NULL OR c.checkout_url IS NOT NULL))
                    OR (c.provider_subscription_id IS NOT NULL AND EXISTS (
                        SELECT 1 FROM user_subscriptions u WHERE u.user_id=c.user_id
                        AND u.provider='paystack' AND u.provider_subscription_id=c.provider_subscription_id
                        AND NOT u.cancel_at_period_end
                        UNION ALL
                        SELECT 1 FROM organization_subscriptions s JOIN organizations o ON o.id=s.organization_id
                        WHERE o.owner_user_id=c.user_id AND s.provider='paystack'
                        AND s.provider_subscription_id=c.provider_subscription_id AND NOT s.cancel_at_period_end)))
                LIMIT 1''', (user_id, created))
            if cur.fetchone():
                reason = 'historical_billing_generation'
    with get_db() as conn, conn.cursor() as cur:
        cur.execute('''INSERT INTO billing_identity_guard(user_id,auth0_created_at,blocked_at,reason)
            VALUES (%s,%s,CASE WHEN %s::text IS NOT NULL THEN NOW() ELSE NULL END,%s)
            ON CONFLICT(user_id) DO UPDATE SET
              auth0_created_at=COALESCE(billing_identity_guard.auth0_created_at,EXCLUDED.auth0_created_at),
              blocked_at=COALESCE(billing_identity_guard.blocked_at,EXCLUDED.blocked_at),
              reason=COALESCE(billing_identity_guard.reason,EXCLUDED.reason),checked_at=NOW()
            RETURNING blocked_at''', (user_id,created,reason,reason))
        return cur.fetchone()[0] is None


def require_billing_identity(user_id):
    try:
        allowed = current_identity(user_id)
    except BillingProviderError as exc:
        raise HTTPException(503, detail={'error':'billing_identity_unavailable','message':'Your billing identity could not be verified. No new payment was initiated.'}) from exc
    if not allowed:
        raise HTTPException(409, detail={'error':'billing_identity_review','message':'Historical billing records require review before another payment. Contact support; do not pay again.'})


def record_initial_receipt(payment, checkout_id):
    """Persist verified initial financial evidence in an independent transaction.

    This is NOT entitlement fulfilment. Store no raw card/authorization data.
    All writers must call this before acquiring the checkout row FOR UPDATE.
    """
    if paystack_payment_outcome(payment.status) != 'success':
        return
    data = payment.raw.get('data') or {}
    txid = str(data.get('id') or '')
    paid_at = payment.current_period_start
    if not txid.isdecimal() or not paid_at or paid_at > datetime.now(timezone.utc)+timedelta(minutes=1):
        raise BillingProviderError('Verified payment is missing a valid transaction ID or paid time.')
    with get_db() as conn, conn.cursor() as cur:
        cur.execute('''SELECT user_id,email,provider_reference,target_plan,paystack_amount_kobo,
            paystack_plan_code,metadata,verified_transaction_id,verified_paid_at,verified_customer_id
            FROM billing_checkout_sessions WHERE id=%s AND provider='paystack' AND operation='checkout' FOR UPDATE''', (checkout_id,))
        row=cur.fetchone()
        if not row:
            raise BillingProviderError('Saved checkout not found.')
        user,email,reference,plan,amount,plan_code,meta,old_id,old_paid,old_customer=row
        seats=1 if plan=='personal' else (meta or {}).get('seat_count',1)
        expected=amount if amount is not None else expected_checkout_amount_kobo(plan,seats)
        tm=metadata_from(data.get('metadata'))
        subject=tm.get('user_id') or tm.get('auth0_user_id')
        transaction_plan=paystack_plan_code(data)
        if (payment.provider_reference!=reference or (subject and subject!=user)
            or (email and (payment.email or '').strip().lower()!=email.strip().lower())
            or type(payment.amount) is not int or payment.amount!=expected
            or (payment.currency or '').upper()!='NGN' or not payment.provider_customer_id
            or (transaction_plan and plan_code and transaction_plan!=plan_code)
            or (old_id and old_id!=txid) or (old_paid and old_paid!=paid_at)
            or (old_customer and old_customer!=payment.provider_customer_id)):
            raise BillingProviderError('Verified payment conflicts with the saved purchase contract.')
        cur.execute('''UPDATE billing_checkout_sessions SET verified_transaction_id=%s,verified_paid_at=%s,
            verified_customer_id=%s,recovery_next_at=COALESCE(recovery_next_at,NOW()),
            raw_response=jsonb_set(COALESCE(raw_response,'{}'::jsonb),'{paystack_recovery}',
                jsonb_build_object('status','success','verified',true,'declined',false,'checked_at',NOW())),
            updated_at=NOW() WHERE id=%s''',(txid,paid_at,payment.provider_customer_id,checkout_id))


def claim_initial_subscription(conn, checkout_id, subscription_id, user_id, organization_id):
    """Serialize globally, reject cross-account and cross-checkout reuse."""
    if not subscription_id or not subscription_id.startswith('SUB_'):
        raise BillingProviderError('A real Paystack subscription code is required.')
    with conn.cursor() as cur:
        cur.execute('SELECT pg_advisory_xact_lock(hashtext(%s))', ('redocx:paystack-sub:'+subscription_id,))
        cur.execute('''SELECT user_id,NULL::bigint FROM user_subscriptions WHERE provider='paystack' AND provider_subscription_id=%s
            UNION ALL SELECT o.owner_user_id,s.organization_id FROM organization_subscriptions s JOIN organizations o ON o.id=s.organization_id
            WHERE s.provider='paystack' AND s.provider_subscription_id=%s''',(subscription_id,subscription_id))
        if any(owner!=user_id or org!=organization_id for owner,org in cur.fetchall()):
            raise BillingProviderError('Subscription is already bound to another account or organization.')
        cur.execute('SELECT checkout_id FROM billing_initial_subscription_claims WHERE subscription_digest=%s',(hashlib.sha256(subscription_id.encode()).hexdigest(),))
        existing=cur.fetchone()
        if existing and existing[0]!=checkout_id:
            raise BillingProviderError('Subscription is already claimed by a different purchase.')
        cur.execute('''INSERT INTO billing_initial_subscription_claims(subscription_digest,checkout_id) VALUES (%s,%s)
            ON CONFLICT(subscription_digest) DO NOTHING''',(hashlib.sha256(subscription_id.encode()).hexdigest(),checkout_id))


def _defer(checkout_id, reason):
    with get_db() as conn, conn.cursor() as cur:
        cur.execute('''UPDATE billing_checkout_sessions SET recovery_attempts=recovery_attempts+1,
            recovery_next_at=NOW()+make_interval(mins=>LEAST(60,5*(recovery_attempts+1))),
            recovery_error=%s WHERE id=%s AND paystack_settled_at IS NULL''',(reason,checkout_id))
    log.warning('Initial checkout requires retry/review checkout_id=%s reason=%s',checkout_id,reason)


def stop_unfulfilled_native_schedule(payment, checkout_id, user_id):
    """Stop only a uniquely attributable, verified schedule; never charge/refund here."""
    paystack = PaystackBillingProvider()
    with get_db() as conn, conn.cursor() as cur:
        cur.execute("SELECT organization_id,paystack_plan_code FROM billing_checkout_sessions WHERE id=%s AND user_id=%s", (checkout_id,user_id))
        row = cur.fetchone()
        if not row:
            raise BillingProviderError("Saved checkout missing during cancellation.")
        org, plan_code = row
        state = paystack.checkout_subscription(payment,plan_code)
        claim_initial_subscription(conn,checkout_id,state.provider_subscription_id,user_id,org)
        if not state.cancel_at_period_end:
            paystack.cancel_subscription(state.provider_subscription_id)
            if not paystack.retrieve_subscription(state.provider_subscription_id).cancel_at_period_end:
                raise BillingProviderError("Cancellation not yet confirmed.")


def recover_initial_checkouts():
    """Bounded scheduled verification; never starts a replacement charge."""
    from backend.billing import _paystack_checkout_for_user, _refresh_paystack_checkout
    from backend.routes.billing_webhooks import settle_paystack_checkout
    limit=max(1,min(100,int(os.getenv('BILLING_INITIAL_RECOVERY_BATCH_SIZE','20'))))
    result={'checked':0,'settled':0,'closed':0,'review':0,'failed':0}
    with get_db() as conn, conn.cursor() as cur:
        cur.execute('''SELECT id,user_id,provider_reference FROM billing_checkout_sessions
            WHERE provider='paystack' AND operation='checkout' AND paystack_settled_at IS NULL
              AND status IN ('started','created','failed','expired') AND provider_reference IS NOT NULL
              AND paystack_submitted_at IS NOT NULL AND user_id NOT LIKE 'deleted:%%'
              AND (status<>'expired' OR verified_paid_at IS NOT NULL)
              AND COALESCE(recovery_next_at,created_at)<=NOW()
            ORDER BY COALESCE(recovery_next_at,created_at),id LIMIT %s''',(limit,))
        rows=cur.fetchall()
    for checkout_id,user_id,reference in rows:
        result['checked']+=1
        try:
            with account_operation(user_id):
                checkout=_paystack_checkout_for_user(user_id=user_id,reference=reference)
                if checkout['paystack_settled_at'] or checkout['status']=='cancelled':
                    continue
                payment=_refresh_paystack_checkout(checkout)
                if payment and paystack_payment_outcome(payment.status)=='success':
                    record_initial_receipt(payment,checkout_id)
                    if not current_identity(user_id):
                        stop_unfulfilled_native_schedule(payment, checkout_id, user_id)
                        _defer(checkout_id,'identity_review'); result['review']+=1; continue
                    with get_db() as conn:
                        lifecycle=get_account_lifecycle(conn,user_id)
                    if lifecycle and lifecycle['status']!='active':
                        stop_unfulfilled_native_schedule(payment, checkout_id, user_id)
                        _defer(checkout_id,'account_lifecycle_review'); result['review']+=1; continue
                    with get_db() as conn:
                        settled=settle_paystack_checkout(conn,payment,checkout_id)
                    if settled.get('confirmed'):
                        result['settled']+=1
                    elif settled.get('reason')=='payment_refunded':
                        result['closed']+=1
                    else:
                        _defer(checkout_id,'settlement_review'); result['review']+=1
                elif checkout['status']=='expired':
                    result['closed']+=1
                else:
                    _defer(checkout_id,'provider_outcome_pending'); result['review']+=1
        except Exception as exc:
            _defer(checkout_id,type(exc).__name__); result['failed']+=1
    return result


def audit_billable_identities():
    """Detect missing identities and stop exactly attributable native schedules.

    Never cancel all subscriptions of a Paystack customer. Organization ownership
    is not transferred automatically. Ambiguous legacy bindings stay under review.
    """
    result={'checked':0,'blocked':0,'stopped':0,'review':0,'failed':0}
    limit=max(1,min(200,int(os.getenv('BILLING_IDENTITY_BATCH_SIZE','30'))))
    with get_db() as conn,conn.cursor() as cur:
        cur.execute('''WITH payers AS (
            SELECT user_id FROM user_subscriptions WHERE provider='paystack' AND provider_subscription_id IS NOT NULL
            UNION SELECT o.owner_user_id FROM organization_subscriptions s JOIN organizations o ON o.id=s.organization_id
              WHERE s.provider='paystack' AND s.provider_subscription_id IS NOT NULL
            UNION SELECT payer_user_id FROM billing_collection_accounts WHERE renewal_enabled
            UNION SELECT new_owner_user_id FROM organization_billing_handoffs WHERE provider='paystack' AND status IN ('authorization_required','authorization_pending','scheduled')
            UNION SELECT user_id FROM billing_checkout_sessions WHERE provider='paystack' AND operation='checkout' AND paystack_settled_at IS NULL AND status IN ('created','started','failed') AND paystack_submitted_at IS NOT NULL
        ) SELECT p.user_id FROM payers p LEFT JOIN billing_identity_guard g ON g.user_id=p.user_id
          WHERE p.user_id NOT LIKE 'deleted:%%' ORDER BY g.checked_at ASC NULLS FIRST,p.user_id LIMIT %s''',(limit,))
        users=[r[0] for r in cur.fetchall()]
    paystack=PaystackBillingProvider()
    for user in users:
        result['checked']+=1
        try:
            with account_operation(user):
                allowed=current_identity(user)
                with get_db() as conn,conn.cursor() as cur:
                    cur.execute('UPDATE billing_identity_guard SET checked_at=NOW() WHERE user_id=%s',(user,))
                    if allowed: continue
                    result['blocked']+=1
                    cur.execute('SELECT reason FROM billing_identity_guard WHERE user_id=%s',(user,)); row=cur.fetchone()
                    # Recreated identity can have new valid purchases. Don't cancel
                    # indiscriminately; an operator must distinguish generations.
                    if not row or row[0]!='identity_missing':
                        result['review']+=1; continue
                    cur.execute('UPDATE billing_collection_accounts SET renewal_enabled=FALSE,updated_at=NOW() WHERE payer_user_id=%s AND renewal_enabled',(user,))
                    cur.execute('''SELECT provider_subscription_id,provider_customer_id,NULL::bigint FROM user_subscriptions WHERE user_id=%s AND provider='paystack' AND provider_subscription_id IS NOT NULL
                        UNION SELECT s.provider_subscription_id,s.provider_customer_id,s.organization_id FROM organization_subscriptions s JOIN organizations o ON o.id=s.organization_id
                        WHERE o.owner_user_id=%s AND s.provider='paystack' AND s.provider_subscription_id IS NOT NULL''',(user,user))
                    rows=cur.fetchall()
                for sub,customer,org in rows:
                    if not sub or not sub.startswith('SUB_') or not customer:
                        result['review']+=1; continue
                    with get_db() as conn,conn.cursor() as cur:
                        cur.execute('SELECT pg_advisory_xact_lock(hashtext(%s))',('redocx:paystack-sub:'+sub,))
                        cur.execute('''SELECT user_id,NULL::bigint FROM user_subscriptions WHERE provider='paystack' AND provider_subscription_id=%s
                        UNION ALL SELECT o.owner_user_id,s.organization_id FROM organization_subscriptions s JOIN organizations o ON o.id=s.organization_id
                        WHERE s.provider='paystack' AND s.provider_subscription_id=%s''',(sub,sub))
                        if cur.fetchall()!=[(user,org)]: result['review']+=1; continue
                        state=paystack.retrieve_subscription(sub)
                        if state.provider_subscription_id!=sub or state.provider_customer_id!=customer:
                            result['review']+=1; continue
                        if not state.cancel_at_period_end:
                            paystack.cancel_subscription(sub)
                            state=paystack.retrieve_subscription(sub)
                        if not state.cancel_at_period_end:
                            result['review']+=1; continue
                        if org is None:
                            cur.execute("UPDATE user_subscriptions SET status='cancelled',cancel_at_period_end=TRUE,updated_at=NOW() WHERE user_id=%s AND provider_subscription_id=%s",(user,sub))
                        else:
                            cur.execute("UPDATE organization_subscriptions SET status='cancelled',cancel_at_period_end=TRUE,updated_at=NOW() WHERE organization_id=%s AND provider_subscription_id=%s",(org,sub))
                        result['stopped']+=1
                # Any pending checkout/handoff remains a durable review obligation.
        except Exception as exc:
            result['failed']+=1
            log.warning('Billable identity review failed subject_hash=%s kind=%s',_fingerprint(user),type(exc).__name__)
    return result

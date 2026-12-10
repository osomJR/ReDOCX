"""Resolve a single successful, unfulfilled checkout after operator-issued FULL refund.
No provider writes. Requires stopped or independently claimed native subscriptions.
Use only after provider reconciliation and backup; preview by default.
"""
from __future__ import annotations
import argparse
import hashlib
from backend.account_lifecycle import account_operation
from backend.database import get_db
from backend.billing_integrity import record_initial_receipt
from backend.billing_provider import PaystackBillingProvider, paystack_plan_code, parse_int, paystack_payment_outcome

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--checkout-id',type=int,required=True)
    parser.add_argument('--reference',required=True)
    parser.add_argument('--apply',action='store_true')
    args=parser.parse_args()
    with get_db() as conn,conn.cursor() as cur:
        cur.execute("SELECT user_id FROM billing_checkout_sessions WHERE id=%s AND provider='paystack' AND operation='checkout' AND provider_reference=%s",(args.checkout_id,args.reference))
        row=cur.fetchone()
    if not row or row[0].startswith('deleted:'): raise RuntimeError('Exact active checkout not found.')
    user=row[0];ps=PaystackBillingProvider()
    with account_operation(user):
        with get_db() as conn,conn.cursor() as cur:
            cur.execute("SELECT paystack_settled_at,status,paystack_plan_code,paystack_amount_kobo,email FROM billing_checkout_sessions WHERE id=%s AND user_id=%s AND provider_reference=%s",(args.checkout_id,user,args.reference))
            row=cur.fetchone()
        if not row or row[0] is not None or row[1]=='completed': raise RuntimeError('Already fulfilled or unavailable; use normal refund workflow instead.')
        paid=ps.verify_transaction(args.reference)
        if paid.user_id and paid.user_id!=user: raise RuntimeError('Subject mismatch.')
        if (paid.email or '').lower()!=(row[4] or '').lower() or row[3] is None or paid.amount!=row[3] or paid.currency!='NGN': raise RuntimeError('Purchase contract mismatch.')
        if paystack_payment_outcome(paid.status)!='success' or not ps.full_refund_confirmed(paid): raise RuntimeError('Full processed refund not confirmed; do not clear checkout.')
        code=row[2] or paystack_plan_code(paid.raw.get('data') or {})
        if not code or not paid.provider_customer_id: raise RuntimeError('Recurring plan or customer not verified.')
        actual=paystack_plan_code(paid.raw.get('data') or {})
        if actual and code!=actual: raise RuntimeError('Plan mismatch.')
        customer=ps._fetch_customer(paid.provider_customer_id);cid=parse_int(customer.get('id'))
        if cid is None: raise RuntimeError('Customer not verified.')
        with get_db() as conn,conn.cursor() as cur:
            candidates={s.get('subscription_code') for s in ps._list_customer_subscriptions(cid) if paystack_plan_code(s)==code}
            if paid.provider_subscription_id: candidates.add(paid.provider_subscription_id)
            for sub in candidates:
                if not sub: raise RuntimeError('Subscription code missing.')
                state=ps.retrieve_subscription(sub)
                if state.provider_subscription_id!=sub or state.provider_customer_id!=paid.provider_customer_id or paystack_plan_code(state.raw)!=code: raise RuntimeError('Subscription mismatch.')
                if state.cancel_at_period_end: continue
                cur.execute('''SELECT c.id FROM billing_initial_subscription_claims x JOIN billing_checkout_sessions c ON c.id=x.checkout_id
                   WHERE x.subscription_digest=%s AND c.id<>%s AND c.status='completed' AND c.provider_subscription_id=%s AND c.paystack_settled_at IS NOT NULL''',(hashlib.sha256(sub.encode()).hexdigest(),args.checkout_id,sub))
                if sub==paid.provider_subscription_id or not cur.fetchone(): raise RuntimeError('A possibly attributable recurring subscription is still active. Review '+sub)
        if not args.apply:
            print('PREVIEW: full refund verified; no attributable active schedule identified. No writes.');return
        record_initial_receipt(paid,args.checkout_id)
        with get_db() as conn,conn.cursor() as cur:
            cur.execute("""UPDATE billing_checkout_sessions SET status='cancelled',checkout_url=NULL,recovery_next_at=NULL,recovery_error=NULL,
               raw_response=jsonb_set(raw_response,'{paystack_recovery}',jsonb_build_object('status','refunded','verified',true,'checked_at',NOW())),updated_at=NOW()
               WHERE id=%s AND user_id=%s AND paystack_settled_at IS NULL AND status<>'completed'""",(args.checkout_id,user))
            if cur.rowcount!=1: raise RuntimeError('Checkout changed; retry reconciliation.')
        print('Refunded checkout closed. Historical identity guard (if any) is deliberately unchanged.')

if __name__=='__main__': main()

"""Restricted operator utility. Run from repository root with the deployed backend env.

Preview is read-only. Apply requires the API and scheduler to be stopped, a backup,
and independent Paystack dashboard inventory review. No Paystack mutation is made.
It archives billing evidence, not account data, and never deletes provider transactions.
"""
from __future__ import annotations
import argparse
import hashlib
import json
from urllib.parse import quote
import requests
from psycopg.rows import dict_row
from backend.database import get_db
from backend.account_lifecycle import lock_account_lifecycle, get_account_lifecycle
from backend.routes.account import get_auth0_management_credentials, get_auth0_management_token
from backend.billing_provider import (PaystackBillingProvider, PaystackTransactionNotFoundError, PaystackCustomerNotFoundError,
    paystack_payment_outcome, paystack_checkout_is_closed, paystack_safe_timeout, parse_int)

EMAILS = sorted({'awesomeosom10@gmail.com','akan.a.osom@gmail.com','akan.osom@stu.cu.edu.ng',
                 'icy.dan10@gmail.com','esenowo@hotmail.com'})

def die(message):
    raise RuntimeError(message)

def auth0_get(path, params=None):
    domain, _, _ = get_auth0_management_credentials()
    res = requests.get('https://' + domain + '/api/v2/' + path,
        params=params, headers={'Authorization':'Bearer '+get_auth0_management_token()}, timeout=15)
    if res.status_code == 404 and path.startswith('users/'):
        return None
    res.raise_for_status()
    return res.json()

def discover(cur):
    cur.execute("""SELECT DISTINCT user_id,lower(email) AS email FROM billing_checkout_sessions
        WHERE lower(email)=ANY(%s) AND user_id NOT LIKE 'deleted:%%'""",(EMAILS,))
    found = {}
    for row in cur.fetchall():
        found.setdefault(row['user_id'],set()).add(row['email'])
    for email in EMAILS:
        rows=auth0_get('users-by-email',{'email':email})
        if not isinstance(rows,list): die('Invalid Auth0 email lookup.')
        for row in rows:
            if row.get('email','').lower()!=email or not row.get('user_id'): die('Unexpected Auth0 identity.')
            found.setdefault(row['user_id'],set()).add(email)
    # Exact subject validation protects an identity which changed its email.
    for subject, emails in found.items():
        user=auth0_get('users/'+quote(subject,safe=''))
        if user and (user.get('user_id')!=subject or user.get('email','').lower() not in EMAILS):
            die('A historical identity has a different current email. Manual review required.')
        if not emails.issubset(set(EMAILS)): die('Identity outside allowlist.')
    return sorted(found)

def inspect(cur, ids):
    cur.execute('SELECT * FROM billing_checkout_sessions WHERE user_id=ANY(%s) ORDER BY id',(ids,))
    checkouts=cur.fetchall()
    cur.execute('SELECT * FROM user_subscriptions WHERE user_id=ANY(%s)',(ids,)); personal=cur.fetchall()
    cur.execute('''SELECT s.*,o.owner_user_id FROM organization_subscriptions s JOIN organizations o ON o.id=s.organization_id
        WHERE o.owner_user_id=ANY(%s)''',(ids,)); orgs=cur.fetchall()
    cur.execute('SELECT * FROM billing_collection_accounts WHERE payer_user_id=ANY(%s)',(ids,)); accounts=cur.fetchall()
    cur.execute('SELECT * FROM billing_collection_jobs WHERE payer_user_id=ANY(%s)',(ids,)); jobs=cur.fetchall()
    cur.execute('''SELECT a.* FROM billing_collection_attempts a JOIN billing_collection_jobs j ON j.id=a.job_id
        WHERE j.payer_user_id=ANY(%s)''',(ids,)); attempts=cur.fetchall()
    cur.execute('''SELECT * FROM organization_billing_handoffs WHERE previous_owner_user_id=ANY(%s) OR new_owner_user_id=ANY(%s)''',(ids,ids)); handoffs=cur.fetchall()
    cur.execute('''SELECT * FROM billing_provider_events WHERE user_id=ANY(%s)''',(ids,)); events=cur.fetchall()
    return dict(checkouts=checkouts,personal=personal,orgs=orgs,accounts=accounts,jobs=jobs,attempts=attempts,handoffs=handoffs,events=events)

def report(data,ids):
    print(json.dumps({'subjects':ids,'counts':{k:len(v) for k,v in data.items()},
      'checkouts':[{k:c.get(k) for k in ('id','user_id','email','status','provider_reference','provider_subscription_id','paystack_amount_kobo','paystack_settled_at','verified_paid_at')} for c in data['checkouts']],
      'subscriptions':[{k:s.get(k) for k in ('user_id','owner_user_id','organization_id','provider','provider_customer_id','provider_subscription_id','status','cancel_at_period_end')} for s in data['personal']+data['orgs']],
      'collection_jobs':[{k:j.get(k) for k in ('id','payer_user_id','status','provider_subscription_id')} for j in data['jobs']],
      'handoffs':[{k:h.get(k) for k in ('id','status','organization_id','previous_owner_user_id','new_owner_user_id','old_provider_subscription_id','new_provider_subscription_id')} for h in data['handoffs']]},default=str,indent=2))

def prove_safe(cur, data, ids, conn):
    ps=PaystackBillingProvider(); customer_codes=set(); subscriptions=set(); closed=[]
    for user in ids:
        life=get_account_lifecycle(conn,user)
        if life and life['status']!='active': die('Subject has a non-active lifecycle. Use the existing deletion/recovery workflow, not billing reset.')
    # Do not detach an organization that has any non-test members, including an invited identity.
    cur.execute('''SELECT 1 FROM organizations o JOIN organization_members m ON m.organization_id=o.id
        WHERE o.owner_user_id=ANY(%s) AND m.status IN ('active','invited') AND NOT (m.user_id=ANY(%s)) LIMIT 1''',(ids,ids))
    if cur.fetchone(): die('A test-owned organization has a member outside the reset scope.')
    cur.execute('''SELECT 1 FROM organizations o JOIN organization_members m ON m.organization_id=o.id
        WHERE m.user_id=ANY(%s) AND m.status='active' AND NOT (o.owner_user_id=ANY(%s)) LIMIT 1''',(ids,ids))
    if cur.fetchone(): die('A test subject is a member of a non-test organization; resolve membership separately.')
    # No cross-organization payer/handoff changes are performed by this tool.
    for h in data['handoffs']:
        if h['previous_owner_user_id'] not in ids or h['new_owner_user_id'] not in ids or h['status'] not in ('activated','expired','failed'):
            die('An open or cross-account ownership handoff requires separate reconciliation.')
    for a in data['accounts']:
        if a['renewal_enabled'] or a['state']=='preparing': die('Managed billing must be stopped and verified first.')
    for j in data['jobs']:
        if j['status'] not in ('paid','cancelled','failed'): die('Outstanding collection job: '+str(j['id']))
    for a in data['attempts']:
        if a['submitted_at'] and not a.get('paystack_resolved_at'):
            die('Unresolved submitted collection attempt: '+str(a['id']))
    # Historical provider codes are gathered from all exact-subject ledger rows.
    for row in data['checkouts']+data['personal']+data['orgs']+data['accounts']+data['jobs']+data['events']+data['handoffs']:
        if row.get('provider') not in (None,'paystack','manual','static','admin'): die('Non-Paystack provider present; reconcile separately.')
        for key in ('provider_customer_id','verified_customer_id','old_provider_customer_id','new_provider_customer_id'):
            if row.get(key): customer_codes.add(str(row[key]))
        for key in ('provider_subscription_id','replaced_provider_subscription_id','old_provider_subscription_id','new_provider_subscription_id'):
            if row.get(key):
                value=str(row[key])
                if value.startswith('SUB_'): subscriptions.add(value)
                else: die('Legacy subscription identifier requires manual exact resolution.')
    # Verify every submitted initial checkout, even if it was locally marked expired.
    for c in data['checkouts']:
        if c['provider']!='paystack': continue
        if c.get('operation')!='checkout':
            if c['status'] not in ('completed','cancelled','expired','failed'): die('Non-initial checkout is still open.')
            if c.get('paystack_submitted_at') and c['status']=='failed': die('Submitted non-initial checkout needs review.')
            continue
        ref=c.get('provider_reference')
        if not ref:
            if c.get('paystack_submitted_at') or c.get('checkout_url') or c['status']=='completed': die('A submitted checkout lacks a reference.')
            continue
        try: p=ps.verify_transaction(ref)
        except PaystackTransactionNotFoundError: p=None
        outcome=paystack_payment_outcome(p.status if p else None)
        if p:
            if p.provider_reference!=ref or (p.email or '').lower() not in EMAILS: die('Transaction has unexpected ownership.')
            if p.user_id and p.user_id!=c['user_id']: die('Transaction subject mismatch.')
            if p.provider_customer_id: customer_codes.add(p.provider_customer_id)
            if p.provider_subscription_id:
                if not p.provider_subscription_id.startswith('SUB_'): die('Unknown subscription identifier.')
                subscriptions.add(p.provider_subscription_id)
        if outcome=='success':
            if type(p.amount) is not int or p.amount<=0 or p.currency!='NGN' or (c.get('paystack_amount_kobo') is not None and p.amount!=c['paystack_amount_kobo']): die('Payment contract mismatch.')
            fulfilled=c['status']=='completed' and bool(c.get('provider_subscription_id'))
            if not fulfilled and not ps.full_refund_confirmed(p): die('Verified unfulfilled payment needs a processed full refund: checkout '+str(c['id']))
        elif outcome not in ('expired','reversed'):
            if not paystack_checkout_is_closed(p,c.get('paystack_submitted_at'),paystack_safe_timeout(ps.payment_session_timeout(),c.get('paystack_timeout_seconds'))):
                die('Payment not conclusively closed: checkout '+str(c['id']))
        closed.append(c['id'])
    # All known customer subscription records must be either stopped or proven to
    # belong to an unrelated current account (in which case do NOT mutate them).
    for email in EMAILS:
        try: customer=ps._fetch_customer(email)
        except PaystackCustomerNotFoundError: continue
        except Exception as exc: die('Customer inventory could not be fetched for '+email+'; review provider dashboard (including nonexistence). '+type(exc).__name__)
        if customer.get('customer_code'): customer_codes.add(customer['customer_code'])
    for customer in sorted(customer_codes):
        info=ps._fetch_customer(customer); cid=parse_int(info.get('id'))
        if cid is None or str(info.get('email','')).lower() not in EMAILS: die('Provider customer ownership needs review.')
        for sub in ps._list_customer_subscriptions(cid):
            code=sub.get('subscription_code')
            if not code: die('Unidentified subscription in provider inventory.')
            state=ps.retrieve_subscription(code)
            if state.provider_subscription_id!=code: die('Subscription lookup mismatch.')
            if not state.cancel_at_period_end:
                die('Native subscription is not confirmed stopped: '+code+' (never cancel by customer alone).')
    for code in sorted(subscriptions):
        cur.execute('''SELECT user_id FROM user_subscriptions WHERE provider='paystack' AND provider_subscription_id=%s
          UNION ALL SELECT o.owner_user_id FROM organization_subscriptions s JOIN organizations o ON o.id=s.organization_id
          WHERE s.provider='paystack' AND s.provider_subscription_id=%s''',(code,code))
        if any(x['user_id'] not in ids for x in cur.fetchall()): die('Subscription has an outside binding.')
        cur.execute("SELECT 1 FROM billing_checkout_sessions WHERE provider='paystack' AND provider_subscription_id=%s AND user_id NOT LIKE 'deleted:%%' AND NOT(user_id=ANY(%s)) LIMIT 1",(code,ids))
        if cur.fetchone(): die('Subscription has an outside checkout binding.')
        state=ps.retrieve_subscription(code)
        if state.provider_subscription_id!=code or not state.cancel_at_period_end: die('Subscription must be stopped: '+code)
    return closed,subscriptions

def detach(cur,data,ids,closed,subscriptions):
    # Preserve transaction evidence (references, amounts, dates, status) and archive
    # subject bindings without deleting financial rows. Tombstones suppress late events.
    refs={c['provider_reference'] for c in data['checkouts'] if c.get('provider_reference')}
    refs.update(a['reference'] for a in data['attempts'] if a.get('reference'))
    refs.update(h['authorization_reference'] for h in data['handoffs'] if h.get('authorization_reference'))
    for kind,values in [('reference',refs),('subscription',subscriptions)]:
        for value in values:
            cur.execute('INSERT INTO billing_purged_paystack_keys(kind,digest) VALUES (%s,%s) ON CONFLICT DO NOTHING',(kind,hashlib.sha256(value.encode()).hexdigest()))
    for subject in ids:
        marker='deleted:billing-test:'+hashlib.sha256(subject.encode()).hexdigest()[:32]
        cur.execute('''UPDATE billing_checkout_sessions SET user_id=%s,email=NULL,checkout_url=NULL,
            status=CASE WHEN status IN ('started','created','failed') THEN 'cancelled' ELSE status END,
            recovery_next_at=NULL,recovery_error=NULL,metadata='{}'::jsonb,raw_response='{}'::jsonb,updated_at=NOW()
            WHERE user_id=%s''',(marker,subject))
        cur.execute('UPDATE billing_provider_events SET user_id=%s,payload=\'{}\'::jsonb,updated_at=NOW() WHERE user_id=%s',(marker,subject))
        cur.execute('UPDATE billing_collection_jobs SET payer_user_id=%s,updated_at=NOW() WHERE payer_user_id=%s',(marker,subject))
        cur.execute('UPDATE billing_collection_accounts SET payer_user_id=%s,renewal_enabled=FALSE,updated_at=NOW() WHERE payer_user_id=%s',(marker,subject))
        cur.execute('UPDATE organization_billing_handoffs SET previous_owner_user_id=%s WHERE previous_owner_user_id=%s',(marker,subject))
        cur.execute('UPDATE organization_billing_handoffs SET new_owner_user_id=%s WHERE new_owner_user_id=%s',(marker,subject))
        cur.execute('DELETE FROM user_subscriptions WHERE user_id=%s',(subject,))
        cur.execute('''UPDATE organization_subscriptions SET status='inactive',provider=NULL,provider_customer_id=NULL,provider_subscription_id=NULL,
            current_period_start=NULL,current_period_end=NULL,cancel_at_period_end=TRUE,grace_period_end=NULL,
            pending_plan=NULL,plan_change_effective_at=NULL,updated_at=NOW()
            WHERE organization_id IN (SELECT id FROM organizations WHERE owner_user_id=%s)''',(subject,))
        cur.execute('DELETE FROM billing_identity_guard WHERE user_id=%s',(subject,))
    # No application documents, users, orgs, memberships, or lifecycle rows deleted.

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--apply',action='store_true');ap.add_argument('--approved-subjects',help='Path to JSON array copied from reviewed preview')
    ap.add_argument('--confirm',help='Required exact phrase for apply: VERIFIED-CANCELLED-REFUNDED-BACKED-UP')
    args=ap.parse_args()
    with get_db() as conn,conn.cursor(row_factory=dict_row) as cur:
        ids=discover(cur);data=inspect(cur,ids);report(data,ids)
    if not args.apply:
        print('PREVIEW ONLY: no mutation performed.');return
    if args.confirm!='VERIFIED-CANCELLED-REFUNDED-BACKED-UP' or not args.approved_subjects:
        die('Approval, backup and provider reconciliation are required.')
    with open(args.approved_subjects) as f: approved=json.load(f)
    if not ids or sorted(set(approved))!=ids: die('Discovery differs from the reviewed exact-subject list.')
    with get_db() as conn,conn.cursor(row_factory=dict_row) as cur:
        for subject in ids:
            lock_account_lifecycle(conn,subject)
        if discover(cur)!=ids: die('Identity inventory changed.')
        data=inspect(cur,ids);closed,subs=prove_safe(cur,data,ids,conn)
        detach(cur,data,ids,closed,subs)
    print('Billing bindings detached; financial history preserved. Now complete Auth0 test-account deletion and re-register.')

if __name__=='__main__': main()

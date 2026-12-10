"""Restricted operator utility. Run from repository root with the deployed backend env.

Preview is read-only. Apply requires the API and scheduler to be stopped, a backup,
and independent Paystack dashboard inventory review. No Paystack mutation is made.
It archives billing evidence, not account data, and never deletes provider transactions.
"""
from __future__ import annotations
import argparse
import hashlib
import json
import os
from datetime import datetime, timezone, timedelta
from urllib.parse import quote
import requests
from psycopg.rows import dict_row
from backend.database import get_db
from backend.account_lifecycle import lock_account_lifecycle, get_account_lifecycle
from backend.routes.account import get_auth0_management_credentials, get_auth0_management_token
from backend.billing_provider import (PaystackBillingProvider, PaystackTransactionNotFoundError, PaystackCustomerNotFoundError,
    paystack_payment_outcome, paystack_checkout_is_closed, paystack_safe_timeout, parse_int, paystack_plan_code)

EMAILS = sorted({'awesomeosom10@gmail.com','akan.a.osom@gmail.com','akan.osom@stu.cu.edu.ng',
                 'icy.dan10@gmail.com','esenowo@hotmail.com'})

def die(message):
    raise RuntimeError(message)

# Explicit operator-approved exceptions; not a production payment policy.
ACCEPTED_TEST_EXPENSES = {
    34: ('auth0|6a3f587ddbd594d590a8ec92', 'awesomeosom10@gmail.com',
         'redocx-personal-6559892ee56c4dd02851', None, 10000),
    37: ('auth0|6a47fd5d90cbbefcace378b3', 'icy.dan10@gmail.com',
         'redocx-business-c17d6098d07bf7a76124', None, 10000),
    38: ('auth0|6a7049d4f4e003d6cdb5b130', 'akan.osom@stu.cu.edu.ng',
         'redocx-personal-26e2560b9c588f11c7cf', None, 10000),
    98: ('google-oauth2|106652633566584138608', 'awesomeosom10@gmail.com',
         'redocx-personal-1d0ba30a5e513fcce003', 'PLN_rex3qlg7hw8srmp', 10000),
    92: ('google-oauth2|116596085721079169433', 'akan.osom@stu.cu.edu.ng',
         'redocx-personal-828b69c15c158e0f50e6', 'PLN_l9gt691l6blivju', 10000),
}


def verify_test_expense(c, p, ps):
    expected = ACCEPTED_TEST_EXPENSES.get(c['id'])
    actual = (c['user_id'], (c.get('email') or '').lower(), c.get('provider_reference'),
              c.get('paystack_plan_code'), c.get('paystack_amount_kobo'))
    # Three pre-030 rows have no stored plan or amount; use reviewed exact reference and live amount.
    if expected and expected[3] is None:
        if actual[3] is not None or actual[4] not in (None, expected[4]):
            die('Legacy test expense contract changed.')
        actual = (*actual[:3], None, expected[4])
    if (expected is None or actual != expected or c.get('provider') != 'paystack'
            or c.get('operation') != 'checkout' or c.get('target_plan') != ('business' if c['id']==37 else 'personal')
            or c.get('paystack_settled_at') is not None or c.get('status') != 'created'
            or c.get('provider_subscription_id')):
        die('Test expense exception does not match the exact unsettled purchase.')
    raw = p.raw.get('data') or {}
    txid = str(raw.get('id') or '')
    paid = p.current_period_start
    actual_plan = paystack_plan_code(raw)
    if (paystack_payment_outcome(p.status) != 'success' or p.provider_reference != expected[2]
            or (p.email or '').lower() != expected[1] or (p.user_id and p.user_id != expected[0])
            or type(p.amount) is not int or p.amount != expected[4] or p.currency != 'NGN'
            or not p.provider_customer_id or not txid.isdecimal() or not paid
            or paid.tzinfo is None or paid > datetime.now(timezone.utc)+timedelta(minutes=1)
            or (expected[3] and actual_plan and actual_plan != expected[3])
            or (c.get('verified_transaction_id') and c['verified_transaction_id'] != txid)
            or (c.get('verified_paid_at') and c['verified_paid_at'] != paid)
            or (c.get('verified_customer_id') and c['verified_customer_id'] != p.provider_customer_id)):
        die('Test expense transaction verification conflicts with the purchase contract.')
    if ps.transaction_refunds(p):
        die('Refund activity exists for this test expense; reconcile it using the normal procedure.')
    return {'transaction_id': txid, 'paid_at': paid, 'customer_id': p.provider_customer_id,
            'amount_kobo': p.amount, 'currency': p.currency}

# Exact historical inventory reviewed on 2026-12-10. These are NOT proven expired.
# id: subject, email, reference, local status, created_at, submitted_at, provider status,
# provider amount, currency, gateway response. No wildcard or age-based exception.
REVIEWED_LEGACY = {1: ('auth0|6a3b9e05bda5fa3340b48eed',
     'awesomeosom10@gmail.com',
     'redocx-personal-2ca3e7f44a2c1bb67198',
     'created',
     '2026-06-25 13:26:45.051725+00:00',
     '2026-06-25 13:26:45.051725+00:00',
     'not_found',
     None,
     None,
     None),
 2: ('auth0|6a3b9e05bda5fa3340b48eed',
     'awesomeosom10@gmail.com',
     'redocx-personal-1958985b9e618f3378d9',
     'created',
     '2026-06-25 13:28:53.600673+00:00',
     '2026-06-25 13:28:53.600673+00:00',
     'not_found',
     None,
     None,
     None),
 3: ('auth0|6a3b9e05bda5fa3340b48eed',
     'awesomeosom10@gmail.com',
     'redocx-business-d0612cca3e880c7d58d3',
     'created',
     '2026-06-25 13:30:53.845695+00:00',
     '2026-06-25 13:30:53.845695+00:00',
     'not_found',
     None,
     None,
     None),
 4: ('auth0|6a3b9e05bda5fa3340b48eed',
     'awesomeosom10@gmail.com',
     'redocx-business-78baf10c3ea8ef7cad66',
     'created',
     '2026-06-25 13:31:18.317134+00:00',
     '2026-06-25 13:31:18.317134+00:00',
     'not_found',
     None,
     None,
     None),
 5: ('auth0|6a3b9e05bda5fa3340b48eed',
     'awesomeosom10@gmail.com',
     'redocx-enterprise-6e5b41f52483dbbed2c5',
     'created',
     '2026-06-25 14:15:50.336455+00:00',
     '2026-06-25 14:15:50.336455+00:00',
     'failed',
     3950000,
     'NGN',
     'Awaiting Transfer'),
 6: ('auth0|6a3f587ddbd594d590a8ec92',
     'awesomeosom10@gmail.com',
     'redocx-personal-2333752a62495d9450b4',
     'created',
     '2026-06-29 01:32:10.299305+00:00',
     '2026-06-29 01:32:10.299305+00:00',
     'abandoned',
     650000,
     'NGN',
     'The transaction was not completed'),
 7: ('auth0|6a3f587ddbd594d590a8ec92',
     'awesomeosom10@gmail.com',
     'redocx-personal-cdafd998d2039606eb15',
     'created',
     '2026-07-11 10:15:52.344366+00:00',
     '2026-07-11 10:15:52.344366+00:00',
     'abandoned',
     650000,
     'NGN',
     'The transaction was not completed'),
 8: ('auth0|6a273f77e72db14c0ad8ccca',
     'esenowo@hotmail.com',
     'redocx-personal-6d630ee9db4ea6174dca',
     'created',
     '2026-07-25 20:48:18.967392+00:00',
     '2026-07-25 20:48:18.967392+00:00',
     'failed',
     650000,
     'NGN',
     'Decline - General decline of the card. No other information provided by the issuing bank.'),
 9: ('auth0|6a273f77e72db14c0ad8ccca',
     'esenowo@hotmail.com',
     'redocx-personal-5b9864355f0d031656c0',
     'created',
     '2026-07-25 20:55:08.293252+00:00',
     '2026-07-25 20:55:08.293252+00:00',
     'abandoned',
     650000,
     'NGN',
     'The transaction was not completed'),
 10: ('auth0|6a273f77e72db14c0ad8ccca',
      'esenowo@hotmail.com',
      'redocx-personal-cb7f38309794b4ac11a8',
      'created',
      '2026-07-25 21:05:42.146242+00:00',
      '2026-07-25 21:05:42.146242+00:00',
      'failed',
      650000,
      'NGN',
      'Security violation'),
 11: ('auth0|6a273f77e72db14c0ad8ccca',
      'esenowo@hotmail.com',
      'redocx-personal-57f99e8ea66f99d458dd',
      'created',
      '2026-07-25 21:08:34.440515+00:00',
      '2026-07-25 21:08:34.440515+00:00',
      'failed',
      650000,
      'NGN',
      'Card could not be processed at this time'),
 12: ('auth0|6a3f587ddbd594d590a8ec92',
      'awesomeosom10@gmail.com',
      'redocx-personal-27f5045a75878158c3c3',
      'failed',
      '2026-08-01 15:36:54.947123+00:00',
      '2026-08-01 15:36:54.947123+00:00',
      'not_found',
      None,
      None,
      None),
 13: ('auth0|6a3f587ddbd594d590a8ec92',
      'awesomeosom10@gmail.com',
      'redocx-personal-c59e5082eec119453522',
      'failed',
      '2026-08-01 15:37:02.455898+00:00',
      '2026-08-01 15:37:02.455898+00:00',
      'not_found',
      None,
      None,
      None),
 14: ('auth0|6a3f587ddbd594d590a8ec92',
      'awesomeosom10@gmail.com',
      'redocx-personal-65713be976001236429b',
      'failed',
      '2026-08-01 15:37:20.613756+00:00',
      '2026-08-01 15:37:20.613756+00:00',
      'not_found',
      None,
      None,
      None),
 15: ('auth0|6a3f587ddbd594d590a8ec92',
      'awesomeosom10@gmail.com',
      'redocx-personal-aa9e7c3735a0bfa457c3',
      'failed',
      '2026-08-01 15:37:29.047657+00:00',
      '2026-08-01 15:37:29.047657+00:00',
      'not_found',
      None,
      None,
      None),
 16: ('auth0|6a3f587ddbd594d590a8ec92',
      'awesomeosom10@gmail.com',
      'redocx-personal-121ecaa51a76e8c76ba6',
      'failed',
      '2026-08-01 15:37:34.072730+00:00',
      '2026-08-01 15:37:34.072730+00:00',
      'not_found',
      None,
      None,
      None),
 17: ('auth0|6a3f587ddbd594d590a8ec92',
      'awesomeosom10@gmail.com',
      'redocx-personal-fce1e2ab33d33685302d',
      'failed',
      '2026-08-01 15:37:38.523921+00:00',
      '2026-08-01 15:37:38.523921+00:00',
      'not_found',
      None,
      None,
      None),
 18: ('auth0|6a3f587ddbd594d590a8ec92',
      'awesomeosom10@gmail.com',
      'redocx-personal-40c8e5843c44e615d012',
      'failed',
      '2026-08-01 15:37:43.155325+00:00',
      '2026-08-01 15:37:43.155325+00:00',
      'not_found',
      None,
      None,
      None),
 19: ('auth0|6a3f587ddbd594d590a8ec92',
      'awesomeosom10@gmail.com',
      'redocx-personal-5a41c00cc7992048e02f',
      'failed',
      '2026-08-01 15:37:47.840208+00:00',
      '2026-08-01 15:37:47.840208+00:00',
      'not_found',
      None,
      None,
      None),
 20: ('auth0|6a3f587ddbd594d590a8ec92',
      'awesomeosom10@gmail.com',
      'redocx-personal-08c244949695bd229ec7',
      'failed',
      '2026-08-01 15:41:38.202891+00:00',
      '2026-08-01 15:41:38.202891+00:00',
      'not_found',
      None,
      None,
      None),
 21: ('auth0|6a3f587ddbd594d590a8ec92',
      'awesomeosom10@gmail.com',
      'redocx-personal-3a8455964dc218d9ee0e',
      'failed',
      '2026-08-01 15:41:52.148516+00:00',
      '2026-08-01 15:41:52.148516+00:00',
      'not_found',
      None,
      None,
      None),
 22: ('auth0|6a3f587ddbd594d590a8ec92',
      'awesomeosom10@gmail.com',
      'redocx-business-826f3d066aeddbb941a1',
      'failed',
      '2026-08-01 15:43:14.656159+00:00',
      '2026-08-01 15:43:14.656159+00:00',
      'not_found',
      None,
      None,
      None),
 23: ('auth0|6a3f587ddbd594d590a8ec92',
      'awesomeosom10@gmail.com',
      'redocx-business-6dcc55f22bef4446756e',
      'failed',
      '2026-08-01 15:43:25.121055+00:00',
      '2026-08-01 15:43:25.121055+00:00',
      'not_found',
      None,
      None,
      None),
 24: ('auth0|6a3f587ddbd594d590a8ec92',
      'awesomeosom10@gmail.com',
      'redocx-enterprise-4aa90560e4489e0fa412',
      'failed',
      '2026-08-01 15:43:34.214961+00:00',
      '2026-08-01 15:43:34.214961+00:00',
      'not_found',
      None,
      None,
      None),
 25: ('auth0|6a3f587ddbd594d590a8ec92',
      'awesomeosom10@gmail.com',
      'redocx-personal-ef948995bc505e378a71',
      'failed',
      '2026-08-01 15:43:41.761194+00:00',
      '2026-08-01 15:43:41.761194+00:00',
      'not_found',
      None,
      None,
      None),
 26: ('auth0|6a3f587ddbd594d590a8ec92',
      'awesomeosom10@gmail.com',
      'redocx-personal-ce408f07324b0c9e3e2c',
      'failed',
      '2026-08-01 15:43:53.799294+00:00',
      '2026-08-01 15:43:53.799294+00:00',
      'not_found',
      None,
      None,
      None),
 27: ('auth0|6a3f587ddbd594d590a8ec92',
      'awesomeosom10@gmail.com',
      'redocx-personal-33b2c0aa3e41556a28ff',
      'failed',
      '2026-08-01 15:44:14.446432+00:00',
      '2026-08-01 15:44:14.446432+00:00',
      'not_found',
      None,
      None,
      None),
 28: ('auth0|6a3f587ddbd594d590a8ec92',
      'awesomeosom10@gmail.com',
      'redocx-business-383d07f9f5677fcae7bf',
      'failed',
      '2026-08-01 15:44:25.263232+00:00',
      '2026-08-01 15:44:25.263232+00:00',
      'not_found',
      None,
      None,
      None),
 29: ('auth0|6a6f3ad3340a87324000eb96',
      'akan.a.osom@gmail.com',
      'redocx-personal-7fac11a7e4148bd83db2',
      'failed',
      '2026-08-02 13:24:48.595798+00:00',
      '2026-08-02 13:24:48.595798+00:00',
      'not_found',
      None,
      None,
      None),
 30: ('auth0|6a6f3ad3340a87324000eb96',
      'akan.a.osom@gmail.com',
      'redocx-personal-73ea19e77a151fe42af3',
      'failed',
      '2026-08-02 13:29:03.278108+00:00',
      '2026-08-02 13:29:03.278108+00:00',
      'not_found',
      None,
      None,
      None),
 31: ('auth0|6a6f3ad3340a87324000eb96',
      'akan.a.osom@gmail.com',
      'redocx-personal-abcd0d6c982467fad876',
      'created',
      '2026-08-02 18:20:08.075297+00:00',
      '2026-08-02 18:20:08.075297+00:00',
      'failed',
      30000,
      'NGN',
      'Denied by Fraud System.'),
 32: ('auth0|6a6f3ad3340a87324000eb96',
      'akan.a.osom@gmail.com',
      'redocx-enterprise-c71ec767396c9c1a5ac5',
      'created',
      '2026-08-02 18:46:03.940456+00:00',
      '2026-08-02 18:46:03.940456+00:00',
      'failed',
      3950000,
      'NGN',
      'Denied by Fraud System.'),
 33: ('auth0|6a6f3ad3340a87324000eb96',
      'akan.a.osom@gmail.com',
      'redocx-business-2248507c1650b8178455',
      'created',
      '2026-08-02 18:48:52.352954+00:00',
      '2026-08-02 18:48:52.352954+00:00',
      'failed',
      10000,
      'NGN',
      'Denied by Fraud System.'),
 35: ('auth0|6a47fd5d90cbbefcace378b3',
      'icy.dan10@gmail.com',
      'redocx-enterprise-8fc7bd2cc33cf0631997',
      'created',
      '2026-08-03 07:32:53.870978+00:00',
      '2026-08-03 07:32:53.870978+00:00',
      'failed',
      3950000,
      'NGN',
      'Insufficient funds'),
 36: ('auth0|6a3f587ddbd594d590a8ec92',
      'awesomeosom10@gmail.com',
      'redocx-business-5528d3e4e67ed0a01a94',
      'created',
      '2026-08-03 07:40:43.471979+00:00',
      '2026-08-03 07:40:43.471979+00:00',
      'abandoned',
      10000,
      'NGN',
      'The transaction was not completed'),
 39: ('auth0|6a833796c22c961761a9f339',
      'awesomeosom10@gmail.com',
      'redocx-personal-8fd8a7ebde0d1edc3e2e',
      'created',
      '2026-08-17 18:42:31.491600+00:00',
      '2026-08-17 18:42:31.491600+00:00',
      'failed',
      650000,
      'NGN',
      'Decline - Insufficient funds in the account.'),
 40: ('auth0|6a835a67fbc136f08d2e46e3',
      'akan.osom@stu.cu.edu.ng',
      'redocx-personal-a507e233dd0706d35e5b',
      'created',
      '2026-08-17 19:02:25.120351+00:00',
      '2026-08-17 19:02:25.120351+00:00',
      'failed',
      10000,
      'NGN',
      'Insufficient funds'),
 41: ('auth0|6a88adaf55cf588d9e37b268',
      'akan.a.osom@gmail.com',
      'redocx-enterprise-6b93174ae50584db7b59',
      'failed',
      '2026-08-21 20:23:58.782224+00:00',
      '2026-08-21 20:23:58.782224+00:00',
      'not_found',
      None,
      None,
      None),
 42: ('auth0|6a88adaf55cf588d9e37b268',
      'akan.a.osom@gmail.com',
      'redocx-enterprise-debc9559a9523b8df483',
      'failed',
      '2026-08-21 20:24:53.430544+00:00',
      '2026-08-21 20:24:53.430544+00:00',
      'not_found',
      None,
      None,
      None),
 43: ('auth0|6a88adaf55cf588d9e37b268',
      'akan.a.osom@gmail.com',
      'redocx-personal-9f88b4d54f108ef9f0a9',
      'failed',
      '2026-08-22 06:15:14.552552+00:00',
      '2026-08-22 06:15:14.552552+00:00',
      'not_found',
      None,
      None,
      None),
 44: ('auth0|6a88adaf55cf588d9e37b268',
      'akan.a.osom@gmail.com',
      'redocx-enterprise-a19a0d2a6824d66478a9',
      'created',
      '2026-08-22 06:34:23.840569+00:00',
      '2026-08-22 06:34:23.840569+00:00',
      'failed',
      10000,
      'NGN',
      'Token Not Generated. Customer Not Registered on Token Platform'),
 50: ('auth0|6ab99be5ec91b7bfc91778d3',
      'awesomeosom10@gmail.com',
      'redocx-enterprise-32e2ec3faea4516a2af8',
      'created',
      '2026-11-08 00:10:28.952675+00:00',
      '2026-11-08 00:10:28.952675+00:00',
      'failed',
      40000,
      'NGN',
      'Kindly enter the OTP sent to 2348XXXXXXX12. OR enter the OTP generated on your Hardware Token or Sec'),
 51: ('auth0|6ab99be5ec91b7bfc91778d3',
      'awesomeosom10@gmail.com',
      'redocx-enterprise-607e0286423ff7e3a963',
      'created',
      '2026-11-08 11:32:10.049021+00:00',
      '2026-11-08 11:32:10.049021+00:00',
      'abandoned',
      40000,
      'NGN',
      'Awaiting Transfer'),
 52: ('auth0|6ab99be5ec91b7bfc91778d3',
      'awesomeosom10@gmail.com',
      'redocx-enterprise-88233d8314bbdcdcf9dd',
      'created',
      '2026-11-08 11:52:57.249437+00:00',
      '2026-11-08 11:52:57.249437+00:00',
      'abandoned',
      40000,
      'NGN',
      "Didn't get a response")}

REVIEWED_SUBJECTS = ['auth0|6a273f77e72db14c0ad8ccca',
 'auth0|6a3b9e05bda5fa3340b48eed',
 'auth0|6a3f587ddbd594d590a8ec92',
 'auth0|6a47fd5d90cbbefcace378b3',
 'auth0|6a6f3ad3340a87324000eb96',
 'auth0|6a7049d4f4e003d6cdb5b130',
 'auth0|6a833796c22c961761a9f339',
 'auth0|6a835a67fbc136f08d2e46e3',
 'auth0|6a88adaf55cf588d9e37b268',
 'auth0|6a89469534a0f6dfb1e47a6c',
 'auth0|6a895ae4c61dcf508ddeb265',
 'auth0|6aa82fab36c872e65ac56775',
 'auth0|6ab99be5ec91b7bfc91778d3',
 'auth0|6abe7f56cecef67aa8d218e5',
 'auth0|6abe80a1dae061d27ed3ee1b',
 'auth0|6af5a9247d646958ad541716',
 'auth0|6af866be85462c683ef9e296',
 'auth0|6b08f8c126d718d2b59aac51',
 'auth0|6b1203efcb7c418d5f0001ec',
 'auth0|6b1915be5337196bc0bea750',
 'auth0|6b1915c45337196bc0bea758',
 'auth0|6b1915f347a2c84b6bf37108',
 'google-oauth2|105116107258908305647',
 'google-oauth2|106652633566584138608',
 'google-oauth2|116596085721079169433']


def verify_legacy_retirement(c, p):
    expected = REVIEWED_LEGACY.get(c['id'])
    if not expected:
        die('No reviewed historical retirement for checkout '+str(c['id']))
    subject,email,ref,status,created,submitted,provider_status,amount,currency,gateway = expected
    if (c.get('user_id') != subject or (c.get('email') or '').lower() != email
            or c.get('provider_reference') != ref or c.get('status') != status
            or c.get('provider') != 'paystack' or c.get('operation') != 'checkout'
            or c.get('created_at') != datetime.fromisoformat(created)
            or c.get('paystack_submitted_at') != datetime.fromisoformat(submitted)
            or c.get('paystack_timeout_seconds') is not None
            or any(c.get(k) is not None for k in ('paystack_settled_at','verified_paid_at',
                 'verified_transaction_id','verified_customer_id','provider_subscription_id'))):
        die('Historical retirement contract changed: checkout '+str(c['id']))
    if p is None:
        if provider_status != 'not_found':
            die('Previously found transaction is now missing: checkout '+str(c['id']))
    else:
        raw = p.raw.get('data') or {}
        if (p.status != provider_status or p.provider_reference != ref
                or (p.email or '').lower() != email or (p.user_id and p.user_id != subject)
                or p.amount != amount or p.currency != currency
                or p.provider_subscription_id
                or str(raw.get('gateway_response') or '')[:200] != (gateway or '')):
            die('Provider evidence changed: checkout '+str(c['id']))
    return {'provider_status':provider_status,'amount_kobo':amount,'currency':currency,
            'gateway_response':gateway,'closure_confirmed':False,
            'disposition':'owner_retired_test_checkout_closure_unconfirmed',
            'late_payment_review_required':True}


def audit_retired():
    # Read-only live provider audit; can run after local detachment, even if the old
    # Auth0 subjects no longer exist. Never grants access or automatically refunds.
    ps = PaystackBillingProvider()
    alerts=[]; counts={}
    for cid,entry in REVIEWED_LEGACY.items():
        subject,email,ref,_,_,_,prior,amount,currency,gateway=entry
        try:
            p=ps.verify_transaction(ref)
            status=p.status
            if (p.provider_reference!=ref or (p.email or '').lower()!=email
                    or (p.user_id and p.user_id!=subject)):
                alerts.append({'id':cid,'reference':ref,'issue':'ownership_mismatch'}); continue
            if status != prior or p.provider_subscription_id or p.amount != amount or p.currency != currency:
                alerts.append({'id':cid,'reference':ref,'status':status,'amount_kobo':p.amount,
                    'currency':p.currency,'subscription_code':p.provider_subscription_id,
                    'issue':'provider_evidence_changed_review_required'})
            elif str((p.raw.get('data') or {}).get('gateway_response') or '')[:200] != (gateway or ''):
                alerts.append({'id':cid,'reference':ref,'status':status,'issue':'gateway_response_changed'})
        except PaystackTransactionNotFoundError:
            status='not_found'
            if prior != status:
                alerts.append({'id':cid,'reference':ref,'issue':'previously_found_now_missing'})
        except Exception as exc:
            status='provider_error'
            alerts.append({'id':cid,'reference':ref,'issue':type(exc).__name__})
        counts[status]=counts.get(status,0)+1
    print(json.dumps({'checked_at':datetime.now(timezone.utc).isoformat(),
          'counts':counts,'alerts':alerts},indent=2,default=str))
    if alerts: die('Historical payment review required; investigate exact references in Paystack.')
    print('AUDIT COMPLETE: no provider status changes detected; closure is still unconfirmed.')

def auth0_get(path, params=None):
    domain, _, _ = get_auth0_management_credentials()
    res = requests.get('https://' + domain + '/api/v2/' + path,
        params=params, headers={'Authorization':'Bearer '+get_auth0_management_token()}, timeout=15)
    if res.status_code == 404 and path.startswith('users/'):
        return None
    res.raise_for_status()
    return res.json()

# Operator-reviewed historical membership identities from organization 6.
# This is a narrow test reset exception, not a general email-to-subject mapping.
REVIEWED_HISTORICAL_MEMBERS = (
    (30, 'auth0|6abe7f56cecef67aa8d218e5', 'akan.a.osom@gmail.com', 'admin'),
    (31, 'auth0|6abe80a1dae061d27ed3ee1b', 'akan.osom@stu.cu.edu.ng', 'member'),
)
REVIEWED_ORG_OWNER = 'auth0|6ab99be5ec91b7bfc91778d3'


def include_reviewed_members(cur, found):
    # Fail closed if the independently discovered owner or the reviewed row changes.
    if REVIEWED_ORG_OWNER not in found:
        die('Reviewed historical organization owner is not in the discovered test scope.')
    for member_id, subject, email, role in REVIEWED_HISTORICAL_MEMBERS:
        if email not in EMAILS:
            die('Reviewed membership email is outside the test allowlist.')
        cur.execute("""SELECT m.user_id, lower(m.member_email) AS email, m.role, m.status,
            o.owner_user_id FROM organization_members m JOIN organizations o ON o.id=m.organization_id
            WHERE o.id=%s AND m.id=%s""",(6,member_id))
        row=cur.fetchone()
        if (not row or row['user_id']!=subject or row['email']!=email or row['role']!=role
                or row['status']!='active' or row['owner_user_id']!=REVIEWED_ORG_OWNER):
            die('Reviewed historical membership changed: '+str(member_id))
        # Do not include a subject with checkout evidence for any non-test email.
        cur.execute("""SELECT DISTINCT lower(email) AS email FROM billing_checkout_sessions
            WHERE user_id=%s AND email IS NOT NULL AND btrim(email)<>%s""",(subject,''))
        historical_emails={r['email'] for r in cur.fetchall()}
        if not historical_emails.issubset(set(EMAILS)):
            die('Reviewed historical member has checkout email outside test scope.')
        # If the identity still exists, confirm its current email, not just a snapshot.
        user=auth0_get('users/'+quote(subject,safe=''))
        if user is not None and (user.get('user_id')!=subject or user.get('email','').lower()!=email):
            die('Reviewed historical member has a different current Auth0 identity or email.')
        found.setdefault(subject,set()).update(historical_emails | {email})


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
    include_reviewed_members(cur, found)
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

def customer_identity(customer):
    if not isinstance(customer,dict):
        die('Incomplete provider subscription customer identity; cannot establish scope.')
    email=str(customer.get('email') or '').strip().lower()
    code=str(customer.get('customer_code') or '').strip()
    cid=str(customer.get('id') or '').strip()
    if not email or '@' not in email or not code.startswith('CUS_') or not cid.isdecimal() or int(cid)<=0:
        die('Incomplete provider subscription customer identity; cannot establish scope.')
    return email,{code,cid}


def list_all_paystack_subscriptions():
    # GET only; no charges, cancellation or customer modifications. Full pagination
    # is required because a customer lookup may fail for legacy identifiers.
    secret=os.getenv('PAYSTACK_SECRET_KEY','').strip()
    if not secret: die('PAYSTACK_SECRET_KEY is not configured.')
    if not secret.startswith('sk_live_'):
        die('This reviewed live-payment reset requires the correct Paystack live integration key.')
    rows=[]; seen=set(); expected=None
    for page in range(1,1001):
        response=requests.get('https://api.paystack.co/subscription',
            params={'perPage':100,'page':page},headers={'Authorization':'Bearer '+secret},timeout=15)
        if response.status_code!=200: die('Paystack subscription inventory request failed: HTTP '+str(response.status_code))
        payload=response.json()
        if not isinstance(payload,dict) or payload.get('status') is not True or not isinstance(payload.get('data'),list):
            die('Invalid Paystack subscription inventory response.')
        meta=payload.get('meta')
        if not isinstance(meta,dict): die('Subscription inventory pagination is missing.')
        total=meta.get('total'); pages=meta.get('pageCount'); current=meta.get('page'); per_page=meta.get('perPage')
        if any(type(v) is not int for v in (total,pages,current,per_page)) or total<0 or pages<0 or current!=page or per_page<=0:
            die('Invalid subscription inventory pagination.')
        if pages not in ({0,1} if total==0 else {(total+per_page-1)//per_page}):
            die('Inconsistent subscription inventory page count.')
        signature=(total,pages,per_page)
        if expected is None: expected=signature
        if signature!=expected: die('Subscription inventory changed during pagination; retry.')
        batch=payload['data']
        if len(batch)!=min(per_page,max(0,total-(page-1)*per_page)):
            die('Incomplete subscription inventory page.')
        for row in batch:
            if not isinstance(row,dict): die('Invalid subscription inventory entry.')
            code=row.get('subscription_code')
            if not isinstance(code,str) or not code.startswith('SUB_') or code in seen:
                die('Missing or duplicate subscription inventory code.')
            seen.add(code); rows.append(row)
        if page>=pages:
            if len(rows)!=total: die('Incomplete subscription inventory.')
            return rows
    die('Subscription inventory exceeded the administrative pagination limit.')


def verify_stopped_subscription(state, code):
    raw=state.raw
    if (not isinstance(raw,dict) or raw.get('subscription_code')!=code
            or state.provider_subscription_id!=code):
        die('Exact subscription lookup mismatch: '+code)
    email,_=customer_identity(raw.get('customer'))
    if email not in EMAILS: die('Subscription customer outside test scope: '+code)
    if not state.cancel_at_period_end or str(raw.get('status') or '').lower() not in (
            'non-renewing','cancelled','canceled','complete','completed'):
        die('Native subscription is not confirmed stopped: '+code)


def verify_subscription_inventory(ps, customer_codes, known_subscriptions):
    identities={str(x).strip() for x in customer_codes if x}
    missing=set()
    # Lookups by email/code add aliases; numeric IDs are covered by list matching.
    for lookup in sorted(set(EMAILS)|{x for x in identities if not x.isdecimal()}):
        try: customer=ps._fetch_customer(lookup)
        except PaystackCustomerNotFoundError:
            missing.add(lookup)
            print('Customer lookup not found (checking complete subscription inventory):',lookup)
            continue
        email,aliases=customer_identity(customer)
        if email not in EMAILS or (lookup in EMAILS and email!=lookup) or (lookup not in EMAILS and lookup not in aliases):
            die('Provider customer identity mismatch: '+lookup)
        identities.update(aliases)
    if any(not (x.startswith('CUS_') or x.isdecimal() or x in EMAILS) for x in identities):
        die('Unexpected historical customer identifier; review before reset.')
    rows=list_all_paystack_subscriptions()
    relevant=set(); known=set(known_subscriptions)
    for row in rows:
        code=row['subscription_code']
        email,aliases=customer_identity(row.get('customer'))
        if code in known or email in EMAILS or aliases & identities:
            if email not in EMAILS:
                die('Subscription matched historical identifier but has an outside customer: '+code)
            relevant.add(code)
    if known-relevant:
        die('Known subscription absent from complete provider inventory: '+', '.join(sorted(known-relevant)))
    # Exact retrieval and outside-binding checks are performed on EVERY relevant
    # subscription in prove_safe, including provider-only ones, before mutation.
    print('Complete Paystack subscription inventory checked:',len(rows),'records; in scope:',len(relevant))
    print('Unresolved direct customer lookups:',len(missing),'(not treated as proof of closure)')
    return relevant


def prove_safe(cur, data, ids, conn, *, accept_test_expenses=False, retire_legacy=False):
    ps=PaystackBillingProvider(); customer_codes=set(); subscriptions=set(); closed=[]; expenses={}; retired={}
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
            if p.provider_reference!=ref or (p.email or '').lower() != (c.get('email') or '').lower() or (p.email or '').lower() not in EMAILS: die('Transaction has unexpected ownership.')
            if p.user_id and p.user_id!=c['user_id']: die('Transaction subject mismatch.')
            if p.provider_customer_id: customer_codes.add(str(p.provider_customer_id))
            # A historical transaction can expose a numeric ID even when its old
            # customer code cannot be fetched directly.
            tx_customer=(p.raw.get('data') or {}).get('customer')
            if isinstance(tx_customer,dict):
                if tx_customer.get('id') is not None: customer_codes.add(str(tx_customer['id']))
                if tx_customer.get('customer_code'): customer_codes.add(str(tx_customer['customer_code']))
            if p.provider_subscription_id:
                if not p.provider_subscription_id.startswith('SUB_'): die('Unknown subscription identifier.')
                subscriptions.add(p.provider_subscription_id)
        if retire_legacy and c['id'] in REVIEWED_LEGACY and outcome=='success':
            die('Previously unconfirmed checkout now reports success: '+str(c['id']))
        if outcome=='success':
            if type(p.amount) is not int or p.amount<=0 or p.currency!='NGN' or (c.get('paystack_amount_kobo') is not None and p.amount!=c['paystack_amount_kobo']): die('Payment contract mismatch.')
            fulfilled=c['status']=='completed' and bool(c.get('provider_subscription_id'))
            if not fulfilled and not ps.full_refund_confirmed(p):
                if (not accept_test_expenses or c['id'] not in ACCEPTED_TEST_EXPENSES
                        or (c['id'] not in (92,98) and not retire_legacy)):
                    die('Verified unfulfilled payment needs a processed full refund: checkout '+str(c['id']))
                expenses[c['id']] = verify_test_expense(c,p,ps)
        elif outcome not in ('expired','reversed'):
            if not paystack_checkout_is_closed(p,c.get('paystack_submitted_at'),paystack_safe_timeout(ps.payment_session_timeout(),c.get('paystack_timeout_seconds'))):
                if not retire_legacy or c['id'] not in REVIEWED_LEGACY:
                    die('Payment not conclusively closed: checkout '+str(c['id']))
                retired[c['id']] = verify_legacy_retirement(c,p)
                continue
        closed.append(c['id'])
    # Independently enumerate the complete subscription inventory, including any
    # orphan subscriptions with a missing customer lookup. Do not assume a 404
    # means there are no subscriptions. Preserve the direct exact-code checks below.
    subscriptions = verify_subscription_inventory(ps, customer_codes, subscriptions)
    for code in sorted(subscriptions):
        cur.execute('''SELECT user_id FROM user_subscriptions WHERE provider='paystack' AND provider_subscription_id=%s
          UNION ALL SELECT o.owner_user_id FROM organization_subscriptions s JOIN organizations o ON o.id=s.organization_id
          WHERE s.provider='paystack' AND s.provider_subscription_id=%s''',(code,code))
        if any(x['user_id'] not in ids for x in cur.fetchall()): die('Subscription has an outside binding.')
        cur.execute("SELECT 1 FROM billing_checkout_sessions WHERE provider='paystack' AND provider_subscription_id=%s AND user_id NOT LIKE 'deleted:%%' AND NOT(user_id=ANY(%s)) LIMIT 1",(code,ids))
        if cur.fetchone(): die('Subscription has an outside checkout binding.')
        state=ps.retrieve_subscription(code)
        verify_stopped_subscription(state, code)
        print('Verified stopped subscription:',code,'|',state.status)
    return closed,subscriptions,expenses,retired

def detach(cur,data,ids,closed,subscriptions,expenses,retired):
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
    # Preserve an explicit financial disposition on the archived checkout itself.
    # Never fabricate a refund, paid entitlement, or settlement timestamp.
    for checkout_id, evidence in expenses.items():
        cur.execute("""UPDATE billing_checkout_sessions SET status='cancelled',
            verified_transaction_id=%s, verified_paid_at=%s, verified_customer_id=%s,
            raw_response=jsonb_build_object('test_expense_resolution',jsonb_build_object(
                'disposition','owner_accepted_test_expense','refund_issued',false,
                'amount_kobo',%s::integer,'currency',%s::text,'recorded_at',NOW())),updated_at=NOW()
            WHERE id=%s AND user_id LIKE 'deleted:billing-test:%%' AND paystack_settled_at IS NULL""",
            (evidence['transaction_id'],evidence['paid_at'],evidence['customer_id'],
             evidence['amount_kobo'],evidence['currency'],checkout_id))
        if cur.rowcount!=1: die('Test expense archive verification failed; rolling back.')
    # Local retirement is not proof of provider closure. Preserve its separate disposition.
    for checkout_id,evidence in retired.items():
        cur.execute("""UPDATE billing_checkout_sessions SET status='cancelled',
            raw_response=jsonb_build_object('test_checkout_retirement',%s::jsonb,
                'recorded_at',NOW()),updated_at=NOW()
            WHERE id=%s AND user_id LIKE 'deleted:billing-test:%%'
                AND paystack_settled_at IS NULL AND verified_paid_at IS NULL""",
            (json.dumps(evidence),checkout_id))
        if cur.rowcount!=1: die('Historical retirement archive verification failed; rolling back.')
    # No application documents, users, orgs, memberships, or lifecycle rows deleted.

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    modes=ap.add_mutually_exclusive_group()
    modes.add_argument('--apply',action='store_true')
    modes.add_argument('--verify-only',action='store_true',help='Run all safety checks without detaching records')
    modes.add_argument('--audit-retired',action='store_true',help='Read-only check of all 44 historical references for late payments')
    ap.add_argument('--retire-reviewed-legacy',action='store_true',help='Accept local retirement of exactly the reviewed legacy rows despite unconfirmed closure')
    ap.add_argument('--approved-subjects',help='Path to reviewed JSON array')
    ap.add_argument('--accept-test-expenses',action='store_true',help='Accept verified 92 and 98; with reviewed retirement also 34,37,38')
    ap.add_argument('--confirm',help='Required exact confirmation phrase for verified reset')
    args=ap.parse_args()
    if args.audit_retired:
        audit_retired();return
    if args.retire_reviewed_legacy and not args.accept_test_expenses:
        die("Retirement requires explicit approval of the five test expenses.")
    with get_db() as conn,conn.cursor(row_factory=dict_row) as cur:
        ids=discover(cur);data=inspect(cur,ids);report(data,ids)
    if not args.apply and not args.verify_only:
        print('PREVIEW ONLY: no mutation performed.');return
    required = ('VERIFIED-CANCELLED-TEST-EXPENSES-BACKED-UP' if args.accept_test_expenses
                else 'VERIFIED-CANCELLED-REFUNDED-BACKED-UP')
    if args.retire_reviewed_legacy:
        required='ACCEPT-500-NGN-AND-44-UNCONFIRMED-TEST-CHECKOUTS-BACKED-UP'
        if ids!=REVIEWED_SUBJECTS: die('Historical retirement requires the exact reviewed 25 identities.')
    if args.confirm!=required or not args.approved_subjects:
        die('Approval, backup and provider reconciliation are required.')
    with open(args.approved_subjects,encoding='utf-8') as f: approved=json.load(f)
    if not isinstance(approved,list) or not all(isinstance(x,str) for x in approved) or not ids or sorted(set(approved))!=ids:
        die('Discovery differs from the reviewed exact-subject list.')
    with get_db() as conn,conn.cursor(row_factory=dict_row) as cur:
        for subject in ids:
            lock_account_lifecycle(conn,subject)
        if discover(cur)!=ids: die('Identity inventory changed.')
        data=inspect(cur,ids)
        closed,subs,expenses,retired=prove_safe(cur,data,ids,conn,accept_test_expenses=args.accept_test_expenses,
            retire_legacy=args.retire_reviewed_legacy)
        if args.retire_reviewed_legacy:
            if set(expenses)!=set(ACCEPTED_TEST_EXPENSES) or set(retired)!=set(REVIEWED_LEGACY):
                die('Reviewed disposition inventory changed; reconcile before proceeding.')
            if len(data['checkouts'])!=77 or len(data['personal'])!=24 or len(data['orgs'])!=8:
                die('Reviewed billing inventory changed; review a new preview.')
            print('Reviewed for local retirement, provider closure unconfirmed:',len(retired))
            print('Verified accepted test expenses (NGN):',sum(e['amount_kobo'] for e in expenses.values())/100)
            print('WARNING: late payments remain possible; use --audit-retired and monitor Paystack.')
        print('Verified test-expense checkout IDs:', sorted(expenses))
        if args.verify_only:
            print('VERIFICATION PASSED: no billing records changed.');return
        detach(cur,data,ids,closed,subs,expenses,retired)
    print('Billing bindings detached; transaction references and explicit dispositions retained. Review post-reset state before Auth0 deletion.')

if __name__=='__main__': main()

-- Read-only discovery from local checkout email history. Auth0 lookup is performed
-- separately by reset_test_billing.py; do not interpret these rows as ownership proof.
BEGIN TRANSACTION READ ONLY;
WITH subjects AS (
 SELECT DISTINCT user_id FROM billing_checkout_sessions
 WHERE lower(email) IN ('awesomeosom10@gmail.com','akan.a.osom@gmail.com','akan.osom@stu.cu.edu.ng','icy.dan10@gmail.com','esenowo@hotmail.com')
 AND user_id NOT LIKE 'deleted:%'
)
SELECT c.id,c.user_id,c.email,c.target_plan,c.operation,c.status,c.provider_reference,
 c.provider_customer_id,c.provider_subscription_id,c.paystack_plan_code,c.paystack_amount_kobo,
 c.paystack_settled_at,c.verified_paid_at,c.recovery_error
FROM billing_checkout_sessions c JOIN subjects s USING(user_id) ORDER BY c.user_id,c.id;
ROLLBACK;

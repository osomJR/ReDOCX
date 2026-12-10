BEGIN;
SELECT pg_advisory_xact_lock(hashtext('redocx:migration:032'));
ALTER TABLE billing_checkout_sessions
    ADD COLUMN IF NOT EXISTS verified_transaction_id TEXT,
    ADD COLUMN IF NOT EXISTS verified_paid_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS verified_customer_id TEXT,
    ADD COLUMN IF NOT EXISTS recovery_attempts INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS recovery_next_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS recovery_error TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS ux_redocx_paystack_initial_reference
    ON billing_checkout_sessions(provider_reference)
    WHERE provider='paystack' AND operation='checkout' AND provider_reference IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_redocx_paystack_initial_transaction
    ON billing_checkout_sessions(verified_transaction_id)
    WHERE provider='paystack' AND operation='checkout' AND verified_transaction_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_redocx_paystack_initial_recovery
    ON billing_checkout_sessions(recovery_next_at, id)
    WHERE provider='paystack' AND operation='checkout' AND paystack_settled_at IS NULL
      AND status IN ('created','started','failed','expired');
CREATE TABLE IF NOT EXISTS billing_identity_guard (
    user_id TEXT PRIMARY KEY,
    auth0_created_at TIMESTAMPTZ,
    blocked_at TIMESTAMPTZ,
    reason TEXT,
    checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS billing_initial_subscription_claims (
    subscription_digest TEXT PRIMARY KEY,
    checkout_id BIGINT NOT NULL UNIQUE REFERENCES billing_checkout_sessions(id),
    claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Backfill only historical completed purchases with an unambiguous real SUB code.
-- Ambiguous history aborts the migration instead of silently selecting a winner.
INSERT INTO billing_initial_subscription_claims(subscription_digest,checkout_id)
SELECT encode(digest(convert_to(provider_subscription_id,'UTF8'),'sha256'),'hex'),id FROM billing_checkout_sessions
WHERE provider='paystack' AND operation='checkout' AND status='completed'
  AND left(provider_subscription_id,4)='SUB_'
ON CONFLICT (subscription_digest) DO NOTHING;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM billing_checkout_sessions WHERE provider='paystack' AND operation='checkout'
    AND status='completed' AND left(provider_subscription_id,4)='SUB_'
    GROUP BY provider_subscription_id HAVING count(*)>1) THEN
    RAISE EXCEPTION 'Duplicate historical Paystack initial subscription bindings: reconcile before migration';
 END IF;
END $$;
COMMIT;

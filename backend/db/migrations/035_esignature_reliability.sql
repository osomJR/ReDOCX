BEGIN;
-- Apply after 034. Use the next unused migration number if 035 is occupied
ALTER TABLE esignature_tokens ADD COLUMN IF NOT EXISTS purpose TEXT;
-- Existing completed envelopes required all signers to sign; remaining valid
-- unused tokens are their completion links. Old invalid/used links stay invalid.
UPDATE esignature_tokens t SET purpose=CASE WHEN e.status='completed' AND t.used_at_iso IS NULL
    AND t.revoked_at_iso IS NULL THEN 'complete' ELSE 'sign' END
FROM esignature_envelopes e WHERE e.envelope_id=t.envelope_id AND t.purpose IS NULL;
ALTER TABLE esignature_tokens ALTER COLUMN purpose SET DEFAULT 'sign';
ALTER TABLE esignature_tokens ALTER COLUMN purpose SET NOT NULL;
ALTER TABLE esignature_tokens DROP CONSTRAINT IF EXISTS chk_esignature_token_purpose;
ALTER TABLE esignature_tokens ADD CONSTRAINT chk_esignature_token_purpose CHECK (purpose IN ('sign','complete'));
CREATE TABLE IF NOT EXISTS esignature_notification_outbox (
    token_id TEXT PRIMARY KEY REFERENCES esignature_tokens(token_id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    envelope_id TEXT NOT NULL REFERENCES esignature_envelopes(envelope_id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    recipient_email TEXT NOT NULL,
    purpose TEXT NOT NULL CHECK (purpose IN ('sign','complete')),
    payload JSONB NOT NULL,
    status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sending','retry','accepted','failed','cancelled')),
    attempts INTEGER NOT NULL DEFAULT 0,
    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    lease_id TEXT,
    lease_until TIMESTAMPTZ,
    provider_message_id TEXT,
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_esignature_outbox_due ON esignature_notification_outbox(status,next_attempt_at);
CREATE INDEX IF NOT EXISTS idx_esignature_outbox_envelope ON esignature_notification_outbox(envelope_id);
ALTER TABLE esignature_tokens ADD COLUMN IF NOT EXISTS submission_fingerprint CHAR(64);
ALTER TABLE esignature_tokens ADD COLUMN IF NOT EXISTS submission_result JSONB;
CREATE TABLE IF NOT EXISTS esignature_rate_buckets (
    scope TEXT NOT NULL, window_start TIMESTAMPTZ NOT NULL, hits INTEGER NOT NULL,
    PRIMARY KEY(scope,window_start)
);
CREATE INDEX IF NOT EXISTS idx_esignature_rate_expiry ON esignature_rate_buckets(window_start);
CREATE TABLE IF NOT EXISTS esignature_idempotency (
    owner_user_id TEXT NOT NULL,
    organization_scope TEXT NOT NULL DEFAULT '',
    request_key TEXT NOT NULL,
    fingerprint CHAR(64) NOT NULL,
    envelope_id TEXT NOT NULL REFERENCES esignature_envelopes(envelope_id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    response_json JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (owner_user_id,organization_scope,request_key)
);
CREATE INDEX IF NOT EXISTS idx_esignature_owner_scope ON esignature_envelopes ((state_json->>'owner_user_id'),(COALESCE(state_json->>'owner_organization_id','')),created_at DESC);
-- Application saves are append-only. Prevent updates to hashed historical rows;
-- leave authorized retention/account deletion and pre-027 hash backfill intact.
CREATE OR REPLACE FUNCTION esignature_guard_audit_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.event_hash IS NOT NULL THEN
    RAISE EXCEPTION 'Hashed e-signature audit rows are immutable';
  END IF;
  IF (to_jsonb(NEW)-'event_hash'-'previous_event_hash') IS DISTINCT FROM
     (to_jsonb(OLD)-'event_hash'-'previous_event_hash') THEN
    RAISE EXCEPTION 'Historical e-signature audit evidence cannot be rewritten';
  END IF;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS esignature_audit_guard_update ON esignature_audit_events;
CREATE TRIGGER esignature_audit_guard_update BEFORE UPDATE ON esignature_audit_events
FOR EACH ROW EXECUTE FUNCTION esignature_guard_audit_update();
COMMIT;

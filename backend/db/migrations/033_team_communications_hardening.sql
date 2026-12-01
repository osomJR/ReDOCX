-- Forward migration. Run once in a maintenance window after 032, before backend code.
-- No historical migration is edited. Existing tenant mismatches fail validation.
BEGIN;
SELECT pg_advisory_xact_lock(hashtext('redocx:migration:033_team_communications_hardening'));
LOCK TABLE organization_members, conversation_members, conversation_messages IN SHARE ROW EXCLUSIVE MODE;
ALTER TABLE organization_members ADD COLUMN invitation_expires_at TIMESTAMPTZ;
UPDATE organization_members SET invited_at=COALESCE(invited_at,created_at),
    invitation_expires_at=COALESCE(invited_at,created_at)+interval '7 days'
    WHERE status='invited';
UPDATE organization_members SET status='removed' WHERE status='invited' AND invitation_expires_at<=clock_timestamp();
CREATE FUNCTION redocx_invitation_expiry() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.status='invited' THEN
        IF TG_OP='INSERT' THEN
            NEW.invited_at:=COALESCE(NEW.invited_at,clock_timestamp());
            NEW.invitation_expires_at:=NEW.invited_at+interval '7 days';
        ELSIF OLD.status IS DISTINCT FROM 'invited' OR OLD.invited_at IS DISTINCT FROM NEW.invited_at THEN
            NEW.invited_at:=COALESCE(NEW.invited_at,clock_timestamp());
            NEW.invitation_expires_at:=NEW.invited_at+interval '7 days';
        END IF;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_redocx_invitation_expiry BEFORE INSERT OR UPDATE ON organization_members
FOR EACH ROW EXECUTE FUNCTION redocx_invitation_expiry();
ALTER TABLE organization_members ADD CONSTRAINT ck_redocx_invitation_expiry CHECK(status<>'invited' OR (invited_at IS NOT NULL AND invitation_expires_at IS NOT NULL AND invitation_expires_at>invited_at));
CREATE INDEX ix_redocx_pending_invite_expiry ON organization_members(organization_id,invitation_expires_at) WHERE status='invited';
CREATE TABLE team_invitation_attempts (
    id BIGSERIAL PRIMARY KEY, actor_user_id TEXT NOT NULL,
    organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX ix_team_invitation_attempts_actor ON team_invitation_attempts(actor_user_id,created_at);
CREATE TABLE team_invitation_receipts (
    invitation_id BIGINT NOT NULL REFERENCES organization_members(id) ON DELETE CASCADE,
    invited_at TIMESTAMPTZ NOT NULL, recipient_user_id TEXT NOT NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY(invitation_id,invited_at,recipient_user_id)
);
CREATE INDEX ix_team_invitation_receipts_recipient ON team_invitation_receipts(recipient_user_id);

-- Tenant scope is enforced independently of endpoint authorization. Validate
-- all existing data in the transaction; do not silently repair mismatches.
CREATE UNIQUE INDEX IF NOT EXISTS uq_redocx_conversation_org ON organization_conversations(id,organization_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_redocx_message_scope ON conversation_messages(id,conversation_id,organization_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_call_sessions_id_organization ON call_sessions(id,organization_id);
ALTER TABLE conversation_members ADD CONSTRAINT fk_redocx_member_conversation_scope FOREIGN KEY(conversation_id,organization_id) REFERENCES organization_conversations(id,organization_id) ON DELETE CASCADE;
ALTER TABLE conversation_messages ADD CONSTRAINT fk_redocx_message_conversation_scope FOREIGN KEY(conversation_id,organization_id) REFERENCES organization_conversations(id,organization_id) ON DELETE CASCADE;
ALTER TABLE conversation_message_attachments ADD CONSTRAINT fk_redocx_attachment_message_scope FOREIGN KEY(message_id,conversation_id,organization_id) REFERENCES conversation_messages(id,conversation_id,organization_id) ON DELETE CASCADE;
-- PostgreSQL 15+ permits clearing only conversation_id on conversation deletion.
-- The existing single-column FK already clears conversation_id; defer scope
-- checking until the transaction ends to avoid trigger-order dependence.
ALTER TABLE call_sessions ADD CONSTRAINT fk_redocx_call_conversation_scope FOREIGN KEY(conversation_id,organization_id) REFERENCES organization_conversations(id,organization_id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE call_participants ADD CONSTRAINT fk_redocx_call_participant_scope FOREIGN KEY(call_session_id,organization_id) REFERENCES call_sessions(id,organization_id) ON DELETE CASCADE;

-- Current membership interval is reset on re-entry, not on harmless profile refresh.
CREATE FUNCTION redocx_current_membership_interval() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.status IS DISTINCT FROM 'active' AND NEW.status='active' THEN
        NEW.joined_at:=clock_timestamp(); NEW.removed_at:=NULL;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_redocx_current_membership_interval BEFORE UPDATE OF status ON conversation_members
FOR EACH ROW EXECUTE FUNCTION redocx_current_membership_interval();

-- Global SERIAL IDs are allocated before commit and are not safe replay cursors.
-- Assign a per-organization sequence using a transactional row update. Writers
-- for one organization cannot commit sequence N+1 before sequence N commits.
ALTER TABLE conversation_messages ADD COLUMN replay_sequence BIGINT;
WITH ranked AS (SELECT id,row_number() OVER(PARTITION BY organization_id ORDER BY id) AS seq FROM conversation_messages)
UPDATE conversation_messages m SET replay_sequence=ranked.seq FROM ranked WHERE ranked.id=m.id;
ALTER TABLE conversation_messages ALTER COLUMN replay_sequence SET NOT NULL;
CREATE UNIQUE INDEX uq_redocx_message_replay ON conversation_messages(organization_id,replay_sequence);
CREATE TABLE team_message_replay_sequences (organization_id BIGINT PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE, last_sequence BIGINT NOT NULL CHECK(last_sequence>=0));
INSERT INTO team_message_replay_sequences(organization_id,last_sequence) SELECT organization_id,MAX(replay_sequence) FROM conversation_messages GROUP BY organization_id;
CREATE FUNCTION redocx_message_write_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.message_type IN ('text','attachment') THEN
        -- Row locks make the authorization check and insertion linearizable
        -- with status changes. These are secondary to application checks.
        PERFORM 1 FROM organization_subscriptions WHERE organization_id=NEW.organization_id AND plan IN ('business','enterprise') FOR SHARE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Paid organization required' USING ERRCODE='23514'; END IF;
        PERFORM 1 FROM organization_members WHERE organization_id=NEW.organization_id AND user_id=NEW.sender_user_id AND status='active' FOR SHARE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Active organization membership required' USING ERRCODE='23514'; END IF;
        PERFORM 1 FROM organization_conversations WHERE id=NEW.conversation_id AND organization_id=NEW.organization_id AND status='active' FOR NO KEY UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Active conversation required' USING ERRCODE='23514'; END IF;
        PERFORM 1 FROM conversation_members WHERE conversation_id=NEW.conversation_id AND organization_id=NEW.organization_id AND user_id=NEW.sender_user_id AND status='active' FOR SHARE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Active conversation membership required' USING ERRCODE='23514'; END IF;
    END IF;
    INSERT INTO team_message_replay_sequences(organization_id,last_sequence) VALUES(NEW.organization_id,1)
    ON CONFLICT(organization_id) DO UPDATE SET last_sequence=team_message_replay_sequences.last_sequence+1
    RETURNING last_sequence INTO NEW.replay_sequence;
    NEW.created_at:=clock_timestamp();
    RETURN NEW;
END $$;
CREATE TRIGGER trg_redocx_message_write_guard BEFORE INSERT ON conversation_messages FOR EACH ROW EXECUTE FUNCTION redocx_message_write_guard();

-- Dedicated staged transport, same private S3-compatible Railway bucket, with
-- a separate prefix and single-use, owner/tenant/conversation-bound tickets.
CREATE TABLE team_attachment_upload_tickets (
    id UUID PRIMARY KEY, organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    conversation_id BIGINT NOT NULL, user_id TEXT NOT NULL,
    manifest JSONB NOT NULL CHECK(jsonb_typeof(manifest)='array'),
    total_bytes BIGINT NOT NULL CHECK(total_bytes>0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    expires_at TIMESTAMPTZ NOT NULL, cleanup_at TIMESTAMPTZ NOT NULL,
    claimed_at TIMESTAMPTZ, cleaned_at TIMESTAMPTZ,
    CONSTRAINT fk_redocx_stage_scope FOREIGN KEY(conversation_id,organization_id) REFERENCES organization_conversations(id,organization_id) ON DELETE CASCADE
);
CREATE INDEX ix_team_stage_cleanup ON team_attachment_upload_tickets(cleanup_at) WHERE cleaned_at IS NULL;
CREATE INDEX ix_team_stage_owner ON team_attachment_upload_tickets(user_id,created_at);
CREATE TABLE team_recording_early_events (
    event_id TEXT PRIMARY KEY, egress_id TEXT NOT NULL, room_name TEXT NOT NULL,
    event_type TEXT NOT NULL, status_text TEXT NOT NULL, failed BOOLEAN NOT NULL,
    file_size BIGINT, provider_created_at TIMESTAMPTZ NOT NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX ix_team_recording_early_egress ON team_recording_early_events(egress_id,provider_created_at);
COMMIT;

BEGIN;

ALTER TABLE call_participants ADD COLUMN IF NOT EXISTS admission_expires_at timestamptz;
-- Pre-release tokens were limited to at most 30 minutes by get_livekit_config().
UPDATE call_participants SET admission_expires_at = token_issued_at + interval '30 minutes'
WHERE status = 'connecting' AND admission_expires_at IS NULL AND token_issued_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_team_call_pending_admission ON call_participants(call_session_id, admission_expires_at)
    WHERE status = 'connecting';

ALTER TABLE team_notification_outbox ADD COLUMN IF NOT EXISTS delivered_endpoint_hashes
    TEXT[] NOT NULL DEFAULT '{}';

CREATE INDEX IF NOT EXISTS idx_team_call_notices_recipient
    ON team_notification_outbox (organization_id, recipient_user_id, id DESC)
    WHERE event_type IN ('call_link.created', 'call_link.reminder', 'call_link.cancelled');

CREATE OR REPLACE FUNCTION redocx_queue_schedule_notices(
    meeting organization_call_links, only_member text DEFAULT NULL, reminders_only boolean DEFAULT false
) RETURNS void LANGUAGE sql AS $fn$
    INSERT INTO team_notification_outbox
        (organization_id, recipient_user_id, event_type, event_key, payload, available_at)
    SELECT ($1).organization_id, m.user_id, n.kind,
           n.kind || ':' || ($1).id::text || ':' || m.user_id,
           jsonb_build_object('type', n.kind, 'organization_id', ($1).organization_id,
                              'public_id', ($1).public_id, 'scheduled_start_at', ($1).scheduled_start_at,
                              'notice_at', n.notify_at, 'expires_at', n.expires_at),
           n.notify_at
    FROM organization_members m
    CROSS JOIN LATERAL (
        VALUES
          ('call_link.created', ($1).created_at, ($1).scheduled_start_at - interval '15 minutes'),
          ('call_link.reminder', greatest(($1).created_at, ($1).scheduled_start_at - interval '15 minutes'),
             ($1).scheduled_start_at + ($1).duration_minutes * interval '1 minute'),
          ('call_link.cancelled', ($1).cancelled_at, ($1).cancelled_at + interval '1 day')
    ) AS n(kind, notify_at, expires_at)
    WHERE m.organization_id = ($1).organization_id AND m.status = 'active'
      AND (only_member IS NULL OR m.user_id = only_member)
      AND (NOT reminders_only OR n.kind = 'call_link.reminder')
      AND n.expires_at > now()
      AND ((($1).status IN ('scheduled','active') AND n.kind = 'call_link.reminder')
        OR (($1).status IN ('scheduled','active') AND n.kind = 'call_link.created'
            AND m.user_id <> ($1).created_by_user_id)
        OR (($1).status = 'cancelled' AND n.kind = 'call_link.cancelled'
            AND m.user_id IS DISTINCT FROM ($1).cancelled_by_user_id))
    ON CONFLICT (event_key) DO NOTHING;
$fn$;

CREATE OR REPLACE FUNCTION redocx_notify_schedule_change()
RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
    IF TG_OP = 'INSERT' THEN
        PERFORM redocx_queue_schedule_notices(NEW::organization_call_links);
    ELSIF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM NEW.status THEN
        PERFORM redocx_queue_schedule_notices(NEW::organization_call_links);
    END IF;
    RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_redocx_notify_schedule_change ON organization_call_links;
CREATE TRIGGER trg_redocx_notify_schedule_change
AFTER INSERT OR UPDATE OF status ON organization_call_links
FOR EACH ROW EXECUTE FUNCTION redocx_notify_schedule_change();

CREATE OR REPLACE FUNCTION redocx_remind_new_team_member()
RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF OLD.status = NEW.status THEN RETURN NEW; END IF;
    END IF;
    PERFORM redocx_queue_schedule_notices(l, NEW.user_id, true)
        FROM organization_call_links l
        WHERE l.organization_id = NEW.organization_id AND l.status IN ('scheduled','active')
          AND l.scheduled_start_at + l.duration_minutes * interval '1 minute' > now();
    RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_redocx_remind_new_member ON organization_members;
CREATE TRIGGER trg_redocx_remind_new_member AFTER INSERT OR UPDATE OF status
ON organization_members FOR EACH ROW WHEN (NEW.status = 'active')
EXECUTE FUNCTION redocx_remind_new_team_member();

-- Existing meetings receive their remaining reminder, never a retroactive creation alert.
DO $fn$
DECLARE meeting organization_call_links;
BEGIN
    FOR meeting IN SELECT * FROM organization_call_links
        WHERE status IN ('scheduled','active')
          AND scheduled_start_at + duration_minutes * interval '1 minute' > now()
    LOOP
        PERFORM redocx_queue_schedule_notices(meeting, NULL, true);
    END LOOP;
END;
$fn$;

COMMIT;

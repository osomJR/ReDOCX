-- Repair migration 025's cross-table trigger record-field access.
-- Apply after 033; leaves all constraints and existing rows intact.
BEGIN;
SELECT pg_advisory_xact_lock(hashtext('redocx:migration:034_team_call_scope_hotfix'));
CREATE OR REPLACE FUNCTION enforce_organization_call_link_scope()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    -- Branch by table BEFORE evaluating any field unique to that table.
    IF TG_TABLE_NAME = 'call_sessions' THEN
        IF NEW.call_link_id IS NOT NULL THEN
            IF NOT EXISTS (
                SELECT 1 FROM organization_call_links AS link
                WHERE link.id = NEW.call_link_id
                  AND link.organization_id = NEW.organization_id
            ) THEN
                RAISE EXCEPTION 'call link and call session must belong to the same organization'
                    USING ERRCODE = '23514';
            END IF;
        END IF;
    ELSIF TG_TABLE_NAME = 'organization_call_links' THEN
        IF NEW.active_call_session_id IS NOT NULL THEN
            IF NOT EXISTS (
                SELECT 1 FROM call_sessions AS call
                WHERE call.id = NEW.active_call_session_id
                  AND call.organization_id = NEW.organization_id
            ) THEN
                RAISE EXCEPTION 'active call and call link must belong to the same organization'
                    USING ERRCODE = '23514';
            END IF;
        END IF;
    ELSE
        RAISE EXCEPTION 'Unexpected table for call scope trigger: %', TG_TABLE_NAME;
    END IF;
    RETURN NEW;
END;
$$;
COMMIT;

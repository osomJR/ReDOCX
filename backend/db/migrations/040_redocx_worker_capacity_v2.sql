-- Run after 032 and 036. 037 is the separate compatibility journal.
-- No change to the configured active limit, budgets, plan or rate limits.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
SELECT pg_advisory_xact_lock(hashtext('redocx:processing-job-ledger:v1'));
ALTER TABLE public.redocx_job_control_v1
    DROP CONSTRAINT redocx_job_control_v1_max_active_check,
    ADD CONSTRAINT redocx_job_control_v2_active_check CHECK(max_active BETWEEN 1 AND 4096);
CREATE TABLE public.redocx_queue_payload_v2(
    job_id uuid PRIMARY KEY REFERENCES public.redocx_job_ledger_v1(id) ON DELETE CASCADE,
    ticket uuid UNIQUE NOT NULL,
    authenticated_context bytea NOT NULL CHECK(octet_length(authenticated_context) BETWEEN 28 AND 131072),
    admitted boolean NOT NULL DEFAULT false,
    evidence jsonb,
    result bytea CHECK(octet_length(result)<=8388608),
    http_status int CHECK(http_status BETWEEN 200 AND 599),
    files uuid[] NOT NULL DEFAULT '{}',
    result_until timestamptz,
    erase_after timestamptz NOT NULL
);
CREATE INDEX redocx_payload_erase_v2 ON public.redocx_queue_payload_v2(erase_after);
CREATE TABLE public.redocx_execution_v2(
    id uuid PRIMARY KEY, job_id uuid NOT NULL, fence bigint NOT NULL,
    started_at timestamptz NOT NULL, stopped_at timestamptz,
    FOREIGN KEY(job_id,fence) REFERENCES public.redocx_job_attempt_v1(job_id,fence) ON DELETE CASCADE,
    CHECK(stopped_at IS NULL OR stopped_at>=started_at)
);
CREATE INDEX redocx_exec_job_v2 ON public.redocx_execution_v2(job_id,fence);
CREATE INDEX redocx_exec_start_v2 ON public.redocx_execution_v2(started_at);
CREATE INDEX redocx_active_scope_v2 ON public.redocx_job_ledger_v1(scope_id) INCLUDE(input_bytes)
    WHERE state IN ('running','reconcile_required');
CREATE INDEX redocx_terminal_v2 ON public.redocx_job_ledger_v1(updated_at) WHERE state IN ('failed','rejected','expired','cancelled','succeeded');
REVOKE ALL ON public.redocx_queue_payload_v2, public.redocx_execution_v2 FROM PUBLIC;

-- Hot paths run as one short statement per transaction. No network operation inside the lock.
-- Session isolation must be READ COMMITTED. All admissions and claims take the same control lock.
CREATE FUNCTION public.redocx_admit_v2(j uuid, who text, tenant text, tier text, kind text,
    token uuid, fingerprint text, ticket_id uuid, content_hash text, total bigint, ctx bytea,
    wait_s int, runtime_s int, owner_cap int, tenant_cap int)
RETURNS TABLE(job uuid, verdict text) LANGUAGE plpgsql SET search_path=pg_catalog, public
SET lock_timeout='3000ms' AS $$
DECLARE lim public.redocx_job_control_v1%ROWTYPE; old public.redocx_job_ledger_v1%ROWTYPE;
    used record; expiry timestamptz;
BEGIN
    SELECT * INTO STRICT lim FROM public.redocx_job_control_v1 WHERE id=1 FOR UPDATE;
    SELECT * INTO old FROM public.redocx_job_ledger_v1 WHERE owner_id=who AND idempotency_key=token;
    IF FOUND THEN
        RETURN QUERY SELECT old.id,CASE WHEN old.request_sha256=fingerprint THEN 'existing' ELSE 'conflict' END;
        RETURN;
    END IF;
    IF total<=0 OR total>lim.max_active_bytes THEN RETURN QUERY SELECT NULL::uuid,'size'; RETURN; END IF;
    SELECT count(*) AS n,coalesce(sum(input_bytes),0) AS b,count(*) FILTER(WHERE owner_id=who) AS own,
        count(*) FILTER(WHERE scope_id=tenant) AS org INTO used FROM public.redocx_job_ledger_v1
        WHERE state IN ('queued','running','reconcile_required');
    IF used.n>=lim.max_pending OR used.b+total>lim.max_pending_bytes OR used.own>=owner_cap OR used.org>=tenant_cap
        THEN RETURN QUERY SELECT NULL::uuid,'full'; RETURN; END IF;
    expiry := clock_timestamp()+wait_s*interval '1 second';
    UPDATE public.redocx_staged_uploads SET claimed=true,
        cleanup_at=greatest(cleanup_at,expiry+(runtime_s+600)*interval '1 second')
        WHERE id=ticket_id AND owner_id=who AND feature=kind AND total_bytes=total
        AND NOT claimed AND NOT cleaned AND expires_at>clock_timestamp();
    IF NOT FOUND THEN RETURN QUERY SELECT NULL::uuid,'ticket'; RETURN; END IF;
    INSERT INTO public.redocx_job_scope_v1(scope_id) VALUES(tenant) ON CONFLICT DO NOTHING;
    INSERT INTO public.redocx_job_ledger_v1(id,owner_id,scope_id,plan,feature,idempotency_key,
        request_sha256,manifest_id,manifest_sha256,input_bytes,expires_at)
        VALUES(j,who,tenant,tier,kind,token,fingerprint,ticket_id,content_hash,total,expiry);
    INSERT INTO public.redocx_queue_payload_v2(job_id,ticket,authenticated_context,erase_after)
        VALUES(j,ticket_id,ctx,expiry+(runtime_s+3600)*interval '1 second');
    RETURN QUERY SELECT j,'accepted';
END $$;

CREATE FUNCTION public.redocx_claim_v2(w uuid,kinds text[],lease_s int)
RETURNS SETOF public.redocx_job_ledger_v1 LANGUAGE plpgsql SET search_path=pg_catalog, public SET enable_nestloop TO off
SET lock_timeout='3000ms' AS $$
DECLARE lim public.redocx_job_control_v1%ROWTYPE; chosen public.redocx_job_ledger_v1%ROWTYPE;
    active int; bytes_used bigint;
BEGIN
    IF NOT EXISTS(SELECT 1 FROM public.redocx_job_ledger_v1
        WHERE state='queued' AND feature=ANY(kinds) AND available_at<=now() AND expires_at>now()) THEN RETURN; END IF;
    SELECT * INTO STRICT lim FROM public.redocx_job_control_v1 WHERE id=1 FOR UPDATE;
    SELECT count(*),coalesce(sum(input_bytes),0) INTO active,bytes_used FROM public.redocx_job_ledger_v1
        WHERE state IN ('running','reconcile_required');
    IF active>=lim.max_active THEN RETURN; END IF;
    SELECT q.* INTO chosen FROM public.redocx_job_ledger_v1 q
        JOIN public.redocx_queue_payload_v2 p ON p.job_id=q.id
        JOIN public.redocx_job_scope_v1 s ON s.scope_id=q.scope_id
        LEFT JOIN (SELECT scope_id,count(*) AS n FROM public.redocx_job_ledger_v1
                   WHERE state IN ('running','reconcile_required') GROUP BY scope_id) a ON a.scope_id=q.scope_id
        WHERE p.admitted AND q.state='queued' AND q.feature=ANY(kinds) AND q.available_at<=now() AND q.expires_at>clock_timestamp()
        AND NOT q.cancel_requested AND q.attempts<3 AND q.input_bytes<=lim.max_active_bytes-bytes_used
        AND coalesce(a.n,0)<CASE q.plan WHEN 'enterprise' THEN 16 WHEN 'business' THEN 8 WHEN 'personal' THEN 3 ELSE 1 END
        ORDER BY s.last_claimed_at NULLS FIRST,q.created_at,q.id LIMIT 1 FOR UPDATE OF q SKIP LOCKED;
    IF NOT FOUND THEN RETURN; END IF;
    UPDATE public.redocx_job_ledger_v1 SET state='running',phase='scanning',worker_id=w,attempts=attempts+1,
        fence=fence+1,lease_until=clock_timestamp()+lease_s*interval '1 second',updated_at=clock_timestamp()
        WHERE id=chosen.id AND expires_at>clock_timestamp() RETURNING * INTO chosen;
    IF NOT FOUND THEN RETURN; END IF;
    UPDATE public.redocx_job_scope_v1 SET last_claimed_at=clock_timestamp() WHERE scope_id=chosen.scope_id;
    INSERT INTO public.redocx_job_attempt_v1(job_id,fence,worker_id) VALUES(chosen.id,chosen.fence,w);
    RETURN NEXT chosen;
END $$;
REVOKE EXECUTE ON FUNCTION public.redocx_claim_v2(uuid,text[],integer) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.redocx_admit_v2(uuid,text,text,text,text,uuid,text,uuid,text,bigint,bytea,integer,integer,integer,integer) FROM PUBLIC;
COMMIT;

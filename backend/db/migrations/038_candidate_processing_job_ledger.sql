BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SELECT pg_advisory_xact_lock(hashtext('redocx:processing-job-ledger:v1'));
CREATE TABLE public.redocx_job_control_v1 (
    id smallint PRIMARY KEY CHECK(id = 1),
    max_active integer NOT NULL CHECK(max_active BETWEEN 1 AND 32),
    max_pending integer NOT NULL CHECK(max_pending BETWEEN 1 AND 10000),
    max_pending_bytes bigint NOT NULL CHECK(max_pending_bytes > 0),
    max_active_bytes bigint NOT NULL CHECK(max_active_bytes > 0),
    CHECK(max_active_bytes <= max_pending_bytes)
);
-- Conservative startup limits; byte reservations count INPUT only, not native RAM or scratch.
INSERT INTO public.redocx_job_control_v1 VALUES (1,1,1000,10737418240,1073741824);
CREATE TABLE public.redocx_job_scope_v1 (
    scope_id text PRIMARY KEY CHECK(length(scope_id) BETWEEN 1 AND 256),
    last_claimed_at timestamptz
);
CREATE TABLE public.redocx_job_ledger_v1 (
    id uuid PRIMARY KEY,
    owner_id text NOT NULL CHECK(length(owner_id) BETWEEN 1 AND 256),
    scope_id text NOT NULL REFERENCES public.redocx_job_scope_v1(scope_id),
    plan text NOT NULL CHECK(plan IN ('anonymous','free','personal','business','enterprise')),
    idempotency_key uuid NOT NULL,
    request_sha256 text NOT NULL CHECK(request_sha256 ~ '^[0-9a-f]{64}$'),
    feature text NOT NULL CHECK(feature ~ '^[a-z][a-z0-9_/-]{0,79}$'),
    manifest_id uuid NOT NULL,
    manifest_sha256 text NOT NULL CHECK(manifest_sha256 ~ '^[0-9a-f]{64}$'),
    input_bytes bigint NOT NULL CHECK(input_bytes > 0),
    state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','running','reconcile_required','succeeded','rejected','failed','cancelled','expired')),
    phase text CHECK(phase IN ('scanning','processing')),
    evidence_id uuid,
    output_id uuid,
    public_error_code text CHECK(public_error_code ~ '^[A-Z][A-Z0-9_]{0,63}$'),
    worker_id uuid,
    lease_until timestamptz,
    fence bigint NOT NULL DEFAULT 0 CHECK(fence >= 0),
    attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3),
    cancel_requested boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    available_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    expires_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE(owner_id,idempotency_key),
    CHECK(expires_at > created_at),
    CHECK((worker_id IS NULL) = (lease_until IS NULL)),
    CHECK((state IN ('running','reconcile_required')) = (worker_id IS NOT NULL)),
    CHECK((state IN ('running','reconcile_required')) = (phase IS NOT NULL)),
    CHECK(phase IS DISTINCT FROM 'processing' OR evidence_id IS NOT NULL),
    CHECK(state <> 'succeeded' OR (evidence_id IS NOT NULL AND output_id IS NOT NULL)),
    CHECK(state = 'succeeded' OR output_id IS NULL)
);
CREATE INDEX redocx_job_ready_v1 ON public.redocx_job_ledger_v1(available_at,created_at,id) WHERE state='queued';
CREATE INDEX redocx_job_pending_v1 ON public.redocx_job_ledger_v1(scope_id,state) INCLUDE(input_bytes) WHERE state IN ('queued','running','reconcile_required');
CREATE INDEX redocx_job_owner_v1 ON public.redocx_job_ledger_v1(owner_id,created_at DESC);
CREATE INDEX redocx_job_lease_v1 ON public.redocx_job_ledger_v1(lease_until) WHERE state='running';
CREATE INDEX redocx_job_expiry_v1 ON public.redocx_job_ledger_v1(expires_at) WHERE state='queued';
-- One row per attempt, with no raw file, token, storage URL or exception payload.
CREATE TABLE public.redocx_job_attempt_v1 (
    job_id uuid NOT NULL REFERENCES public.redocx_job_ledger_v1(id) ON DELETE RESTRICT,
    fence bigint NOT NULL CHECK(fence > 0),
    worker_id uuid NOT NULL,
    started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    finished_at timestamptz,
    outcome text CHECK(outcome IN ('retry','succeeded','rejected','failed','cancelled','expired','reconcile_required','reconciled_failed')),
    PRIMARY KEY(job_id,fence)
);
REVOKE ALL ON public.redocx_job_control_v1,public.redocx_job_scope_v1,public.redocx_job_ledger_v1,public.redocx_job_attempt_v1 FROM PUBLIC;
COMMIT;

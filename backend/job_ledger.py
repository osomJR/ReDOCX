"""Transaction-scoped admission on migration 036. Never hold a DB lease over I/O."""

import hashlib
import json
import os
from contextlib import contextmanager
from dataclasses import asdict, dataclass
from uuid import UUID, uuid4

from psycopg.rows import dict_row
from backend.database import get_db


class LostLease(Exception):
    pass


class InvalidTransition(Exception):
    pass


class IdempotencyConflict(Exception):
    pass


class NoCapacity(Exception):
    pass


class Oversized(Exception):
    pass


@dataclass(frozen=True)
class Submission:
    owner_id: str
    scope_id: str
    plan: str
    feature: str
    idempotency_key: UUID
    manifest_id: UUID
    manifest_sha256: str
    input_bytes: int

    def digest(self):
        return hashlib.sha256(
            json.dumps(asdict(self), sort_keys=True, default=str).encode()
        ).hexdigest()


@dataclass(frozen=True)
class Claim:
    job_id: UUID
    owner_id: str
    scope_id: str
    plan: str
    feature: str
    manifest_id: UUID
    manifest_sha256: str
    fence: int
    worker_id: UUID
    attempts: int


@contextmanager
def transaction():
    with get_db() as conn, conn.cursor(row_factory=dict_row) as cur:
        cur.execute("SET LOCAL lock_timeout='2s'")
        cur.execute("SET LOCAL statement_timeout='6s'")
        yield cur


def control(cur):
    cur.execute("SELECT * FROM public.redocx_job_control_v1 WHERE id=1 FOR UPDATE")
    row = cur.fetchone()
    if not row:
        raise NoCapacity()
    return row


def owned(cur, c):
    cur.execute(
        """SELECT * FROM public.redocx_job_ledger_v1 WHERE id=%s
        AND worker_id=%s AND fence=%s AND state='running' AND lease_until>clock_timestamp()
        FOR UPDATE""",
        (c.job_id, c.worker_id, c.fence),
    )
    row = cur.fetchone()
    if row is None:
        raise LostLease()
    return row


def complete_attempt(cur, c, outcome):
    cur.execute(
        """UPDATE public.redocx_job_attempt_v1 SET outcome=%s,finished_at=clock_timestamp()
        WHERE job_id=%s AND fence=%s AND worker_id=%s AND outcome IS NULL""",
        (outcome, c.job_id, c.fence, c.worker_id),
    )
    if cur.rowcount != 1:
        raise InvalidTransition()


def _finish_locked(cur, c, state, *, output_id=None, error_code=None):
    """Close the attempt and release its slot under the existing live claim lock."""
    complete_attempt(cur, c, state)
    cur.execute(
        """UPDATE public.redocx_job_ledger_v1 SET state=%s,output_id=%s,public_error_code=%s,
        phase=NULL,worker_id=NULL,lease_until=NULL,updated_at=clock_timestamp()
        WHERE id=%s AND lease_until>clock_timestamp()""",
        (state, output_id, error_code, c.job_id),
    )
    if not cur.rowcount:
        raise LostLease()
    return state


class JobLedger:
    def __init__(self, signals=None):
        self.signals = signals
        self.lease = int(os.getenv("REDOCX_JOB_LEASE_SECONDS", "120"))
        self.ttl = int(os.getenv("REDOCX_JOB_WAIT_SECONDS", "3600"))
        if not (30 <= self.lease <= 600 and 60 <= self.ttl <= 86400):
            raise ValueError("invalid lease or queue lifetime")

    def submit(self, req, *, bind=None):
        digest = req.digest()
        job = uuid4()
        with transaction() as cur:
            limits = control(cur)
            cur.execute(
                """SELECT id,request_sha256 FROM public.redocx_job_ledger_v1
                WHERE owner_id=%s AND idempotency_key=%s""",
                (req.owner_id, req.idempotency_key),
            )
            prior = cur.fetchone()
            if prior:
                if prior["request_sha256"] != digest:
                    raise IdempotencyConflict()
                return prior["id"], False
            if not 0 < req.input_bytes <= limits["max_active_bytes"]:
                raise Oversized()
            cur.execute(
                """SELECT count(*) AS n,coalesce(sum(input_bytes),0) AS b,
                count(*) FILTER(WHERE owner_id=%s) AS own,
                count(*) FILTER(WHERE scope_id=%s) AS tenant
                FROM public.redocx_job_ledger_v1 WHERE state IN ('queued','running','reconcile_required')""",
                (req.owner_id, req.scope_id),
            )
            counts = cur.fetchone()
            if (
                counts["n"] >= limits["max_pending"]
                or counts["b"] + req.input_bytes > limits["max_pending_bytes"]
                or counts["own"] >= int(os.getenv("REDOCX_QUEUE_OWNER_LIMIT", "8"))
                or counts["tenant"] >= int(os.getenv("REDOCX_QUEUE_SCOPE_LIMIT", "64"))
            ):
                raise NoCapacity()
            cur.execute(
                "INSERT INTO public.redocx_job_scope_v1(scope_id) VALUES(%s) ON CONFLICT DO NOTHING",
                (req.scope_id,),
            )
            cur.execute(
                """INSERT INTO public.redocx_job_ledger_v1
                (id,owner_id,scope_id,plan,feature,idempotency_key,request_sha256,manifest_id,manifest_sha256,input_bytes,expires_at)
                VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp()+%s*interval '1 second')""",
                (
                    job,
                    req.owner_id,
                    req.scope_id,
                    req.plan,
                    req.feature,
                    req.idempotency_key,
                    digest,
                    req.manifest_id,
                    req.manifest_sha256,
                    req.input_bytes,
                    self.ttl,
                ),
            )
            if bind:
                bind(cur, job)
        if self.signals:
            self.signals.notify()
        return job, True

    def status(self, owner, job):
        with transaction() as cur:
            cur.execute(
                """SELECT id,state,phase,public_error_code,cancel_requested,created_at,updated_at,
                feature,scope_id,plan FROM public.redocx_job_ledger_v1 WHERE id=%s AND owner_id=%s""",
                (job, owner),
            )
            return cur.fetchone()

    def cancel(self, owner, job):
        with transaction() as cur:
            cur.execute(
                """SELECT state FROM public.redocx_job_ledger_v1
                WHERE id=%s AND owner_id=%s FOR UPDATE""",
                (job, owner),
            )
            row = cur.fetchone()
            if not row or row["state"] not in ("queued", "running"):
                return row and row["state"]
            cur.execute(
                """UPDATE public.redocx_job_ledger_v1 SET cancel_requested=true,
                state=CASE WHEN state='queued' THEN 'cancelled' ELSE state END,
                updated_at=clock_timestamp() WHERE id=%s RETURNING state""",
                (job,),
            )
            return cur.fetchone()["state"]

    def claim(self, worker_id, *, features=None):
        with transaction() as cur:
            # Avoid the global admission lock while idle.
            cur.execute(
                """SELECT 1 FROM public.redocx_job_ledger_v1 WHERE state='queued'
                AND available_at<=now() AND expires_at>now()
                AND (%s::text[] IS NULL OR feature=ANY(%s::text[])) LIMIT 1""",
                (features, features),
            )
            if not cur.fetchone():
                return None
            limits = control(cur)
            cur.execute("""SELECT count(*) AS n,coalesce(sum(input_bytes),0) AS b
                FROM public.redocx_job_ledger_v1 WHERE state IN ('running','reconcile_required')""")
            count = cur.fetchone()
            if count["n"] >= limits["max_active"]:
                return None
            cur.execute(
                """SELECT j.id FROM public.redocx_job_ledger_v1 j
                JOIN public.redocx_job_scope_v1 s USING(scope_id)
                WHERE j.state='queued' AND j.available_at<=clock_timestamp()
                AND j.expires_at>clock_timestamp() AND NOT j.cancel_requested AND j.attempts<3
                AND j.input_bytes<=%s AND (%s::text[] IS NULL OR j.feature=ANY(%s::text[]))
                AND (SELECT count(*) FROM public.redocx_job_ledger_v1 a WHERE a.scope_id=j.scope_id
                    AND a.state IN ('running','reconcile_required')) <
                    CASE j.plan WHEN 'enterprise' THEN 16 WHEN 'business' THEN 8 WHEN 'personal' THEN 3 ELSE 1 END
                ORDER BY s.last_claimed_at ASC NULLS FIRST,j.created_at,j.id LIMIT 1
                FOR UPDATE OF j SKIP LOCKED""",
                (int(limits["max_active_bytes"] - count["b"]), features, features),
            )
            row = cur.fetchone()
            if not row:
                return None
            cur.execute(
                """UPDATE public.redocx_job_ledger_v1 SET state='running',phase='scanning',
                worker_id=%s,attempts=attempts+1,fence=fence+1,updated_at=clock_timestamp(),
                lease_until=clock_timestamp()+%s*interval '1 second' WHERE id=%s AND expires_at>clock_timestamp()
                RETURNING id AS job_id,owner_id,scope_id,plan,feature,manifest_id,manifest_sha256,fence,worker_id,attempts""",
                (worker_id, self.lease, row["id"]),
            )
            claimed = cur.fetchone()
            if not claimed:
                return None
            c = Claim(**claimed)
            cur.execute(
                "UPDATE public.redocx_job_scope_v1 SET last_claimed_at=clock_timestamp() WHERE scope_id=%s",
                (c.scope_id,),
            )
            cur.execute(
                "INSERT INTO public.redocx_job_attempt_v1(job_id,fence,worker_id) VALUES(%s,%s,%s)",
                (c.job_id, c.fence, worker_id),
            )
            return c

    def heartbeat(self, c):
        with transaction() as cur:
            cur.execute(
                """UPDATE public.redocx_job_ledger_v1 SET lease_until=clock_timestamp()+%s*interval '1 second',
                updated_at=clock_timestamp() WHERE id=%s AND worker_id=%s AND fence=%s AND state='running'
                AND lease_until>clock_timestamp() RETURNING cancel_requested""",
                (self.lease, c.job_id, c.worker_id, c.fence),
            )
            row = cur.fetchone()
            if not row:
                raise LostLease()
            return not row["cancel_requested"]

    def mark_verified(self, c, evidence_id, *, save=None):
        with transaction() as cur:
            row = owned(cur, c)
            if row["phase"] != "scanning" or row["cancel_requested"] or not evidence_id:
                raise InvalidTransition()
            if save:
                save(cur)
            cur.execute(
                """UPDATE public.redocx_job_ledger_v1 SET phase='processing',
                evidence_id=%s,updated_at=clock_timestamp() WHERE id=%s AND lease_until>clock_timestamp()""",
                (evidence_id, c.job_id),
            )
            if cur.rowcount != 1:
                raise LostLease()

    def retry_scan(self, c, *, stopped):
        if stopped is not True:
            raise InvalidTransition()
        with transaction() as cur:
            row = owned(cur, c)
            if row["phase"] != "scanning" or row["attempts"] >= 3:
                raise InvalidTransition()
            # A cancel and a retry must be decided under the same row lock.
            if row["cancel_requested"]:
                return _finish_locked(cur, c, "cancelled")
            complete_attempt(cur, c, "retry")
            cur.execute(
                """UPDATE public.redocx_job_ledger_v1 SET phase=NULL,worker_id=NULL,lease_until=NULL,
                state='queued',available_at=clock_timestamp()+%s*interval '1 second',updated_at=clock_timestamp()
                WHERE id=%s AND lease_until>clock_timestamp()""",
                (5 * row["attempts"] ** 2, c.job_id),
            )
            if not cur.rowcount:
                raise LostLease()
            return "scan_retry"

    def finish(
        self, c, *, state, stopped, output_id=None, error_code=None, publish=None
    ):
        if stopped is not True or state not in (
            "succeeded",
            "cancelled",
            "rejected",
            "failed",
        ):
            raise InvalidTransition()
        with transaction() as cur:
            row = owned(cur, c)
            if row["cancel_requested"]:
                state, output_id, error_code, publish = "cancelled", None, None, None
            if state == "succeeded" and (row["phase"] != "processing" or not output_id):
                raise InvalidTransition()
            if publish:
                publish(cur)
            return _finish_locked(cur, c, state, output_id=output_id, error_code=error_code)

    def sweep(self):
        with transaction() as cur:
            cur.execute("""UPDATE public.redocx_job_ledger_v1 SET state='expired',updated_at=clock_timestamp()
                WHERE state='queued' AND expires_at<=clock_timestamp()""")
            cur.execute("""WITH lost AS (UPDATE public.redocx_job_ledger_v1 SET state='reconcile_required',
                updated_at=clock_timestamp() WHERE state='running' AND lease_until<=clock_timestamp()
                RETURNING id,fence) UPDATE public.redocx_job_attempt_v1 a SET outcome='reconcile_required'
                FROM lost WHERE a.job_id=lost.id AND a.fence=lost.fence""")
            return cur.rowcount

    def reconcile_failed(self, job_id, fence, *, stopped, effects_checked):
        if stopped is not True or effects_checked is not True:
            raise InvalidTransition()
        with transaction() as cur:
            cur.execute(
                """UPDATE public.redocx_job_ledger_v1 SET state='failed',public_error_code='WORKER_INTERRUPTED',
                phase=NULL,worker_id=NULL,lease_until=NULL,updated_at=clock_timestamp()
                WHERE id=%s AND state='reconcile_required' AND fence=%s""",
                (job_id, fence),
            )
            if cur.rowcount != 1:
                raise InvalidTransition()
            cur.execute(
                """UPDATE public.redocx_job_attempt_v1 SET outcome='reconciled_failed',
                finished_at=clock_timestamp() WHERE job_id=%s AND fence=%s AND outcome='reconcile_required'""",
                (job_id, fence),
            )
            if cur.rowcount != 1:
                raise InvalidTransition()

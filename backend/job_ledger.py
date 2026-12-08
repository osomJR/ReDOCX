"""Internal durable scheduler foundation; NOT an HTTP endpoint or feature executor.

Caller must derive owners/plan from existing authorization, validate entitlements,
freeze private inputs, and integrate side-effect/idempotency and retention contracts.
All writers use the same PostgreSQL control row, READ COMMITTED, short transactions.
No native process or network I/O is allowed inside these transactions.
"""
from __future__ import annotations
from contextlib import contextmanager
from dataclasses import dataclass
import hashlib
import json
import re
from uuid import UUID, uuid4

MIB = 1024 * 1024
# Admission ceilings, NOT subscription file/batch entitlements.
PLAN_CAPS = {'anonymous': (1, 5), 'free': (1, 10), 'personal': (2, 20),
             'business': (3, 50), 'enterprise': (4, 100)}
PENDING = "('queued','running','reconcile_required')"
ACTIVE = "('running','reconcile_required')"

class LedgerError(Exception):
    pass
class CapacityExceeded(LedgerError):
    pass
class IdempotencyConflict(LedgerError):
    pass
class LostLease(LedgerError):
    pass
class InvalidTransition(LedgerError):
    pass


def _text(value, limit):
    if not isinstance(value, str) or not 1 <= len(value) <= limit or any(ord(c)<32 or ord(c)==127 for c in value):
        raise ValueError('Invalid internal identifier')
    return value


def _digest(value):
    if not isinstance(value, str) or not re.fullmatch(r'[a-f0-9]{64}', value):
        raise ValueError('Expected SHA-256 hex digest')
    return value


def _uuid(value):
    return UUID(str(value))


def _error(value):
    if not isinstance(value, str) or not re.fullmatch(r'[A-Z][A-Z0-9_]{0,63}', value):
        raise ValueError('Invalid public error code')
    return value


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
    ttl_seconds: int = 3600

    def validate(self):
        _text(self.owner_id,256); _text(self.scope_id,256)
        if self.plan not in PLAN_CAPS:
            raise ValueError('Unknown plan')
        if self.plan == 'anonymous':
            if not re.fullmatch(r'anonymous:[a-f0-9]{64}', self.owner_id) or self.scope_id != self.owner_id:
                raise ValueError('Invalid anonymous scope')
        elif not self.owner_id.startswith('user:') or not self.owner_id[5:]:
            raise ValueError('Invalid authenticated owner')
        elif self.plan in ('free','personal') and self.scope_id != self.owner_id:
            raise ValueError('Invalid individual scope')
        elif self.plan in ('business','enterprise') and self.scope_id != self.owner_id and not re.fullmatch(r'org:[1-9][0-9]*',self.scope_id):
            raise ValueError('Invalid organization scope')
        if not isinstance(self.feature,str) or not re.fullmatch(r'[a-z][a-z0-9_/-]{0,79}', self.feature):
            raise ValueError('Invalid feature identifier')
        _uuid(self.idempotency_key); _uuid(self.manifest_id); _digest(self.manifest_sha256)
        if type(self.input_bytes) is not int or not 1 <= self.input_bytes <= 10*1024*MIB:
            raise ValueError('Invalid input byte count')
        if type(self.ttl_seconds) is not int or not 60 <= self.ttl_seconds <= 86400:
            raise ValueError('Invalid job lifetime')

    def fingerprint(self):
        self.validate()
        # Manifest digest must cover validated params, ordered immutable input refs,
        # lengths and file digests. No client-supplied fingerprint is trusted.
        body = [self.owner_id,self.scope_id,self.plan,self.feature,
                str(_uuid(self.manifest_id)),self.manifest_sha256,self.input_bytes,self.ttl_seconds]
        return hashlib.sha256(json.dumps(body,ensure_ascii=True,separators=(',',':')).encode()).hexdigest()


@dataclass(frozen=True)
class Claim:
    job_id: UUID
    worker_id: UUID
    fence: int
    owner_id: str
    scope_id: str
    plan: str
    feature: str
    manifest_id: UUID
    manifest_sha256: str
    input_bytes: int
    attempt: int


class JobLedger:
    def __init__(self, db_factory=None, signals=None):
        if db_factory is None:
            from backend.database import get_db
            db_factory = get_db
        self.db_factory = db_factory
        self.signals = signals

    @contextmanager
    def _transaction(self):
        with self.db_factory() as conn:
            with conn.cursor() as cur:
                cur.execute('SET TRANSACTION ISOLATION LEVEL READ COMMITTED')
                cur.execute("SET LOCAL lock_timeout = '3s'")
                cur.execute("SET LOCAL statement_timeout = '8s'")
                cur.execute('SELECT max_active,max_pending,max_pending_bytes,max_active_bytes FROM public.redocx_job_control_v1 WHERE id=1 FOR UPDATE')
                limits = cur.fetchone()
                if limits is None:
                    raise LedgerError('Scheduler control row missing')
                yield cur, limits

    def _wake(self):
        if self.signals is not None:
            # All callers invoke this only after context manager commit succeeds.
            # Even a custom signal implementation cannot turn committed job into failure.
            try:
                self.signals.notify()
            except Exception:
                pass

    def submit(self, item: Submission):
        fingerprint = item.fingerprint()
        with self._transaction() as (c, limits):
            c.execute('SELECT id,request_sha256 FROM public.redocx_job_ledger_v1 WHERE owner_id=%s AND idempotency_key=%s', (item.owner_id,_uuid(item.idempotency_key)))
            old = c.fetchone()
            if old:
                if old[1] != fingerprint:
                    raise IdempotencyConflict('Idempotency key already used for different work')
                return old[0],False
            self._sweep(c)
            c.execute(f'SELECT count(*),coalesce(sum(input_bytes),0) FROM public.redocx_job_ledger_v1 WHERE state IN {PENDING}')
            count, size = c.fetchone()
            if count >= limits[1] or size + item.input_bytes > limits[2] or item.input_bytes > limits[3]:
                raise CapacityExceeded('Global pending or active byte ceiling')
            c.execute(f'SELECT count(*),coalesce(sum(input_bytes),0) FROM public.redocx_job_ledger_v1 WHERE scope_id=%s AND state IN {PENDING}',(item.scope_id,))
            count,size = c.fetchone()
            if count >= PLAN_CAPS[item.plan][1] or size+item.input_bytes > 1024*MIB:
                raise CapacityExceeded('Scope pending ceiling')
            c.execute('INSERT INTO public.redocx_job_scope_v1(scope_id) VALUES (%s) ON CONFLICT DO NOTHING',(item.scope_id,))
            job_id=uuid4()
            c.execute('''INSERT INTO public.redocx_job_ledger_v1
                (id,owner_id,scope_id,plan,idempotency_key,request_sha256,feature,manifest_id,manifest_sha256,input_bytes,expires_at)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp()+%s*interval '1 second')''',
                (job_id,item.owner_id,item.scope_id,item.plan,_uuid(item.idempotency_key),fingerprint,item.feature,_uuid(item.manifest_id),item.manifest_sha256,item.input_bytes,item.ttl_seconds))
        self._wake()
        return job_id,True

    @staticmethod
    def _sweep(c):
        # Expired running work remains counted as ACTIVE. Lease expiry is NOT
        # proof of process death or that a side effect did not happen.
        c.execute('''WITH expired AS (UPDATE public.redocx_job_ledger_v1 SET state='reconcile_required',public_error_code='PROCESSING_INTERRUPTED',updated_at=clock_timestamp()
            WHERE state='running' AND (lease_until<=clock_timestamp() OR expires_at<=clock_timestamp()) RETURNING id,fence)
            UPDATE public.redocx_job_attempt_v1 a SET outcome='reconcile_required',finished_at=clock_timestamp()
            FROM expired e WHERE a.job_id=e.id AND a.fence=e.fence''')
        c.execute("""UPDATE public.redocx_job_ledger_v1 SET state='expired',public_error_code='JOB_EXPIRED',updated_at=clock_timestamp()
            WHERE state='queued' AND expires_at<=clock_timestamp()""")

    def sweep(self):
        with self._transaction() as (c,_):
            self._sweep(c)

    def claim(self, worker_id, *, lease_seconds=90):
        worker_id=_uuid(worker_id)
        if type(lease_seconds) is not int or not 30<=lease_seconds<=300:
            raise ValueError('Lease must be 30–300 seconds')
        with self._transaction() as (c,limits):
            self._sweep(c)
            c.execute(f'SELECT count(*),coalesce(sum(input_bytes),0) FROM public.redocx_job_ledger_v1 WHERE state IN {ACTIVE}')
            count,size=c.fetchone()
            if count>=limits[0] or size>=limits[3]:
                return None
            c.execute(f'''SELECT j.id,j.owner_id,j.scope_id,j.plan,j.feature,j.manifest_id,j.manifest_sha256,j.input_bytes
                FROM public.redocx_job_ledger_v1 j JOIN public.redocx_job_scope_v1 s ON s.scope_id=j.scope_id
                WHERE j.state='queued' AND j.available_at<=clock_timestamp() AND j.expires_at>clock_timestamp()
                AND NOT j.cancel_requested AND j.attempts<3 AND j.input_bytes<=%s
                AND (SELECT count(*) FROM public.redocx_job_ledger_v1 a WHERE a.scope_id=j.scope_id AND a.state IN {ACTIVE}) <
                CASE j.plan WHEN 'anonymous' THEN 1 WHEN 'free' THEN 1 WHEN 'personal' THEN 2 WHEN 'business' THEN 3 ELSE 4 END
                ORDER BY s.last_claimed_at NULLS FIRST,j.created_at,j.id LIMIT 1 FOR UPDATE OF j SKIP LOCKED''',(limits[3]-size,))
            row=c.fetchone()
            if row is None:
                return None
            c.execute('''UPDATE public.redocx_job_ledger_v1 SET state='running',phase='scanning',worker_id=%s,
                lease_until=LEAST(expires_at,clock_timestamp()+%s*interval '1 second'),fence=fence+1,attempts=attempts+1,
                evidence_id=NULL,public_error_code=NULL,updated_at=clock_timestamp() WHERE id=%s RETURNING fence,attempts''',(worker_id,lease_seconds,row[0]))
            fence,attempt=c.fetchone()
            c.execute('INSERT INTO public.redocx_job_attempt_v1(job_id,fence,worker_id) VALUES (%s,%s,%s)',(row[0],fence,worker_id))
            c.execute('UPDATE public.redocx_job_scope_v1 SET last_claimed_at=clock_timestamp() WHERE scope_id=%s',(row[2],))
            return Claim(row[0],worker_id,fence,*row[1:],attempt)

    @staticmethod
    def _locked_claim(c, claim):
        c.execute('''SELECT phase,cancel_requested,attempts,expires_at>clock_timestamp()
            FROM public.redocx_job_ledger_v1 WHERE id=%s AND state='running' AND worker_id=%s AND fence=%s
            AND lease_until>clock_timestamp() FOR UPDATE''',(claim.job_id,claim.worker_id,claim.fence))
        row=c.fetchone()
        if row is None or not row[3]:
            raise LostLease('Claim is stale; stop work and reconcile')
        return row

    def heartbeat(self, claim, *, lease_seconds=90):
        if type(lease_seconds) is not int or not 30<=lease_seconds<=300:
            raise ValueError('Invalid lease duration')
        with self._transaction() as (c,_):
            row=self._locked_claim(c,claim)
            if row[1]:
                return False
            c.execute("UPDATE public.redocx_job_ledger_v1 SET lease_until=LEAST(expires_at,clock_timestamp()+%s*interval '1 second'),updated_at=clock_timestamp() WHERE id=%s",(lease_seconds,claim.job_id))
            return True

    def mark_verified(self, claim, evidence_id):
        """Trusted adapter only: evidence must bind ALL verified manifest inputs,
        including independent original/repaired PDF verdicts, before calling."""
        evidence_id=_uuid(evidence_id)
        with self._transaction() as (c,_):
            phase,cancel,*_=self._locked_claim(c,claim)
            if phase!='scanning' or cancel:
                raise InvalidTransition('Cannot enter processing')
            c.execute("UPDATE public.redocx_job_ledger_v1 SET phase='processing',evidence_id=%s,updated_at=clock_timestamp() WHERE id=%s",(evidence_id,claim.job_id))

    def retry_scan(self, claim, *, stopped: bool):
        """Only after scan/child fully stopped; never replay feature side effects."""
        if stopped is not True:
            raise InvalidTransition('Stop and reap work before releasing capacity')
        with self._transaction() as (c,_):
            phase,cancel,attempt,_=self._locked_claim(c,claim)
            if phase!='scanning' or cancel or attempt>=3:
                raise InvalidTransition('Retry unavailable; finish or reconcile')
            delay=(10,30)[attempt-1]
            c.execute("""UPDATE public.redocx_job_ledger_v1 SET state='queued',phase=NULL,worker_id=NULL,lease_until=NULL,
                evidence_id=NULL,available_at=clock_timestamp()+%s*interval '1 second',public_error_code='UPLOAD_SECURITY_UNAVAILABLE',updated_at=clock_timestamp() WHERE id=%s""",(delay,claim.job_id))
            self._finish_attempt(c,claim,'retry')
        self._wake()

    @staticmethod
    def _finish_attempt(c,claim,outcome):
        c.execute('UPDATE public.redocx_job_attempt_v1 SET outcome=%s,finished_at=clock_timestamp() WHERE job_id=%s AND fence=%s',(outcome,claim.job_id,claim.fence))

    def finish(self,claim,*,state,stopped:bool,output_id=None,error_code=None):
        """Adapter must prove work stopped; outcome known; private output already
        durable and owner-bound. No external side effect is fenced by this call alone."""
        if stopped is not True or state not in ('succeeded','rejected','failed','cancelled'):
            raise InvalidTransition('Invalid terminal transition')
        if state=='succeeded':
            output_id=_uuid(output_id)
            if error_code is not None:
                raise ValueError('Success cannot have an error')
        else:
            if output_id is not None:
                raise ValueError('Failure cannot publish an output')
            error_code=_error(error_code or ('JOB_CANCELLED' if state=='cancelled' else 'PROCESSING_FAILED'))
        with self._transaction() as (c,_):
            phase,cancel,*_=self._locked_claim(c,claim)
            if state=='succeeded' and (phase!='processing' or cancel):
                raise InvalidTransition('Success requires verified processing and no cancellation')
            if state=='cancelled' and not cancel:
                raise InvalidTransition('Cancellation was not requested')
            c.execute('''UPDATE public.redocx_job_ledger_v1 SET state=%s,phase=NULL,worker_id=NULL,lease_until=NULL,
                output_id=%s,public_error_code=%s,updated_at=clock_timestamp() WHERE id=%s''',(state,output_id,error_code,claim.job_id))
            self._finish_attempt(c,claim,state)
        self._wake()

    def cancel(self, owner_id, job_id):
        with self._transaction() as (c,_):
            c.execute("""UPDATE public.redocx_job_ledger_v1 SET cancel_requested=true,
                state=CASE WHEN state='queued' THEN 'cancelled' ELSE state END,
                public_error_code=CASE WHEN state='queued' THEN 'JOB_CANCELLED' ELSE public_error_code END,
                updated_at=clock_timestamp() WHERE owner_id=%s AND id=%s AND state IN ('queued','running') RETURNING state""",(_text(owner_id,256),_uuid(job_id)))
            row=c.fetchone()
        if row:
            self._wake()
        return row[0] if row else None

    def status(self, owner_id, job_id):
        # Never expose manifest, worker, lease token, private output key or owner.
        # A future route must independently verify active account/organization access.
        with self.db_factory() as conn:
            with conn.cursor() as c:
                c.execute('''SELECT id,state,phase,attempts,cancel_requested,public_error_code,created_at,updated_at
                    FROM public.redocx_job_ledger_v1 WHERE owner_id=%s AND id=%s''',(_text(owner_id,256),_uuid(job_id)))
                row=c.fetchone()
                return dict(zip(('id','state','phase','attempts','cancel_requested','error_code','created_at','updated_at'),row)) if row else None

    def reconcile_failed(self,job_id,fence,*,stopped:bool,effects_checked:bool):
        """ADMIN ONLY: externally prove process/descendants stopped and inspect
        storage, credits and durable side effects. Never automatically requeue."""
        if stopped is not True or effects_checked is not True:
            raise InvalidTransition('Reconciliation proof required')
        with self._transaction() as (c,_):
            c.execute("""UPDATE public.redocx_job_ledger_v1 SET state='failed',phase=NULL,worker_id=NULL,lease_until=NULL,
                public_error_code='PROCESSING_INTERRUPTED',updated_at=clock_timestamp()
                WHERE id=%s AND fence=%s AND state='reconcile_required' RETURNING id""",(_uuid(job_id),fence))
            if c.fetchone() is None:
                raise InvalidTransition('No matching reconciliation state')
            c.execute("UPDATE public.redocx_job_attempt_v1 SET outcome='reconciled_failed',finished_at=clock_timestamp() WHERE job_id=%s AND fence=%s",(_uuid(job_id),fence))
        self._wake()

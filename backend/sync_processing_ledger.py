"""Opt-in operational journal for the existing synchronous analyzer.

Not a queue, authorization source, billing record, lease or security attestation.
Only fixed feature labels and observed outcomes are stored, never user/file IDs.
"""
from __future__ import annotations

from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field
import logging
import os
from threading import Lock
from time import monotonic
from uuid import UUID, uuid4

import anyio

log = logging.getLogger(__name__)
PREFIX = '/api/v1/analyzer/'
FEATURES = frozenset({
    'convert', 'summarize', 'grammar-correct', 'translate', 'transcribe',
    'text-to-speech', 'explain', 'generate-questions', 'generate-answers',
    'pdf/combine', 'pdf/split', 'pdf/edit', 'pdf/compress', 'pdf/lock',
    'batch/convert', 'batch/summarize', 'batch/grammar-correct',
    'batch/translate', 'batch/explain', 'batch/generate-questions',
    'batch/generate-answers', 'batch/pdf/compress', 'batch/pdf/lock',
    'batch/transcribe',
    'redact', 'redact/review', 'data-mask', 'data-mask/review',
    'structured-extraction', 'structured-extraction/review',
    'compliance', 'compliance/set', 'compliance/preview',
})
PLANS = frozenset({'anonymous', 'free', 'personal', 'business', 'enterprise'})
_STATES = frozenset({'response_complete', 'response_incomplete', 'application_error'})
_SCOPE_KEY = 'redocx.sync_processing_ledger.observation'
_CURRENT: ContextVar[Observation | None] = ContextVar('redocx_sync_observation', default=None)
_BREAKER_LOCK = Lock()
_RETRY_AT = 0.0
_SWEEP_LOCK = Lock()
_NEXT_SWEEP = 0.0


def enabled():
    # Explicit opt-in only; never enable the compatibility worker split.
    return (os.getenv('REDOCX_SYNC_LEDGER_MODE', 'off') == 'observe'
            and os.getenv('REDOCX_SERVICE_ROLE', 'combined') == 'combined')


def feature_for(scope):
    path = scope.get('path', '')
    if scope.get('type') != 'http' or scope.get('method') != 'POST' or not path.startswith(PREFIX):
        return None
    feature = path[len(PREFIX):]
    return feature if feature in FEATURES else None


@contextmanager
def _cursor():
    # Existing pool only. No DB transaction spans actual document processing.
    from backend.database import pool
    with pool.connection(timeout=1.0) as conn:
        with conn.cursor() as cur:
            cur.execute("SET LOCAL lock_timeout = '1s'")
            cur.execute("SET LOCAL statement_timeout = '2s'")
            yield cur
        # psycopg_pool commits on normal exit, rolls back on exception.


class Journal:
    def __init__(self, cursor_factory=_cursor):
        self.cursor_factory = cursor_factory

    def start(self, operation_id, feature, plan):
        if not isinstance(operation_id, UUID) or feature not in FEATURES or plan not in PLANS:
            raise ValueError('Invalid journal metadata')
        with self.cursor_factory() as cur:
            cur.execute('''INSERT INTO public.redocx_sync_operation_v1
                (id, feature, plan) VALUES (%s, %s, %s)''',
                        (operation_id, feature, plan))

    def finish(self, operation_id, state, status, elapsed_ms, scans):
        if state not in _STATES or not isinstance(operation_id, UUID):
            raise ValueError('Invalid journal transition')
        if status is not None and (type(status) is not int or not 100 <= status <= 599):
            raise ValueError('Invalid HTTP status')
        if state == 'response_complete' and status is None:
            raise ValueError('Complete response requires status')
        if type(elapsed_ms) is not int or not 0 <= elapsed_ms <= 2147483647:
            raise ValueError('Invalid duration')
        if len(scans) != 3 or any(type(n) is not int or not 0 <= n <= 10000 for n in scans):
            raise ValueError('Invalid scan counts')
        with self.cursor_factory() as cur:
            cur.execute('''UPDATE public.redocx_sync_operation_v1
                SET state=%s, http_status=%s, duration_ms=%s,
                    observed_clean=%s, observed_detected=%s, observed_uninspectable=%s,
                    finished_at=clock_timestamp()
                WHERE id=%s AND state='started' RETURNING id''',
                        (state, status, elapsed_ms, *scans, operation_id))
            if cur.fetchone() is None:
                raise RuntimeError('Journal start missing or already finalized')

    def purge(self):
        with self.cursor_factory() as cur:
            cur.execute('''WITH old AS (
                SELECT id FROM public.redocx_sync_operation_v1
                WHERE started_at < clock_timestamp()-interval '30 days'
                ORDER BY started_at, id LIMIT 5000 FOR UPDATE SKIP LOCKED
            ) DELETE FROM public.redocx_sync_operation_v1 j USING old WHERE j.id=old.id''')
            return cur.rowcount


_JOURNAL = Journal()


def _attempt(action, *args):
    """Observation only: failures cannot alter security, quota or response."""
    global _RETRY_AT
    with _BREAKER_LOCK:
        if monotonic() < _RETRY_AT:
            return False
    try:
        action(*args)
        return True
    except Exception:
        with _BREAKER_LOCK:
            _RETRY_AT = monotonic() + 60
        # No exception message, IDs, credential, path, or request content.
        log.warning('ReDOCX synchronous journal write unavailable; observation paused for 60s')
        return False


@dataclass
class Observation:
    feature: str
    operation_id: UUID = field(default_factory=uuid4)
    begin: float = field(default_factory=monotonic)
    started: bool = False
    attempted: bool = False
    scans: list[int] = field(default_factory=lambda: [0, 0, 0])
    lock: Lock = field(default_factory=Lock, repr=False)

    def mark(self, plan):
        with self.lock:
            if self.attempted:
                return
            self.attempted = True
            self.started = _attempt(_JOURNAL.start, self.operation_id, self.feature, plan)
            self.begin = monotonic()


def guard_passed(request, plan):
    """Only called by the existing trusted entitlement/rate-limit dependency."""
    if not enabled():
        return
    try:
        observation = request.scope.get(_SCOPE_KEY)
        if isinstance(observation, Observation) and plan in PLANS:
            observation.mark(plan)
    except Exception:
        log.warning("ReDOCX synchronous journal guard observation unavailable")


def note_scan(verdict):
    """Best-effort observation of validated remote verdicts, not complete evidence.

    Context is propagated by AnyIO to normal sync routes, not arbitrary executors.
    Never record bytes, digests, filenames, signatures, or owner identifiers.
    """
    obs = _CURRENT.get()
    if obs is None or verdict not in ('clean', 'detected', 'uninspectable'):
        return
    with obs.lock:
        if obs.started:
            i = ('clean', 'detected', 'uninspectable').index(verdict)
            obs.scans[i] = min(10000, obs.scans[i] + 1)


async def observe(app, scope, receive, send):
    """Run only INSIDE existing admission. Never buffer body or change response."""
    feature = feature_for(scope) if enabled() else None
    if feature is None:
        return await app(scope, receive, send)
    obs = Observation(feature)
    scope[_SCOPE_KEY] = obs
    token = _CURRENT.set(obs)
    status = None
    complete = False
    errored = False

    async def observed_send(message):
        nonlocal status, complete
        await send(message)  # Only record successfully forwarded ASGI messages.
        if message['type'] == 'http.response.start':
            status = message['status']
        elif message['type'] == 'http.response.body' and not message.get('more_body', False):
            complete = True
        # File-send extensions are intentionally not classified as complete.

    try:
        return await app(scope, receive, observed_send)
    except BaseException:
        errored = True
        raise
    finally:
        try:
            if obs.started:
                state = 'application_error' if errored else ('response_complete' if complete and status is not None else 'response_incomplete')
                with obs.lock:
                    counts = tuple(obs.scans)
                duration = min(2147483647, max(0, int((monotonic()-obs.begin)*1000)))
                # Finalization is best effort; hard termination leaves a 'started'
                # row. No retries, replay, or assumption that native work stopped.
                with anyio.CancelScope(shield=True):
                    await anyio.to_thread.run_sync(_attempt, _JOURNAL.finish,
                        obs.operation_id, state, status, duration, counts)
        except Exception:
            log.warning("ReDOCX synchronous journal finalization unavailable")
        finally:
            _CURRENT.reset(token)
            scope.pop(_SCOPE_KEY, None)


def sweep_if_due():
    """Use existing janitor; at most one bounded deletion batch per hour."""
    global _NEXT_SWEEP
    if not enabled():
        return
    with _SWEEP_LOCK:
        now = monotonic()
        if now < _NEXT_SWEEP:
            return
        _NEXT_SWEEP = now + 3600
    _attempt(_JOURNAL.purge)

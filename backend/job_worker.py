"""Bounded Linux subprocesses, no public worker listener."""

import json
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import random
import signal
import subprocess
import sys
import tempfile
import threading
import time
from uuid import UUID, uuid4
from backend.job_ledger import JobLedger, InvalidTransition
from backend.job_store import check_config, features, claim, runtime, unseal
from backend.database import pool

STOP = threading.Event()


def event(name, **fields):
    print(json.dumps({"event": name, **fields}, default=str), flush=True)


def child_env(directory):
    env = os.environ.copy()
    env.update(
        REDOCX_INTERNAL_JOB_CHILD="1",
        DB_POOL_MIN_SIZE="0",
        DB_POOL_MAX_SIZE="2",
        REDOCX_RATE_MAX_CONNECTIONS="3",
        REDOCX_SYNC_LEDGER_MODE="off",
        HOME=str(directory),
        TMPDIR=str(directory),
        TEMP=str(directory),
        TMP=str(directory),
        PDF_COMPRESSION_JOB_DB=str(directory / "local-compression.db"),
    )
    for key, sub in (
        ("UPLOAD_BASE_DIR", "uploads"),
        ("ARTIFACT_STORAGE_DIR", "artifacts"),
        ("RUNTIME_STATE_DIR", "runtime"),
        ("PRIVACY_OUTPUT_DIR", "outputs/privacy"),
        ("VAULT_SOURCE_ARTIFACT_DIR", "artifacts"),
    ):
        env[key] = str(directory / sub)
    return env


def terminate_group(proc):
    try:
        os.killpg(proc.pid, signal.SIGKILL)
    except ProcessLookupError:
        pass
    proc.wait(timeout=10)


def commit(c, root, ledger):
    outcome = json.loads((root / "outcome.json").read_text())
    state = outcome["state"]
    if state == "retry":
        if ledger.status(c.owner_id, c.job_id)["cancel_requested"]:
            ledger.finish(c, state="cancelled", stopped=True)
            return "cancelled"
        if c.attempts < 3:
            ledger.retry_scan(c, stopped=True)
            return "scan_retry"
        state = "failed"
    if state not in ("succeeded", "failed", "rejected", "cancelled"):
        raise InvalidTransition()
    output = uuid4() if state == "succeeded" else None

    def publish(cur):
        if outcome.get("error") == "JOB_PREFLIGHT_FAILED":
            if outcome != {"state": "failed", "error": "JOB_PREFLIGHT_FAILED"}:
                raise InvalidTransition()
            # ledger.finish holds the live job lock. Require an untouched admitted
            # payload for this attempt. Never infer safety from missing files alone.
            cur.execute(
                """SELECT 1 FROM public.redocx_job_ledger_v1 j
                   JOIN public.redocx_queue_payload_v2 p ON p.job_id=j.id AND p.ticket=j.manifest_id
                   JOIN public.redocx_job_attempt_v1 a ON a.job_id=j.id AND a.fence=j.fence
                   WHERE j.id=%s AND j.fence=%s AND j.worker_id=%s
                   AND j.state='running' AND j.phase='scanning' AND j.lease_until>clock_timestamp()
                   AND j.evidence_id IS NULL AND j.output_id IS NULL
                   AND a.worker_id=j.worker_id AND a.outcome IS NULL AND a.finished_at IS NULL
                   AND p.admitted AND p.evidence IS NULL AND p.result IS NULL
                   AND p.http_status IS NULL AND p.result_until IS NULL AND cardinality(p.files)=0
                   AND NOT EXISTS(SELECT FROM public.redocx_execution_v2 e WHERE e.job_id=j.id)
                   FOR UPDATE OF p,a""",
                (c.job_id, c.fence, c.worker_id),
            )
            if cur.fetchone() is None:
                raise InvalidTransition()
        ids = [UUID(s) for s in outcome.get("files", [])]
        ttl = int(outcome.get("ttl", 300))
        status = outcome.get("status")
        if not 1 <= ttl <= 1800 or (state == "succeeded" and not 200 <= status < 300):
            raise InvalidTransition()
        blob = (root / "result.bin").read_bytes() if status else None
        if blob:
            unseal("result", c.job_id, blob)
        cur.execute(
            """UPDATE public.redocx_queue_payload_v2 SET result=%s,files=%s::uuid[],http_status=%s,
            result_until=clock_timestamp()+%s*interval '1 second',
            erase_after=clock_timestamp()+(%s+60)*interval '1 second' WHERE job_id=%s""",
            (blob, ids, status, ttl, ttl, c.job_id),
        )
        if cur.rowcount != 1:
            raise InvalidTransition()

    ledger.finish(
        c,
        state=state,
        stopped=True,
        error_code=outcome.get("error"),
        output_id=output,
        publish=publish,
    )
    return state


def dispatch(c, ledger):
    started = time.monotonic()
    period = min(15, ledger.lease / 4)
    with tempfile.TemporaryDirectory(prefix="redocx-job-") as tmp:
        root = Path(tmp).resolve()
        proc = subprocess.Popen(
            [
                sys.executable,
                "-m",
                "backend.job_child",
                str(c.job_id),
                str(c.worker_id),
                str(c.fence),
            ],
            cwd=root,
            env=child_env(root),
            start_new_session=True,
            stdin=subprocess.DEVNULL,
        )
        try:
            while proc.poll() is None:
                left = runtime() - (time.monotonic() - started)
                if left <= 0:
                    raise TimeoutError()
                try:
                    proc.wait(timeout=min(period, left))
                except subprocess.TimeoutExpired:
                    if not ledger.heartbeat(c):
                        event("cancellation_pending", job=c.job_id)
            if proc.returncode != 0:
                raise RuntimeError("uncertain child exit")
        finally:
            terminate_group(proc)
        state = commit(c, root, ledger)
    event(
        "job_finalized",
        job=c.job_id,
        fence=c.fence,
        feature=c.feature,
        decision=state,
        elapsed_ms=round((time.monotonic() - started) * 1000),
    )


def lane(kinds):
    worker = uuid4()
    ledger = JobLedger()
    idle = 0.25
    while not STOP.is_set():
        c = None
        try:
            c = claim(worker, kinds)
            if c is None:
                STOP.wait(random.uniform(idle, 1.5 * idle))
                idle = min(idle * 1.6, 4)
                continue
            idle = 0.25
            event("job_claimed", job=c.job_id, fence=c.fence, feature=c.feature)
            dispatch(c, ledger)
        except Exception as exc:
            # Never guess whether a provider or a database commit succeeded. Retain the slot.
            event(
                "worker_uncertain" if c else "claim_unavailable",
                job=c.job_id if c else None,
                error_type=type(exc).__name__,
            )
            STOP.wait(random.uniform(1, 3))


def ready_for_claims():
    # Probe from a scratch directory with the same environment as a real child.
    try:
        with tempfile.TemporaryDirectory(prefix="redocx-check-") as tmp:
            root = Path(tmp).resolve()
            probe = subprocess.run(
                [sys.executable, "-m", "backend.job_preflight"],
                cwd=root, env=child_env(root), stdin=subprocess.DEVNULL, timeout=90,
            )
            return probe.returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        event("worker_preflight_failed", stage="probe_process")
        return False


def main():
    os.umask(0o077)
    check_config()
    n = int(os.getenv("REDOCX_WORKER_PROCESSES", "1"))
    if not 1 <= n <= 32:
        raise ValueError("choose 1..32 isolated processes per replica")
    kinds = features()
    for sig in (signal.SIGINT, signal.SIGTERM):
        signal.signal(sig, lambda *_: STOP.set())
    paused = os.getenv("REDOCX_WORKER_PAUSED", "0")
    if paused not in ("0", "1"):
        raise ValueError("REDOCX_WORKER_PAUSED must be 0 or 1")
    while not STOP.is_set() and not ready_for_claims():
        event("worker_waiting_for_preflight", slots=0)
        STOP.wait(30)
    if paused == "1" or STOP.is_set():
        if not STOP.is_set():
            event("worker_paused", slots=0)
            STOP.wait()
        pool.close()
        return
    event("worker_ready", slots=n, features=kinds)
    try:
        with ThreadPoolExecutor(max_workers=n) as ex:
            jobs = [ex.submit(lane, kinds) for _ in range(n)]
            while not STOP.wait(2):
                if any(j.done() for j in jobs):
                    STOP.set()
                    raise RuntimeError("worker lane exited unexpectedly")
    finally:
        pool.close()


if __name__ == "__main__":
    main()

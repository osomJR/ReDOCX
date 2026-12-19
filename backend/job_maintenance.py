"""Dedicated maintenance service. Existing bucket janitor remains enabled."""

import json
import signal
from threading import Event
from backend.job_ledger import JobLedger, transaction
from backend.job_store import check_config
from backend.database import pool

STOP = Event()


def maintain():
    lost = JobLedger().sweep()
    with transaction() as cur:
        cur.execute("""UPDATE public.redocx_job_ledger_v1 j SET state='expired',updated_at=clock_timestamp()
            FROM public.redocx_queue_payload_v2 p WHERE j.id=p.job_id AND NOT p.admitted
            AND j.state='queued' AND j.created_at<clock_timestamp()-interval '3 minutes'""")
        cur.execute("""WITH due AS (
            SELECT p.job_id FROM public.redocx_queue_payload_v2 p JOIN public.redocx_job_ledger_v1 j ON j.id=p.job_id
            WHERE p.erase_after<=clock_timestamp() AND j.state NOT IN ('queued','running','reconcile_required')
            ORDER BY p.erase_after LIMIT 1000 FOR UPDATE OF p SKIP LOCKED)
            DELETE FROM public.redocx_queue_payload_v2 p USING due WHERE p.job_id=due.job_id""")
        erased = cur.rowcount
        cur.execute("""SELECT id FROM public.redocx_job_ledger_v1 j
            WHERE state IN ('succeeded','rejected','failed','cancelled','expired')
            AND updated_at < clock_timestamp()-interval '7 days'
            AND NOT EXISTS(SELECT 1 FROM public.redocx_queue_payload_v2 p WHERE p.job_id=j.id)
            ORDER BY updated_at LIMIT 500 FOR UPDATE SKIP LOCKED""")
        ids = [row["id"] for row in cur.fetchall()]
        if ids:
            cur.execute(
                "DELETE FROM public.redocx_job_attempt_v1 WHERE job_id=ANY(%s::uuid[])",
                (ids,),
            )
            cur.execute(
                "DELETE FROM public.redocx_job_ledger_v1 WHERE id=ANY(%s::uuid[])",
                (ids,),
            )
        cur.execute("SELECT 1 FROM public.redocx_job_control_v1 WHERE id=1 FOR UPDATE")
        cur.execute("""DELETE FROM public.redocx_job_scope_v1 WHERE scope_id IN
            (SELECT s.scope_id FROM public.redocx_job_scope_v1 s WHERE NOT EXISTS
             (SELECT 1 FROM public.redocx_job_ledger_v1 j WHERE j.scope_id=s.scope_id) LIMIT 500)""")
    print(
        json.dumps(
            {
                "event": "queue_maintenance",
                "new_uncertain": lost,
                "erased": erased,
                "retired": len(ids),
            }
        ),
        flush=True,
    )


if __name__ == "__main__":
    check_config()
    for sig in (signal.SIGTERM, signal.SIGINT):
        signal.signal(sig, lambda *_: STOP.set())
    try:
        while not STOP.is_set():
            try:
                maintain()
            except Exception as exc:
                print(
                    json.dumps(
                        {
                            "event": "queue_sweep_failed",
                            "error_type": type(exc).__name__,
                        }
                    ),
                    flush=True,
                )
            STOP.wait(15)
    finally:
        pool.close()

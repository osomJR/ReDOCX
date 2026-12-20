"""Extra expiry throughput for existing 032 tickets. Only expired tickets, no bucket listing."""

from concurrent.futures import ThreadPoolExecutor
from threading import Event
import os, json, signal
import hashlib
from backend.job_ledger import transaction
from backend.database import pool
from backend.railway_direct_upload import storage, object_key, DOWNLOAD_PREFIX, enabled

STOP = Event()


def reserve(upload, limit):
    table = "redocx_staged_uploads" if upload else "redocx_staged_downloads"
    cols = "t.id,t.manifest" if upload else "t.id"
    with transaction() as cur:
        cur.execute(
            f"""WITH due AS (SELECT id FROM public.{table}
             WHERE NOT cleaned AND cleanup_at<=now() ORDER BY cleanup_at LIMIT %s FOR UPDATE SKIP LOCKED)
             UPDATE public.{table} t SET cleanup_at=now()+interval '5 minutes'
             FROM due WHERE t.id=due.id RETURNING {cols}""",
            (limit,),
        )
        return cur.fetchall()


def _cleanup_failure(exc, row, stage):
    """Join to the SQL sample without printing raw IDs or SDK responses."""
    try:
        kind = type(exc).__name__
        if kind not in {
            "ClientError", "KeyError", "JSONDecodeError", "TypeError", "RuntimeError",
            "ValueError", "EndpointConnectionError", "NoCredentialsError", "SSLError",
            "PartialCredentialsError", "ParamValidationError", "ConnectTimeoutError",
            "ReadTimeoutError", "ModuleNotFoundError", "ConnectionClosedError",
        }:
            kind = "Other"
        ref = hashlib.sha256(str(row["id"]).encode()).hexdigest()[:16]
        event = dict(event="bucket_cleanup_error", stage=stage, type=kind,
                     ticket_ref=ref, kind="upload" if "manifest" in row else "download")
        if type(exc) is KeyError and exc.args and exc.args[0] in {
            "RAILWAY_UPLOAD_BUCKET_ENDPOINT", "RAILWAY_UPLOAD_BUCKET_NAME",
            "RAILWAY_UPLOAD_BUCKET_ACCESS_KEY_ID", "RAILWAY_UPLOAD_BUCKET_SECRET_ACCESS_KEY",
        }:
            event["missing"] = exc.args[0]
        if type(exc) is RuntimeError and exc.args and type(exc.args[0]) is str:
            event["reason"] = {
                "Bucket endpoint must use HTTPS": "BUCKET_HTTPS",
                "Invalid bucket addressing style": "BUCKET_STYLE",
            }.get(exc.args[0], "UNCLASSIFIED")
        response = getattr(exc, "response", None)
        if isinstance(response, dict):
            status = (response.get("ResponseMetadata") or {}).get("HTTPStatusCode")
            if type(status) is int and 100 <= status <= 599:
                event["http_status"] = status
            code = (response.get("Error") or {}).get("Code")
            event["storage_code"] = code if code in {
                "AccessDenied", "InvalidAccessKeyId", "SignatureDoesNotMatch",
                "NoSuchBucket", "NoSuchKey", "PermanentRedirect", "SlowDown",
                "InvalidRequest", "AuthorizationHeaderMalformed", "InternalError",
                "ServiceUnavailable", "RequestTimeout", "RequestTimeTooSkewed",
            } else "OTHER"
        print(json.dumps(event), flush=True)
    except Exception:
        pass  # Never turn a failed operation into a success.


def clean(row):
    stage = "client"
    try:
        client, bucket = storage()
        stage = "keys"
        ticket = str(row["id"])
        keys = (
            [object_key(ticket, i) for i in range(len(json.loads(row["manifest"])))]
            if "manifest" in row
            else [DOWNLOAD_PREFIX + ticket]
        )
        stage = "delete"
        for key in keys:
            client.delete_object(Bucket=bucket, Key=key)
        return row["id"]
    except Exception as exc:
        _cleanup_failure(exc, row, stage)
        return None


def sweep(ex, n, upload):
    rows = reserve(upload, n)
    if not rows:
        return 0
    ids = list(filter(None, ex.map(clean, rows)))
    if ids:
        with transaction() as cur:
            cur.execute(
                (
                    "UPDATE public.redocx_staged_uploads SET cleaned=true,manifest='[]' WHERE id=ANY(%s::uuid[])"
                    if upload
                    else "UPDATE public.redocx_staged_downloads SET cleaned=true WHERE id=ANY(%s::uuid[])"
                ),
                (ids,),
            )
    print(
        json.dumps(
            {
                "event": "bucket_cleanup",
                "kind": "upload" if upload else "download",
                "cleaned": len(ids),
                "failed": len(rows) - len(ids),
            }
        ),
        flush=True,
    )
    return len(rows)


if __name__ == "__main__":
    if not enabled():
        raise SystemExit("Private staging must be enabled")
    n = int(os.getenv("REDOCX_CLEANUP_THREADS", "8"))
    if not 1 <= n <= 32:
        raise SystemExit("Invalid cleanup concurrency")
    for sig in (signal.SIGTERM, signal.SIGINT):
        signal.signal(sig, lambda *_: STOP.set())
    try:
        with ThreadPoolExecutor(n) as ex:
            while not STOP.is_set():
                total = sweep(ex, n * 4, True) + sweep(ex, n * 4, False)
                if not total:
                    STOP.wait(3)
    finally:
        pool.close()

"""038 data access. No client-provided identity, URL or arbitrary path is trusted."""

import base64
import hashlib
import json
import os
import re
from uuid import uuid4
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from psycopg.rows import dict_row
from backend.database import pool
from backend.job_ledger import (
    Claim,
    JobLedger,
    IdempotencyConflict,
    NoCapacity,
    Oversized,
)

ALLOWED = frozenset(
    """convert pdf/combine pdf/split pdf/compress summarize translate grammar-correct
explain transcribe text-to-speech generate-questions generate-answers
batch/convert batch/pdf/compress batch/summarize batch/translate batch/grammar-correct batch/explain
batch/generate-questions batch/generate-answers batch/transcribe""".split()
)
CHUNK = 8 * 1024 * 1024


def features():
    result = sorted(set(os.environ["REDOCX_QUEUE_FEATURES"].strip().split(",")))
    if not result or not set(result) <= ALLOWED:
        raise ValueError("unsupported queue feature list")
    return result


def runtime():
    n = int(os.getenv("REDOCX_JOB_TIMEOUT_SECONDS", "900"))
    if not 30 <= n <= 7200:
        raise ValueError("invalid job timeout")
    return n


def key():
    raw = base64.b64decode(os.environ["REDOCX_JOB_KEY_B64"], validate=True)
    if len(raw) != 32:
        raise ValueError("job key must be a base64 encoded 32 byte key")
    return AESGCM(raw)


def encode(obj):
    return json.dumps(
        obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False
    ).encode()


def seal(kind, job, obj):
    nonce = os.urandom(12)
    return nonce + key().encrypt(nonce, encode(obj), f"{kind}:{job}".encode())


def unseal(kind, job, data):
    return json.loads(key().decrypt(data[:12], data[12:], f"{kind}:{job}".encode()))


def one(sql, params=()):
    # A pooled, autocommitted statement releases row locks before the response
    # crosses the network. Caller must never use this for multi-statement work.
    with pool.connection() as conn:
        previous = conn.autocommit
        try:
            conn.autocommit = True
            with conn.cursor(row_factory=dict_row) as cur:
                cur.execute(sql, params)
                return cur.fetchone() if cur.description else None
        finally:
            if not conn.closed:
                conn.autocommit = previous


def context_id(ticket, manifest, hashes):
    if type(hashes) is not list or len(hashes) != len(manifest):
        raise ValueError()
    for entry, parts in zip(manifest, hashes):
        if (
            type(parts) is not list
            or len(parts) != (entry["size"] + CHUNK - 1) // CHUNK
            or any(
                type(p) is not str or not re.fullmatch("[a-f0-9]{64}", p) for p in parts
            )
        ):
            raise ValueError()
    return hashlib.sha256(encode([str(ticket), manifest, hashes])).hexdigest()


def admit(req, context, *, reserve_only=False):
    job = uuid4()
    row = one(
        """SELECT * FROM public.redocx_admit_v2(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s::bigint,
        %s,%s::int,%s::int,%s::int,%s::int)""",
        (
            job,
            req.owner_id,
            req.scope_id,
            req.plan,
            req.feature,
            req.idempotency_key,
            req.digest(),
            req.manifest_id,
            req.manifest_sha256,
            req.input_bytes,
            seal("input", job, context),
            JobLedger().ttl,
            runtime(),
            int(os.getenv("REDOCX_QUEUE_OWNER_LIMIT", "8")),
            int(os.getenv("REDOCX_QUEUE_SCOPE_LIMIT", "64")),
        ),
    )
    if row["verdict"] in ("accepted", "existing"):
        if not reserve_only and row["verdict"] == "accepted":
            activate(row["job"], context)
        return row["job"], row["verdict"] == "accepted"
    if row["verdict"] == "full":
        raise NoCapacity()
    if row["verdict"] == "size":
        raise Oversized()
    raise IdempotencyConflict()


def activate(job, context):
    row = one(
        """UPDATE public.redocx_queue_payload_v2 p SET admitted=true,authenticated_context=%s
        FROM public.redocx_job_ledger_v1 j WHERE j.id=p.job_id AND p.job_id=%s AND NOT p.admitted
        AND j.state='queued' AND j.expires_at>clock_timestamp() RETURNING p.job_id""",
        (seal("input", job, context), job),
    )
    if not row:
        raise IdempotencyConflict()


def abandon(job):
    # An uncertain activation commit may already have succeeded. Never remove admitted work.
    from backend.job_ledger import transaction

    with transaction() as cur:
        cur.execute(
            """DELETE FROM public.redocx_queue_payload_v2 WHERE job_id=%s AND NOT admitted RETURNING ticket""",
            (job,),
        )
        row = cur.fetchone()
        if row:
            cur.execute(
                "DELETE FROM public.redocx_job_ledger_v1 WHERE id=%s AND state='queued' AND attempts=0",
                (job,),
            )
            if not cur.rowcount:
                raise IdempotencyConflict()
            cur.execute(
                "UPDATE public.redocx_staged_uploads SET claimed=false WHERE id=%s AND NOT cleaned",
                (row["ticket"],),
            )


def claim(worker, kinds):
    row = one(
        """SELECT id AS job_id,owner_id,scope_id,plan,feature,manifest_id,manifest_sha256,fence,
        worker_id,attempts FROM public.redocx_claim_v2(%s,%s::text[],%s::int)""",
        (worker, kinds, JobLedger().lease),
    )
    return Claim(**row) if row else None


def current_access(owner):
    if owner.startswith("anonymous:"):
        return None, None, owner, "anonymous"
    if not owner.startswith("user:"):
        raise ValueError("invalid principal")
    from backend.auth0_dependencies import AuthenticatedUser
    from backend.subscriptions import get_user_entitlement
    from backend.account_lifecycle import require_active_account
    from backend.rate_limiter.dependencies import _paid_scope_id
    from backend.database import get_db

    uid = owner[5:]
    with get_db() as conn:
        require_active_account(conn, uid)
        e = get_user_entitlement(uid, conn=conn, ensure_subscription=False)
    return (
        AuthenticatedUser(user_id=uid, claims={}, scopes=set()),
        e,
        (_paid_scope_id(e, uid) if e.is_paid else owner),
        (e.plan if e.is_paid else "free"),
    )


def mode():
    value = os.getenv("REDOCX_QUEUE_MODE", "off")
    if value not in ("off", "accept", "drain"):
        raise ValueError("invalid REDOCX_QUEUE_MODE")
    return value


def check_config():
    from backend.railway_direct_upload import enabled

    key()
    features()
    runtime()
    JobLedger()
    if not enabled() or os.getenv("REDOCX_REQUIRE_DISTRIBUTED_LIMITS") != "1":
        raise RuntimeError("Private staging and distributed limits required")
    if (
        os.getenv("REDOCX_SCANNER_BACKEND") != "remote"
        or os.getenv("UPLOAD_MALWARE_SCAN_MODE") != "required"
    ):
        raise RuntimeError("required remote scanner missing")
    if not (os.getenv("RATE_LIMIT_REDIS_URL") or os.getenv("REDIS_URL", "")).startswith(
        "rediss://"
    ):
        raise RuntimeError("TLS Redis URL required for rate limiting")
    if not one(
        "SELECT 1 AS ok FROM public.redocx_job_control_v1 WHERE id=1 AND to_regclass('public.redocx_queue_payload_v2') IS NOT NULL"
    ):
        raise RuntimeError("missing worker migrations")

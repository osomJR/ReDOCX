"""Mounted before /artifacts/{storage_key:path}. Off by default."""

from __future__ import annotations
import json
from contextlib import contextmanager
from dataclasses import asdict
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import JSONResponse, RedirectResponse
from starlette.concurrency import run_in_threadpool
from psycopg import OperationalError
from psycopg_pool import PoolTimeout
from backend import railway_direct_upload as staging
from backend.auth0_dependencies import get_current_user_optional
from backend.rate_limiter.dependencies import _paid_scope_id
from backend.job_ledger import (
    JobLedger,
    Submission,
    NoCapacity,
    Oversized,
    IdempotencyConflict,
)
from backend.job_store import (
    activate,
    abandon,
    admit,
    context_id,
    features,
    mode,
    one,
    unseal,
    current_access,
)

router = APIRouter()
PRIVATE = {"Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer"}


def contract(feature):
    from backend.routes.route_v1 import router as original

    found = [
        r
        for r in original.routes
        if r.path == "/analyzer/" + feature and "POST" in r.methods
    ]
    if len(found) != 1:
        raise RuntimeError("Missing or ambiguous analyzer route")
    route = found[0]
    guards = [
        d.call
        for d in route.dependant.dependencies
        if hasattr(d.call, "redocx_feature")
    ]
    if len(guards) != 1 or guards[0].redocx_batch != feature.startswith("batch/"):
        raise RuntimeError("Feature guard configuration mismatch")
    return route, guards[0]


def principal(request, user):
    if user:
        return "user:" + str(user.user_id)
    from backend.routes.route_v1 import _anonymous_artifact_owner_id

    return _anonymous_artifact_owner_id(request)


def submit_sync(feature, request, response, user, ticket, token, hashes):
    if mode() != "accept" or feature not in features():
        raise HTTPException(
            503, detail={"error": "queue_draining"}, headers={"Retry-After": "30"}
        )
    owner = staging.owner_for(feature, request, user)
    row = one(
        """SELECT manifest,total_bytes,claimed,expires_at>clock_timestamp() AND NOT cleaned AS valid
                FROM public.redocx_staged_uploads WHERE id=%s AND owner_id=%s AND feature=%s""",
        (ticket, owner, feature),
    )
    if not row:
        raise HTTPException(409, detail={"error": "invalid_ticket"})
    manifest = json.loads(row["manifest"])
    try:
        digest = context_id(ticket, manifest, hashes)
    except (ValueError, TypeError):
        raise HTTPException(422, detail={"error": "invalid_chunk_manifest"}) from None
    prior = one(
        """SELECT j.id,j.feature,j.manifest_id,j.manifest_sha256,p.admitted FROM public.redocx_job_ledger_v1 j
        LEFT JOIN public.redocx_queue_payload_v2 p ON j.id=p.job_id WHERE j.owner_id=%s AND j.idempotency_key=%s""",
        (owner, token),
    )
    if prior:
        if (prior["feature"], prior["manifest_id"], prior["manifest_sha256"]) != (
            feature,
            ticket,
            digest,
        ):
            raise IdempotencyConflict()
        if prior["admitted"] is False:
            raise NoCapacity()
        return prior["id"]
    if row["claimed"] or not row["valid"]:
        raise IdempotencyConflict()
    if sum(item["field"] == staging.METADATA_FIELD for item in manifest) != 1:
        raise HTTPException(422, detail={"error": "metadata_required"})
    _, guard = contract(feature)
    # Trusted route mapping. Device cookies and free/paid admission are identical to synchronous handling.
    scope = dict(request.scope, path="/api/v1/analyzer/" + feature, state={})
    trusted = Request(scope)
    _, _, tenant, plan = current_access(owner)
    req = Submission(
        owner, tenant, plan, feature, token, ticket, digest, row["total_bytes"]
    )
    # Reserve bytes and idempotency before a free trial can be spent. The claim SQL
    # excludes reservations until the original per-feature guard has returned.
    job, created = admit(req, {}, reserve_only=True)
    if not created:
        seen = one(
            "SELECT admitted FROM public.redocx_queue_payload_v2 WHERE job_id=%s",
            (job,),
        )
        if not seen or not seen["admitted"]:
            raise NoCapacity()
        return job
    try:
        with contextmanager(guard)(
            request=trusted, response=response, current_user=user
        ):
            state = trusted.state
            e = state.redocx_usage_entitlement
            current_plan = (
                "anonymous" if user is None else e.plan if e and e.is_paid else "free"
            )
            current_tenant = (
                _paid_scope_id(e, user.user_id) if e and e.is_paid else owner
            )
            if (current_tenant, current_plan) != (tenant, plan):
                raise IdempotencyConflict()
            context = {
                "owner": owner,
                "scope": tenant,
                "plan": plan,
                "feature": feature,
                "digest": digest,
                "hashes": hashes,
                "defer": state.redocx_defer_external,
                "identity": getattr(state, "redocx_free_usage_identity", None),
                "buckets": [
                    asdict(b) for b in getattr(state, "redocx_pending_free_buckets", ())
                ],
            }
        activate(job, context)
    except BaseException:
        abandon(job)
        raise
    return job


@router.post("/jobs/submit/{feature:path}", status_code=202)
async def submit(
    feature: str,
    request: Request,
    response: Response,
    user=Depends(get_current_user_optional),
):
    try:
        ticket = UUID(request.headers[staging.HEADER])
        token = UUID(request.headers["idempotency-key"])
        if request.headers.get("content-type", "").split(";")[0] != "application/json":
            raise ValueError()
        raw = bytearray()
        async for chunk in request.stream():
            if len(raw) + len(chunk) > 100000:
                raise HTTPException(413, detail={"error": "manifest_too_large"})
            raw.extend(chunk)
        hashes = json.loads(raw)
    except (KeyError, ValueError, RecursionError):
        raise HTTPException(400, detail={"error": "invalid_job_submission"}) from None
    try:
        job = await run_in_threadpool(
            submit_sync, feature, request, response, user, ticket, token, hashes
        )
    except (NoCapacity, PoolTimeout, OperationalError):
        raise HTTPException(
            503,
            detail={
                "error": "queue_busy",
                "message": "Please retry this same request.",
            },
            headers={"Retry-After": "5", **PRIVATE},
        ) from None
    except IdempotencyConflict:
        raise HTTPException(409, detail={"error": "submission_conflict"}) from None
    except Oversized:
        raise HTTPException(
            413, detail={"error": "job_exceeds_active_budget"}
        ) from None
    response.headers.update(PRIVATE)
    response.headers["Retry-After"] = "3"
    return {"job_id": str(job), "status_url": "/api/v1/jobs/" + str(job)}


def visible(owner, row):
    if not row:
        raise HTTPException(404, detail={"error": "job_not_found"})
    _, _, tenant, plan = current_access(owner)
    if row["scope_id"] != tenant or row["plan"] != plan:
        raise HTTPException(404, detail={"error": "job_not_found"})


@router.get("/jobs/{job}")
def status(job: UUID, request: Request, user=Depends(get_current_user_optional)):
    owner = principal(request, user)
    row = JobLedger().status(owner, job)
    if not row:
        raise HTTPException(404, detail={"error": "job_not_found"})
    return JSONResponse(
        {
            "job_id": str(job),
            "state": row["state"],
            "phase": row["phase"],
            "cancel_requested": row["cancel_requested"],
            "error": row["public_error_code"],
        },
        headers={**PRIVATE, "Retry-After": "5"},
    )


@router.delete("/jobs/{job}")
def cancel(job: UUID, request: Request, user=Depends(get_current_user_optional)):
    state = JobLedger().cancel(principal(request, user), job)
    if not state:
        raise HTTPException(404, detail={"error": "job_not_found"})
    return JSONResponse({"state": state}, headers=PRIVATE)


@router.get("/jobs/{job}/result")
def result(job: UUID, request: Request, user=Depends(get_current_user_optional)):
    owner = principal(request, user)
    row = one(
        """SELECT j.state,j.plan,j.scope_id,p.result,p.http_status,j.public_error_code,
        p.result_until>clock_timestamp() AS valid
        FROM public.redocx_job_ledger_v1 j LEFT JOIN public.redocx_queue_payload_v2 p ON j.id=p.job_id
        WHERE j.id=%s AND j.owner_id=%s""",
        (job, owner),
    )
    visible(owner, row)
    if row["state"] in ("queued", "running", "reconcile_required"):
        raise HTTPException(409, detail={"error": row["state"]})
    if row["result"] and row["valid"]:
        return JSONResponse(
            unseal("result", job, row["result"]),
            status_code=row["http_status"],
            headers=PRIVATE,
        )
    if row["state"] == "succeeded":
        raise HTTPException(410, detail={"error": "job_result_expired"})
    return JSONResponse(
        {
            "detail": {
                "error": row["public_error_code"] or row["state"],
                "message": "Processing did not complete. Check this job before resubmitting.",
            }
        },
        status_code={"expired": 410, "cancelled": 409, "rejected": 422}.get(
            row["state"], 503
        ),
        headers=PRIVATE,
    )


@router.api_route("/analyzer/artifacts/jobs-v2/{job}/{file}", methods=["GET", "HEAD"])
def artifact(
    job: UUID, file: UUID, request: Request, user=Depends(get_current_user_optional)
):
    owner = principal(request, user)
    row = one(
        """SELECT j.scope_id,j.plan,d.size_bytes,
          floor(extract(epoch FROM least(p.result_until,d.cleanup_at)-clock_timestamp()))::int AS ttl
        FROM public.redocx_job_ledger_v1 j JOIN public.redocx_queue_payload_v2 p ON j.id=p.job_id
        JOIN public.redocx_staged_downloads d ON d.id=ANY(p.files)
        WHERE j.id=%s AND j.state='succeeded' AND j.owner_id=%s AND d.id=%s AND NOT d.cleaned""",
        (job, owner, file),
    )
    visible(owner, row)
    if not row["ttl"] or row["ttl"] <= 1:
        raise HTTPException(410, detail={"error": "job_result_expired"})
    if request.method == "HEAD":
        return Response(headers={**PRIVATE, "Content-Length": str(row["size_bytes"])})
    client, bucket = staging.storage()
    url = client.generate_presigned_url(
        "get_object",
        Params={"Bucket": bucket, "Key": staging.DOWNLOAD_PREFIX + str(file)},
        ExpiresIn=min(60, row["ttl"]),
    )
    headers = {**PRIVATE, "X-ReDOCX-Bucket-Delivery": "1"}
    if request.headers.get(staging.DOWNLOAD_DESCRIPTOR_HEADER) == "1":
        return JSONResponse({"download_url": url}, headers=headers)
    return RedirectResponse(url, status_code=302, headers=headers)

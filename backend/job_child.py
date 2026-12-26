"""One isolated Linux process per job. No socket listener and no user token replay."""

from __future__ import annotations
import asyncio
from contextlib import contextmanager
from datetime import timedelta
import hashlib
import json
import os
from pathlib import Path
import sys
from time import monotonic
from uuid import UUID, uuid4
import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.routing import APIRoute
from starlette.datastructures import FormData
from psycopg.types.json import Jsonb
from backend.job_store import (
    one,
    context_id,
    current_access,
    features,
    seal,
    unseal,
    runtime,
    CHUNK,
)
from backend.job_ledger import JobLedger, Claim, InvalidTransition, LostLease
from backend import scanner_client


class Deny(Exception):
    pass


def snapshot(job, worker, fence):
    row = one(
        """SELECT j.id AS job_id,j.owner_id,j.scope_id,j.plan,j.feature,j.manifest_id,
          j.manifest_sha256,j.worker_id,j.fence,j.attempts,p.authenticated_context,u.manifest
        FROM public.redocx_job_ledger_v1 j JOIN public.redocx_queue_payload_v2 p ON p.job_id=j.id
        JOIN public.redocx_staged_uploads u ON u.id=j.manifest_id AND u.id=p.ticket
        WHERE j.id=%s AND j.worker_id=%s AND j.fence=%s AND j.state='running' AND j.phase='scanning'
        AND j.lease_until>clock_timestamp() AND NOT j.cancel_requested AND p.admitted AND u.claimed AND NOT u.cleaned
        AND u.feature=j.feature AND u.owner_id=j.owner_id""",
        (job, worker, fence),
    )
    if not row:
        raise LostLease()
    context = unseal("input", job, row.pop("authenticated_context"))
    manifest = json.loads(row.pop("manifest"))
    c = Claim(**row)
    if (
        c.feature not in features()
        or [c.owner_id, c.scope_id, c.plan, c.feature, c.manifest_sha256]
        != [context[k] for k in ("owner", "scope", "plan", "feature", "digest")]
        or context_id(c.manifest_id, manifest, context["hashes"]) != c.manifest_sha256
    ):
        raise Deny("MANIFEST_INVALID")
    return c, context, manifest


def inspect_inputs(c, ctx, files):
    from backend import railway_direct_upload as staging

    receipts = []
    fields = None
    actual = []
    if len(files) != len(ctx["hashes"]):
        raise Deny("INPUT_CHANGED")
    for i, (field, f) in enumerate(files):
        # One private named copy at a time. Bind each verified file to the browser's ordered chunks.
        path = Path("quarantine.bin")
        try:
            digest = hashlib.sha256()
            with path.open("xb") as out:
                for h in ctx["hashes"][i]:
                    block = f.file.read(CHUNK)
                    if not block or hashlib.sha256(block).hexdigest() != h:
                        raise Deny("INPUT_CHANGED")
                    digest.update(block)
                    out.write(block)
                if f.file.read(1):
                    raise Deny("INPUT_CHANGED")
            f.file.seek(0)
            receipt = scanner_client.scan_receipt(path)
            if receipt["verdict"] != "clean":
                raise Deny(
                    "MALWARE_DETECTED"
                    if receipt["verdict"] == "detected"
                    else "UNINSPECTABLE"
                )
            if digest.hexdigest() != receipt["sha256"] or receipt["bytes"] != f.size:
                raise Deny("INPUT_CHANGED")
            receipts.append(receipt)
        finally:
            path.unlink(missing_ok=True)
        if field == staging.METADATA_FIELD:
            if fields is not None:
                raise Deny("INVALID_METADATA")
            try:
                fields = json.loads(f.file.read())
            except (ValueError, RecursionError):
                raise Deny("INVALID_METADATA") from None
        else:
            actual.append((field, f))
    if (
        type(fields) is not list
        or len(fields) > 1000
        or any(
            type(pair) is not list
            or len(pair) != 2
            or any(type(t) is not str for t in pair)
            or pair[0] in staging.FIELDS[c.feature] | {staging.METADATA_FIELD}
            for pair in fields
        )
    ):
        raise Deny("INVALID_METADATA")
    for name in ("text", "questions_json"):
        if sum(k == name and bool(v.strip()) for k, v in fields) > 1:
            raise Deny("INVALID_METADATA")
    if c.feature.endswith("pdf/compress"):
        fields = [(k, v) for k, v in fields if k != "async_processing"] + [
            ("async_processing", "false")
        ]
    return FormData([*(tuple(pair) for pair in fields), *actual]), receipts


def access(c):
    user, e, scope, plan = current_access(c.owner_id)
    if (scope, plan) != (c.scope_id, c.plan):
        raise Deny("ACCESS_CHANGED")
    return user, e


@contextmanager
def paid_execution(c, guard):
    from backend.rate_limiter.shared import (
        PAID_PLAN_POLICIES,
        PAID_EXPENSIVE_FEATURES,
        get_shared_rate_limiter,
    )

    if (
        c.plan not in PAID_PLAN_POLICIES
        or guard.redocx_feature not in PAID_EXPENSIVE_FEATURES
    ):
        yield
        return
    policy = PAID_PLAN_POLICIES[c.plan]
    limiter = get_shared_rate_limiter().backend
    k = f"rate:{policy.tier_name}:scope:{c.scope_id}:concurrency"
    outcome = limiter.acquire_lease(
        key=k,
        limit=policy.concurrent_expensive_jobs,
        lease_seconds=max(runtime() + 120, policy.concurrency_lease_seconds),
    )
    if not outcome.allowed or not outcome.token:
        raise scanner_client.ScannerError(
            "busy"
        )  # No engine or provider call has started.
    try:
        yield
    finally:
        limiter.release_lease(key=k, token=outcome.token)


@contextmanager
def measure(c, router_type):
    """Conservative interval inside WorkflowRouter.execute. Trim full DB round trips."""
    original = router_type.execute

    def wrapped(self, *args, **kwargs):
        before = monotonic()
        first = one(
            """SELECT clock_timestamp() AS ts FROM public.redocx_job_ledger_v1 WHERE id=%s
                   AND state='running' AND phase='processing' AND worker_id=%s AND fence=%s
                   AND NOT cancel_requested AND lease_until>clock_timestamp()""",
            (c.job_id, c.worker_id, c.fence),
        )
        if not first:
            raise LostLease()
        start = first["ts"] + timedelta(seconds=monotonic() - before)
        try:
            return original(self, *args, **kwargs)
        finally:
            before = monotonic()
            last = one("SELECT clock_timestamp() AS ts")["ts"]
            end = last - timedelta(seconds=monotonic() - before)
            if end > start:
                one(
                    """INSERT INTO public.redocx_execution_v2(id,job_id,fence,started_at,stopped_at)
                    VALUES (%s,%s,%s,%s,%s)""",
                    (uuid4(), c.job_id, c.fence, start, end),
                )

    router_type.execute = wrapped
    try:
        yield
    finally:
        router_type.execute = original


async def invoke(c, ctx, form, user, entitlement, route, guard):
    from backend.auth0_dependencies import get_current_user, get_current_user_optional
    from backend.rate_limiter.shared import BucketSpec
    from backend.errors import install_error_handlers

    app = FastAPI()
    install_error_handlers(app)

    def identity():
        return user

    def required():
        if user is None:
            raise HTTPException(401)
        return user

    def admitted(request: Request):
        request.state.redocx_usage_entitlement = entitlement
        request.state.redocx_defer_external = ctx["defer"]
        request.state.redocx_pending_free_buckets = tuple(
            BucketSpec(**b) for b in ctx["buckets"]
        )
        request.state.redocx_free_usage_identity = ctx["identity"]
        if guard.redocx_batch:
            if not user or not entitlement or not entitlement.is_paid:
                raise HTTPException(403)
            return entitlement

    app.dependency_overrides = {
        get_current_user: required,
        get_current_user_optional: identity,
        guard: admitted,
    }

    class Prepared(APIRoute):
        def get_route_handler(self):
            handler = super().get_route_handler()

            async def call(request: Request):
                if user is None:
                    request.scope["redocx_verified_guest"] = c.owner_id
                # Same Starlette form cache contract used by StagedUploadRoute.
                request._form = form
                return await handler(request)

            return call

    path = "/api/v1/analyzer/" + c.feature
    app.router.add_api_route(
        path,
        route.endpoint,
        methods=["POST"],
        dependencies=route.dependencies,
        response_model=route.response_model,
        route_class_override=Prepared,
        status_code=route.status_code,
        response_model_exclude_none=route.response_model_exclude_none,
    )
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://worker.invalid"
    ) as client:
        res = await client.post(path)
    if res.status_code >= 500 or 300 <= res.status_code < 400:
        error = RuntimeError("downstream processing error")
        error.status_code = res.status_code
        raise error
    return res.status_code, res.json()


def publish_files(c, data, user, seconds):
    from backend.routes.route_v1 import download_artifact
    from backend.railway_direct_upload import stage_download

    scope = {
        "type": "http",
        "method": "GET",
        "path": "/api/v1/analyzer/artifacts/",
        "headers": [],
        "query_string": b"",
    }
    if user is None:
        scope["redocx_verified_guest"] = c.owner_id
    mapping = {}

    def walk(item):
        if isinstance(item, list):
            for val in item:
                walk(val)
        elif isinstance(item, dict):
            for name, val in list(item.items()):
                if name not in (
                    "preview_payload",
                    "preview_rows",
                    "metadata",
                    "extracted_data",
                ):
                    walk(val)
            key = "storage_key" if "storage_key" in item else "storageKey"
            value = item.get(key)
            if not value or not isinstance(value, str):
                return
            if value not in mapping:
                # Demand the existing local owner/expiry checks before touching any artifact bytes.
                file = download_artifact(
                    request=Request(scope), storage_key=value, current_user=user
                )
                path = Path(file.path).resolve(strict=True)
                if Path.cwd().resolve() not in path.parents:
                    raise RuntimeError("artifact outside isolated workdir")
                with path.open("rb") as handle:
                    ticket = stage_download(
                        handle,
                        os.fstat(handle.fileno()).st_size,
                        file.headers,
                        file.media_type,
                        c.owner_id,
                        job_seconds=seconds,
                    )
                mapping[value] = str(UUID(ticket))
            item[key] = "jobs-v2/" + str(c.job_id) + "/" + mapping[value]
            item["downloadUrl" if "downloadUrl" in item else "download_url"] = (
                "/api/v1/analyzer/artifacts/" + item[key]
            )

    walk(data)
    return list(mapping.values())


class _BeforeProcessing(Exception):
    """Raised only inside the explicit read/validate portion of this child."""


@contextmanager
def _checking(stage):
    try:
        yield
    except (Deny, scanner_client.ScannerError, HTTPException, InvalidTransition, LostLease):
        raise
    except RuntimeError as error:
        # No boundary for lease acquisition, mark_verified, invocation or publishing.
        # An ambiguous exception in those paths must still go to reconciliation.
        raise _BeforeProcessing(stage) from error


def _check_summary_config(feature):
    """Staging policy for the OpenAI-compatible summary workflow only."""
    if feature not in ("summarize", "batch/summarize"):
        return
    if os.getenv("RAILWAY_ENVIRONMENT_NAME", "").strip().lower() != "staging":
        return
    # Presence check only. Never log the value or make an external probe.
    value = os.getenv("OPENAI_API_KEY", "").strip()
    if not value or value.startswith("${{"):
        raise RuntimeError("Summary provider key unconfigured")


def run(c, ctx, manifest):
    with _checking("route_import"):
        from backend import railway_direct_upload as staging
        from backend.job_api import contract
        from backend.routes.route_v1 import WorkflowRouter
        from backend.src.storage.artifacts import DEFAULT_RETENTION_MINUTES

    with _checking("access"):
        access(c)
    with _checking("route_binding"):
        route, guard = contract(c.feature)
    with _checking("provider_configuration"):
        _check_summary_config(c.feature)
    with _checking("input_retrieval"):
        files = staging.hydrate(str(c.manifest_id), manifest, retain=True)
    try:
        with _checking("input_inspection"):
            form, receipts = inspect_inputs(c, ctx, files)
        with _checking("access_recheck"):
            user, e = access(c)

        def save(cur):
            cur.execute(
                "UPDATE public.redocx_queue_payload_v2 SET evidence=%s WHERE job_id=%s",
                (Jsonb(receipts), c.job_id),
            )
            if cur.rowcount != 1:
                raise LostLease()

        with paid_execution(c, guard):
            JobLedger().mark_verified(c, uuid4(), save=save)
            with measure(c, WorkflowRouter):
                status, data = asyncio.run(invoke(c, ctx, form, user, e, route, guard))
        access(c)
        seconds = max(1, min(int(DEFAULT_RETENTION_MINUTES) * 60, 1800))
        files_out = publish_files(c, data, user, seconds) if status < 300 else []
        sealed = seal("result", c.job_id, data)
        if len(sealed) > 8388608:
            raise RuntimeError("result limit exceeded")
        Path("result.bin").write_bytes(sealed)
        return {
            "state": "succeeded" if status < 300 else "rejected",
            "status": status,
            "files": files_out,
            "ttl": seconds,
            "error": None if status < 300 else "REQUEST_REJECTED",
        }
    finally:
        for _, file in files:
            file.file.close()


def _child_failure(exc, job, fence, *, check=None):
    """Only static codes and the location in this file, never exception text."""
    try:
        kind = type(exc).__name__
        if kind not in {
            "RuntimeError", "ValueError", "HTTPException", "PermissionError",
            "FileNotFoundError", "TimeoutError", "ClientError", "KeyError",
            "TypeError", "OSError", "OperationalError", "PoolTimeout",
            "InvalidTag", "JSONDecodeError", "ModuleNotFoundError",
            "EndpointConnectionError", "ReadTimeoutError", "ConnectTimeoutError",
        }:
            kind = "Other"
        event = dict(event="job_child_error", job=str(job), fence=fence, type=kind)
        if check in ("route_import", "access", "route_binding", "input_retrieval",
                     "input_inspection", "access_recheck", "provider_configuration"):
            event["preflight_check"] = check
        frame = exc.__traceback__
        while frame is not None:
            code = frame.tb_frame.f_code
            if code.co_filename == __file__ and code.co_name in {
                "main", "snapshot", "run", "inspect_inputs", "access", "paid_execution",
                "wrapped", "invoke", "publish_files", "walk", "admitted", "save",
            }:
                event.update(stage=code.co_name, line=frame.tb_lineno)
            frame = frame.tb_next
        if type(exc) is RuntimeError and exc.args and type(exc.args[0]) is str:
            event["reason"] = {
                "Summary provider key unconfigured": "SUMMARY_KEY_UNCONFIGURED",
                "downstream processing error": "ROUTE_STATUS",
                "artifact outside isolated workdir": "ARTIFACT_PATH",
                "result limit exceeded": "SEALED_RESULT_TOO_LARGE",
                "Bucket endpoint must use HTTPS": "BUCKET_HTTPS",
                "Invalid bucket addressing style": "BUCKET_STYLE",
                "Missing or ambiguous analyzer route": "ROUTE_LOOKUP",
                "Feature guard configuration mismatch": "ROUTE_GUARD",
            }.get(exc.args[0], "UNCLASSIFIED")
        status = getattr(exc, "status_code", None)
        if type(status) is int and 100 <= status <= 599:
            event["http_status"] = status
        print(json.dumps(event), flush=True)
    except Exception:
        pass  # A diagnostic failure must never affect the job decision.


def main():
    if os.getenv("REDOCX_INTERNAL_JOB_CHILD") != "1":
        raise SystemExit("Use the worker supervisor")
    job, worker, fence = UUID(sys.argv[1]), UUID(sys.argv[2]), int(sys.argv[3])
    try:
        c, ctx, manifest = snapshot(job, worker, fence)
        payload = run(c, ctx, manifest)
    except _BeforeProcessing as exc:
        _child_failure(exc.__cause__, job, fence, check=exc.args[0])
        payload = {"state": "failed", "error": "JOB_PREFLIGHT_FAILED"}
    except Deny as exc:
        payload = {"state": "rejected", "error": str(exc)}
    except scanner_client.ScannerError as exc:
        if exc.reason in ("busy", "timeout", "unavailable"):
            payload = {"state": "retry", "error": "SCANNER_BUSY"}
        else:
            payload = {"state": "rejected", "error": "SCAN_NOT_VERIFIED"}
    except (LostLease, InvalidTransition):
        row = one(
            """SELECT cancel_requested FROM public.redocx_job_ledger_v1 WHERE id=%s
            AND fence=%s AND worker_id=%s AND state='running' AND lease_until>clock_timestamp()""",
            (job, fence, worker),
        )
        if not row or not row["cancel_requested"]:
            raise SystemExit(3)
        payload = {"state": "cancelled"}
    except HTTPException as exc:
        row = one(
            "SELECT phase FROM public.redocx_job_ledger_v1 WHERE id=%s AND fence=%s",
            (job, fence),
        )
        if not row or row["phase"] != "scanning":
            _child_failure(exc, job, fence)
            raise SystemExit(4)
        payload = {
            "state": "rejected" if exc.status_code < 500 else "retry",
            "error": "PRECHECK_FAILED",
        }
    except Exception as exc:
        _child_failure(exc, job, fence)
        raise SystemExit(4)
    Path("outcome.json").write_text(json.dumps(payload))


if __name__ == "__main__":
    main()

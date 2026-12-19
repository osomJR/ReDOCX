from __future__ import annotations

from pathlib import Path
from dotenv import load_dotenv
import logging
import os
import re
from contextlib import asynccontextmanager

from backend.routes.account import router as account_router
from backend.organizations import router as organizations_router
from backend.team_communications import (
    router as team_communications_router,
    start_team_realtime_services,
    start_team_delivery_services,
    stop_team_realtime_services,
)
from backend.team_attachment_http import TeamAttachmentRequestSizeLimitMiddleware
from backend.team_attachment_routes import router as team_attachment_router
from backend.team_governance import router as team_governance_router
from backend.storage_retention import (
    start_storage_retention_services,
    stop_storage_retention_services,
)
from backend.billing import router as billing_router
from backend.billing_schema import assert_billing_schema_ready
from fastapi import APIRouter, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, PlainTextResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from backend.errors import install_error_handlers
from backend.routes.route_v1 import router as analyzer_router
from backend.railway_direct_upload import start_cleanup, stop_cleanup
from backend.team_attachment_bucket import cleanup_team_tickets
import asyncio
import anyio
from backend.routes.billing_webhooks import router as billing_webhooks_router


ENV_PATH = Path(__file__).resolve().parents[2] / ".env"
load_dotenv(dotenv_path=ENV_PATH)

API_V1_PREFIX = "/api/v1"

SENSITIVE_QUERY_RE = re.compile(
    r"([?&](?:token|access_token|id_token|download_name|X-Amz-Signature|X-Amz-Credential|X-Amz-Security-Token)=)[^&\s\"]+",
    re.IGNORECASE,
)
RUNTIME_STORAGE_PATH_RE = re.compile(
    r"(?:(?:[A-Za-z]:[\\/])|/)?(?:[^\s\"']+[\\/])?"
    r"(?:uploads|artifacts|outputs|runtime)[\\/][^\s\"'?,}]+",
    re.IGNORECASE,
)
TEMPORARY_FILE_PATH_RE = re.compile(
    r"/tmp/[^\s\"'?,}]+",
    re.IGNORECASE,
)

DEFAULT_ROBOTS_TXT = """User-agent: *
Allow: /

# Keep private application, authentication, and API surfaces out of search results.
Disallow: /api/
Disallow: /auth/
Disallow: /account/
Disallow: /dashboard/
Disallow: /settings/
Disallow: /team/messages

Sitemap: https://redocx.app/sitemap.xml
"""


def _load_robots_txt() -> str:
    configured_path = os.getenv("ROBOTS_TXT_PATH", "").strip()
    candidates: list[Path] = []

    if configured_path:
        candidates.append(Path(configured_path).expanduser())

    current_file = Path(__file__).resolve()
    candidates.extend(
        [
            current_file.parent / "robots.txt",
            current_file.parent.parent / "robots.txt",
            Path.cwd() / "robots.txt",
            Path("/app/backend/robots.txt"),
        ]
    )

    for candidate in candidates:
        if candidate.is_file():
            return candidate.read_text(encoding="utf-8")

    return DEFAULT_ROBOTS_TXT


class RedactAuthTokenFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        def redact(value: object) -> object:
            if isinstance(value, str):
                value = SENSITIVE_QUERY_RE.sub(r"\1[REDACTED]", value)
                value = RUNTIME_STORAGE_PATH_RE.sub("[REDACTED_STORAGE_PATH]", value)
                value = TEMPORARY_FILE_PATH_RE.sub("[REDACTED_TEMP_PATH]", value)
                return value
            return value

        record.msg = redact(record.msg)

        if isinstance(record.args, tuple):
            record.args = tuple(redact(arg) for arg in record.args)
        elif isinstance(record.args, dict):
            record.args = {key: redact(value) for key, value in record.args.items()}

        return True


def _normalize_http_exception_detail(detail: object) -> dict[str, object]:
    if isinstance(detail, dict):
        return detail

    message = str(detail or "Request failed.")
    return {
        "error": "invalid_request",
        "message": message,
    }


async def _http_exception_handler(_request: Request, exc: StarletteHTTPException) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content=_normalize_http_exception_detail(exc.detail),
        headers=getattr(exc, "headers", None),
    )


def install_auth_log_redaction() -> None:
    redaction_filter = RedactAuthTokenFilter()
    loggers = [
        logging.getLogger(),
        logging.getLogger("uvicorn"),
        logging.getLogger("uvicorn.access"),
        logging.getLogger("uvicorn.error"),
        logging.getLogger("backend"),
    ]
    for logger in loggers:
        if not any(isinstance(item, RedactAuthTokenFilter) for item in logger.filters):
            logger.addFilter(redaction_filter)
        for handler in logger.handlers:
            if not any(isinstance(item, RedactAuthTokenFilter) for item in handler.filters):
                handler.addFilter(redaction_filter)


def _csv_env(name: str, default: str) -> list[str]:
    raw = os.getenv(name, default)
    return [item.strip() for item in raw.split(",") if item.strip()]


def _is_production() -> bool:
    environment = (
        os.getenv("APP_ENV", "").strip()
        or os.getenv("ENVIRONMENT", "").strip()
        or os.getenv("RAILWAY_ENVIRONMENT_NAME", "").strip()
    ).lower()
    return environment in {"production", "prod"}


def _origin_from_url_env(name: str) -> str | None:
    raw = os.getenv(name, "").strip().rstrip("/")
    if not raw.startswith(("http://", "https://")):
        return None
    return raw


def _cors_origins() -> list[str]:
    configured = [origin for origin in _csv_env("CORS_ALLOW_ORIGINS", "") if origin != "*"]
    inferred = [
        _origin_from_url_env("APP_BASE_URL"),
        _origin_from_url_env("FRONTEND_URL"),
        _origin_from_url_env("NEXT_PUBLIC_APP_URL"),
    ]
    defaults = (
        ["https://redocx.app", "https://www.redocx.app"]
        if _is_production()
        else ["http://localhost:3000", "http://127.0.0.1:3000"]
    )
    return list(dict.fromkeys([*configured, *(item for item in inferred if item), *defaults]))


@asynccontextmanager
async def lifespan(app: FastAPI):
    del app
    from backend.processing_proxy import role
    if role() == "worker":
        assert_billing_schema_ready(force=True)
        start_storage_retention_services()
        try:
            yield
        finally:
            stop_storage_retention_services()
        return
    # Billing is money movement. Refuse to serve a release whose database schema
    # cannot safely activate the plans this code can sell.
    assert_billing_schema_ready(force=True)
    start_storage_retention_services()
    staged_cleanup = None
    team_realtime_started = False
    broker_retry_task = None
    async def team_cleanup_loop():
        while True:
            try:
                await anyio.to_thread.run_sync(cleanup_team_tickets)
            except Exception:
                logging.getLogger(__name__).exception("Team staging cleanup failed")
            await asyncio.sleep(300)
    team_cleanup_task=asyncio.create_task(team_cleanup_loop())
    async def esignature_notifications_loop():
        from backend.esignature_notifications import dispatch_one
        while True:
            try:
                did_work = await anyio.to_thread.run_sync(dispatch_one)
                await asyncio.sleep(0.2 if did_work else 5)
            except Exception as exc:
                logging.getLogger(__name__).warning("E-signature notification worker unavailable: %s", type(exc).__name__)
                await asyncio.sleep(30)
    esignature_notifications_task=asyncio.create_task(esignature_notifications_loop())
    from backend.team_push_jobs import run_team_push_worker
    team_push_task = asyncio.create_task(run_team_push_worker())
    try:
        staged_cleanup = start_cleanup()
        try:
            await start_team_realtime_services()
            team_realtime_started = True
        except Exception as exc:
            # Upstash can temporarily reject Redis commands during startup.
            # Keep HTTP authentication available, but do not relax shared
            # realtime requirements or suppress unrelated startup failures.
            if not (
                type(exc).__module__ == "redis.exceptions"
                and type(exc).__name__ == "ResponseError"
                and "temporarily rate-limited" in str(exc).lower()
            ):
                raise
            await start_team_delivery_services()
            team_realtime_started = True
            logging.getLogger(__name__).warning("Team realtime temporarily rate-limited; retrying in the background")
            async def retry_team_broker():
                delay = 15
                while True:
                    await asyncio.sleep(delay)
                    try:
                        await start_team_realtime_services()
                        return
                    except Exception as retry_error:
                        logging.getLogger(__name__).warning("Team realtime retry failed (%s)", type(retry_error).__name__)
                        delay = min(delay * 2, 120)
            broker_retry_task = asyncio.create_task(retry_team_broker(), name="team-realtime-startup-retry")
        yield
    finally:
        if broker_retry_task is not None:
            broker_retry_task.cancel()
            await asyncio.gather(broker_retry_task, return_exceptions=True)
        team_push_task.cancel()
        await asyncio.gather(team_push_task, return_exceptions=True)
        esignature_notifications_task.cancel()
        try:
            await esignature_notifications_task
        except asyncio.CancelledError:
            pass
        team_cleanup_task.cancel()
        try:
            await team_cleanup_task
        except asyncio.CancelledError:
            pass
        try:
            if team_realtime_started:
                await stop_team_realtime_services()
        finally:
            try:
                stop_cleanup(staged_cleanup)
            finally:
                stop_storage_retention_services()


def create_app() -> FastAPI:
    install_auth_log_redaction()

    app = FastAPI(
        title="Analyzer API v1",
        version="1.0.0",
        lifespan=lifespan,
    )

    install_error_handlers(app)
    from backend.processing_admission import ProcessingAdmissionMiddleware
    from backend.processing_proxy import role, ProcessingProxyMiddleware, WorkerBoundaryMiddleware
    service_role = role()
    if service_role == "gateway":
        app.add_middleware(ProcessingProxyMiddleware)
    else:
        app.add_middleware(ProcessingAdmissionMiddleware)
    if service_role == "worker":
        app.add_middleware(WorkerBoundaryMiddleware)

    # Preserve FastAPI/Starlette HTTPException statuses even if backend.errors
    # installs a broad Exception handler for unexpected failures.
    app.add_exception_handler(StarletteHTTPException, _http_exception_handler)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=_cors_origins(),
        allow_credentials=os.getenv("CORS_ALLOW_CREDENTIALS", "true").strip().lower()
        not in {"0", "false", "no"},
        # Preserve the existing method/header compatibility surface. The
        # security boundary is the explicit origin list, not a restrictive
        # header allowlist that could break analyzer or upload clients.
        allow_methods=_csv_env("CORS_ALLOW_METHODS", "*"),
        allow_headers=_csv_env("CORS_ALLOW_HEADERS", "*"),
    )

    # This limit is deliberately scoped to team-message attachments. Feature
    # processing uploads keep their existing limits and middleware behavior.
    app.add_middleware(TeamAttachmentRequestSizeLimitMiddleware)

    @app.get("/robots.txt", response_class=PlainTextResponse, include_in_schema=False)
    def robots_txt() -> PlainTextResponse:
        return PlainTextResponse(_load_robots_txt(), media_type="text/plain")

    v1_router = APIRouter(prefix=API_V1_PREFIX)
    if service_role == "combined" and os.getenv("REDOCX_QUEUE_MODE","off") != "off":
        from backend.job_api import router as job_router
        from backend.job_store import check_config
        check_config()
        v1_router.include_router(job_router)
    if service_role != "gateway":
        v1_router.include_router(analyzer_router)
    if service_role != "worker":
        v1_router.include_router(account_router)
        v1_router.include_router(organizations_router)
        v1_router.include_router(team_communications_router)
        v1_router.include_router(team_attachment_router)
        v1_router.include_router(team_governance_router)
        v1_router.include_router(billing_router)
        v1_router.include_router(billing_webhooks_router)
    app.include_router(v1_router)

    @app.get("/", tags=["system"])
    def root() -> dict[str, str]:
        return {
            "service": "analyzer-api",
            "status": "ok",
        }

    @app.get("/health/vault", tags=["system"])
    def vault_health():
        from backend.routes.route_v1 import _vault_engine, _vault_http_error
        from backend.src.storage.vault_errors import VaultIntegrityError, VaultStorageUnavailable
        try:
            _vault_engine().check_ready()
        except (VaultIntegrityError, VaultStorageUnavailable) as exc:
            raise _vault_http_error(exc) from exc
        return {"status": "ok"}

    @app.get("/health/uploads", tags=["system"])
    @app.get("/health/scanner", tags=["system"])
    def scanner_health():
        from backend.scanner_client import ScannerError, ready
        try:
            ready()
        except ScannerError:
            return JSONResponse(status_code=503, content={"status": "unavailable"}, headers={"Cache-Control":"no-store"})
        return {"status":"ok"}

    @app.get("/health/worker", tags=["system"])
    async def worker_health():
        from backend.processing_proxy import worker_live
        if service_role == "gateway" and not await worker_live():
            return JSONResponse(status_code=503, content={"status":"unavailable"}, headers={"Cache-Control":"no-store"})
        return {"status":"ok", "mode":"compatibility" if service_role != "combined" else "combined"}

    @app.get("/health/live", tags=["system"])
    @app.get("/health", tags=["system"])
    def health() -> dict[str, str]:
        return {
            "status": "ok",
        }

    return app


app = create_app()

__all__ = ["app", "create_app"]

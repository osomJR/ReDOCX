"""Optional stateless ingress. Use a server-side Next.js origin and shared ingress token."""

import hmac
import os
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from backend.job_api import router, contract
from backend.job_store import check_config, features, mode, one
from backend.routes.route_v1 import stage_upload_route
from backend.errors import install_error_handlers

token = os.environ["REDOCX_INGRESS_TOKEN"]
if len(token) < 32 or not token.isascii() or mode() == "off":
    raise RuntimeError("Configure an ingress token and enable queue mode")
check_config()
for kind in features():
    contract(kind)
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
install_error_handlers(app)


@app.middleware("http")
async def gate(request: Request, call_next):
    if request.url.path != "/health/ready":
        if not hmac.compare_digest(
            request.headers.get("x-redocx-ingress", "").encode(), token.encode()
        ):
            return JSONResponse({"detail": "Not found"}, 404)
        if request.method == "POST":
            length = request.headers.get("content-length", "")
            if not length.isdecimal() or len(length) > 8 or int(length) > 320000:
                return JSONResponse({"detail": "Invalid envelope length"}, 413)
    return await call_next(request)


@app.get("/health/ready")
def ready():
    return one("SELECT 'ok' AS status FROM public.redocx_job_control_v1 WHERE id=1")


app.include_router(router, prefix="/api/v1")
app.post("/api/v1/analyzer/uploads/stage")(stage_upload_route)

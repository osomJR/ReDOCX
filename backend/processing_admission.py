"""Conservative pre-body admission for the transitional single-replica deployment.
One admitted analyzer job per process; not a durable queue or distributed lease.
Do not run multiple Uvicorn workers/replicas until the job migration is complete.
"""
from __future__ import annotations
import asyncio
import os
import threading
from starlette.responses import JSONResponse

# This guard protects legacy synchronous routes only. Worker capacity lives
# in the job ledger. Enforce queue-only routing solely for explicitly opted-in paths.
QUEUE_ONLY = frozenset(
    name.strip() for name in os.getenv("REDOCX_QUEUE_ONLY_FEATURES", "").split(",") if name.strip()
)
SLOT=threading.BoundedSemaphore(1)
VAULT_SLOT=threading.BoundedSemaphore(max(1,min(8,int(os.getenv("REDOCX_VAULT_READ_SLOTS","1")))))

def payload(code, message, retryable=True):
    return {'success':False,'error':{'code':code,'message':message,'retryable':retryable},
            'detail':{'error':code.lower(),'message':message,'retryable':retryable}}

class ProcessingAdmissionMiddleware:
    def __init__(self,app): self.app=app
    async def __call__(self,scope,receive,send):
        if scope['type']!='http': return await self.app(scope,receive,send)
        path=scope.get('path',''); method=scope.get('method','')
        # Keep staging authorization, job polling, and artifact streaming out of
        # the single processing slot; Vault download is a heavier operation.
        analyzer=path.startswith('/api/v1/analyzer/')
        gated=analyzer and ((method=='POST' and path.rstrip('/')!='/api/v1/analyzer/uploads/stage') or
                            (method in ('GET','HEAD') and path.startswith('/api/v1/analyzer/vault/items/') and path.endswith('/download')))
        if not gated: return await self.app(scope,receive,send)
        if method == "POST" and path[len("/api/v1/analyzer/"):].rstrip("/") in QUEUE_ONLY:
            return await JSONResponse(
                payload("QUEUE_UNAVAILABLE", "This operation requires queued processing.", retryable=False),
                status_code=409,
                headers={"Cache-Control": "no-store"},
            )(scope, receive, send)
        slot = VAULT_SLOT if method in ("GET","HEAD") and os.getenv("REDOCX_SEPARATE_VAULT_READS")=="1" else SLOT
        if not slot.acquire(blocking=False):
            return await JSONResponse(payload('PROCESSING_CAPACITY_REACHED','Processing is busy. Please retry shortly.'),status_code=503,headers={'Retry-After':'10','Cache-Control':'no-store'})(scope,receive,send)
        try:
            # Admission is held through response generation/stream completion.
            from backend.sync_processing_ledger import observe
            return await observe(self.app,scope,receive,send)
        finally: slot.release()

"""Opt-in synchronous compatibility split, NOT the durable async scheduler.
API forwards analyzer requests to a private worker without buffering file bodies.
Do not activate against existing Vault/artifact data until storage ownership and
account-deletion / signing / compression-job dependencies have been audited.
"""
from __future__ import annotations
import hmac
import os
import threading
from urllib.parse import urlsplit
import httpx
from starlette.responses import JSONResponse
from backend.processing_admission import payload

HOP = {b'host',b'connection',b'keep-alive',b'proxy-authenticate',b'proxy-authorization',b'te',b'trailer',b'transfer-encoding',b'upgrade',b'x-redocx-worker-token'}
PROXY_SLOTS = threading.BoundedSemaphore(16)

def role():
    value=os.getenv('REDOCX_SERVICE_ROLE','combined')
    if value not in ('combined','gateway','worker'):
        raise RuntimeError('Unknown REDOCX_SERVICE_ROLE')
    if value != 'combined' and os.getenv('REDOCX_ENABLE_COMPAT_SPLIT') != '1':
        raise RuntimeError('Compatibility split requires an explicit staging opt-in')
    return value

def secret():
    token=os.environ.get('REDOCX_WORKER_TOKEN','')
    if len(token)<32 or not token.isascii() or any(c.isspace() for c in token):
        raise RuntimeError('Missing private worker token')
    return token.encode('ascii')

def base_url():
    raw=os.environ.get('REDOCX_WORKER_URL',''); u=urlsplit(raw)
    if (u.scheme not in ('http','https') or not u.hostname or u.username or u.password
        or u.path not in ('','/') or u.query or u.fragment or not u.hostname.endswith('.railway.internal')):
        raise RuntimeError('Worker URL must be a private Railway service origin')
    return raw.rstrip('/')

def filtered(headers):
    dynamic=set()
    for key,value in headers:
        if key.lower()==b'connection': dynamic.update(x.strip().lower() for x in value.split(b','))
    return [(k,v) for k,v in headers if k.lower() not in HOP|dynamic]

def forwarded(path):
    return path=='/api/v1/analyzer' or path.startswith('/api/v1/analyzer/') or path=='/health/vault'

async def worker_live():
    try:
        async with httpx.AsyncClient(timeout=5,trust_env=False,follow_redirects=False) as c:
            response=await c.get(base_url()+'/health/live',headers={'X-ReDOCX-Worker-Token':secret().decode()})
            return response.status_code==200
    except (httpx.HTTPError,RuntimeError): return False

class WorkerBoundaryMiddleware:
    def __init__(self,app): self.app=app; self.token=secret()
    async def __call__(self,scope,receive,send):
        if scope['type']=='lifespan': return await self.app(scope,receive,send)
        if scope['type']!='http':
            return await send({'type':'websocket.close','code':1008})
        path=scope.get('path','')
        supplied=[v for k,v in scope.get('headers',[]) if k.lower()==b'x-redocx-worker-token']
        # Railway's deployment healthcheck can probe basic liveness only.
        if path not in ('/health','/health/live') and (len(supplied)!=1 or not hmac.compare_digest(supplied[0],self.token)):
            return await JSONResponse({'error':'not_found'},status_code=404)(scope,receive,send)
        return await self.app(scope,receive,send)

class ProcessingProxyMiddleware:
    def __init__(self,app): self.app=app; self.origin=base_url(); self.token=secret()
    async def __call__(self,scope,receive,send):
        if scope['type']!='http' or not forwarded(scope.get('path','')):
            return await self.app(scope,receive,send)
        if not PROXY_SLOTS.acquire(blocking=False):
            return await self.fail(scope,receive,send,'PROCESSING_CAPACITY_REACHED','Processing is busy. Please retry shortly.',503)
        started=False
        async def body():
            while True:
                msg=await receive()
                if msg['type']=='http.disconnect': raise httpx.ReadError('caller disconnected')
                if msg['type']!='http.request': continue
                if msg.get('body'): yield msg['body']
                if not msg.get('more_body'): break
        try:
            # Use a fixed configured origin; raw path and query cannot change the host.
            raw_path=scope.get('raw_path') or scope['path'].encode('utf-8')
            if not raw_path.startswith(b'/') or raw_path.startswith(b'//'):
                return await self.fail(scope,receive,send,'INVALID_REQUEST','Invalid processing request.',400)
            url=httpx.URL(self.origin).copy_with(raw_path=raw_path+(b'?'+scope['query_string'] if scope.get('query_string') else b''))
            headers=filtered(scope.get('headers',[]))+[(b'x-redocx-worker-token',self.token)]
            async with httpx.AsyncClient(timeout=httpx.Timeout(300,connect=5,write=60,pool=5),trust_env=False,follow_redirects=False) as client:
                async with client.stream(scope['method'],url,headers=headers,content=body() if scope['method'] not in ('GET','HEAD') else None) as response:
                    await send({'type':'http.response.start','status':response.status_code,'headers':filtered(response.headers.raw)})
                    started=True
                    async for chunk in response.aiter_raw():
                        await send({'type':'http.response.body','body':chunk,'more_body':True})
                    await send({'type':'http.response.body','body':b'','more_body':False})
        except httpx.HTTPError:
            # No automatic replay of a potentially side-effecting request.
            if started: raise
            return await self.fail(scope,receive,send,'PROCESSING_WORKER_UNAVAILABLE','Processing service was interrupted. Check the result before retrying.',503)
        finally: PROXY_SLOTS.release()
    async def fail(self,scope,receive,send,code,message,status):
        await JSONResponse(payload(code,message,retryable=code=='PROCESSING_CAPACITY_REACHED'),status_code=status,headers={'Cache-Control':'no-store'})(scope,receive,send)

"""Bounded private scanner client. Never retries or falls back to a local engine silently."""
from __future__ import annotations
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import time
from urllib.parse import urlsplit

class ScannerError(RuntimeError):
    def __init__(self, reason):
        self.reason = reason
        super().__init__(reason)

def configured():
    return os.getenv('REDOCX_SCANNER_BACKEND','local') == 'remote'

def connection(timeout):
    try:
        url = urlsplit(os.environ['REDOCX_SCANNER_URL'])
        token = os.environ['REDOCX_SCANNER_TOKEN']
        if (url.scheme not in ('http','https') or not url.hostname or url.username or url.password
            or url.path not in ('','/') or url.query or url.fragment or len(token)<32
            or not token.isascii() or any(c.isspace() for c in token)):
            raise ValueError()
        # Plain HTTP is allowed only inside Railway's encrypted private mesh.
        if url.scheme == 'http' and not (url.hostname.endswith('.railway.internal') or url.hostname in ('localhost','127.0.0.1','::1') and os.getenv('REDOCX_SCANNER_ALLOW_LOOPBACK')=='1'):
            raise ValueError()
        cls = http.client.HTTPSConnection if url.scheme=='https' else http.client.HTTPConnection
        return cls(url.hostname,url.port,timeout=timeout), token
    except (KeyError, ValueError) as exc:
        raise ScannerError('misconfigured') from exc

def parse_response(conn):
    response = conn.getresponse()
    raw = response.read(4097)
    if len(raw)>4096:
        raise ScannerError('invalid_response')
    try: payload=json.loads(raw)
    except (ValueError,UnicodeError) as exc: raise ScannerError('invalid_response') from exc
    if not isinstance(payload,dict): raise ScannerError('invalid_response')
    return response.status,payload

def ready():
    conn,token = connection(8)
    try:
        conn.request('GET','/health/ready',headers={'Authorization':'Bearer '+token})
        status,payload=parse_response(conn)
        if status!=200 or payload.get('status')!='ok': raise ScannerError('unavailable')
    except (OSError,http.client.HTTPException) as exc: raise ScannerError('unavailable') from exc
    finally: conn.close()

def scan(path):
    try:
        return _scan(path)
    except OSError as exc:
        raise ScannerError('unavailable') from exc

def scan_receipt(path):
    try:
        return _scan(path, receipt=True)
    except OSError as exc:
        raise ScannerError('unavailable') from exc

def _scan(path, *, receipt=False):
    path=Path(path)
    with path.open('rb') as handle:
        before=os.fstat(handle.fileno()); size=before.st_size
        if not 0<size<=500*1024**2: raise ScannerError('uninspectable')
        seconds=95 if size<=5*1024**2 else 125 if size<=25*1024**2 else 215 if size<=100*1024**2 else 335
        deadline=time.monotonic()+seconds
        conn,token=connection(8)
        def budget():
            left=deadline-time.monotonic()
            if left<=0: raise TimeoutError()
            return left
        try:
            # An explicit connection means send operations use the deadline, not the 8s connect timeout.
            conn.connect()
            conn.putrequest('POST','/v1/scan',skip_accept_encoding=True)
            conn.putheader('Authorization','Bearer '+token)
            conn.putheader('Content-Type','application/octet-stream')
            conn.putheader('Content-Length',str(size)); conn.endheaders()
            digest=hashlib.sha256(); left=size
            while left:
                block=handle.read(min(256*1024,left))
                if not block: raise ScannerError('changed_input')
                digest.update(block); left-=len(block)
                conn.sock.settimeout(min(15,budget())); conn.send(block)
            after=os.fstat(handle.fileno())
            if handle.read(1) or (before.st_size,before.st_mtime_ns,before.st_ino)!=(after.st_size,after.st_mtime_ns,after.st_ino):
                raise ScannerError('changed_input')
            conn.sock.settimeout(budget())
            status,payload=parse_response(conn)
            if status==503: raise ScannerError('busy' if payload.get('status')=='busy' else 'unavailable')
            if status==413 and payload.get('status')=='uninspectable': raise ScannerError('uninspectable')
            if status!=200 or payload.get('sha256')!=digest.hexdigest() or type(payload.get('bytes')) is not int or payload.get('bytes')!=size or type(payload.get('signature_version')) is not int or payload['signature_version']<=0:
                raise ScannerError('invalid_response')
            verdict=payload.get('status')
            if verdict not in ('clean','detected','uninspectable'): raise ScannerError('invalid_response')
            current=path.stat()
            if (current.st_dev,current.st_ino,current.st_size,current.st_mtime_ns)!=(before.st_dev,before.st_ino,before.st_size,before.st_mtime_ns):
                raise ScannerError('changed_input')
            # Observe only an already validated remote verdict; never change it.
            try:
                from backend.sync_processing_ledger import note_scan
                note_scan(verdict)
            except Exception:
                pass
            if receipt:
                return {"verdict":verdict,"sha256":digest.hexdigest(),"bytes":size,"signature_version":payload["signature_version"]}
            return verdict
        except TimeoutError as exc: raise ScannerError('timeout') from exc
        except (OSError,http.client.HTTPException) as exc: raise ScannerError('unavailable') from exc
        finally: conn.close()


"""Private authenticated, bounded ClamAV gateway. No upload filenames or scan text logged.
Only the gateway listens on TCP; clamd uses a Unix socket. Linux/Python 3.10+.
"""
from __future__ import annotations
import hashlib
import io
import pwd
import hmac
import json
import os
from pathlib import Path
import re
import signal
import socket
import struct
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

CHUNK = 256 * 1024
MAX_BYTES = 500 * 1024 * 1024
MAX_AGE = 48 * 3600
_slots = os.getenv("REDOCX_SCANNER_SLOTS", "2")
if not re.fullmatch("[1-8]", _slots):
    raise ValueError("REDOCX_SCANNER_SLOTS must be an integer from 1 to 8")
SCAN_SLOTS = int(_slots)
SLOT = threading.BoundedSemaphore(SCAN_SLOTS)
PROBE = threading.BoundedSemaphore(1)
SOCKET = os.getenv('REDOCX_CLAMD_SOCKET', '/run/redocx-clamav/clamd.sock')
DB = Path(os.getenv('CLAMAV_DB_DIR', '/var/lib/clamav'))
STOP = threading.Event()

def log(event):
    print(event, flush=True)

def remaining(deadline):
    value = deadline - time.monotonic()
    if value <= 0:
        raise TimeoutError('deadline')
    return value

def recv_frame(sock, deadline):
    data = bytearray()
    while len(data) < 4096:
        sock.settimeout(remaining(deadline))
        block = sock.recv(4096 - len(data))
        if not block:
            raise OSError('incomplete verdict')
        data.extend(block)
        if b'\0' in data:
            if data.count(0) != 1 or not data.endswith(b'\0'):
                raise OSError('ambiguous verdict')
            return bytes(data[:-1])
    raise OSError('oversize verdict')

def command(payload, timeout=5):
    deadline = time.monotonic() + timeout
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as s:
        s.settimeout(remaining(deadline)); s.connect(SOCKET)
        s.sendall(payload)
        return recv_frame(s, deadline)

def versions(name):
    found = {}
    for ext in ('cvd', 'cld'):
        try:
            with (DB / f'{name}.{ext}').open('rb') as f:
                head = f.read(512).strip(b' \0').split(b':')
            if head[0] == b'ClamAV-VDB' and int(head[2]) > 0 and int(head[3]) > 0:
                found[int(head[2])] = int(head[8])
        except (OSError, IndexError, ValueError):
            continue
    return found

def ready_version():
    # Presence and freshness are additional checks, not proof of comprehensive detection.
    daily = versions('daily')
    if not daily or not versions('main') or not versions('bytecode'):
        raise OSError('signature sets missing')
    reply = command(b'zVERSION\0')
    match = re.fullmatch(rb'ClamAV\s+[^/\s]+/(\d+)/[^\x00\r\n]+', reply)
    if not match:
        raise OSError('version unavailable')
    version = int(match[1])
    age = time.time() - daily.get(version, 0)
    if version != max(daily) or not -300 <= age <= MAX_AGE:
        raise OSError('signature stale or not loaded')
    if command(b'zPING\0') != b'PONG':
        raise OSError('scanner not ready')
    return version

def classify(reply):
    if reply == b'stream: OK':
        return 'clean'
    if reply.startswith(b'stream: ') and reply.endswith(b' FOUND'):
        if b'Heuristics.Limits.Exceeded' in reply or b'Heuristics.Encrypted' in reply:
            return 'uninspectable'
        return 'detected'
    if b'INSTREAM size limit exceeded' in reply:
        return 'uninspectable'
    raise OSError('scanner error or unknown verdict')

def scan_stream(read, size, deadline):
    digest = hashlib.sha256()
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as s:
        s.settimeout(remaining(deadline)); s.connect(SOCKET)
        s.sendall(b'zINSTREAM\0')
        left = size
        while left:
            data = read(min(CHUNK, left))
            if not data or len(data) > left:
                raise OSError('incomplete input')
            digest.update(data); left -= len(data)
            s.settimeout(remaining(deadline)); s.sendall(struct.pack('!I',len(data)) + data)
        s.settimeout(remaining(deadline)); s.sendall(b'\0\0\0\0')
        verdict = classify(recv_frame(s, deadline))
    return verdict, digest.hexdigest()

class Handler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.0'
    def log_message(self, *_): pass
    def setup(self):
        super().setup(); self.connection.settimeout(10)
    def respond(self, status, payload):
        data = json.dumps(payload, separators=(',', ':')).encode()
        self.send_response(status); self.send_header('Content-Type','application/json')
        self.send_header('Content-Length',str(len(data))); self.send_header('Cache-Control','no-store')
        self.send_header('Connection','close'); self.end_headers(); self.wfile.write(data)
    def authorized(self):
        secret = os.environ['REDOCX_SCANNER_TOKEN']
        header = self.headers.get('Authorization','')
        return hmac.compare_digest(header.encode(), ('Bearer '+secret).encode())
    def do_GET(self):
        if self.path not in ('/health/live','/health/ready'):
            return self.respond(404, {'status':'not_found'})
        if self.path == '/health/live':
            return self.respond(200, {'status':'ok'})
        if not PROBE.acquire(blocking=False):
            return self.respond(503, {'status':'busy'})
        try:
            version = ready_version()
            probe = b'ReDOCX scanner health control\n'
            verdict, _ = scan_stream(io.BytesIO(probe).read, len(probe), time.monotonic()+8)
            if verdict != 'clean' or ready_version() != version:
                raise OSError('readiness failed')
        except (OSError, TimeoutError):
            return self.respond(503, {'status':'unavailable'})
        finally:
            PROBE.release()
        return self.respond(200, {'status':'ok'})
    def do_POST(self):
        if self.path != '/v1/scan': return self.respond(404, {'status':'not_found'})
        if not self.authorized(): return self.respond(401, {'status':'unauthorized'})
        values = self.headers.get_all('Content-Length') or []
        if len(values)!=1 or not re.fullmatch(r'[0-9]{1,10}',values[0]) or self.headers.get('Transfer-Encoding'):
            return self.respond(400, {'status':'invalid'})
        size = int(values[0])
        if not 0 < size <= MAX_BYTES: return self.respond(413, {'status':'uninspectable'})
        if not SLOT.acquire(timeout=2): return self.respond(503, {'status':'busy'})
        try:
            version = ready_version()
            deadline = time.monotonic() + (75 if size <= 5*1024**2 else 105 if size <= 25*1024**2 else 195 if size <= 100*1024**2 else 315)
            def read(n):
                self.connection.settimeout(min(15,remaining(deadline)))
                # read1 returns promptly; total deadline is checked on every chunk.
                return self.rfile.read1(n)
            verdict, digest = scan_stream(read, size, deadline)
            if ready_version() != version:
                raise OSError('signature changed')
            self.respond(200, {'status':verdict,'sha256':digest,'bytes':size,'signature_version':version})
            log('scan_'+verdict)
        except (OSError, TimeoutError):
            log('scan_unavailable')
            try: self.respond(503, {'status':'unavailable'})
            except OSError: pass
        finally:
            SLOT.release()

class Server(ThreadingHTTPServer):
    address_family = socket.AF_INET6
    daemon_threads = True
    allow_reuse_address = True
    request_queue_size = max(16, 4 * SCAN_SLOTS)
    _connections = threading.BoundedSemaphore(4 * SCAN_SLOTS)
    def server_bind(self):
        self.socket.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 0)
        super().server_bind()
    def process_request(self, request, address):
        if not self._connections.acquire(blocking=False):
            self.shutdown_request(request); return
        try: super().process_request(request,address)
        except BaseException:
            self._connections.release(); raise
    def process_request_thread(self, request, address):
        try: super().process_request_thread(request,address)
        finally: self._connections.release()
    def handle_error(self,*_): log('connection_failed')

def supervise(label, argv):
    backoff=5
    while not STOP.is_set():
        started=time.monotonic()
        try:
            # Suppress native output: ClamAV verdict text can contain filenames.
            proc=subprocess.Popen(argv, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            while proc.poll() is None and not STOP.wait(1): pass
            if proc.poll() is None:
                proc.terminate()
                try: proc.wait(10)
                except subprocess.TimeoutExpired: proc.kill(); proc.wait()
            if STOP.is_set(): return
            log(f'{label}_exit_{proc.returncode}')
        except OSError: log(label+'_start_failed')
        if time.monotonic()-started > 300: backoff=5
        if STOP.wait(backoff): return
        backoff=min(300,backoff*2)

def main():
    token=os.environ.get('REDOCX_SCANNER_TOKEN','')
    if len(token)<32 or not token.isascii() or any(c.isspace() for c in token):
        raise SystemExit('Invalid REDOCX_SCANNER_TOKEN')
    # Only setup needs root. The network gateway and native daemons run as clamav.
    if os.geteuid() == 0:
        account = pwd.getpwnam('clamav')
        os.initgroups(account.pw_name, account.pw_gid)
        os.setgid(account.pw_gid); os.setuid(account.pw_uid)
    def stop(*_): STOP.set()
    signal.signal(signal.SIGTERM,stop); signal.signal(signal.SIGINT,stop)
    threads=[threading.Thread(target=supervise,args=('clamd',['clamd','--config-file=/run/redocx-clamav/clamd.conf'])), threading.Thread(target=supervise,args=('freshclam',['freshclam','--daemon','--foreground','--config-file=/run/redocx-clamav/freshclam.conf']))]
    for t in threads: t.start()
    try:
        with Server(('::',int(os.getenv('PORT','8080'))),Handler) as server:
            server.timeout=1
            while not STOP.is_set(): server.handle_request()
    finally:
        STOP.set()
        for t in threads: t.join(15)

if __name__=='__main__': main()

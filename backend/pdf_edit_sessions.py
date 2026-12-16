"""Local, owner-scoped Edit PDF leases and short-lived request receipts.

Place REDOCX_EDIT_STATE_DIR on the same private persistent volume as uploads.
No PDF, bearer token, cookie, raw operation or user identity is stored here.
The upload janitor remains the authority for the lifetime of source files.
"""
from __future__ import annotations

from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import sqlite3
import time

from backend.upload_retention import (
    SUCCESS_RETENTION_MINUTES, FAILURE_RETENTION_MINUTES, UPLOAD_ROOT, touch_upload_paths,
)
from backend.src.processing.pdf_tools.edit_safety import EditCancelled

MAX_SESSIONS = 32
MAX_PER_OWNER = 3
TTL_SECONDS = max(0, min(600, min(SUCCESS_RETENTION_MINUTES, FAILURE_RETENTION_MINUTES) * 60 - 15))
SESSION_LIFETIME = 3600
JOB_TTL = 900
STATE_DIR = Path(os.getenv("REDOCX_EDIT_STATE_DIR") or (UPLOAD_ROOT.parent / ".redocx-edit")).expanduser().resolve()


class EditSessionExpired(ValueError):
    pass


class JobConflict(ValueError):
    pass


def _hash(value):
    return hashlib.sha256(json.dumps(value, separators=(",", ":")).encode()).hexdigest()


@contextmanager
def _db():
    STATE_DIR.mkdir(mode=0o700, parents=True, exist_ok=True)
    connection = sqlite3.connect(STATE_DIR / "state.sqlite3", timeout=5)
    try:
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA secure_delete=ON")
        connection.execute("BEGIN IMMEDIATE")
        connection.execute("""CREATE TABLE IF NOT EXISTS sources(
            token TEXT PRIMARY KEY, owner TEXT, path TEXT, size INTEGER,
            modified INTEGER, created REAL, expires REAL)""")
        connection.execute("""CREATE TABLE IF NOT EXISTS jobs(
            token TEXT PRIMARY KEY, owner TEXT, fingerprint TEXT, stage TEXT,
            expires REAL, result BLOB)""")
        now = time.time()
        for table in ("sources", "jobs"):
            connection.execute(f"DELETE FROM {table} WHERE expires <= ?", (now,))
        yield connection
        connection.commit()
    finally:
        connection.close()


def prune_expired():
    if STATE_DIR.exists():
        with _db():
            pass


def remember(owner, path: Path) -> dict:
    if not TTL_SECONDS:
        return {}
    path = path.resolve(strict=True)
    stat = path.stat()
    now = time.time()
    token = secrets.token_urlsafe(32)
    with _db() as db:
        db.execute("INSERT INTO sources VALUES (?,?,?,?,?,?,?)",
                   (_hash(token), _hash(owner), str(path), stat.st_size, stat.st_mtime_ns, now, now + TTL_SECONDS))
        db.execute("""DELETE FROM sources WHERE token IN (
            SELECT token FROM sources WHERE owner=? ORDER BY expires DESC, rowid DESC LIMIT -1 OFFSET ?)""",
                   (_hash(owner), MAX_PER_OWNER))
        db.execute("""DELETE FROM sources WHERE token IN (
            SELECT token FROM sources ORDER BY expires DESC, rowid DESC LIMIT -1 OFFSET ?)""", (MAX_SESSIONS,))
    return {"edit_session_id": token, "edit_session_ttl_seconds": TTL_SECONDS}


def renew(owner, token):
    if not re.fullmatch(r"[A-Za-z0-9_-]{43}", token or ""):
        raise EditSessionExpired()
    with _db() as db:
        row = db.execute("SELECT * FROM sources WHERE token=? AND owner=?", (_hash(token), _hash(owner))).fetchone()
        if row is None:
            raise EditSessionExpired()
        path = Path(row["path"])
        try:
            if path.resolve(strict=True) != path or touch_upload_paths([path]) != [path]:
                raise OSError()
            stat = path.stat()
            if not path.is_file() or (stat.st_size, stat.st_mtime_ns) != (row["size"], row["modified"]):
                raise OSError()
        except (OSError, ValueError):
            raise EditSessionExpired() from None
        now = time.time()
        expires = min(row["created"] + SESSION_LIFETIME, now + TTL_SECONDS)
        db.execute("UPDATE sources SET expires=? WHERE token=?", (expires, row["token"]))
    return path, {"edit_session_id": token, "edit_session_ttl_seconds": max(0, int(expires - now))}


def resolve(owner, token):
    return renew(owner, token)[0]


def _job(db, owner, key):
    if not re.fullmatch(r"[a-f0-9]{32}", key or ""):
        raise JobConflict()
    return db.execute("SELECT * FROM jobs WHERE token=? AND owner=?", (_hash(key), _hash(owner))).fetchone()


def status(owner, key, method):
    """PUT is idempotent. It never resets an existing receipt or cancel flag."""
    with _db() as db:
        row = _job(db, owner, key)
        if row is None and method == "PUT":
            if db.execute("SELECT count(*) FROM jobs").fetchone()[0] >= 1024 or db.execute(
                "SELECT count(*) FROM jobs WHERE owner=?", (_hash(owner),)).fetchone()[0] >= 64:
                raise JobConflict()
            try:
                db.execute("INSERT INTO jobs VALUES (?,?,NULL,'ready',?,NULL)",
                           (_hash(key), _hash(owner), time.time() + JOB_TTL))
            except sqlite3.IntegrityError:
                raise JobConflict() from None
            return {"stage": "ready"}
        if row is None:
            raise JobConflict()
        if method == "DELETE" and row["stage"] not in {"publishing", "complete", "failed"}:
            db.execute("UPDATE jobs SET stage='cancelled' WHERE token=?", (row["token"],))
            return {"stage": "cancelled"}
        return {"stage": row["stage"], **({"response": json.loads(row["result"])} if row["result"] else {})}


class Receipt:
    """A request key can transition from ready to checking only once."""
    def __init__(self, owner, key, fingerprint):
        self.owner, self.key = owner, key
        self.last = 0
        self.replay = None
        with _db() as db:
            row = _job(db, owner, key)
            if row is None or row["fingerprint"] not in (None, fingerprint):
                raise JobConflict()
            if row["stage"] == "complete":
                self.replay = json.loads(row["result"])
            elif row["stage"] == "ready":
                db.execute("UPDATE jobs SET stage='checking',fingerprint=?,expires=? WHERE token=?",
                           (fingerprint, time.time() + JOB_TTL, row["token"]))
            else:
                raise JobConflict()

    def progress(self, stage=None):
        now = time.monotonic()
        if stage is None and now - self.last < 0.20:
            return
        self.last = now
        with _db() as db:
            row = _job(db, self.owner, self.key)
            if row is None or row["stage"] == "cancelled":
                raise EditCancelled("Editing was cancelled.")
            if stage:
                db.execute("UPDATE jobs SET stage=?,expires=? WHERE token=?",
                           (stage, time.time() + JOB_TTL, row["token"]))

    def finish(self, result=None):
        if self.replay is not None:
            return
        with _db() as db:
            row = _job(db, self.owner, self.key)
            if row is None or row["stage"] == "cancelled":
                return
            db.execute("UPDATE jobs SET stage=?,result=?,expires=? WHERE token=?",
                       ("complete" if result is not None else "failed", result,
                        time.time() + JOB_TTL, row["token"]))


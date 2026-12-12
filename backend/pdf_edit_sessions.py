"""Short-lived references to already validated Edit PDF uploads.

Uses the existing upload janitor and single-process admission boundary. No new
storage, schema, or cross-replica assumptions. A restart expires references.
"""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from collections import OrderedDict
import secrets
import threading
import time
import re

from backend.upload_retention import SUCCESS_RETENTION_MINUTES, FAILURE_RETENTION_MINUTES, touch_upload_paths

MAX_SESSIONS = 32
MAX_PER_OWNER = 3
# Leave a margin before the existing janitor is allowed to remove the upload.
TTL_SECONDS = max(0, min(600, (min(SUCCESS_RETENTION_MINUTES, FAILURE_RETENTION_MINUTES) * 60) - 15))


class EditSessionExpired(ValueError):
    pass


@dataclass(frozen=True)
class EditSession:
    owner: tuple[str, str | None]
    path: Path
    size: int
    modified_ns: int
    expires: float


_lock = threading.RLock()
_sessions: OrderedDict[str, EditSession] = OrderedDict()


def _prune(now: float) -> None:
    for key, entry in list(_sessions.items()):
        if entry.expires <= now:
            _sessions.pop(key, None)


def remember(owner: tuple[str, str | None], path: Path) -> dict:
    if not TTL_SECONDS:
        return {}
    path = path.resolve(strict=True)
    stat = path.stat()
    now = time.monotonic()
    token = secrets.token_urlsafe(32)
    with _lock:
        _prune(now)
        owned = [key for key, entry in _sessions.items() if entry.owner == owner]
        for key in owned[:max(0, len(owned) - MAX_PER_OWNER + 1)]:
            _sessions.pop(key, None)
        while len(_sessions) >= MAX_SESSIONS:
            _sessions.popitem(last=False)
        _sessions[token] = EditSession(owner, path, stat.st_size, stat.st_mtime_ns, now + TTL_SECONDS)
    return {"edit_session_id": token, "edit_session_ttl_seconds": TTL_SECONDS}


def resolve(owner: tuple[str, str | None], token: str) -> Path:
    # Same error for invalid, expired and foreign references. Never leak paths.
    if not re.fullmatch(r"[A-Za-z0-9_-]{43}", token or ""):
        raise EditSessionExpired()
    with _lock:
        _prune(time.monotonic())
        entry = _sessions.get(token)
        if entry is None or entry.owner != owner:
            raise EditSessionExpired()
        try:
            # Re-register before touching the PDF, atomically with janitor's
            # registry updates. If it already deleted the file, fail closed.
            if touch_upload_paths([entry.path]) != [entry.path]:
                raise OSError("Source is outside managed storage")
            stat = entry.path.stat()
            if not entry.path.is_file() or stat.st_size != entry.size or stat.st_mtime_ns != entry.modified_ns:
                raise OSError("Source changed")
        except (OSError, ValueError):
            _sessions.pop(token, None)
            raise EditSessionExpired() from None
        return entry.path


def prune_expired() -> None:
    """Remove expired in-memory references; the existing upload janitor owns files."""
    with _lock:
        _prune(time.monotonic())

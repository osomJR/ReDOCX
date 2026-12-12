from __future__ import annotations

"""Deliver durable team-message and ringing-call browser notifications.

Requires ``redis`` and ``pywebpush``. Message notifications are suppressed once
read and while the recipient owns an active organization realtime lease. Call
notifications remain eligible while the recipient is still invited and the
call is within its authoritative ringing window, including when an application
tab is connected but backgrounded.
"""

import argparse
import base64
from functools import lru_cache
import asyncio
from datetime import datetime, timezone
import hashlib
import json
import logging
import os
import time
from typing import Any, Iterable

from backend.database import get_db

logger = logging.getLogger(__name__)


def _rows_to_items(rows: list[tuple[Any, ...]]) -> list[dict[str, Any]]:
    return [
        {
            "id": int(row[0]),
            "organization_id": int(row[1]),
            "recipient_user_id": str(row[2]),
            "event_type": str(row[3]),
            "event_key": str(row[4]),
            "payload": row[5] if isinstance(row[5], dict) else {},
            "attempts": int(row[6]),
            "delivered_endpoint_hashes": set(row[7] or []),
        }
        for row in rows
    ]


def _claim(event_keys: list[str] | None = None) -> list[dict[str, Any]]:
    where = "AND event_key = ANY(%s)" if event_keys is not None else ""
    with get_db() as conn, conn.cursor() as cur:
        cur.execute(f"""
            WITH claimed AS (
                SELECT id FROM team_notification_outbox
                WHERE status='pending' AND available_at <= now()
                  AND (locked_at IS NULL OR locked_at < now() - interval '30 seconds')
                  {where}
                ORDER BY CASE WHEN event_type='call.started' THEN 0
                              WHEN event_type IN ('call_link.reminder','call_link.cancelled') THEN 1
                              ELSE 2 END, available_at, id
                LIMIT 1 FOR UPDATE SKIP LOCKED
            )
            UPDATE team_notification_outbox n
            SET locked_at=now(), attempts=attempts+1 FROM claimed
            WHERE n.id=claimed.id
            RETURNING n.id,n.organization_id,n.recipient_user_id,n.event_type,
                      n.event_key,n.payload,n.attempts,n.delivered_endpoint_hashes
        """, (event_keys,) if where else ())
        return _rows_to_items(cur.fetchall())


def _subscriptions(user_id: str) -> list[dict[str, str]]:
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT endpoint, p256dh, auth_secret, locale
                FROM user_push_subscriptions
                WHERE user_id = %s AND status = 'active'
                """,
                (user_id,),
            )
            return [
                {
                    "endpoint": str(row[0]),
                    "p256dh": str(row[1]),
                    "auth": str(row[2]),
                    "locale": str(row[3] or "en"),
                }
                for row in cur.fetchall()
            ]


def _mark(item, *, status, error=None, retry_seconds=0):
    with get_db() as conn, conn.cursor() as cur:
        cur.execute("""
            UPDATE team_notification_outbox SET status=%s, locked_at=NULL,
                last_error=%s,
                available_at=CASE WHEN %s='pending' THEN now()+make_interval(secs => %s) ELSE available_at END,
                delivered_at=CASE WHEN %s='delivered' THEN now() ELSE delivered_at END,
                suppressed_at=CASE WHEN %s='suppressed' THEN now() ELSE suppressed_at END
            WHERE id=%s AND status='pending' AND attempts=%s
        """, (status, error, status, retry_seconds, status, status, item["id"], item["attempts"]))


def _touch(item, delivered_hash=None):
    """Renew ownership just before a bounded HTTP call, and persist per-device success."""
    with get_db() as conn, conn.cursor() as cur:
        cur.execute("""
            UPDATE team_notification_outbox SET locked_at=now(),
                delivered_endpoint_hashes=CASE WHEN %s::text IS NULL OR %s=ANY(delivered_endpoint_hashes)
                    THEN delivered_endpoint_hashes ELSE array_append(delivered_endpoint_hashes, %s) END
            WHERE id=%s AND status='pending' AND attempts=%s RETURNING id
        """, (delivered_hash, delivered_hash, delivered_hash, item["id"], item["attempts"]))
        return cur.fetchone() is not None


def _expire_subscription(endpoint: str, user_id: str) -> None:
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE user_push_subscriptions
                SET status = 'expired', updated_at = NOW()
                WHERE endpoint = %s AND user_id = %s
                """,
                (endpoint, user_id),
            )


def _already_read(item: dict[str, Any]) -> bool:
    if item.get("event_type") != "message.created":
        return False

    message_id = int(item.get("payload", {}).get("message_id") or 0)
    conversation_id = int(item.get("payload", {}).get("conversation_id") or 0)
    if message_id < 1 or conversation_id < 1:
        return False
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT COALESCE(last_read_message_id, 0) >= %s
                FROM conversation_read_state
                WHERE conversation_id = %s AND user_id = %s
                """,
                (message_id, conversation_id, item["recipient_user_id"]),
            )
            row = cur.fetchone()
    return bool(row and row[0])


def _presence_key(channel: str, organization_id: int, user_id: str) -> str:
    digest = hashlib.sha256(user_id.encode("utf-8")).hexdigest()
    return f"{channel}:connections:organization:{organization_id}:{digest}"


async def _is_online(redis_client: Any, item: dict[str, Any]) -> bool:
    key = _presence_key(
        os.getenv("TEAM_REALTIME_REDIS_CHANNEL", "redocx:team-realtime:v1").strip()
        or "redocx:team-realtime:v1",
        item["organization_id"],
        item["recipient_user_id"],
    )
    now = time.time()
    async with redis_client.pipeline(transaction=True) as pipe:
        pipe.zremrangebyscore(key, "-inf", now)
        pipe.zcard(key)
        result = await pipe.execute()
    return int(result[1] or 0) > 0


def _parse_datetime(value: Any) -> datetime | None:
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    text = str(value or "").strip()
    if not text:
        return None
    try:
        parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def _remaining_call_seconds(item: dict[str, Any]) -> int | None:
    kind = item.get("event_type")
    if kind != "call.started" and not str(kind).startswith("call_link."):
        return None
    field = "ringing_expires_at" if kind == "call.started" else "expires_at"
    expires_at = _parse_datetime(item.get("payload", {}).get(field))
    if expires_at is None:
        return 0
    return max(0, int((expires_at - datetime.now(timezone.utc)).total_seconds()))


def _call_notification_is_current(item):
    """Recheck access, preview policy and actionability immediately before dispatch."""
    kind, p = item["event_type"], item["payload"]
    org, user = item["organization_id"], item["recipient_user_id"]
    from backend.subscriptions import organization_has_paid_access
    with get_db() as conn, conn.cursor() as cur:
        if not organization_has_paid_access(conn, org):
            return False
        cur.execute("""
            SELECT COALESCE(pol.push_notifications_enabled, true),
                   COALESCE(pol.push_notification_previews_enabled, false)
            FROM organization_members m LEFT JOIN organization_communication_policies pol
              ON pol.organization_id=m.organization_id
            WHERE m.organization_id=%s AND m.user_id=%s AND m.status='active'
        """, (org, user))
        policy = cur.fetchone()
        if not policy or not policy[0]:
            return False
        if kind == "call.started":
            cur.execute("""
                SELECT 1 FROM call_sessions c JOIN call_participants p ON p.call_session_id=c.id
                JOIN conversation_members m ON m.conversation_id=c.conversation_id AND m.user_id=p.user_id
                WHERE c.organization_id=%s AND c.id=%s AND p.user_id=%s AND p.status='invited'
                  AND m.status='active' AND c.status IN ('ringing','active') AND c.ringing_expires_at>now()
            """, (org, p.get("call_session_id"), user))
            if not policy[1]:
                p["caller_name"] = p["conversation_name"] = None
            return cur.fetchone() is not None
        cur.execute("""
            SELECT l.status, l.title, EXISTS (
                SELECT 1 FROM call_participants p WHERE p.call_session_id=l.active_call_session_id
                  AND p.user_id=%s AND p.status='joined'
            ) FROM organization_call_links l WHERE l.organization_id=%s AND l.public_id=%s
        """, (user, org, p.get("public_id")))
        row = cur.fetchone()
        if not row:
            return False
        p["title"] = row[1] if policy[1] else None
        return (row[0] == "cancelled" if kind == "call_link.cancelled"
                else row[0] in {"scheduled", "active"} and not row[2])


def _localized_payload(item: dict[str, Any], locale: str) -> dict[str, Any]:
    payload = item.get("payload") or {}
    is_fr = locale == "fr"

    if item.get("event_type") == "call.started":
        media_type = "audio" if payload.get("media_type") == "audio" else "video"
        caller_name = str(payload.get("caller_name") or "").strip()
        fallback_caller = "Un membre de l’équipe" if is_fr else "A team member"
        caller = caller_name or fallback_caller
        media_label = (
            "audio" if is_fr and media_type == "audio" else
            "vidéo" if is_fr else
            media_type
        )
        call_session_id = payload.get("call_session_id")
        conversation_id = payload.get("conversation_id")
        join_url = (
            f"/team?conversationId={conversation_id}"
            f"&callSessionId={call_session_id}&callAction=join"
            f"&mediaType={media_type}"
        )
        return {
            "title": "Appel ReDOCX entrant" if is_fr else "Incoming ReDOCX call",
            "body": (
                f"{caller} démarre un appel {media_label}."
                if is_fr
                else f"{caller} is starting {'an' if media_type == 'audio' else 'a'} {media_label} call."
            ),
            "icon": "/icons/icon-192.png",
            "badge": "/icons/badge-72.png",
            "tag": f"redocx-call-{call_session_id}",
            "renotify": True,
            "requireInteraction": True,
            "actions": [
                {"action": "join", "title": "Rejoindre" if is_fr else "Join"},
                {"action": "decline", "title": "Refuser" if is_fr else "Decline"},
            ],
            "data": {
                "url": join_url,
                "join_url": join_url,
                "decline_url": f"/api/calls/{call_session_id}/decline",
                **payload,
            },
        }

    if item["event_type"].startswith("call_link."):
        headings = {
            "call_link.created": ("Team call scheduled", "Appel d’équipe planifié"),
            "call_link.reminder": ("Team call is open", "Vous pouvez rejoindre l’appel"),
            "call_link.cancelled": ("Team call cancelled", "Appel d’équipe annulé"),
        }
        kind = item["event_type"]
        url = ("/team" if kind == "call_link.cancelled" else
               f"/team?organizationId={item['organization_id']}&callLink={payload['public_id']}")
        return {
            "title": headings[kind][int(is_fr)],
            "body": payload.get("title") or ("Appels d’équipe ReDOCX" if is_fr else "ReDOCX team calls"),
            "tag": f"redocx-schedule-{payload['public_id']}", "renotify": True,
            "data": {**payload, "url": url},
        }

    body_preview = str(payload.get("body_preview") or "").strip()
    return {
        "title": "Nouveau message ReDOCX" if is_fr else "New ReDOCX message",
        "body": body_preview or (
            "Vous avez reçu un message d’équipe."
            if is_fr
            else "You received a team message."
        ),
        "icon": "/icons/icon-192.png",
        "badge": "/icons/badge-72.png",
        "data": {
            "url": (
                f"/team?conversationId={payload.get('conversation_id')}"
                f"&messageId={payload.get('message_id')}"
            ),
            **payload,
        },
    }


def _retry_delay(item: dict[str, Any]) -> int | None:
    remaining = _remaining_call_seconds(item)
    if remaining is not None:
        if remaining <= 1:
            return None
        delay = 5 if item["event_type"] == "call.started" else min(300, 5 * 2 ** min(item["attempts"], 6))
        return min(delay, max(1, remaining - 1))
    return min(3600, 30 * (2 ** min(item["attempts"], 7)))


@lru_cache(maxsize=1)
def _push_config():
    # Resolve SDK and signing material before claiming any durable work.
    from pywebpush import WebPushException, webpush
    from cryptography.hazmat.primitives import serialization
    from backend.team_governance import _configured_vapid_public_key, load_vapid_private_key
    from urllib.parse import urlparse

    subject = os.getenv("WEB_PUSH_VAPID_SUBJECT", "").strip()
    contact = urlparse(subject)
    if not ((contact.scheme == "mailto" and "@" in contact.path)
            or (contact.scheme == "https" and contact.hostname)):
        raise ValueError("Set WEB_PUSH_VAPID_SUBJECT to a mailto: or HTTPS contact.")
    _configured_vapid_public_key()
    key = load_vapid_private_key(os.getenv("WEB_PUSH_VAPID_PRIVATE_KEY", ""))
    der = key.private_bytes(serialization.Encoding.DER, serialization.PrivateFormat.PKCS8,
                            serialization.NoEncryption())
    return webpush, WebPushException, base64.urlsafe_b64encode(der).decode("ascii"), subject


async def _deliver_one(item, config, redis_client, max_attempts):
    webpush, web_push_error, private_key, subject = config
    try:
        remaining = _remaining_call_seconds(item)
        if remaining is not None:
            if remaining <= 0 or not _call_notification_is_current(item):
                _mark(item, status="suppressed", error="Call notice is no longer actionable")
                return "suppressed"
        elif redis_client is None:
            raise RuntimeError("Redis is required for team message presence checks")
        elif _already_read(item) or await _is_online(redis_client, item):
            _mark(item, status="suppressed", error="Message read or recipient online")
            return "suppressed"

        subscriptions = _subscriptions(item["recipient_user_id"])
        accepted = bool(item["delivered_endpoint_hashes"])
        retry = False
        for subscription in subscriptions:
            endpoint = subscription["endpoint"]
            fingerprint = hashlib.sha256(endpoint.encode()).hexdigest()
            if fingerprint in item["delivered_endpoint_hashes"]:
                continue
            if not _touch(item):
                return "deferred"
            remaining = _remaining_call_seconds(item)
            if remaining is not None and (remaining <= 0 or not _call_notification_is_current(item)):
                break
            try:
                await asyncio.to_thread(
                    webpush,
                    subscription_info={"endpoint": endpoint, "keys": {
                        "p256dh": subscription["p256dh"], "auth": subscription["auth"]}},
                    data=json.dumps(_localized_payload(item, subscription["locale"]), separators=(",", ":")),
                    vapid_private_key=private_key, vapid_claims={"sub": subject},
                    ttl=min(300, remaining) if remaining is not None else 300,
                    headers={"Urgency": "high"} if item["event_type"] == "call.started" else {},
                    timeout=6,
                )
                if not _touch(item, fingerprint):
                    return "deferred"
                accepted = True
            except web_push_error as exc:
                code = getattr(getattr(exc, "response", None), "status_code", None)
                if code in {404, 410}:
                    _expire_subscription(endpoint, item["recipient_user_id"])
                else:
                    retry = True
        if not retry:
            status = "delivered" if accepted else "suppressed"
            _mark(item, status=status, error=None if accepted else "No actionable subscription")
            return status
        error = "Push provider rejected one or more subscriptions"
    except Exception as exc:
        # Provider errors can contain capability URLs. Log the class and outbox ID only.
        error = type(exc).__name__
        logger.warning("Team push item %s deferred (%s)", item["id"], error)
    delay = _retry_delay(item)
    if delay is None or item["attempts"] >= max_attempts:
        _mark(item, status="dead", error=error)
        return "dead"
    _mark(item, status="pending", error=error, retry_seconds=delay)
    return "deferred"


async def _drain(limit, max_attempts, event_keys=None):
    import redis.asyncio as redis_asyncio
    config = _push_config()
    redis_url = os.getenv("TEAM_REALTIME_REDIS_URL", "").strip() or os.getenv("REDIS_URL", "").strip()
    redis_client = redis_asyncio.from_url(redis_url, decode_responses=True) if redis_url else None
    result = dict(claimed=0, delivered=0, suppressed=0, deferred=0, dead=0)
    try:
        for _ in range(limit):
            claimed = _claim(event_keys)
            if not claimed:
                break
            item = claimed[0]
            result["claimed"] += 1
            outcome = await _deliver_one(item, config, redis_client, max_attempts)
            result[outcome] += 1
            if event_keys is not None:
                event_keys.remove(item["event_key"])
                if not event_keys:
                    break
    finally:
        if redis_client is not None:
            await redis_client.aclose()
    return result


async def deliver_pending_notifications(*, limit=100, max_attempts=10):
    return await _drain(limit, max_attempts)


async def deliver_notification_event_keys(event_keys, *, max_attempts=10):
    keys = sorted(set(event_keys))
    return await _drain(len(keys), max_attempts, keys)


async def run_team_push_worker():
    # Synchronous database work and Web Push HTTP run off the ASGI event loop.
    while True:
        try:
            result = await asyncio.to_thread(lambda: asyncio.run(deliver_pending_notifications(limit=4)))
            await asyncio.sleep(0.1 if result["claimed"] else 2)
        except Exception as exc:
            logger.warning("Team push worker unavailable (%s): check dependencies, migration and VAPID settings",
                           type(exc).__name__)
            await asyncio.sleep(30)


def deliver_notification_event_keys_sync(event_keys: Iterable[str]) -> dict[str, int]:
    return asyncio.run(deliver_notification_event_keys(event_keys))


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Deliver ReDOCX offline team notifications."
    )
    parser.add_argument("--limit", type=int, default=100)
    args = parser.parse_args()
    print(
        asyncio.run(
            deliver_pending_notifications(limit=max(1, min(args.limit, 1000)))
        )
    )


if __name__ == "__main__":
    main()

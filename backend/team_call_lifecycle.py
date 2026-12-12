from __future__ import annotations

"""Authoritative LiveKit call lifecycle for ReDOCX team communications.

HTTP actions express user intent. Signed LiveKit webhooks and the authenticated
room roster establish actual media membership. Every user-visible state change is
written to PostgreSQL with its realtime outbox row in the same transaction.
"""

import asyncio
import json
from datetime import datetime, timedelta, timezone
import logging
import os
from typing import Any, Literal
from uuid import uuid4

import anyio
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Path, Query, Request
from pydantic import BaseModel, Field, field_validator
from psycopg import errors as psycopg_errors
from psycopg.types.json import Jsonb

from backend import team_communications as communications
from backend.auth0_dependencies import AuthenticatedUser, get_current_user
from backend.database import get_db
from backend.subscriptions import (
    organization_has_paid_access,
    paid_subscription_cutoff_sql,
    paid_subscription_sql,
)


router = APIRouter(tags=["team_calls"])
logger = logging.getLogger(__name__)

CallMediaType = Literal["audio", "video"]
TERMINAL_CALL_STATUSES = frozenset({"ended", "missed", "cancelled"})
TEAM_CALL_MAX_DURATION_SECONDS_ENV = "TEAM_CALL_MAX_DURATION_SECONDS"
DEFAULT_TEAM_CALL_MAX_DURATION_SECONDS = 12 * 60 * 60
TEAM_CALL_RECONNECT_GRACE_SECONDS_ENV = "TEAM_CALL_RECONNECT_GRACE_SECONDS"
DEFAULT_TEAM_CALL_RECONNECT_GRACE_SECONDS = 15
JOINABLE_PARTICIPANT_STATUSES = frozenset(
    {"invited", "connecting", "joined", "declined", "left"}
)

CALL_COLUMNS = """
    id, organization_id, conversation_id, type, status,
    created_by_user_id, livekit_room_name, started_at, ended_at,
    created_at, updated_at, media_type, ended_by_user_id,
    end_reason, ringing_expires_at, provider_room_sid,
    provider_started_at, provider_finished_at,
    last_provider_event_at, lifecycle_version, call_link_id,
    participant_limit, scheduled_end_at
"""

PARTICIPANT_COLUMNS = """
    id, call_session_id, organization_id, user_id, status,
    invited_at, joined_at, left_at, created_at, updated_at,
    accepted_at, token_issued_at, provider_participant_sid,
    provider_joined_at, provider_left_at, last_provider_event_at
"""




CALL_TELEMETRY_EVENT_TYPES = frozenset(
    {
        "prejoin.opened",
        "connection.requested",
        "connection.connected",
        "connection.quality",
        "connection.reconnecting",
        "connection.reconnected",
        "connection.disconnected",
        "connection.recovery_failed",
        "media.stats",
    }
)
MAX_CALL_TELEMETRY_JSON_BYTES = 32 * 1024


class CallTelemetryRequest(BaseModel):
    event_type: str
    client_event_id: str
    occurred_at: datetime | None = None
    metrics: dict[str, Any] = Field(default_factory=dict)

    @field_validator("event_type")
    @classmethod
    def validate_event_type(cls, value: str) -> str:
        normalized = str(value or "").strip().lower()
        if normalized not in CALL_TELEMETRY_EVENT_TYPES:
            raise ValueError("Unsupported call telemetry event type.")
        return normalized

    @field_validator("client_event_id")
    @classmethod
    def validate_client_event_id(cls, value: str) -> str:
        normalized = str(value or "").strip()
        if not normalized or len(normalized) > 160:
            raise ValueError("client_event_id must be between 1 and 160 characters.")
        return normalized

    @field_validator("metrics")
    @classmethod
    def validate_metrics(cls, value: dict[str, Any]) -> dict[str, Any]:
        normalized = communications.normalize_realtime_payload(value or {})
        encoded = json.dumps(normalized, ensure_ascii=False, separators=(",", ":"))
        if len(encoded.encode("utf-8")) > MAX_CALL_TELEMETRY_JSON_BYTES:
            raise ValueError("Call telemetry metrics are too large.")
        return normalized


class StartCallRequest(BaseModel):
    media_type: CallMediaType = "video"

    @field_validator("media_type")
    @classmethod
    def validate_media_type(cls, value: str) -> str:
        normalized = str(value or "video").strip().lower()
        if normalized not in {"audio", "video"}:
            raise ValueError("media_type must be one of: audio, video.")
        return normalized


class JoinCallRequest(BaseModel):
    recording_consent: bool = False


def _bounded_int_env(name: str, default: int, minimum: int, maximum: int) -> int:
    try:
        value = int(os.getenv(name, str(default)))
    except (TypeError, ValueError):
        value = default
    return max(minimum, min(value, maximum))


def _ring_timeout_seconds() -> int:
    return _bounded_int_env(
        communications.TEAM_CALL_RING_TIMEOUT_SECONDS_ENV,
        communications.DEFAULT_TEAM_CALL_RING_TIMEOUT_SECONDS,
        30,
        300,
    )


def _max_call_duration_seconds() -> int:
    # This is a final safety boundary for the rare case where both the browser
    # disconnect signal and LiveKit's retried room-finished webhook are lost.
    return _bounded_int_env(
        TEAM_CALL_MAX_DURATION_SECONDS_ENV,
        DEFAULT_TEAM_CALL_MAX_DURATION_SECONDS,
        60 * 60,
        24 * 60 * 60,
    )


def _reconnect_grace_seconds() -> int:
    return _bounded_int_env(
        TEAM_CALL_RECONNECT_GRACE_SECONDS_ENV,
        DEFAULT_TEAM_CALL_RECONNECT_GRACE_SECONDS,
        5,
        60,
    )


def _call_to_public(call: dict[str, Any]) -> dict[str, Any]:
    return {
        key: call.get(key)
        for key in (
            "id",
            "organization_id",
            "conversation_id",
            "type",
            "media_type",
            "status",
            "created_by_user_id",
            "started_at",
            "ended_at",
            "ended_by_user_id",
            "end_reason",
            "ringing_expires_at",
            "created_at",
            "updated_at",
            "lifecycle_version",
            "call_link_id",
            "participant_limit",
            "scheduled_end_at",
        )
    }


def _participant_to_public(participant: dict[str, Any]) -> dict[str, Any]:
    return {
        key: participant.get(key)
        for key in (
            "id",
            "call_session_id",
            "organization_id",
            "user_id",
            "status",
            "invited_at",
            "accepted_at",
            "joined_at",
            "left_at",
            "created_at",
            "updated_at",
        )
    }


def _select_call(
    conn,
    call_session_id: int,
    *,
    for_update: bool = False,
) -> dict[str, Any]:
    lock_clause = " FOR UPDATE" if for_update else ""
    with conn.cursor() as cur:
        cur.execute(
            f"SELECT {CALL_COLUMNS} FROM call_sessions WHERE id = %s{lock_clause}",
            (call_session_id,),
        )
        row = cur.fetchone()

    if row is None:
        raise HTTPException(
            status_code=404,
            detail={"error": "call_not_found", "message": "Call session was not found."},
        )
    return communications.row_to_call_session(row)


def _select_call_by_room(
    conn,
    room_name: str,
    *,
    for_update: bool = False,
) -> dict[str, Any] | None:
    lock_clause = " FOR UPDATE" if for_update else ""
    with conn.cursor() as cur:
        cur.execute(
            f"""
            SELECT {CALL_COLUMNS}
            FROM call_sessions
            WHERE livekit_room_name = %s
            {lock_clause}
            """,
            (room_name,),
        )
        row = cur.fetchone()
    return communications.row_to_call_session(row) if row is not None else None


def _select_participant(
    conn,
    call_session_id: int,
    user_id: str,
    *,
    for_update: bool = False,
) -> dict[str, Any] | None:
    lock_clause = " FOR UPDATE" if for_update else ""
    with conn.cursor() as cur:
        cur.execute(
            f"""
            SELECT {PARTICIPANT_COLUMNS}
            FROM call_participants
            WHERE call_session_id = %s AND user_id = %s
            {lock_clause}
            """,
            (call_session_id, user_id),
        )
        row = cur.fetchone()
    return communications.row_to_call_participant(row) if row is not None else None


def _fetch_participants(conn, call_session_id: int) -> list[dict[str, Any]]:
    with conn.cursor() as cur:
        cur.execute(
            f"""
            SELECT {PARTICIPANT_COLUMNS}
            FROM call_participants
            WHERE call_session_id = %s
            ORDER BY id ASC
            """,
            (call_session_id,),
        )
        rows = cur.fetchall()
    return [communications.row_to_call_participant(row) for row in rows]


def _conversation_member_ids(conn, conversation_id: int | None) -> list[str]:
    if conversation_id is None:
        return []
    return [
        str(member["user_id"])
        for member in communications.fetch_conversation_members(conn, conversation_id)
        if member.get("status") == "active"
    ]


def _call_recipient_ids(conn, call: dict[str, Any]) -> list[str]:
    """Resolve current recipients for conversation and scheduled-link calls."""

    if call.get("conversation_id") is not None:
        return _conversation_member_ids(conn, int(call["conversation_id"]))
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT DISTINCT user_id
            FROM call_participants
            WHERE call_session_id = %s AND status <> 'removed'
            ORDER BY user_id
            """,
            (call["id"],),
        )
        return [str(row[0]) for row in cur.fetchall()]


def _participant_is_still_authorized(
    conn,
    call: dict[str, Any],
    user_id: str,
) -> bool:
    if communications.get_active_organization_membership(
        conn,
        int(call["organization_id"]),
        user_id,
    ) is None:
        return False
    if not organization_has_paid_access(conn, int(call["organization_id"])):
        return False
    if call.get("conversation_id") is None:
        return True
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT 1
            FROM conversation_members
            WHERE conversation_id = %s
              AND user_id = %s
              AND status = 'active'
            """,
            (call["conversation_id"], user_id),
        )
        return cur.fetchone() is not None


def _presence_after_call_change(
    conn,
    organization_id: int,
    user_id: str,
) -> dict[str, Any]:
    """Derive call state from provider evidence and online state from Redis."""

    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT EXISTS (
                SELECT 1
                FROM call_participants cp
                JOIN call_sessions cs ON cs.id = cp.call_session_id
                WHERE cp.organization_id = %s
                  AND cp.user_id = %s
                  AND cp.provider_joined_at IS NOT NULL
                  AND (
                      cp.provider_left_at IS NULL
                      OR cp.provider_left_at < cp.provider_joined_at
                  )
                  AND (
                      cs.provider_finished_at IS NULL
                      OR cs.provider_finished_at < cp.provider_joined_at
                  )
            )
            """,
            (organization_id, user_id),
        )
        still_in_call = bool(cur.fetchone()[0])

    communications.touch_presence(conn, organization_id, user_id)
    connection_count = 0
    if not still_in_call:
        async def _read_count() -> int:
            counts = await communications.TEAM_REALTIME_BROKER.active_connection_counts(
                organization_id=organization_id,
                user_ids=[user_id],
                scope="organization",
            )
            return int((counts or {}).get(user_id, 0))

        try:
            connection_count = int(anyio.from_thread.run(_read_count))
        except RuntimeError:
            # Maintenance jobs/tests may invoke this outside an AnyIO worker.
            connection_count = 0

    return {
        "organization_id": organization_id,
        "user_id": user_id,
        "status": "in_call" if still_in_call else (
            "online" if connection_count > 0 else "offline"
        ),
        "connection_count": connection_count,
        "source": "livekit" if still_in_call else "redis",
    }


def _build_call_realtime_payload(
    *,
    call: dict[str, Any],
    event_type: str,
    event: dict[str, Any],
    event_id: str,
) -> dict[str, Any]:
    return {
        **event,
        "event_id": event_id,
        "type": event_type,
        "organization_id": int(call["organization_id"]),
        "call": _call_to_public(call),
        "delivery": "committed",
    }


def _enqueue_realtime_event(
    conn,
    *,
    call: dict[str, Any],
    event_type: str,
    recipient_user_ids: list[str],
    event: dict[str, Any],
    event_id: str | None = None,
) -> dict[str, Any]:
    resolved_event_id = event_id or (
        f"{event_type}:{call['id']}:{call.get('lifecycle_version', 0)}"
    )
    normalized_recipient_user_ids = sorted(set(recipient_user_ids))
    payload = _build_call_realtime_payload(
        call=call,
        event_type=event_type,
        event=event,
        event_id=resolved_event_id,
    )
    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO team_realtime_outbox (
                organization_id, aggregate_type, aggregate_id, event_type,
                event_key, delivery_scope, recipient_user_ids, payload
            )
            VALUES (%s, 'call', %s, %s, %s, 'organization_users', %s, %s)
            ON CONFLICT (event_key) DO NOTHING
            """,
            (
                call["organization_id"],
                str(call["id"]),
                event_type,
                resolved_event_id,
                normalized_recipient_user_ids,
                Jsonb(communications.normalize_realtime_payload(payload)),
            ),
        )
    return {
        "event_id": resolved_event_id,
        "organization_id": int(call["organization_id"]),
        "recipient_user_ids": normalized_recipient_user_ids,
        "payload": payload,
    }


def _publish_committed_realtime_events_best_effort(
    queued_events: list[dict[str, Any]],
) -> None:
    """Attempt zero-poll-delay call delivery while retaining durable retry."""

    for queued_event in queued_events:
        try:
            published = communications.dispatch_realtime_event(
                organization_id=int(queued_event["organization_id"]),
                user_ids=list(queued_event["recipient_user_ids"]),
                event=dict(queued_event["payload"]),
            )
            if published:
                communications.mark_realtime_outbox_published_sync(
                    str(queued_event["event_id"])
                )
        except Exception:
            logger.exception(
                "Immediate call realtime publication failed for %s; durable outbox will retry.",
                queued_event.get("event_id"),
            )


def _publish_pending_call_outbox_for_call_ids_best_effort(
    call_session_ids: list[int],
) -> None:
    """Publish pending call events after their transactions have committed."""

    normalized_ids = sorted({int(value) for value in call_session_ids if int(value) > 0})
    if not normalized_ids:
        return

    try:
        queued_events: list[dict[str, Any]] = []
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT event_key, organization_id, recipient_user_ids, payload
                    FROM team_realtime_outbox
                    WHERE aggregate_type = 'call'
                      AND aggregate_id = ANY(%s)
                      AND status = 'pending'
                      AND published_at IS NULL
                      AND delivery_scope = 'organization_users'
                    ORDER BY id ASC
                    LIMIT 200
                    """,
                    ([str(value) for value in normalized_ids],),
                )
                for event_key, organization_id, recipient_user_ids, payload in cur.fetchall():
                    queued_events.append(
                        {
                            "event_id": str(event_key),
                            "organization_id": int(organization_id),
                            "recipient_user_ids": list(recipient_user_ids or []),
                            "payload": payload if isinstance(payload, dict) else {},
                        }
                    )
        _publish_committed_realtime_events_best_effort(queued_events)
    except Exception:
        logger.exception(
            "Could not publish pending call outbox events immediately; durable worker will retry."
        )


def _enqueue_call_push_notifications(
    conn,
    *,
    call: dict[str, Any],
    conversation: dict[str, Any],
    caller: AuthenticatedUser,
    recipient_user_ids: list[str],
) -> list[str]:
    caller_payload = communications.user_public_payload(caller)
    expires_at = call.get("ringing_expires_at")
    event_keys: list[str] = []

    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT push_notifications_enabled, push_notification_previews_enabled
            FROM organization_communication_policies
            WHERE organization_id = %s
            """,
            (call["organization_id"],),
        )
        policy = cur.fetchone()

        if policy is not None and not bool(policy[0]):
            return []
        previews_enabled = True if policy is None else bool(policy[1])

        for recipient_user_id in sorted(set(recipient_user_ids)):
            if recipient_user_id == caller.user_id:
                continue
            event_key = f"call.started:{call['id']}:{recipient_user_id}"
            payload = {
                "event_version": communications.REALTIME_EVENT_VERSION,
                "type": "call.started",
                "organization_id": int(call["organization_id"]),
                "conversation_id": int(call["conversation_id"]),
                "call_session_id": int(call["id"]),
                "media_type": str(call.get("media_type") or "video"),
                "call_type": str(call.get("type") or "one_to_one"),
                "ringing_expires_at": expires_at,
                "sender_user_id": caller.user_id,
                "caller_name": (
                    caller_payload.get("name")
                    or caller_payload.get("email")
                    or "Team member"
                )
                if previews_enabled
                else None,
                "conversation_type": str(conversation.get("type") or "dm"),
                "conversation_name": (
                    str(conversation.get("name") or "").strip() or None
                )
                if previews_enabled
                else None,
            }
            cur.execute(
                """
                INSERT INTO team_notification_outbox (
                    organization_id, recipient_user_id, event_type, event_key, payload
                )
                VALUES (%s, %s, 'call.started', %s, %s)
                ON CONFLICT (event_key) DO NOTHING
                """,
                (
                    call["organization_id"],
                    recipient_user_id,
                    event_key,
                    Jsonb(communications.normalize_realtime_payload(payload)),
                ),
            )
            event_keys.append(event_key)

    return event_keys


def _deliver_call_push_notifications_best_effort(event_keys: list[str]) -> None:
    if not event_keys:
        return
    try:
        from backend.team_push_jobs import deliver_notification_event_keys_sync

        deliver_notification_event_keys_sync(event_keys)
    except Exception:
        logger.exception(
            "Immediate call push delivery failed; durable notification outbox will retry."
        )


def _enqueue_media_job(
    conn,
    *,
    call: dict[str, Any],
    delivery_scope: Literal["call_media_revoke", "call_room_terminate"],
    participant_user_ids: list[str],
    event_key: str | None = None,
) -> str:
    resolved_event_key = event_key or (
        f"{delivery_scope}:{call['id']}:{uuid4().hex}"
    )
    revoked_at_epoch = int(datetime.now(timezone.utc).timestamp())
    normalized_participant_user_ids = sorted(
        {
            str(user_id).strip()
            for user_id in participant_user_ids
            if str(user_id).strip()
        }
    )
    aggregate_type = (
        "call_media_room"
        if delivery_scope == "call_room_terminate"
        else "call_media_participant"
    )
    aggregate_id = (
        str(call["id"])
        if delivery_scope == "call_room_terminate"
        else f"{call['id']}:{','.join(normalized_participant_user_ids)}"
    )
    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO team_realtime_outbox (
                organization_id, aggregate_type, aggregate_id, event_type,
                event_key, delivery_scope, recipient_user_ids,
                media_room_names, payload
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
            ON CONFLICT (event_key) DO NOTHING
            """,
            (
                call["organization_id"],
                aggregate_type,
                aggregate_id,
                delivery_scope,
                resolved_event_key,
                delivery_scope,
                normalized_participant_user_ids,
                [str(call["livekit_room_name"])],
                Jsonb(
                    {
                        "event_id": resolved_event_key,
                        "type": delivery_scope,
                        "call_session_id": int(call["id"]),
                        "revoked_at_epoch": revoked_at_epoch,
                    }
                ),
            ),
        )
    return resolved_event_key


def _refresh_call(conn, call_session_id: int) -> dict[str, Any]:
    return _select_call(conn, call_session_id, for_update=False)


def _terminalize_call(
    conn,
    *,
    call: dict[str, Any],
    status: Literal["ended", "missed", "cancelled"],
    reason: str,
    ended_by_user_id: str | None,
    event_at: datetime | None = None,
) -> dict[str, Any]:
    resolved_event_at = event_at or datetime.now(timezone.utc)
    with conn.cursor() as cur:
        cur.execute(
            f"""
            UPDATE call_sessions
            SET status = %s,
                ended_at = COALESCE(ended_at, %s),
                ended_by_user_id = COALESCE(ended_by_user_id, %s),
                end_reason = COALESCE(end_reason, %s),
                updated_at = NOW(),
                lifecycle_version = lifecycle_version + 1
            WHERE id = %s
              AND status NOT IN ('ended', 'missed', 'cancelled')
            RETURNING {CALL_COLUMNS}
            """,
            (status, resolved_event_at, ended_by_user_id, reason, call["id"]),
        )
        row = cur.fetchone()
    terminal = (
        communications.row_to_call_session(row)
        if row is not None
        else _refresh_call(conn, int(call["id"]))
    )
    if terminal.get("call_link_id"):
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE organization_call_links
                SET status = CASE
                        WHEN status = 'cancelled' THEN 'cancelled'
                        ELSE 'completed'
                    END,
                    active_call_session_id = %s
                WHERE id = %s AND active_call_session_id = %s
                """,
                (terminal["id"], terminal["call_link_id"], terminal["id"]),
            )
    return terminal


def _mark_remaining_participants_terminal(
    conn,
    call_session_id: int,
    event_at: datetime,
) -> None:
    with conn.cursor() as cur:
        cur.execute(
            """
            UPDATE call_participants
            SET status = CASE
                    WHEN status IN ('joined', 'connecting') THEN 'left'
                    ELSE 'missed'
                END,
                left_at = CASE
                    WHEN status IN ('joined', 'connecting')
                    THEN COALESCE(left_at, %s)
                    ELSE left_at
                END,
                updated_at = NOW()
            WHERE call_session_id = %s
              AND status IN ('invited', 'connecting', 'joined')
            """,
            (event_at, call_session_id),
        )


def add_call_state_to_message(conn, message: dict[str, Any]) -> dict[str, Any]:
    if message.get("message_type") != "call_event":
        return message
    metadata = message.get("metadata") or {}
    if not isinstance(metadata, dict):
        return message
    call_session_id = communications.parse_optional_int(
        metadata.get("call_session_id") or metadata.get("callSessionId")
    )
    if not call_session_id:
        return message
    try:
        call = _select_call(conn, call_session_id)
    except HTTPException:
        return message
    return {
        **message,
        "metadata": {**metadata, "call": _call_to_public(call)},
    }


@router.post("/conversations/{conversation_id}/calls")
def start_call(
    background_tasks: BackgroundTasks,
    payload: StartCallRequest | None = None,
    conversation_id: int = Path(..., ge=1),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    request_payload = payload or StartCallRequest()
    queued_events: list[dict[str, Any]] = []
    notification_event_keys: list[str] = []
    try:
        with get_db() as conn:
            conversation = communications.get_conversation(conn, conversation_id)
            access = communications.require_business_or_enterprise_organization(
                conn, conversation["organization_id"], current_user
            )
            communications.require_active_conversation_member(
                conn, conversation_id, current_user.user_id
            )
            members = [
                member
                for member in communications.fetch_conversation_members(
                    conn, conversation_id
                )
                if member.get("status") == "active"
            ]
            if len(members) < 2:
                raise HTTPException(
                    status_code=409,
                    detail={
                        "error": "not_enough_call_participants",
                        "message": "A call requires at least two active conversation members.",
                    },
                )

            with conn.cursor() as cur:
                cur.execute("SELECT pg_advisory_xact_lock(%s)", (conversation_id,))
                cur.execute(
                    """
                    SELECT id
                    FROM call_sessions
                    WHERE conversation_id = %s
                      AND status IN ('ringing', 'active')
                    ORDER BY created_at DESC, id DESC
                    LIMIT 1
                    """,
                    (conversation_id,),
                )
                existing = cur.fetchone()
                if existing is not None:
                    raise HTTPException(
                        status_code=409,
                        detail={
                            "error": "call_already_active",
                            "message": "This conversation already has a live or ringing call.",
                            "call_session_id": int(existing[0]),
                        },
                    )

                room_name = (
                    f"org-{conversation['organization_id']}-conv-{conversation_id}-"
                    f"call-{uuid4().hex}"
                )
                call_type = "group" if conversation["type"] == "group" else "one_to_one"
                cur.execute(
                    f"""
                    INSERT INTO call_sessions (
                        organization_id, conversation_id, type, media_type,
                        status, created_by_user_id, livekit_room_name,
                        ringing_expires_at
                    )
                    VALUES (
                        %s, %s, %s, %s, 'ringing', %s, %s,
                        NOW() + (%s * INTERVAL '1 second')
                    )
                    RETURNING {CALL_COLUMNS}
                    """,
                    (
                        conversation["organization_id"],
                        conversation_id,
                        call_type,
                        request_payload.media_type,
                        current_user.user_id,
                        room_name,
                        _ring_timeout_seconds(),
                    ),
                )
                call = communications.row_to_call_session(cur.fetchone())

                for member in members:
                    is_caller = member["user_id"] == current_user.user_id
                    cur.execute(
                        """
                        INSERT INTO call_participants (
                            call_session_id, organization_id, user_id, status,
                            accepted_at, token_issued_at
                        )
                        VALUES (
                            %s, %s, %s, %s,
                            CASE WHEN %s THEN NOW() ELSE NULL END,
                            CASE WHEN %s THEN NOW() ELSE NULL END
                        )
                        """,
                        (
                            call["id"],
                            conversation["organization_id"],
                            member["user_id"],
                            "connecting" if is_caller else "invited",
                            is_caller,
                            is_caller,
                        ),
                    )

                call_body = (
                    "Audio call started."
                    if request_payload.media_type == "audio"
                    else "Video call started."
                )
                cur.execute(
                    """
                    INSERT INTO conversation_messages (
                        conversation_id, organization_id, sender_user_id,
                        message_type, body, metadata
                    )
                    VALUES (%s, %s, %s, 'call_event', %s, %s)
                    RETURNING id, conversation_id, organization_id,
                              sender_user_id, message_type, body, metadata,
                              edited_at, deleted_at, created_at, updated_at
                    """,
                    (
                        conversation_id,
                        conversation["organization_id"],
                        current_user.user_id,
                        call_body,
                        Jsonb(
                            {
                                "call_session_id": int(call["id"]),
                                "media_type": request_payload.media_type,
                            }
                        ),
                    ),
                )
                call_message = communications.row_to_message(cur.fetchone())
                cur.execute(
                    """
                    UPDATE organization_conversations
                    SET last_message_at = %s, updated_at = NOW()
                    WHERE id = %s
                    """,
                    (call_message["created_at"], conversation_id),
                )

            participants = _fetch_participants(conn, int(call["id"]))
            conversation_payload = communications.compact_conversation_payload(
                conversation
            )
            livekit_payload = communications.generate_livekit_join_payload(
                current_user=current_user,
                room_name=call["livekit_room_name"],
                call_session_id=int(call["id"]),
                organization_id=int(call["organization_id"]),
                media_type=str(call["media_type"]),
                access_expires_at=access["entitlement"]["access_expires_at"],
            )
            _remember_admission(conn, call["id"], current_user.user_id, livekit_payload)
            member_ids = [str(member["user_id"]) for member in members]
            queued_events.append(
                _enqueue_realtime_event(
                    conn,
                    call=call,
                    event_type="call.started",
                    recipient_user_ids=member_ids,
                    event={
                        "participants": [
                            _participant_to_public(item) for item in participants
                        ],
                        "conversation": conversation_payload,
                        "message": call_message,
                        "sender": communications.user_public_payload(current_user),
                    },
                )
            )
            notification_event_keys = _enqueue_call_push_notifications(
                conn,
                call=call,
                conversation=conversation,
                caller=current_user,
                recipient_user_ids=member_ids,
            )

        _publish_committed_realtime_events_best_effort(queued_events)
        if notification_event_keys:
            background_tasks.add_task(
                _deliver_call_push_notifications_best_effort,
                notification_event_keys,
            )

        return {
            "success": True,
            "call": _call_to_public(call),
            "participants": [_participant_to_public(item) for item in participants],
            "message": call_message,
            "livekit": livekit_payload,
            "connection_state": "prepared",
        }
    except HTTPException:
        raise
    except psycopg_errors.UniqueViolation as exc:
        raise HTTPException(
            status_code=409,
            detail={
                "error": "call_already_active",
                "message": "This conversation already has a live or ringing call.",
            },
        ) from exc
    except Exception as exc:
        logger.exception("Could not start call for conversation %s.", conversation_id)
        raise HTTPException(
            status_code=500,
            detail={"error": "call_start_failed", "message": "Could not start call."},
        ) from exc


@router.post("/calls/{call_session_id}/join")
def join_call(
    payload: JoinCallRequest | None = None,
    call_session_id: int = Path(..., ge=1),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    request_payload = payload or JoinCallRequest()
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT link.organization_id, link.public_id
                FROM organization_call_links link
                WHERE link.active_call_session_id = %s
            """, (call_session_id,))
            scheduled = cur.fetchone()
            target = None
            if not scheduled:
                cur.execute("""
                    SELECT c.id,c.livekit_room_name,c.lifecycle_version FROM call_sessions c
                    JOIN call_participants p ON p.call_session_id=c.id
                    WHERE c.id=%s AND p.user_id=%s AND p.status <> 'removed'
                      AND c.status='ringing' AND c.ringing_expires_at <= now()
                """, (call_session_id, current_user.user_id))
                target = cur.fetchone()
                if target:
                    candidate = _select_call(conn, call_session_id)
                    if not _participant_is_still_authorized(conn, candidate, current_user.user_id):
                        raise HTTPException(403, detail="Call participation is required.")
    if scheduled:
        from backend.team_call_links import JoinOrganizationCallLinkRequest, join_organization_call_link
        return join_organization_call_link(
            payload=JoinOrganizationCallLinkRequest(recording_consent=request_payload.recording_consent),
            organization_id=scheduled[0], public_id=scheduled[1], current_user=current_user,
        )
    expiry_confirmed = False
    if target:
        snapshot = _read_room_rosters([target]).get(call_session_id)
        with get_db() as conn:
            call = _select_call(conn, call_session_id, for_update=True)
            expiry_confirmed = _apply_room_roster(conn, call, snapshot)
    try:
        with get_db() as conn:
            call = _select_call(conn, call_session_id, for_update=True)
            access = communications.require_business_or_enterprise_organization(
                conn, call["organization_id"], current_user
            )
            if call.get("conversation_id") is not None:
                communications.require_active_conversation_member(
                    conn, call["conversation_id"], current_user.user_id
                )

            if (
                call["status"] == "ringing"
                and call["ringing_expires_at"] <= datetime.now(timezone.utc)
            ):
                if not expiry_confirmed:
                    raise HTTPException(503, detail={"error": "call_state_pending",
                        "message": "Call status is being confirmed. Please retry."})
                raise HTTPException(status_code=410, detail={
                    "error": "call_expired", "message": "This invitation has expired."
                })
            elif call["status"] not in {"ringing", "active"}:
                raise HTTPException(
                    status_code=410,
                    detail={
                        "error": "call_not_joinable",
                        "message": "This call is no longer available.",
                        "call_status": call["status"],
                    },
                )
            else:
                participant = _select_participant(
                    conn, call_session_id, current_user.user_id, for_update=True
                )
                if participant is None or participant["status"] == "removed":
                    raise HTTPException(
                        status_code=403,
                        detail={
                            "error": "call_invitation_required",
                            "message": "You are not an authorized participant in this call.",
                        },
                    )

                with conn.cursor() as cur:
                    cur.execute(
                        """
                        SELECT id, status
                        FROM call_recordings
                        WHERE call_session_id = %s
                          AND status IN ('requested', 'starting', 'recording', 'stopping')
                        ORDER BY id DESC
                        LIMIT 1
                        """,
                        (call_session_id,),
                    )
                    active_recording = cur.fetchone()
                    existing_consent = False
                    if active_recording is not None:
                        cur.execute(
                            """
                            SELECT EXISTS (
                                SELECT 1
                                FROM call_recording_consents
                                WHERE recording_id = %s
                                  AND user_id = %s
                                  AND revoked_at IS NULL
                            )
                            """,
                            (active_recording[0], current_user.user_id),
                        )
                        existing_consent = bool(cur.fetchone()[0])
                if (
                    active_recording is not None
                    and not request_payload.recording_consent
                    and not existing_consent
                ):
                    raise HTTPException(
                        status_code=409,
                        detail={
                            "error": "recording_consent_required",
                            "message": (
                                "This call is being recorded. Explicit recording "
                                "consent is required before joining."
                            ),
                            "recording_id": int(active_recording[0]),
                        },
                    )
                if active_recording is not None and request_payload.recording_consent:
                    with conn.cursor() as cur:
                        cur.execute(
                            """
                            INSERT INTO call_recording_consents (
                                call_session_id, organization_id, user_id,
                                recording_id, consent_version
                            )
                            VALUES (%s, %s, %s, %s, 'call-audio-recording-v1')
                            ON CONFLICT (recording_id, user_id) DO UPDATE SET
                                granted_at = NOW(), revoked_at = NULL,
                                consent_version = EXCLUDED.consent_version,
                                updated_at = NOW()
                            """,
                            (
                                call_session_id,
                                call["organization_id"],
                                current_user.user_id,
                                active_recording[0],
                            ),
                        )
                if participant["status"] not in JOINABLE_PARTICIPANT_STATUSES:
                    raise HTTPException(
                        status_code=409,
                        detail={
                            "error": "call_participant_not_joinable",
                            "message": "Your participant state does not allow joining this call.",
                        },
                    )

                with conn.cursor() as cur:
                    cur.execute(
                        f"""
                        UPDATE call_participants
                        SET status = CASE WHEN status = 'joined' THEN 'joined' ELSE 'connecting' END,
                            accepted_at = COALESCE(accepted_at, NOW()),
                            token_issued_at = NOW(),
                            left_at = CASE WHEN status = 'joined' THEN left_at ELSE NULL END,
                            updated_at = NOW()
                        WHERE id = %s
                        RETURNING {PARTICIPANT_COLUMNS}
                        """,
                        (participant["id"],),
                    )
                    participant = communications.row_to_call_participant(
                        cur.fetchone()
                    )

                livekit_payload = communications.generate_livekit_join_payload(
                    current_user=current_user,
                    room_name=call["livekit_room_name"],
                    call_session_id=int(call["id"]),
                    organization_id=int(call["organization_id"]),
                    media_type=str(call["media_type"]),
                    access_expires_at=access["entitlement"]["access_expires_at"],
                )
                _remember_admission(conn, call_session_id, current_user.user_id, livekit_payload)

        return {
            "success": True,
            "call": _call_to_public(call),
            "participant": _participant_to_public(participant),
            "livekit": livekit_payload,
            "connection_state": "prepared",
        }
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Could not prepare call %s for join.", call_session_id)
        raise HTTPException(
            status_code=500,
            detail={"error": "call_join_failed", "message": "Could not join call."},
        ) from exc


@router.post("/calls/{call_session_id}/leave")
def leave_call(
    background_tasks: BackgroundTasks,
    call_session_id: int = Path(..., ge=1),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    queued_events: list[dict[str, Any]] = []
    try:
        with get_db() as conn:
            call = _select_call(conn, call_session_id, for_update=True)
            communications.require_business_or_enterprise_organization(
                conn, call["organization_id"], current_user
            )
            participant = _select_participant(
                conn, call_session_id, current_user.user_id, for_update=True
            )
            if participant is None:
                raise HTTPException(
                    status_code=404,
                    detail={
                        "error": "call_participant_not_found",
                        "message": "You are not a participant in this call.",
                    },
                )

            changed = participant["status"] in {"invited", "connecting", "joined"}
            if changed:
                with conn.cursor() as cur:
                    cur.execute(
                        f"""
                        UPDATE call_participants
                        SET status = 'left', left_at = COALESCE(left_at, NOW()),
                            updated_at = NOW()
                        WHERE id = %s
                        RETURNING {PARTICIPANT_COLUMNS}
                        """,
                        (participant["id"],),
                    )
                    participant = communications.row_to_call_participant(
                        cur.fetchone()
                    )

            terminalized = False
            if (
                call["status"] == "ringing"
                and call["created_by_user_id"] == current_user.user_id
            ):
                call = _terminalize_call(
                    conn,
                    call=call,
                    status="cancelled",
                    reason="caller_cancelled",
                    ended_by_user_id=current_user.user_id,
                )
                terminalized = True
            # The reaper verifies room occupancy after the reconnect grace period.

            presence = _presence_after_call_change(
                conn, int(call["organization_id"]), current_user.user_id
            )
            participants = _fetch_participants(conn, call_session_id)
            member_ids = _call_recipient_ids(conn, call)
            if changed:
                queued_events.append(
                    _enqueue_realtime_event(
                        conn,
                        call=call,
                        event_type="call.left",
                        recipient_user_ids=member_ids,
                        event={
                            "participant": _participant_to_public(participant),
                            "presence": presence,
                            "user": communications.user_public_payload(current_user),
                        },
                        event_id=(
                            f"call.left:{call_session_id}:{current_user.user_id}:"
                            f"{call['lifecycle_version']}"
                        ),
                    )
                )

            if terminalized:
                _mark_remaining_participants_terminal(
                    conn, call_session_id, datetime.now(timezone.utc)
                )
                participants = _fetch_participants(conn, call_session_id)
                queued_events.append(
                    _enqueue_realtime_event(
                        conn,
                        call=call,
                        event_type=(
                            "call.cancelled"
                            if call["status"] == "cancelled"
                            else "call.ended"
                        ),
                        recipient_user_ids=member_ids,
                        event={
                            "participants": [
                                _participant_to_public(p) for p in participants
                            ]
                        },
                    )
                )
                _enqueue_media_job(
                    conn,
                    call=call,
                    delivery_scope="call_room_terminate",
                    participant_user_ids=[p["user_id"] for p in participants],
                )
            else:
                _enqueue_media_job(
                    conn,
                    call=call,
                    delivery_scope="call_media_revoke",
                    participant_user_ids=[current_user.user_id],
                )

        _publish_committed_realtime_events_best_effort(queued_events)
        if changed:
            from backend.team_call_recording import reconcile_recording_for_room

            background_tasks.add_task(
                reconcile_recording_for_room,
                str(call["livekit_room_name"]),
            )
        return {
            "success": True,
            "call": _call_to_public(call),
            "participant": _participant_to_public(participant),
            "presence": presence,
        }
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Could not leave call %s.", call_session_id)
        raise HTTPException(
            status_code=500,
            detail={"error": "call_leave_failed", "message": "Could not leave call."},
        ) from exc


@router.post("/calls/{call_session_id}/decline")
def decline_call(
    call_session_id: int = Path(..., ge=1),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    queued_events: list[dict[str, Any]] = []
    try:
        with get_db() as conn:
            call = _select_call(conn, call_session_id, for_update=True)
            communications.require_business_or_enterprise_organization(
                conn, call["organization_id"], current_user
            )
            if call["status"] not in {"ringing", "active"}:
                raise HTTPException(
                    status_code=410,
                    detail={"error": "call_not_active", "message": "This call has ended."},
                )
            participant = _select_participant(
                conn, call_session_id, current_user.user_id, for_update=True
            )
            if participant is None or participant["status"] == "removed":
                raise HTTPException(
                    status_code=404,
                    detail={
                        "error": "call_participant_not_found",
                        "message": "You are not invited to this call.",
                    },
                )
            if participant["status"] == "joined":
                raise HTTPException(
                    status_code=409,
                    detail={
                        "error": "call_already_joined",
                        "message": "Leave the call instead of declining it.",
                    },
                )
            with conn.cursor() as cur:
                cur.execute(
                    f"""
                    UPDATE call_participants
                    SET status = 'declined', updated_at = NOW()
                    WHERE id = %s
                    RETURNING {PARTICIPANT_COLUMNS}
                    """,
                    (participant["id"],),
                )
                participant = communications.row_to_call_participant(cur.fetchone())

            member_ids = _call_recipient_ids(conn, call)
            queued_events.append(
                _enqueue_realtime_event(
                    conn,
                    call=call,
                    event_type="call.declined",
                    recipient_user_ids=member_ids,
                    event={
                        "participant": _participant_to_public(participant),
                        "user": communications.user_public_payload(current_user),
                    },
                    event_id=f"call.declined:{call_session_id}:{current_user.user_id}",
                )
            )
            _enqueue_media_job(
                conn,
                call=call,
                delivery_scope="call_media_revoke",
                participant_user_ids=[current_user.user_id],
            )

        _publish_committed_realtime_events_best_effort(queued_events)
        return {
            "success": True,
            "call": _call_to_public(call),
            "participant": _participant_to_public(participant),
        }
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Could not decline call %s.", call_session_id)
        raise HTTPException(
            status_code=500,
            detail={
                "error": "call_decline_failed",
                "message": "Could not decline call.",
            },
        ) from exc


@router.post("/calls/{call_session_id}/end")
def end_call(
    background_tasks: BackgroundTasks,
    call_session_id: int = Path(..., ge=1),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    queued_events: list[dict[str, Any]] = []
    try:
        with get_db() as conn:
            call = _select_call(conn, call_session_id, for_update=True)
            access = communications.require_business_or_enterprise_organization(
                conn, call["organization_id"], current_user
            )
            role = access["membership"]["role"]
            if (
                call["created_by_user_id"] != current_user.user_id
                and role not in {"owner", "admin"}
            ):
                raise HTTPException(
                    status_code=403,
                    detail={
                        "error": "call_host_required",
                        "message": (
                            "Only the call host or an organization administrator "
                            "can end the call for everyone."
                        ),
                    },
                )
            if call["status"] not in TERMINAL_CALL_STATUSES:
                terminal_status = (
                    "cancelled" if call["status"] == "ringing" else "ended"
                )
                call = _terminalize_call(
                    conn,
                    call=call,
                    status=terminal_status,
                    reason="host_ended",
                    ended_by_user_id=current_user.user_id,
                )
                event_at = datetime.now(timezone.utc)
                _mark_remaining_participants_terminal(
                    conn, call_session_id, event_at
                )
            participants = _fetch_participants(conn, call_session_id)
            for participant in participants:
                _presence_after_call_change(
                    conn, int(call["organization_id"]), str(participant["user_id"])
                )
            member_ids = _call_recipient_ids(conn, call)
            queued_events.append(
                _enqueue_realtime_event(
                    conn,
                    call=call,
                    event_type=(
                        "call.cancelled"
                        if call["status"] == "cancelled"
                        else "call.ended"
                    ),
                    recipient_user_ids=member_ids,
                    event={
                        "participants": [
                            _participant_to_public(p) for p in participants
                        ],
                        "ended_by": communications.user_public_payload(current_user),
                    },
                )
            )
            _enqueue_media_job(
                conn,
                call=call,
                delivery_scope="call_room_terminate",
                participant_user_ids=[p["user_id"] for p in participants],
            )

        _publish_committed_realtime_events_best_effort(queued_events)
        from backend.team_call_recording import reconcile_recording_for_room

        background_tasks.add_task(
            reconcile_recording_for_room,
            str(call["livekit_room_name"]),
        )
        return {
            "success": True,
            "call": _call_to_public(call),
            "participants": [_participant_to_public(p) for p in participants],
        }
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Could not end call %s.", call_session_id)
        raise HTTPException(
            status_code=500,
            detail={"error": "call_end_failed", "message": "Could not end call."},
        ) from exc


@router.get("/organizations/{organization_id}/calls/notifications")
def get_organization_call_notifications(
    organization_id: int = Path(..., ge=1),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    user_id = current_user.user_id
    with get_db() as conn:
        communications.require_business_or_enterprise_organization(conn, organization_id, current_user)
        with conn.cursor() as cur:
            cur.execute(f"""
                SELECT {CALL_COLUMNS} FROM call_sessions c
                WHERE c.organization_id=%s AND c.status IN ('ringing','active')
                  AND c.ringing_expires_at>now() AND c.created_by_user_id<>%s
                  AND EXISTS (SELECT 1 FROM call_participants p JOIN conversation_members m
                     ON m.conversation_id=c.conversation_id AND m.user_id=p.user_id
                     WHERE p.call_session_id=c.id AND p.user_id=%s AND p.status='invited' AND m.status='active')
                ORDER BY c.created_at DESC, c.id DESC LIMIT 8
            """, (organization_id, user_id, user_id))
            calls = [communications.row_to_call_session(row) for row in cur.fetchall()]
            invitations = []
            for call in calls:
                cur.execute("""
                    SELECT member_name, member_email FROM organization_members
                    WHERE organization_id=%s AND user_id=%s
                """, (organization_id, call["created_by_user_id"]))
                sender = cur.fetchone() or (None, None)
                invitations.append({
                    "id": call["id"], "call": _call_to_public(call),
                    "sender": {"id": call["created_by_user_id"], "name": sender[0], "email": sender[1]},
                    "conversation": communications.compact_conversation_payload(
                        communications.get_conversation(conn, call["conversation_id"])),
                })
            # Use the immutable notice time. Push retry/backoff must not postpone the in-app alert.
            cur.execute("""
                SELECT n.id, n.event_type, l.public_id, l.title, l.scheduled_start_at,
                       n.payload->>'expires_at'
                FROM team_notification_outbox n JOIN organization_call_links l
                  ON l.public_id=n.payload->>'public_id' AND l.organization_id=n.organization_id
                WHERE n.organization_id=%s AND n.recipient_user_id=%s
                  AND n.event_type IN ('call_link.created','call_link.reminder','call_link.cancelled')
                  AND (n.payload->>'notice_at')::timestamptz BETWEEN now()-interval '1 day' AND now()
                  AND (n.payload->>'expires_at')::timestamptz > now()
                  AND ((n.event_type='call_link.cancelled' AND l.status='cancelled') OR
                       (n.event_type<>'call_link.cancelled' AND l.status IN ('scheduled','active')))
                  AND NOT EXISTS (SELECT 1 FROM call_participants p WHERE p.call_session_id=l.active_call_session_id
                      AND p.user_id=n.recipient_user_id AND p.status='joined' AND n.event_type='call_link.reminder')
                ORDER BY (n.payload->>'notice_at')::timestamptz DESC, n.id DESC LIMIT 100
            """, (organization_id, user_id))
            notices = [dict(zip(("id","type","public_id","title","scheduled_start_at","expires_at"), row))
                       for row in cur.fetchall()]
    return {"invitations": invitations, "notices": notices}


@router.get("/organizations/{organization_id}/calls/replay")
def replay_missed_organization_calls(
    organization_id: int = Path(..., ge=1),
    after_call_id: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=250),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """Replay missed call state after a socket, browser, or device reconnects."""

    try:
        with get_db() as conn:
            communications.require_business_or_enterprise_organization(
                conn, organization_id, current_user
            )
            with conn.cursor() as cur:
                cur.execute(
                    f"""
                    SELECT {CALL_COLUMNS}
                    FROM call_sessions
                    WHERE organization_id = %s
                      AND id > %s
                      AND status IN ('missed', 'cancelled', 'ended')
                      AND EXISTS (
                          SELECT 1
                          FROM call_participants replay_participant
                          WHERE replay_participant.call_session_id = call_sessions.id
                            AND replay_participant.user_id = %s
                            AND replay_participant.status = 'missed'
                      )
                    ORDER BY id ASC
                    LIMIT %s
                    """,
                    (
                        organization_id,
                        after_call_id,
                        current_user.user_id,
                        limit,
                    ),
                )
                calls = [
                    communications.row_to_call_session(row) for row in cur.fetchall()
                ]

            events: list[dict[str, Any]] = []
            for call in calls:
                conversation = None
                if call.get("conversation_id") is not None:
                    conversation = communications.compact_conversation_payload(
                        communications.get_conversation(
                            conn, int(call["conversation_id"])
                        )
                    )
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        SELECT member_name, member_email
                        FROM organization_members
                        WHERE organization_id = %s AND user_id = %s
                        ORDER BY id DESC
                        LIMIT 1
                        """,
                        (organization_id, call["created_by_user_id"]),
                    )
                    creator_row = cur.fetchone()
                events.append(
                    communications.normalize_realtime_event(
                        {
                            "event_id": (
                                f"call.missed:replay:{call['id']}:"
                                f"{current_user.user_id}"
                            ),
                            "type": "call.missed",
                            "organization_id": organization_id,
                            "call": _call_to_public(call),
                            "participants": [
                                _participant_to_public(item)
                                for item in _fetch_participants(conn, int(call["id"]))
                            ],
                            "conversation": conversation,
                            "sender": {
                                "id": call["created_by_user_id"],
                                "name": creator_row[0] if creator_row else None,
                                "email": creator_row[1] if creator_row else None,
                            },
                            "reason": call.get("end_reason"),
                            "delivery": "replayed",
                        }
                    )
                )

        return {
            "success": True,
            "events": events,
            "latest_call_id": max(
                [int(event["call"]["id"]) for event in events],
                default=after_call_id,
            ),
            "has_more": len(events) == limit,
        }
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception(
            "Could not replay missed calls for organization %s.", organization_id
        )
        raise HTTPException(
            status_code=500,
            detail={
                "error": "call_replay_failed",
                "message": "Could not replay missed calls.",
            },
        ) from exc


@router.post("/calls/{call_session_id}/telemetry", status_code=202)
def record_call_telemetry(
    payload: CallTelemetryRequest,
    call_session_id: int = Path(..., ge=1),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """Persist bounded client call-quality observations for diagnosis."""

    try:
        with get_db() as conn:
            call = _select_call(conn, call_session_id)
            communications.require_business_or_enterprise_organization(
                conn, call["organization_id"], current_user
            )
            participant = _select_participant(
                conn, call_session_id, current_user.user_id
            )
            if participant is None or participant.get("status") == "removed":
                raise HTTPException(
                    status_code=403,
                    detail={
                        "error": "call_participant_required",
                        "message": "Call telemetry requires call participation.",
                    },
                )

            occurred_at = payload.occurred_at or datetime.now(timezone.utc)
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO call_quality_events (
                        call_session_id, organization_id, user_id, event_type,
                        client_event_id, occurred_at, metrics
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (call_session_id, user_id, client_event_id)
                    DO NOTHING
                    RETURNING id
                    """,
                    (
                        call_session_id,
                        call["organization_id"],
                        current_user.user_id,
                        payload.event_type,
                        payload.client_event_id,
                        occurred_at,
                        Jsonb(payload.metrics),
                    ),
                )
                inserted = cur.fetchone() is not None

        return {"accepted": True, "inserted": inserted}
    except HTTPException:
        raise
    except psycopg_errors.UndefinedTable as exc:
        raise HTTPException(
            status_code=503,
            detail={
                "error": "call_telemetry_not_ready",
                "message": "Call quality telemetry storage is not ready.",
            },
        ) from exc
    except Exception as exc:
        logger.exception("Could not record call telemetry for call %s.", call_session_id)
        raise HTTPException(
            status_code=500,
            detail={
                "error": "call_telemetry_failed",
                "message": "Could not record call quality telemetry.",
            },
        ) from exc


def _provider_event_datetime(created_at: Any) -> datetime:
    try:
        epoch = int(created_at)
    except (TypeError, ValueError):
        epoch = 0
    if epoch <= 0:
        return datetime.now(timezone.utc)
    return datetime.fromtimestamp(epoch, tz=timezone.utc)


def _is_stale_call_provider_event(
    call: dict[str, Any],
    event_at: datetime,
) -> bool:
    last_event_at = call.get("last_provider_event_at")
    return bool(last_event_at and event_at < last_event_at)


def _mark_webhook_result(
    conn,
    webhook_row_id: int,
    status: Literal["processed", "ignored"],
    detail: str,
) -> None:
    with conn.cursor() as cur:
        cur.execute(
            """
            UPDATE livekit_webhook_events
            SET processing_status = %s, processing_detail = %s
            WHERE id = %s
            """,
            (status, detail[:500], webhook_row_id),
        )


def _record_webhook(
    conn,
    *,
    event_id: str,
    event_type: str,
    event_at: datetime,
    call_session_id: int | None,
    room_name: str,
    participant_identity: str,
) -> int | None:
    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO livekit_webhook_events (
                event_id, event_type, provider_created_at, call_session_id,
                room_name, participant_identity
            )
            VALUES (%s, %s, %s, %s, %s, %s)
            ON CONFLICT (event_id) DO NOTHING
            RETURNING id
            """,
            (
                event_id,
                event_type,
                event_at,
                call_session_id,
                room_name or None,
                participant_identity or None,
            ),
        )
        row = cur.fetchone()
    return int(row[0]) if row is not None else None


def _record_media_join(conn, call, participant, participant_sid, room_sid, event_at, member_ids):
    """Apply a provider-confirmed join while holding the call row lock."""
    participant_identity = str(participant["user_id"])
    with conn.cursor() as cur:
        cur.execute(
            f"""
            UPDATE call_participants
            SET status = 'joined',
                joined_at = COALESCE(joined_at, %s),
                left_at = NULL,
                provider_participant_sid = COALESCE(NULLIF(%s, ''), provider_participant_sid),
                provider_joined_at = %s,
                provider_left_at = NULL,
                last_provider_event_at = %s,
                updated_at = NOW()
            WHERE id = %s
            RETURNING {PARTICIPANT_COLUMNS}
            """,
            (event_at, participant_sid, event_at, event_at, participant["id"]),
        )
        participant = communications.row_to_call_participant(cur.fetchone())
        cur.execute(
            f"""
            UPDATE call_sessions
            SET status = CASE WHEN status = 'ringing' AND created_by_user_id = %s
                                  THEN 'ringing' ELSE 'active' END,
                started_at = CASE WHEN status='ringing' AND created_by_user_id=%s THEN started_at
                                  ELSE COALESCE(started_at, %s) END,
                provider_started_at = COALESCE(provider_started_at, %s),
                provider_room_sid = COALESCE(NULLIF(%s, ''), provider_room_sid),
                provider_finished_at = NULL,
                last_provider_event_at = GREATEST(
                    COALESCE(last_provider_event_at, %s), %s
                ),
                updated_at = NOW(),
                lifecycle_version = lifecycle_version + 1
            WHERE id = %s
              AND status IN ('ringing', 'active')
            RETURNING {CALL_COLUMNS}
            """,
            (participant_identity, participant_identity, event_at, event_at, room_sid, event_at, event_at, call["id"]),
        )
        updated_call = cur.fetchone()
    call = communications.row_to_call_session(updated_call)
    presence = communications.upsert_presence(
        conn, int(call["organization_id"]), participant_identity, "in_call"
    )
    _enqueue_realtime_event(
        conn,
        call=call,
        event_type="call.joined",
        recipient_user_ids=member_ids,
        event={
            "participant": _participant_to_public(participant),
            "presence": presence,
            "user": {"id": participant_identity},
        },
        event_id=f"call.joined:{call['id']}:{participant_identity}:{call['lifecycle_version']}",
    )
    return call


def _remember_admission(conn, call_id, user_id, livekit):
    with conn.cursor() as cur:
        cur.execute("""
            UPDATE call_participants
            SET admission_expires_at=clock_timestamp()+make_interval(secs => %s)
            WHERE call_session_id=%s AND user_id=%s
        """, (livekit["expires_in_seconds"], call_id, user_id))


async def _room_rosters(candidates):
    """Fetch provider state outside SQL transactions. None means unknown."""
    if not candidates:
        return {}
    from livekit import api
    from livekit.api.twirp_client import TwirpError

    config = communications.get_livekit_config()
    capacity = asyncio.Semaphore(8)
    async with api.LiveKitAPI(
        str(config["server_url"]), str(config["api_key"]), str(config["api_secret"])
    ) as client:
        async def read(call_id, room_name, version):
            async with capacity:
                sampled_at = datetime.now(timezone.utc)
                try:
                    result = await asyncio.wait_for(
                        client.room.list_participants(api.ListParticipantsRequest(room=room_name)),
                        timeout=4,
                    )
                    members = {
                        p.identity: (p.sid, p.state == api.ParticipantInfo.ACTIVE, p.joined_at)
                        for p in result.participants
                        if p.kind != api.ParticipantInfo.EGRESS
                        and p.state != api.ParticipantInfo.DISCONNECTED
                    }
                except TwirpError as exc:
                    if exc.code != "not_found":
                        logger.warning("LiveKit roster unavailable for call %s (%s)", call_id, exc.code)
                        return call_id, None
                    members = {}
                except Exception as exc:
                    logger.warning("LiveKit roster unavailable for call %s (%s)", call_id, type(exc).__name__)
                    return call_id, None
                return call_id, (version, sampled_at, members)

        return dict(await asyncio.gather(*(read(*candidate) for candidate in candidates)))


def _read_room_rosters(candidates):
    try:
        return asyncio.run(_room_rosters(candidates))
    except Exception as exc:
        logger.warning("Team call roster checks unavailable (%s)", type(exc).__name__)
        return {}


def _apply_room_roster(conn, call, snapshot):
    """Repair missing joins and return whether an unanswered/empty room may expire."""
    if snapshot is None or call["status"] not in {"ringing", "active"}:
        return False
    version, sampled_at, members = snapshot
    if version != call["lifecycle_version"]:
        return False
    may_expire = True
    member_ids = None
    previous_room_finished = call.get("provider_finished_at")
    for participant in _fetch_participants(conn, int(call["id"])):
        if participant["status"] not in {"connecting", "joined"}:
            continue
        identity = participant["user_id"]
        issued = participant.get("token_issued_at")
        if issued and issued + timedelta(seconds=_reconnect_grace_seconds()) > sampled_at:
            may_expire = False
        media = members.get(identity)
        if not media or not _participant_is_still_authorized(conn, call, identity):
            continue
        if identity != call["created_by_user_id"] or call["status"] == "active":
            may_expire = False
        sid, active, joined_epoch = media
        if not active or participant["updated_at"] > sampled_at:
            continue
        if (participant["status"] == "joined" and participant["provider_participant_sid"] == sid
                and (call["status"] == "active" or identity == call["created_by_user_id"])):
            continue
        event_at = _provider_event_datetime(joined_epoch) if joined_epoch else sampled_at.replace(microsecond=0)
        previous = participant.get("last_provider_event_at")
        if previous and event_at < previous:
            continue
        if member_ids is None:
            member_ids = _call_recipient_ids(conn, call)
        call = _record_media_join(conn, call, participant, sid, "", event_at, member_ids)
    if previous_room_finished and previous_room_finished <= sampled_at - timedelta(seconds=_reconnect_grace_seconds()):
        with conn.cursor() as cur:
            cur.execute(f"""
                UPDATE call_participants SET status='left', left_at=COALESCE(left_at,%s), updated_at=now()
                WHERE call_session_id=%s AND status='joined' AND updated_at<=%s
                  AND (token_issued_at IS NULL OR token_issued_at<=%s)
                  AND NOT (user_id=ANY(%s::text[])) RETURNING {PARTICIPANT_COLUMNS}
            """, (previous_room_finished, call["id"], sampled_at, previous_room_finished, list(members)))
            departed = [communications.row_to_call_participant(row) for row in cur.fetchall()]
        for participant in departed:
            user_id = participant["user_id"]
            presence = _presence_after_call_change(conn, call["organization_id"], user_id)
            _enqueue_realtime_event(conn, call=call, event_type="call.left",
                recipient_user_ids=_call_recipient_ids(conn, call), event={
                    "participant": _participant_to_public(participant), "presence": presence, "user": {"id": user_id}},
                event_id=f"call.left:roster:{participant['id']}:{participant['provider_participant_sid']}")

    # A member who never connected holds a seat only until their signed admission
    # token expires. A provider outage or an in-flight admission cannot release it.
    with conn.cursor() as cur:
        cur.execute("""
            UPDATE call_participants SET status='left', left_at=now(), updated_at=now()
            WHERE call_session_id=%s AND status='connecting'
              AND admission_expires_at <= %s AND updated_at <= %s
              AND NOT (user_id = ANY(%s::text[]))
        """, (call["id"], sampled_at - timedelta(seconds=_reconnect_grace_seconds()),
              sampled_at, list(members)))
    return may_expire


def _process_livekit_webhook_transaction(event: Any) -> dict[str, Any]:
    event_id = str(getattr(event, "id", "") or "").strip()
    event_type = str(getattr(event, "event", "") or "").strip()
    room = getattr(event, "room", None)
    participant_info = getattr(event, "participant", None)
    room_name = str(getattr(room, "name", "") or "").strip()
    room_sid = str(getattr(room, "sid", "") or "").strip()
    participant_identity = str(
        getattr(participant_info, "identity", "") or ""
    ).strip()
    participant_sid = str(getattr(participant_info, "sid", "") or "").strip()
    event_at = _provider_event_datetime(getattr(event, "created_at", 0))

    if not event_id or not event_type:
        raise ValueError("LiveKit webhook is missing its event id or type.")

    with get_db() as conn:
        call = _select_call_by_room(conn, room_name, for_update=True) if room_name else None
        webhook_row_id = _record_webhook(
            conn,
            event_id=event_id,
            event_type=event_type,
            event_at=event_at,
            call_session_id=int(call["id"]) if call else None,
            room_name=room_name,
            participant_identity=participant_identity,
        )
        if webhook_row_id is None:
            return {"duplicate": True, "event_id": event_id}
        if call is None:
            _mark_webhook_result(conn, webhook_row_id, "ignored", "unknown_room")
            return {"ignored": True, "reason": "unknown_room", "event_id": event_id}

        if event_type.startswith("participant_") and participant_info is not None:
            from livekit import api
            if participant_info.kind == api.ParticipantInfo.EGRESS:
                _mark_webhook_result(conn, webhook_row_id, "ignored", "egress_service_participant")
                return {"ignored": True, "reason": "egress_service_participant", "event_id": event_id}

        member_ids = _call_recipient_ids(conn, call)

        if event_type == "room_started":
            if _is_stale_call_provider_event(call, event_at):
                _mark_webhook_result(conn, webhook_row_id, "ignored", "stale_room_event")
                return {"ignored": True, "reason": "stale_event", "event_id": event_id}
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE call_sessions
                    SET provider_room_sid = COALESCE(NULLIF(%s, ''), provider_room_sid),
                        provider_started_at = COALESCE(provider_started_at, %s),
                        provider_finished_at = NULL,
                        last_provider_event_at = GREATEST(
                            COALESCE(last_provider_event_at, %s), %s
                        ),
                        updated_at = NOW()
                    WHERE id = %s
                    """,
                    (room_sid, event_at, event_at, event_at, call["id"]),
                )
            _mark_webhook_result(conn, webhook_row_id, "processed", "room_started")
            return {"processed": True, "event_id": event_id}

        if event_type == "participant_joined":
            participant = _select_participant(
                conn, int(call["id"]), participant_identity, for_update=True
            )
            is_stale = bool(
                participant
                and participant.get("last_provider_event_at")
                and event_at < participant["last_provider_event_at"]
            )
            authorized = bool(
                participant
                and participant.get("status") in {"connecting", "joined"}
                and call.get("status") in {"ringing", "active"}
                and _participant_is_still_authorized(conn, call, participant_identity)
            )
            if is_stale:
                _mark_webhook_result(conn, webhook_row_id, "ignored", "stale_participant_event")
                return {"ignored": True, "reason": "stale_event", "event_id": event_id}
            if not authorized:
                _enqueue_media_job(
                    conn,
                    call=call,
                    delivery_scope="call_media_revoke",
                    participant_user_ids=[participant_identity],
                    event_key=f"call.media_revoke:webhook:{event_id}",
                )
                _mark_webhook_result(conn, webhook_row_id, "ignored", "participant_not_authorized")
                return {"ignored": True, "reason": "not_authorized", "event_id": event_id}

            already_applied = (
                participant["status"] == "joined" and participant["provider_participant_sid"] == participant_sid
                and (call["status"] == "active" or participant_identity == call["created_by_user_id"])
            )
            if not already_applied:
                _record_media_join(conn, call, participant, participant_sid, room_sid, event_at, member_ids)
            _mark_webhook_result(conn, webhook_row_id, "processed", "participant_joined")
            return {"processed": True, "event_id": event_id}

        if event_type in {"participant_left", "participant_connection_aborted"}:
            participant = _select_participant(
                conn, int(call["id"]), participant_identity, for_update=True
            )
            if participant is None:
                _mark_webhook_result(conn, webhook_row_id, "ignored", "unknown_participant")
                return {"ignored": True, "reason": "unknown_participant", "event_id": event_id}
            if (participant["status"] == "joined" and participant_sid and participant.get("provider_participant_sid")
                    and participant_sid != participant["provider_participant_sid"]):
                _mark_webhook_result(conn, webhook_row_id, "ignored", "superseded_connection")
                return {"ignored": True, "reason": "superseded_connection", "event_id": event_id}
            if participant.get("last_provider_event_at") and event_at < participant["last_provider_event_at"]:
                _mark_webhook_result(conn, webhook_row_id, "ignored", "stale_participant_event")
                return {"ignored": True, "reason": "stale_event", "event_id": event_id}

            with conn.cursor() as cur:
                cur.execute(
                    f"""
                    UPDATE call_participants
                    SET status = CASE WHEN status = 'removed' THEN 'removed' ELSE 'left' END,
                        left_at = COALESCE(left_at, %s),
                        provider_left_at = %s,
                        last_provider_event_at = %s,
                        updated_at = NOW()
                    WHERE id = %s
                    RETURNING {PARTICIPANT_COLUMNS}
                    """,
                    (event_at, event_at, event_at, participant["id"]),
                )
                participant = communications.row_to_call_participant(cur.fetchone())
                cur.execute(
                    """
                    SELECT COUNT(*) FROM call_participants
                    WHERE call_session_id = %s AND status = 'joined'
                    """,
                    (call["id"],),
                )
                joined_count = int(cur.fetchone()[0])

            terminalized = False
            if (
                call["status"] == "ringing"
                and participant_identity == call["created_by_user_id"]
            ):
                call = _terminalize_call(
                    conn,
                    call=call,
                    status="cancelled",
                    reason=(
                        "connection_failed"
                        if event_type == "participant_connection_aborted"
                        else "caller_cancelled"
                    ),
                    ended_by_user_id=None,
                    event_at=event_at,
                )
                terminalized = True
            presence = _presence_after_call_change(
                conn, int(call["organization_id"]), participant_identity
            )
            _enqueue_realtime_event(
                conn,
                call=call,
                event_type="call.left",
                recipient_user_ids=member_ids,
                event={
                    "participant": _participant_to_public(participant),
                    "presence": presence,
                    "reason": event_type,
                    "user": {"id": participant_identity},
                },
                event_id=f"call.left:webhook:{event_id}",
            )
            if terminalized:
                _mark_remaining_participants_terminal(conn, int(call["id"]), event_at)
                participants = _fetch_participants(conn, int(call["id"]))
                _enqueue_realtime_event(
                    conn,
                    call=call,
                    event_type=("call.cancelled" if call["status"] == "cancelled" else "call.ended"),
                    recipient_user_ids=member_ids,
                    event={"participants": [_participant_to_public(p) for p in participants]},
                )
                _enqueue_media_job(
                    conn,
                    call=call,
                    delivery_scope="call_room_terminate",
                    participant_user_ids=[p["user_id"] for p in participants],
                    event_key=f"call.room_terminate:webhook:{event_id}",
                )
            _mark_webhook_result(conn, webhook_row_id, "processed", event_type)
            return {"processed": True, "event_id": event_id}

        if event_type == "room_finished":
            superseded_room = room_sid and call.get("provider_room_sid") and room_sid != call["provider_room_sid"]
            if superseded_room or _is_stale_call_provider_event(call, event_at):
                _mark_webhook_result(conn, webhook_row_id, "ignored", "stale_room_event")
                return {"ignored": True, "reason": "stale_event", "event_id": event_id}
            was_terminal = call["status"] in TERMINAL_CALL_STATUSES
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE call_sessions
                    SET provider_room_sid = COALESCE(NULLIF(%s, ''), provider_room_sid),
                        provider_finished_at = COALESCE(provider_finished_at, %s),
                        last_provider_event_at = GREATEST(
                            COALESCE(last_provider_event_at, %s), %s
                        ),
                        updated_at = NOW()
                    WHERE id = %s
                    """,
                    (room_sid, event_at, event_at, event_at, call["id"]),
                )
            if call["status"] == "ringing":
                call = _terminalize_call(
                    conn,
                    call=call,
                    status="missed",
                    reason="no_answer",
                    ended_by_user_id=None,
                    event_at=event_at,
                )
                _mark_remaining_participants_terminal(conn, int(call["id"]), event_at)
            else:
                # An active room may be recreated with the same room name during
                # the bounded client recovery window. The reaper terminalizes it
                # only if nobody rejoins before the grace period expires.
                call = _refresh_call(conn, int(call["id"]))
            participants = _fetch_participants(conn, int(call["id"]))
            for item in participants:
                _presence_after_call_change(
                    conn, int(call["organization_id"]), str(item["user_id"])
                )
            if not was_terminal and call["status"] in TERMINAL_CALL_STATUSES:
                _enqueue_realtime_event(
                    conn,
                    call=call,
                    event_type=(
                        "call.missed"
                        if call["status"] == "missed"
                        else "call.cancelled"
                        if call["status"] == "cancelled"
                        else "call.ended"
                    ),
                    recipient_user_ids=member_ids,
                    event={"participants": [_participant_to_public(p) for p in participants]},
                    event_id=f"call.room_finished:{event_id}",
                )
            _mark_webhook_result(conn, webhook_row_id, "processed", "room_finished")
            return {"processed": True, "event_id": event_id}

        _mark_webhook_result(conn, webhook_row_id, "ignored", "event_type_not_used")
        return {"ignored": True, "reason": "event_type_not_used", "event_id": event_id}


def _process_livekit_webhook_sync(event: Any) -> dict[str, Any]:
    result = _process_livekit_webhook_transaction(event)
    event_id = str(result.get("event_id") or "").strip()
    if event_id:
        try:
            with get_db() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        SELECT call_session_id
                        FROM livekit_webhook_events
                        WHERE event_id = %s
                        """,
                        (event_id,),
                    )
                    row = cur.fetchone()
            if row and row[0]:
                _publish_pending_call_outbox_for_call_ids_best_effort([int(row[0])])
        except Exception:
            logger.exception(
                "Could not run the immediate realtime fast path for LiveKit event %s.",
                event_id,
            )
    return result


@router.post("/livekit/webhook", include_in_schema=False)
async def livekit_webhook(request: Request):
    content_length = request.headers.get("content-length")
    if content_length:
        try:
            if int(content_length) > communications.MAX_LIVEKIT_WEBHOOK_BYTES:
                raise HTTPException(status_code=413, detail="Webhook payload is too large.")
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid Content-Length header.")

    body_chunks: list[bytes] = []
    received_bytes = 0
    async for chunk in request.stream():
        received_bytes += len(chunk)
        if received_bytes > communications.MAX_LIVEKIT_WEBHOOK_BYTES:
            raise HTTPException(status_code=413, detail="Webhook payload is too large.")
        body_chunks.append(chunk)
    raw_body = b"".join(body_chunks)
    try:
        body = raw_body.decode("utf-8", errors="strict")
    except UnicodeDecodeError as exc:
        raise HTTPException(status_code=400, detail="Webhook payload must be UTF-8 JSON.") from exc

    authorization = str(request.headers.get("authorization") or "").strip()
    if authorization.lower().startswith("bearer "):
        authorization = authorization[7:].strip()
    if not authorization:
        raise HTTPException(status_code=401, detail="LiveKit webhook signature is required.")

    try:
        from livekit import api as livekit_api

        config = communications.get_livekit_config()
        verifier = livekit_api.TokenVerifier(
            str(config["api_key"]), str(config["api_secret"])
        )
        receiver = livekit_api.WebhookReceiver(verifier)
        event = receiver.receive(body, authorization)
    except HTTPException:
        raise
    except Exception as exc:
        logger.warning("Rejected an invalid LiveKit webhook: %s", type(exc).__name__)
        raise HTTPException(status_code=401, detail="Invalid LiveKit webhook signature.") from exc

    from backend.team_call_recording import (
        handle_livekit_egress_event,
        reconcile_recording_for_room,
    )

    egress_result = await handle_livekit_egress_event(event)
    if egress_result is not None:
        return {"success": True, **egress_result}

    try:
        result = await anyio.to_thread.run_sync(
            lambda: _process_livekit_webhook_sync(event)
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Could not process a verified LiveKit webhook.")
        # LiveKit retries non-successful webhook deliveries.
        raise HTTPException(status_code=503, detail="Webhook processing is temporarily unavailable.") from exc
    provider_event_type = str(getattr(event, "event", "") or "").strip()
    provider_room = getattr(event, "room", None)
    if provider_event_type in {
        "participant_joined",
        "participant_left",
        "participant_connection_aborted",
    }:
        await reconcile_recording_for_room(
            str(getattr(provider_room, "name", "") or "").strip()
        )
    return {"success": True, **result}


def expire_stale_calls_sync() -> int:
    now = datetime.now(timezone.utc)
    maximum_call_duration_seconds = _max_call_duration_seconds()
    reconnect_grace_seconds = _reconnect_grace_seconds()
    active_call_cutoff = now - timedelta(seconds=maximum_call_duration_seconds)
    empty_room_cutoff = now - timedelta(seconds=reconnect_grace_seconds)
    expired_count = 0
    expired_call_ids: list[int] = []
    with get_db() as conn, conn.cursor() as cur:
        cur.execute("""
            SELECT id, livekit_room_name, lifecycle_version FROM call_sessions c
            WHERE (status = 'ringing' AND ringing_expires_at <= NOW())
               OR (status = 'active' AND provider_finished_at <= %s
                   AND EXISTS (SELECT 1 FROM call_participants p WHERE p.call_session_id=c.id AND p.status='joined'))
               OR (status = 'active' AND call_link_id IS NULL
                   AND NOT EXISTS (SELECT 1 FROM call_participants p WHERE p.call_session_id=c.id AND p.status='joined')
                   AND EXISTS (SELECT 1 FROM call_participants p WHERE p.call_session_id=c.id AND p.left_at IS NOT NULL)
                   AND (SELECT MAX(left_at) FROM call_participants p WHERE p.call_session_id=c.id) <= %s)
            ORDER BY COALESCE(ringing_expires_at, created_at), id LIMIT 50
        """, (empty_room_cutoff, empty_room_cutoff))
        roster_candidates = cur.fetchall()
    rosters = _read_room_rosters(roster_candidates)
    sampled_ids = [call_id for call_id, snapshot in rosters.items() if snapshot is not None]
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                f"""
                SELECT id, status, scheduled_end_at, billing.expired
                FROM call_sessions
                CROSS JOIN LATERAL (
                    SELECT NOT EXISTS (
                        SELECT 1 FROM organization_subscriptions os
                        WHERE os.organization_id=call_sessions.organization_id
                          AND ({paid_subscription_sql("os")})
                    ) AS expired
                ) billing
                WHERE (
                        status = 'ringing'
                        AND (id = ANY(%s) OR created_at <= %s)
                    )
                   OR (
                        status = 'active'
                        AND scheduled_end_at IS NOT NULL
                        AND scheduled_end_at <= NOW()
                    )
                   OR (
                        status = 'active'
                        AND COALESCE(started_at, created_at) <=
                            NOW() - (%s * INTERVAL '1 second')
                    )
                   OR (
                        status = 'active' AND call_link_id IS NULL AND id = ANY(%s)
                        AND NOT EXISTS (
                            SELECT 1
                            FROM call_participants joined_participant
                            WHERE joined_participant.call_session_id = call_sessions.id
                              AND joined_participant.status = 'joined'
                        )
                        AND EXISTS (
                            SELECT 1
                            FROM call_participants left_participant
                            WHERE left_participant.call_session_id = call_sessions.id
                              AND left_participant.left_at IS NOT NULL
                        )
                        AND COALESCE((
                            SELECT MAX(last_left.left_at)
                            FROM call_participants last_left
                            WHERE last_left.call_session_id = call_sessions.id
                        ), started_at, created_at) <=
                            NOW() - (%s * INTERVAL '1 second')
                    )
                   OR (status='active' AND provider_finished_at<=%s AND id=ANY(%s))
                   OR (status IN ('ringing', 'active') AND billing.expired)
                ORDER BY
                    CASE
                        WHEN status = 'ringing' THEN ringing_expires_at
                        ELSE COALESCE(started_at, created_at)
                    END ASC,
                    id ASC
                FOR UPDATE OF call_sessions SKIP LOCKED
                LIMIT 50
                """,
                (sampled_ids, active_call_cutoff, maximum_call_duration_seconds, sampled_ids, reconnect_grace_seconds,
                 empty_room_cutoff, sampled_ids),
            )
            candidates = [
                (int(row[0]), str(row[1]), row[2], bool(row[3])) for row in cur.fetchall()
            ]

        for call_id, selected_status, selected_scheduled_end_at, selected_billing_expired in candidates:
            call = _select_call(conn, call_id, for_update=True)
            is_billing_expired = selected_billing_expired and not organization_has_paid_access(
                conn, int(call["organization_id"]),
            )
            may_expire = _apply_room_roster(conn, call, rosters.get(call_id))
            call = _refresh_call(conn, call_id)
            is_expired_ringing = bool(
                selected_status == "ringing"
                and call["status"] == "ringing"
                and call["ringing_expires_at"] <= now
                and (may_expire or call["created_at"] <= active_call_cutoff)
            )
            active_started_at = call.get("started_at") or call.get("created_at")
            is_expired_active = bool(
                selected_status == "active"
                and call["status"] == "active"
                and active_started_at
                and active_started_at <= active_call_cutoff
            )
            is_scheduled_end = bool(
                selected_status == "active"
                and call["status"] == "active"
                and selected_scheduled_end_at
                and selected_scheduled_end_at <= now
            )
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT
                        COUNT(*) FILTER (WHERE status = 'joined'),
                        MAX(left_at)
                    FROM call_participants
                    WHERE call_session_id = %s
                    """,
                    (call_id,),
                )
                joined_count, last_left_at = cur.fetchone()
            is_empty_active = bool(
                selected_status == "active"
                and call["status"] == "active"
                and may_expire and not call.get('call_link_id')
                and int(joined_count or 0) == 0
                and last_left_at
                and last_left_at <= empty_room_cutoff
            )
            if (
                not is_billing_expired
                and not is_expired_ringing
                and not is_scheduled_end
                and not is_expired_active
                and not is_empty_active
            ):
                continue
            missed = is_expired_ringing and not is_billing_expired
            call = _terminalize_call(
                conn,
                call=call,
                status="missed" if missed else "ended",
                reason=(
                    "system"
                    if is_billing_expired
                    else "no_answer"
                    if missed
                    else "scheduled_end"
                    if is_scheduled_end
                    else "empty_room"
                    if is_empty_active
                    else "system"
                ),
                ended_by_user_id=None,
                event_at=now,
            )
            _mark_remaining_participants_terminal(conn, call_id, now)
            participants = _fetch_participants(conn, call_id)
            for participant in participants:
                _presence_after_call_change(
                    conn,
                    int(call["organization_id"]),
                    str(participant["user_id"]),
                )
            member_ids = _call_recipient_ids(conn, call)
            _enqueue_realtime_event(
                conn,
                call=call,
                event_type="call.missed" if missed else "call.ended",
                recipient_user_ids=member_ids,
                event={
                    "participants": [_participant_to_public(p) for p in participants],
                    "reason": call["end_reason"],
                },
            )
            _enqueue_media_job(
                conn,
                call=call,
                delivery_scope="call_room_terminate",
                participant_user_ids=[p["user_id"] for p in participants],
            )
            expired_call_ids.append(call_id)
            expired_count += 1
    _publish_pending_call_outbox_for_call_ids_best_effort(expired_call_ids)
    return expired_count


_CALL_REAPER_TASK: asyncio.Task[None] | None = None
_CALL_REAPER_STOP = asyncio.Event()


def _seconds_until_call_billing_cutoff(interval: int) -> float:
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                f"""SELECT EXTRACT(EPOCH FROM (
                        MIN(({paid_subscription_cutoff_sql("os")})) - clock_timestamp()
                    ))
                    FROM organization_subscriptions os
                    WHERE ({paid_subscription_sql("os")})
                      AND EXISTS (SELECT 1 FROM call_sessions cs WHERE cs.organization_id=os.organization_id
                                  AND cs.status IN ('ringing','active'))"""
            )
            seconds = cur.fetchone()[0]
    return min(float(interval), max(0.05, float(seconds))) if seconds is not None else float(interval)


async def _call_reaper() -> None:
    interval = _bounded_int_env(
        communications.TEAM_CALL_REAPER_INTERVAL_SECONDS_ENV,
        communications.DEFAULT_TEAM_CALL_REAPER_INTERVAL_SECONDS,
        5,
        60,
    )
    while not _CALL_REAPER_STOP.is_set():
        wait_seconds = interval
        try:
            await anyio.to_thread.run_sync(expire_stale_calls_sync)
            wait_seconds = await anyio.to_thread.run_sync(_seconds_until_call_billing_cutoff, interval)
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Call expiry reconciliation failed.")
        try:
            await asyncio.wait_for(_CALL_REAPER_STOP.wait(), timeout=wait_seconds)
        except asyncio.TimeoutError:
            pass


async def start_call_lifecycle_services() -> None:
    global _CALL_REAPER_TASK
    if _CALL_REAPER_TASK is not None:
        return
    _CALL_REAPER_STOP.clear()
    _CALL_REAPER_TASK = asyncio.create_task(
        _call_reaper(), name="team-call-lifecycle-reaper"
    )


async def stop_call_lifecycle_services() -> None:
    global _CALL_REAPER_TASK
    _CALL_REAPER_STOP.set()
    task = _CALL_REAPER_TASK
    _CALL_REAPER_TASK = None
    if task is not None:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass

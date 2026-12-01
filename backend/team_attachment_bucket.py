"""Team authorization and manifest policy over the existing Railway transport.

Staged bytes are untrusted. They are never delivered as team attachments;
claim/hydrate feeds the ordinary team validation, scanning and encryption route.
"""
from __future__ import annotations

import logging
import os
import re
from uuid import UUID
from urllib.parse import urlsplit

from fastapi import HTTPException
from backend.database import get_db
from backend import railway_direct_upload as railway
from backend.team_attachment_security import (
    TeamAttachmentSecurityError,
    get_team_secure_attachment_max_bytes,
    get_team_secure_attachment_org_quota_bytes,
    normalize_team_attachment_filename,
)

THRESHOLD = railway.THRESHOLD
logger = logging.getLogger(__name__)


def _error(status, code, message):
    return HTTPException(status, detail={'error': code, 'message': message})


def _scope(organization_id, conversation_id):
    return f'team-attachment:{int(organization_id)}:{int(conversation_id)}'


def _owner(user_id):
    return 'user:' + str(user_id)


def validate_manifest(raw):
    if not isinstance(raw, list) or not 1 <= len(raw) <= 50:
        raise _error(422, 'invalid_attachment_manifest', 'Choose between one and fifty attachments.')
    result = []
    for entry in raw:
        if not isinstance(entry, dict) or entry.get('field') != 'files':
            raise _error(422, 'invalid_attachment_manifest', 'Invalid attachment manifest.')
        size, name, mime = (entry.get(key) for key in ('size', 'filename', 'content_type'))
        if (type(size) is not int or not 0 < size <= get_team_secure_attachment_max_bytes()
                or not isinstance(name, str) or not 1 <= len(name) <= 255
                or not isinstance(mime, str) or len(mime) > 200
                or not re.fullmatch(r'[A-Za-z0-9!#$&^_.+/-]*', mime)):
            raise _error(422, 'invalid_attachment_manifest', 'Invalid attachment metadata.')
        try:
            name = normalize_team_attachment_filename(name)
        except TeamAttachmentSecurityError as exc:
            raise _error(exc.status_code, exc.code, str(exc)) from exc
        result.append({'field': 'files', 'filename': name, 'size': size,
                       'content_type': mime or 'application/octet-stream'})
    return result


def issue_team_ticket(conn, *, organization_id, conversation_id, user_id, manifest):
    if not railway.enabled():
        raise _error(503, 'attachment_bucket_unavailable', 'Secure large attachment storage is unavailable.')
    manifest = validate_manifest(manifest)
    total = sum(item['size'] for item in manifest)
    owner = _owner(user_id)
    feature = _scope(organization_id, conversation_id)
    with conn.cursor() as cur:
        # Same per-organization lock as the attachment persistence route.
        cur.execute('SELECT pg_advisory_xact_lock(%s::bigint)', (organization_id,))
        # Serialize cross-organization owner admission as well. The shared signer
        # reacquires the same transaction lock before its hourly quota check.
        cur.execute('SELECT pg_advisory_xact_lock(723019462)')
        cur.execute("SELECT COALESCE(SUM(file_size_bytes),0) FROM conversation_message_attachments WHERE organization_id=%s AND security_status='secured'", (organization_id,))
        used = int(railway.row_values(cur.fetchone())[0])
        cur.execute('''SELECT COUNT(*), COALESCE(SUM(total_bytes),0)
            FROM redocx_staged_uploads WHERE feature LIKE %s
            AND NOT claimed AND NOT cleaned AND expires_at>now()''',
            (f'team-attachment:{int(organization_id)}:%',))
        count, reserved = railway.row_values(cur.fetchone())
        if count >= 10 or used + int(reserved) + total > get_team_secure_attachment_org_quota_bytes():
            raise _error(429, 'attachment_staging_capacity_exceeded', 'Secure attachment staging capacity is exhausted. Retry shortly.')
        cur.execute('''SELECT COUNT(*) FROM redocx_staged_uploads
            WHERE owner_id=%s AND feature LIKE 'team-attachment:%%'
            AND NOT claimed AND NOT cleaned AND expires_at>now()''', (owner,))
        if railway.row_values(cur.fetchone())[0] >= 3:
            raise _error(429, 'attachment_staging_capacity_exceeded', 'Too many pending attachment uploads.')
    # The existing signer uses the existing bucket endpoint, region, addressing
    # style, checksum settings, hourly admission and durable cleanup registry.
    return railway.issue_validated_ticket(conn, feature, owner, manifest, authenticated=True)


def claim_team_ticket(*, ticket_id, organization_id, conversation_id, user_id):
    try:
        if str(UUID(ticket_id)) != ticket_id:
            raise ValueError()
    except (ValueError, TypeError, AttributeError):
        raise _error(400, 'invalid_staged_upload', 'Invalid attachment upload ticket.') from None
    if not railway.enabled():
        raise _error(503, 'attachment_bucket_unavailable', 'Secure large attachment storage is unavailable.')
    # Exact scope and owner are checked by the atomic single-use claim.
    manifest = railway.claim(ticket_id, _owner(user_id), _scope(organization_id, conversation_id))
    # Validate again in case limits have changed since signing. Hydration checks
    # real byte lengths, bounds the disk usage and reads in 1 MiB chunks.
    manifest = validate_manifest(manifest)
    try:
        return [upload for _, upload in railway.hydrate(ticket_id, manifest)]
    except HTTPException:
        raise
    except Exception:
        logger.warning('Team staged attachment retrieval failed', exc_info=False)
        raise _error(503, 'attachment_bucket_unavailable', 'Could not retrieve staged attachments. Upload again.') from None


def cleanup_team_tickets(limit=100):
    """Drain only legacy 033 tickets; all new tickets use railway.sweep().

    Never guess the bucket for old tickets. If the old adapter was configured,
    retain its original explicit settings until those objects expire.
    """
    if not os.getenv('TEAM_ATTACHMENT_BUCKET_NAME'):
        return 0
    endpoint = os.getenv('TEAM_ATTACHMENT_BUCKET_ENDPOINT_URL', '').strip()
    bucket = os.getenv('TEAM_ATTACHMENT_BUCKET_NAME', '').strip()
    key = os.getenv('TEAM_ATTACHMENT_BUCKET_ACCESS_KEY_ID', '').strip()
    secret = os.getenv('TEAM_ATTACHMENT_BUCKET_SECRET_ACCESS_KEY', '').strip()
    url = urlsplit(endpoint)
    if not (bucket and key and secret and url.scheme == 'https' and url.hostname
            and not url.username and not url.password and not url.query and not url.fragment):
        logger.warning('Legacy team upload cleanup configuration incomplete')
        return 0
    with get_db() as conn, conn.cursor() as cur:
        cur.execute('SELECT id,manifest FROM team_attachment_upload_tickets WHERE cleanup_at<=clock_timestamp() ORDER BY cleanup_at LIMIT %s', (limit,))
        rows = cur.fetchall()
    if not rows:
        return 0
    import boto3
    from botocore.config import Config
    client = boto3.client('s3', endpoint_url=endpoint, aws_access_key_id=key,
        aws_secret_access_key=secret, region_name=os.getenv('TEAM_ATTACHMENT_BUCKET_REGION', 'auto'),
        config=Config(signature_version='s3v4', s3={'addressing_style': 'path'},
                      connect_timeout=10, read_timeout=60, retries={'max_attempts': 2},
                      request_checksum_calculation='when_required', response_checksum_validation='when_required'))
    count = 0
    for ticket, manifest in rows:
        # Per-key deletes match the shared Railway cleanup implementation.
        for index in range(len(manifest)):
            client.delete_object(Bucket=bucket, Key=f'redocx-team-staging/v1/{ticket}/{index}')
        with get_db() as conn, conn.cursor() as cur:
            cur.execute('DELETE FROM team_attachment_upload_tickets WHERE id=%s', (ticket,))
        count += 1
    return count

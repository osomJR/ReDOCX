"""E-Signature-only transactional notification outbox; uses existing ZeptoMail adapter.
No raw bearer link or token is stored. Delivery material is derived from a random
id and the existing token pepper, with a dedicated domain. At-least-once delivery.
"""
from __future__ import annotations
import json
import logging
import os
from uuid import uuid4
from backend.database import get_db
from backend.email_client import build_esignature_email_client, ConsoleEmailClient, send_signing_invitation, send_completion_email
from backend.src.processing.esignature.tokens import (
    derive_delivery_token, hash_token, is_expired, build_signing_url, build_completion_url,
)

log = logging.getLogger(__name__)


def enqueue_notification(conn, *, token, payload):
    with conn.cursor() as cur:
        cur.execute("""INSERT INTO esignature_notification_outbox
            (token_id, envelope_id, recipient_email, purpose, payload)
            VALUES (%s,%s,%s,%s,%s::jsonb) ON CONFLICT (token_id) DO NOTHING""",
            (token.token_id, token.envelope_id, token.signer_email, token.purpose, json.dumps(payload)))


def dispatch_one() -> bool:
    # Claim committed work, release the database connection before contacting ZeptoMail.
    lease = str(uuid4())
    with get_db() as conn, conn.cursor() as cur:
        cur.execute("""WITH candidate AS (
          SELECT token_id FROM esignature_notification_outbox
          WHERE (status IN ('queued','retry') AND next_attempt_at <= NOW())
             OR (status='sending' AND lease_until < NOW())
          ORDER BY next_attempt_at, token_id LIMIT 1 FOR UPDATE SKIP LOCKED
        ) UPDATE esignature_notification_outbox n SET status='sending',
          attempts=n.attempts+1, lease_id=%s, lease_until=NOW()+INTERVAL '10 minutes'
          FROM candidate c WHERE n.token_id=c.token_id
          RETURNING n.token_id,n.envelope_id,n.recipient_email,n.purpose,n.payload,n.attempts""", (lease,))
        job = cur.fetchone()
    if job is None:
        return False
    token_id, envelope_id, email, purpose, payload, attempts = job
    status, provider_id, error = 'retry', None, None
    try:
        with get_db() as conn, conn.cursor() as cur:
            cur.execute("""SELECT t.token_hash,t.expires_at_iso,t.used_at_iso,t.revoked_at_iso,
                       t.purpose,e.status FROM esignature_tokens t
                       JOIN esignature_envelopes e ON e.envelope_id=t.envelope_id
                       WHERE t.token_id=%s AND t.envelope_id=%s AND t.signer_email=%s""",
                        (token_id,envelope_id,email))
            token = cur.fetchone()
        if (not token or token[2] or token[3] or is_expired(token[1]) or token[4] != purpose
            or (purpose == 'complete' and token[5] != 'completed')
            or (purpose == 'sign' and token[5] not in ('sent','viewed','partially_signed'))):
            status = 'cancelled'
        else:
            secret = os.environ.get('ESIGN_TOKEN_PEPPER','').strip()
            raw = derive_delivery_token(token_id, secret=secret, purpose=purpose)
            if hash_token(raw, secret=secret) != token[0]:
                raise RuntimeError('Token configuration has changed')
            base = (os.getenv('ESIGN_SIGNING_BASE_URL') or os.getenv('APP_BASE_URL') or os.getenv('FRONTEND_URL') or os.getenv('NEXT_PUBLIC_APP_URL') or '').rstrip('/')
            if not base.startswith('https://'):
                # Local development only, never send real invitations over HTTP.
                if not base.startswith(('http://localhost:', 'http://127.0.0.1:')):
                    raise RuntimeError('Secure public signing URL required')
            client = build_esignature_email_client(strict=True)
            if isinstance(client, ConsoleEmailClient):
                raise RuntimeError('Actual email provider required')
            if isinstance(payload, str):
                payload = json.loads(payload)
            if purpose == 'sign':
                result = send_signing_invitation(email_client=client, signer_email=email,
                    signer_name=payload['recipient_name'], document_name=payload['document_name'],
                    signing_url=build_signing_url(raw, base_url=base), sender_name=payload.get('sender_name'),
                    expires_at_iso=token[1], subject=payload.get('subject'), message=payload.get('message'))
            else:
                result = send_completion_email(email_client=client, recipient_email=email,
                    recipient_name=payload['recipient_name'], document_name=payload['document_name'],
                    completion_url=build_completion_url(raw, base_url=base))
            if email.lower() not in {str(a).lower() for a in result.accepted_recipients}:
                raise RuntimeError('Provider did not accept recipient')
            status, provider_id = 'accepted', result.message_id
    except Exception as exc:
        error = type(exc).__name__
        status = 'failed' if attempts >= 8 else 'retry'
        log.warning('E-signature notification attempt failed: %s (%s)', token_id, error)
    with get_db() as conn, conn.cursor() as cur:
        cur.execute("""UPDATE esignature_notification_outbox SET status=%s, provider_message_id=%s,
          last_error=%s, next_attempt_at=NOW()+(%s * INTERVAL '1 second'),
          lease_id=NULL, lease_until=NULL, updated_at=NOW()
          WHERE token_id=%s AND lease_id=%s""", (status, provider_id, error, min(3600, 30*2**min(attempts,7)),token_id,lease))
    return True

"""Private Railway S3 staging for team attachments; PostgreSQL remains the vault.

Never use a staged object as a downloadable attachment. Every object is copied
into a private temporary file and goes through the existing secure ingestion.
"""
from __future__ import annotations

import os
import tempfile
from uuid import UUID, uuid4
from urllib.parse import urlsplit
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from starlette.datastructures import UploadFile, Headers
from psycopg.types.json import Jsonb
from backend.database import get_db
from backend.team_attachment_security import (
    get_team_secure_attachment_max_bytes, get_team_secure_attachment_org_quota_bytes,
    normalize_team_attachment_filename,
)

THRESHOLD = 4 * 1024 * 1024
PREFIX = 'redocx-team-staging/v1'
TTL = 600


def _error(status, code, message):
    return HTTPException(status, detail={'error': code, 'message': message})


def _client():
    import boto3
    from botocore.config import Config
    endpoint = os.getenv('TEAM_ATTACHMENT_BUCKET_ENDPOINT_URL', '').strip()
    bucket = os.getenv('TEAM_ATTACHMENT_BUCKET_NAME', '').strip()
    key = os.getenv('TEAM_ATTACHMENT_BUCKET_ACCESS_KEY_ID', '').strip()
    secret = os.getenv('TEAM_ATTACHMENT_BUCKET_SECRET_ACCESS_KEY', '').strip()
    url = urlsplit(endpoint)
    if not (bucket and key and secret and url.scheme == 'https' and url.hostname and not url.username and not url.password and not url.query and not url.fragment):
        raise _error(503, 'attachment_bucket_unavailable', 'Secure large attachment storage is unavailable.')
    return boto3.client('s3', endpoint_url=endpoint, aws_access_key_id=key,
                        aws_secret_access_key=secret, region_name=os.getenv('TEAM_ATTACHMENT_BUCKET_REGION', 'auto'),
                        config=Config(signature_version='s3v4', s3={'addressing_style':'path'}, connect_timeout=10, read_timeout=60, retries={'max_attempts': 2})), bucket


def _object_key(ticket, index):
    return f'{PREFIX}/{ticket}/{index}'


def validate_manifest(raw):
    if not isinstance(raw, list) or not 1 <= len(raw) <= 50:
        raise _error(422, 'invalid_attachment_manifest', 'Choose between one and fifty attachments.')
    result = []
    for entry in raw:
        if not isinstance(entry, dict) or entry.get('field') != 'files':
            raise _error(422, 'invalid_attachment_manifest', 'Invalid attachment manifest.')
        size = entry.get('size')
        name = entry.get('filename')
        content_type = entry.get('content_type')
        if type(size) is not int or not 0 < size <= get_team_secure_attachment_max_bytes() or not isinstance(name,str) or len(name)>255 or not isinstance(content_type,str) or not content_type or len(content_type)>255 or any(ord(c)<32 or ord(c)>126 for c in content_type):
            raise _error(422, 'invalid_attachment_manifest', 'Invalid attachment metadata.')
        result.append({'filename': normalize_team_attachment_filename(name), 'size':size, 'content_type':content_type})
    return result


def issue_team_ticket(conn, *, organization_id, conversation_id, user_id, manifest):
    manifest = validate_manifest(manifest)
    total = sum(x['size'] for x in manifest)
    client,bucket = _client()
    ticket = uuid4()
    expires = datetime.now(timezone.utc)+timedelta(seconds=TTL)
    with conn.cursor() as cur:
        # Same quota lock as the final persistence transaction.
        cur.execute('SELECT pg_advisory_xact_lock(%s::bigint)',(organization_id,))
        cur.execute("SELECT COALESCE(SUM(file_size_bytes),0) FROM conversation_message_attachments WHERE organization_id=%s AND security_status='secured'",(organization_id,))
        used = int(cur.fetchone()[0])
        cur.execute('SELECT COUNT(*),COALESCE(SUM(total_bytes),0) FROM team_attachment_upload_tickets WHERE organization_id=%s AND expires_at>clock_timestamp() AND cleaned_at IS NULL',(organization_id,))
        count,reserved = cur.fetchone()
        if count >= 10 or used+int(reserved)+total>get_team_secure_attachment_org_quota_bytes():
            raise _error(429,'attachment_staging_capacity_exceeded','Secure attachment staging capacity is exhausted. Retry shortly.')
        cur.execute('SELECT COUNT(*) FROM team_attachment_upload_tickets WHERE user_id=%s AND expires_at>clock_timestamp() AND cleaned_at IS NULL',(user_id,))
        if cur.fetchone()[0]>=3:
            raise _error(429,'attachment_staging_capacity_exceeded','Too many pending attachment uploads.')
        cur.execute('INSERT INTO team_attachment_upload_tickets(id,organization_id,conversation_id,user_id,manifest,total_bytes,expires_at,cleanup_at) VALUES(%s,%s,%s,%s,%s,%s,%s,%s)',(ticket,organization_id,conversation_id,user_id,Jsonb(manifest),total,expires,expires+timedelta(hours=1)))
    # Signing only, no network calls. The ticket is committed before response.
    uploads=[]
    for index,item in enumerate(manifest):
        uploads.append(client.generate_presigned_post(Bucket=bucket,Key=_object_key(ticket,index),
            Fields={'Content-Type':item['content_type']},Conditions=[{'Content-Type':item['content_type']},['content-length-range',item['size'],item['size']]],ExpiresIn=TTL))
    return {'upload_id':str(ticket),'uploads':uploads,'expires_at':expires.isoformat()}


def claim_team_ticket(*, ticket_id, organization_id, conversation_id, user_id):
    try:
        ticket=UUID(ticket_id)
    except (ValueError,TypeError,AttributeError):
        raise _error(400,'invalid_staged_upload','Invalid attachment upload ticket.')
    client,bucket=_client()
    with get_db() as conn, conn.cursor() as cur:
        cur.execute('''UPDATE team_attachment_upload_tickets SET claimed_at=clock_timestamp()
            WHERE id=%s AND organization_id=%s AND conversation_id=%s AND user_id=%s
              AND expires_at>clock_timestamp() AND claimed_at IS NULL AND cleaned_at IS NULL
            RETURNING manifest''',(ticket,organization_id,conversation_id,user_id))
        row=cur.fetchone()
        if row is None:
            raise _error(409,'invalid_staged_upload','Attachment upload ticket expired or was already used. Retry with a new ticket.')
        manifest=row[0]
    uploads=[]
    try:
        for index,item in enumerate(manifest):
            handle=tempfile.TemporaryFile(mode='w+b')
            try:
                response=client.get_object(Bucket=bucket,Key=_object_key(ticket,index))
                stream=response['Body']
                try:
                    if int(response['ContentLength'])!=item['size']:
                        raise _error(422,'invalid_staged_upload','Staged attachment size does not match its manifest.')
                    remaining=item['size']
                    while remaining:
                        chunk=stream.read(min(1024*1024,remaining))
                        if not chunk:
                            raise _error(422,'invalid_staged_upload','Staged attachment is incomplete.')
                        handle.write(chunk);remaining-=len(chunk)
                    if stream.read(1):
                        raise _error(422,'invalid_staged_upload','Staged attachment exceeds its manifest.')
                finally:
                    stream.close()
                handle.seek(0)
                uploads.append(UploadFile(handle, size=item['size'], filename=item['filename'], headers=Headers({'content-type':item['content_type']})))
            except BaseException:
                handle.close();raise
        return uploads
    except BaseException:
        for upload in uploads: upload.file.close()
        raise


def cleanup_team_tickets(limit=100):
    """Only remove objects after signed POST expiry plus a safety interval.
    Bucket lifecycle expiry (one day) is also mandatory for orphan recovery.
    """
    if not os.getenv('TEAM_ATTACHMENT_BUCKET_NAME'):return 0
    client,bucket=_client()
    with get_db() as conn, conn.cursor() as cur:
        cur.execute('SELECT id,manifest FROM team_attachment_upload_tickets WHERE cleanup_at<=clock_timestamp() ORDER BY cleanup_at LIMIT %s',(limit,))
        rows=cur.fetchall()
    count=0
    for ticket,manifest in rows:
        result=client.delete_objects(Bucket=bucket,Delete={'Objects':[{'Key':_object_key(ticket,i)} for i in range(len(manifest))],'Quiet':True})
        if result.get('Errors'):continue
        with get_db() as conn, conn.cursor() as cur:
            cur.execute('DELETE FROM team_attachment_upload_tickets WHERE id=%s',(ticket,))
        count+=1
    return count

"""GlobalSign DSS v2 transport and pyHanko adapters (server-side only).

Only digests and operator-controlled identity fields leave ReDOCX. The returned
certificate chain is untrusted input, never a source of trust anchors. No
automatic replay of billable calls after ambiguous network failures.
"""
from __future__ import annotations

import asyncio
import base64
from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import ssl
from tempfile import TemporaryDirectory
import time
from urllib.parse import urlsplit

import requests
from asn1crypto import cms, ocsp, pem, tsp, x509
from cryptography import x509 as crypto_x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa, utils


class GlobalSignConfigError(RuntimeError):
    pass


class GlobalSignError(RuntimeError):
    """Safe error: do not attach request URLs, provider bodies or credentials."""
    def __init__(self, operation: str, category: str):
        self.operation = operation
        self.category = category
        super().__init__(f"GlobalSign DSS {operation}: {category}.")


def _required(name: str) -> str:
    value = os.getenv(name, '').strip()
    if not value:
        raise GlobalSignConfigError(f'{name} is required.')
    return value


def _material(name: str) -> bytes:
    raw = _required(name)
    try:
        if len(raw) > 2_000_000:
            raise ValueError()
        value = base64.b64decode(''.join(raw.split()), validate=True)
        if not value or len(value) > 1_000_000:
            raise ValueError()
        return value
    except (ValueError, TypeError):
        raise GlobalSignConfigError(f'{name} must contain bounded valid Base64 PEM material.') from None


@dataclass(frozen=True)
class GlobalSignConfig:
    api_url: str
    api_key: str = field(repr=False)
    api_secret: str = field(repr=False)
    mtls_cert: bytes = field(repr=False)
    mtls_key: bytes = field(repr=False)
    identity_json: str = field(repr=False)
    expected_organization: str
    timeout_seconds: int = 15

    @classmethod
    def from_env(cls):
        url = _required('ESIGN_GLOBALSIGN_API_URL').rstrip('/')
        try:
            parsed = urlsplit(url)
            if (parsed.scheme != 'https' or not parsed.hostname or
                not parsed.hostname.endswith('.globalsign.com') or
                parsed.username or parsed.password or parsed.query or parsed.fragment or
                parsed.path != '/v2' or parsed.port not in (None, 443, 8443)):
                raise ValueError()
        except ValueError:
            raise GlobalSignConfigError('ESIGN_GLOBALSIGN_API_URL must be a GlobalSign HTTPS v2 endpoint.') from None
        key, secret = _required('ESIGN_GLOBALSIGN_API_KEY'), _required('ESIGN_GLOBALSIGN_API_SECRET')
        if not re.fullmatch(r'[0-9a-fA-F]{16}', key) or not re.fullmatch(r'[0-9a-fA-F]{40}', secret):
            raise GlobalSignConfigError('GlobalSign API credentials have an invalid format.')
        try:
            timeout = int(os.getenv('ESIGN_GLOBALSIGN_TIMEOUT_SECONDS', '15'))
            if not 1 <= timeout <= 30:
                raise ValueError()
            raw_identity = os.getenv('ESIGN_GLOBALSIGN_IDENTITY_JSON', '{}')
            if len(raw_identity) > 8192:
                raise ValueError()
            identity = json.loads(raw_identity)
            # Only allow operator-controlled subject DN; no caller-provided identity.
            if not isinstance(identity, dict) or set(identity) - {'subject_dn'}:
                raise ValueError()
            if 'subject_dn' in identity and not isinstance(identity['subject_dn'], dict):
                raise ValueError()
        except (TypeError, ValueError):
            raise GlobalSignConfigError('Invalid GlobalSign timeout or identity JSON configuration.') from None
        cert = _material('ESIGN_GLOBALSIGN_MTLS_CERT_BASE64')
        private_key = _material('ESIGN_GLOBALSIGN_MTLS_KEY_BASE64')
        try:
            certificate = crypto_x509.load_pem_x509_certificate(cert)
            now = datetime.now(timezone.utc)
            if not certificate.not_valid_before_utc <= now <= certificate.not_valid_after_utc:
                raise ValueError()
            public = certificate.public_key()
            client_key = serialization.load_pem_private_key(private_key, password=None)
            fmt = (serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)
            if public.public_bytes(*fmt) != client_key.public_key().public_bytes(*fmt):
                raise ValueError()
        except Exception:
            raise GlobalSignConfigError('GlobalSign mTLS requires a matching PEM certificate and unencrypted PEM API authentication key.') from None
        return cls(url, key, secret, cert, private_key, json.dumps(identity, separators=(',', ':')),
                   _required('ESIGN_GLOBALSIGN_EXPECTED_ORGANIZATION'), timeout)


def _private_write(path: Path, data: bytes):
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'wb') as f:
        f.write(data)


@contextmanager
def open_client(config: GlobalSignConfig):
    with TemporaryDirectory(prefix='redocx-dss-') as directory:
        cert, key = Path(directory)/'client.pem', Path(directory)/'client-key.pem'
        _private_write(cert, config.mtls_cert)
        _private_write(key, config.mtls_key)
        # Check OpenSSL can load the pair before any provider calls.
        try:
            ssl.create_default_context().load_cert_chain(str(cert), str(key))
        except (OSError, ssl.SSLError):
            raise GlobalSignConfigError('GlobalSign mTLS certificate/key cannot be loaded.') from None
        with requests.Session() as session:
            session.trust_env = False  # no ambient proxy or .netrc credentials
            session.cert = (str(cert), str(key))
            session.verify = True
            yield GlobalSignClient(config, session)


def _decode_b64(value):
    if not isinstance(value, str) or len(value) > 2_000_000:
        raise ValueError('invalid encoded value')
    result = base64.b64decode(value, validate=True)
    if not result or len(result) > 1_000_000:
        raise ValueError('invalid encoded value')
    return result


def _cert(value):
    if not isinstance(value, str) or len(value) > 100_000:
        raise ValueError('invalid certificate')
    label, _, der = pem.unarmor(value.encode('ascii'))
    if label != 'CERTIFICATE':
        raise ValueError('invalid certificate type')
    return x509.Certificate.load(der, strict=True)


@dataclass(frozen=True)
class SigningIdentity:
    identity_id: str
    certificate: x509.Certificate
    chain: tuple
    ocsps: tuple


class GlobalSignClient:
    def __init__(self, config: GlobalSignConfig, session):
        self.config, self.session = config, session
        self._token = None
        self._token_until = 0.0

    def _request(self, method, path, *, operation, body=None, auth=True):
        headers = {'Accept': 'application/json;charset=utf-8', 'Cache-Control': 'no-store'}
        if auth:
            headers['Authorization'] = 'Bearer ' + self._access_token()
        data = None
        if body is not None:
            headers['Content-Type'] = 'application/json;charset=utf-8'
            data = json.dumps(body, separators=(',', ':')).encode('utf-8')
        try:
            deadline = time.monotonic() + self.config.timeout_seconds
            with self.session.request(method, self.config.api_url + path, data=data,
                                      headers=headers, allow_redirects=False, stream=True,
                                      timeout=(min(5, self.config.timeout_seconds), self.config.timeout_seconds)) as response:
                status = response.status_code
                if status != 200 and not (operation == 'identity' and status == 201):
                    category = {401:'authentication',403:'authorization',402:'quota',404:'identity_unavailable',429:'rate_limit'}.get(status, 'unavailable' if status >= 500 else 'rejected')
                    if status == 401:
                        self._token = None
                    raise GlobalSignError(operation, category)
                chunks = bytearray()
                for chunk in response.iter_content(chunk_size=16384):
                    if time.monotonic() > deadline:
                        raise GlobalSignError(operation, 'network_or_timeout')
                    chunks.extend(chunk)
                    if len(chunks) > 4_000_000:
                        raise GlobalSignError(operation, 'invalid_response')
                return json.loads(chunks)
        except requests.RequestException:
            # The provider may already have consumed quota. Never auto-replay.
            raise GlobalSignError(operation, 'network_or_timeout') from None
        except (ValueError, UnicodeError):
            raise GlobalSignError(operation, 'invalid_response') from None

    def _access_token(self):
        if self._token and time.monotonic() < self._token_until:
            return self._token
        payload = self._request('POST', '/login', operation='login', auth=False,
                                body={'api_key': self.config.api_key, 'api_secret': self.config.api_secret})
        token = payload.get('access_token') if isinstance(payload, dict) else None
        if not isinstance(token, str) or not re.fullmatch(r'[A-Za-z0-9._~+/=-]{1,8192}', token):
            raise GlobalSignError('login', 'invalid_response')
        # Shorter than documented default 10-minute lifetime; per seal only.
        self._token, self._token_until = token, time.monotonic() + 480
        return token

    def validation_policy(self):
        result = self._request('GET', '/validationpolicy', operation='validation_policy')
        if not isinstance(result, dict):
            raise GlobalSignError('validation_policy','invalid_response')
        return result

    def remaining_signatures(self):
        result = self._request('GET', '/quotas/signatures', operation='quota')
        value = result.get('value') if isinstance(result, dict) else None
        if type(value) is not int or value < 0:
            raise GlobalSignError('quota', 'invalid_response')
        return value

    def create_identity(self) -> SigningIdentity:
        result = self._request('POST', '/identity', operation='identity', body=json.loads(self.config.identity_json))
        chain = self._request('GET', '/trustchain', operation='trustchain')
        try:
            identity_id = result['id']
            if not isinstance(identity_id, str) or not re.fullmatch(r'[a-fA-F0-9]{32}', identity_id):
                raise ValueError()
            cert = _cert(result['signing_cert'])
            native = crypto_x509.load_der_x509_certificate(cert.dump())
            orgs = native.subject.get_attributes_for_oid(crypto_x509.oid.NameOID.ORGANIZATION_NAME)
            if not any(o.value == self.config.expected_organization for o in orgs):
                raise GlobalSignError('identity', 'unexpected_organization')
            public = native.public_key()
            if not isinstance(public, rsa.RSAPublicKey) or public.key_size < 2048:
                raise GlobalSignError('identity', 'unsupported_key')
            if not isinstance(chain['trustchain'], list) or not 1 <= len(chain['trustchain']) <= 20:
                raise ValueError()
            certs = tuple(_cert(c) for c in chain['trustchain'])
            revocation = chain.get('ocsp_revocation_info', [])
            if not isinstance(revocation, list) or len(revocation) > 30:
                raise ValueError()
            if result.get('ocsp_response'):
                revocation = [result['ocsp_response'], *revocation]
            ocsps = tuple(ocsp.OCSPResponse.load(_decode_b64(o), strict=True) for o in revocation)
            return SigningIdentity(identity_id, cert, certs, ocsps)
        except GlobalSignError:
            raise
        except Exception:
            raise GlobalSignError('identity', 'invalid_response') from None

    def sign_digest(self, identity: SigningIdentity, digest: bytes):
        if not isinstance(digest, bytes) or len(digest) != 32 or not re.fullmatch(r'[a-fA-F0-9]{32}', identity.identity_id):
            raise GlobalSignError('sign', 'invalid_digest_or_identity')
        result = self._request('GET', f'/identity/{identity.identity_id}/sign/{digest.hex()}', operation='sign')
        try:
            value = result['signature']
            public = crypto_x509.load_der_x509_certificate(identity.certificate.dump()).public_key()
            if not isinstance(value, str) or not re.fullmatch(r'[0-9a-fA-F]+', value) or len(value) != 2*((public.key_size+7)//8):
                raise ValueError()
            sig = bytes.fromhex(value)
            public.verify(sig, digest, padding.PKCS1v15(), utils.Prehashed(hashes.SHA256()))
            return sig
        except Exception:
            raise GlobalSignError('sign','signature_verification_failed') from None

    def timestamp(self, digest: bytes):
        if not isinstance(digest, bytes) or len(digest) != 32:
            raise GlobalSignError('timestamp', 'invalid_digest')
        result = self._request('GET', '/timestamp/'+digest.hex(), operation='timestamp')
        try:
            token = cms.ContentInfo.load(_decode_b64(result['token']), strict=True)
            if token['content_type'].native != 'signed_data':
                raise ValueError()
            if len(token['content']['signer_infos']) != 1 or not len(token['content']['certificates']):
                raise ValueError()
            content = token['content']['encap_content_info']
            if content['content_type'].native != 'tst_info':
                raise ValueError()
            info = content['content'].parsed
            imprint = info['message_imprint']
            if imprint['hash_algorithm']['algorithm'].native != 'sha256' or imprint['hashed_message'].native != digest:
                raise ValueError()
            # The outer PAdES pipeline performs full TSA CMS/trust validation.
            return token
        except Exception:
            raise GlobalSignError('timestamp','invalid_token_or_imprint') from None


def build_adapters(client: GlobalSignClient, identity: SigningIdentity):
    """Construct pyHanko objects only when selected; local PKCS#12 stays unchanged."""
    from pyhanko.sign import signers
    from pyhanko.sign.timestamps import TimeStamper
    from pyhanko_certvalidator.registry import SimpleCertificateStore
    from asn1crypto import algos

    registry = SimpleCertificateStore()
    registry.register_multiple(identity.chain)
    public = crypto_x509.load_der_x509_certificate(identity.certificate.dump()).public_key()
    signature_size = (public.key_size + 7)//8

    class DSSSigner(signers.Signer):
        async def async_sign_raw(self, data, digest_algorithm, dry_run=False):
            if digest_algorithm.lower() != 'sha256':
                raise GlobalSignError('sign','unsupported_digest')
            if dry_run:
                return bytes(signature_size)
            # data is pyHanko's DER-encoded CMS signed attributes, NOT the PDF.
            return await asyncio.to_thread(client.sign_digest, identity, hashlib.sha256(data).digest())

    class DSSTimeStamper(TimeStamper):
        def __init__(self):
            # DSS accepts a digest only, no caller-provided RFC3161 nonce.
            super().__init__(include_nonce=False)

        async def async_request_tsa_response(self, req):
            imprint = req['message_imprint']
            if imprint['hash_algorithm']['algorithm'].native != 'sha256' or req['nonce'].native is not None:
                raise GlobalSignError('timestamp','unsupported_request')
            token = await asyncio.to_thread(client.timestamp, imprint['hashed_message'].native)
            return tsp.TimeStampResp({'status': {'status':'granted'}, 'time_stamp_token':token})

    return DSSSigner(signing_cert=identity.certificate, cert_registry=registry,
                     signature_mechanism=algos.SignedDigestAlgorithm({'algorithm':'sha256_rsa'}),
                     embed_roots=False), DSSTimeStamper()


def main():
    """Explicit operator-only read check. Does not create identities or signatures."""
    import argparse
    parser = argparse.ArgumentParser(description="Check GlobalSign DSS credentials and remaining signature quota (read only).")
    parser.add_argument('--check', action='store_true', required=True)
    parser.add_argument('--warn-below', type=int, default=100)
    args = parser.parse_args()
    if args.warn_below < 0:
        parser.error('--warn-below must not be negative')
    try:
        with open_client(GlobalSignConfig.from_env()) as client:
            policy = client.validation_policy()
            remaining = client.remaining_signatures()
            print(json.dumps({'authenticated': True, 'validation_policy_available': bool(policy),
                              'remaining_signatures': remaining,
                              'low_quota': remaining <= args.warn_below}))
            return 2 if remaining <= args.warn_below else 0
    except (GlobalSignConfigError, GlobalSignError) as exc:
        print(str(exc))
        return 1


if __name__ == '__main__':
    raise SystemExit(main())

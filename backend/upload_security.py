from __future__ import annotations

"""
Defensive upload validation for ReDOCX.

This module is intentionally independent from FastAPI route code so every upload
path can share the same security decision before a file reaches any parser,
converter, OCR engine, PDF tool, LLM pipeline, or artifact route.

Production recommendation:
- install ClamAV in the runtime image;
- run clamd locally/private to the app network;
- set UPLOAD_MALWARE_SCAN_MODE=required.
"""

from dataclasses import dataclass
from pathlib import Path
from typing import Iterable, Optional
import hashlib
import json
import logging
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import xml.etree.ElementTree as ET
import zipfile
from urllib.parse import urlsplit

from pypdf import PdfReader
from pypdf.generic import ArrayObject, DictionaryObject, IndirectObject, NameObject, PdfObject, StreamObject, read_object


logger = logging.getLogger(__name__)

try:  # PyMuPDF is already used by ReDOCX PDF processing.
    import fitz  # type: ignore
except Exception:  # pragma: no cover - dependency is validated at runtime.
    fitz = None  # type: ignore

try:  # Pillow is already used by ReDOCX image/OCR paths.
    from PIL import Image, UnidentifiedImageError  # type: ignore
except Exception:  # pragma: no cover
    Image = None  # type: ignore
    UnidentifiedImageError = OSError  # type: ignore


class UploadSecurityError(ValueError):
    """Raised when an upload fails a security gate."""


class UploadSecurityInfrastructureError(RuntimeError):
    """Raised when a required upload-security dependency cannot make a verdict."""


class MalwareScannerUnavailableError(UploadSecurityInfrastructureError):
    """Raised when fail-closed malware scanning is unavailable or fails."""


class MalwareDetectedError(UploadSecurityError):
    """Raised when the configured malware scanner rejects an uploaded file."""


@dataclass(frozen=True)
class UploadSecurityVerdict:
    sha256: str
    extension: str
    detected_type: str
    scanner: Optional[str] = None


# Conservative magic-byte allowlist for formats ReDOCX intentionally accepts.
MAGIC_SIGNATURES: dict[str, tuple[bytes, ...]] = {
    ".pdf": (b"%PDF-",),
    ".docx": (b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08"),
    ".xlsx": (b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08"),
    ".pptx": (b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08"),
    ".png": (b"\x89PNG\r\n\x1a\n",),
    ".jpg": (b"\xff\xd8\xff",),
    ".jpeg": (b"\xff\xd8\xff",),
    ".mp3": (b"ID3", b"\xff\xfb", b"\xff\xf3", b"\xff\xf2"),
    ".flac": (b"fLaC",),
    ".webm": (b"\x1a\x45\xdf\xa3",),
    ".ogg": (b"OggS",),
    ".mkv": (b"\x1a\x45\xdf\xa3",),
    ".wmv": (b"\x30\x26\xb2\x75\x8e\x66\xcf\x11\xa6\xd9\x00\xaa\x00\x62\xce\x6c",),
}

PDF_BLOCKED_ACTIVE_CONTENT_NAMES = (
    "javascript",
    "js",
    "launch",
    "embeddedfile",
    "xfa",
    "richmedia",
)

# A PDF action dictionary identifies its action subtype with /S. An ordinary
# /OpenAction page destination has no executable action subtype.
PDF_DANGEROUS_ACTION_NAMES = (
    "javascript",
    "js",
    "launch",
    "richmediaexecute",
    "rendition",
    "movie",
    "sound",
    "submitform",
    "importdata",
    "gotoe",
)

DOCX_FORBIDDEN_PART_MARKERS = (
    "vbaproject.bin",
    "word/vbadata.xml",
    "activex/",
    "embeddings/",
    "oleobject",
    "customui/",
)

# OOXML permits external relationships for several very different purposes.
# Ordinary hyperlinks must survive DOCX -> PDF conversion, while relationships
# that can make an Office renderer retrieve or load external content (templates,
# images, OLE packages, and similar resources) remain blocked.
DOCX_RELATIONSHIP_NAMESPACES = frozenset(
    {
        "http://schemas.openxmlformats.org/package/2006/relationships",
        "http://purl.oclc.org/ooxml/package/relationships",
    }
)
DOCX_HYPERLINK_RELATIONSHIP_TYPES = frozenset(
    {
        "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink",
        "http://purl.oclc.org/ooxml/officeDocument/relationships/hyperlink",
    }
)
DOCX_ALLOWED_HYPERLINK_SCHEMES = frozenset({"http", "https", "mailto", "tel"})

MAX_DOCX_TOTAL_UNCOMPRESSED_BYTES = int(
    os.getenv("UPLOAD_MAX_DOCX_UNCOMPRESSED_BYTES", str(50 * 1024 * 1024))
)
MAX_DOCX_COMPRESSION_RATIO = float(os.getenv("UPLOAD_MAX_DOCX_COMPRESSION_RATIO", "100"))
MAX_DOCX_RELATIONSHIP_PART_BYTES = int(
    os.getenv("UPLOAD_MAX_DOCX_RELATIONSHIP_PART_BYTES", str(1024 * 1024))
)
MAX_DOCX_RELATIONSHIPS_PER_PART = int(
    os.getenv("UPLOAD_MAX_DOCX_RELATIONSHIPS_PER_PART", "10000")
)
MAX_TEXT_CONTROL_CHAR_RATIO = float(os.getenv("UPLOAD_MAX_TEXT_CONTROL_CHAR_RATIO", "0.02"))
DEFAULT_SCAN_TIMEOUT_SECONDS = float(os.getenv("UPLOAD_MALWARE_SCAN_TIMEOUT_SECONDS", "45"))
MEDIA_CONTAINER_PROBE_TIMEOUT_SECONDS = max(
    3.0, float(os.getenv("MEDIA_PROBE_TIMEOUT_SECONDS", "15"))
)

# ffprobe demuxer names, not browser-supplied MIME labels.
MEDIA_CONTAINER_FORMATS: dict[str, frozenset[str]] = {
    ".mp3": frozenset({"mp3"}),
    ".wav": frozenset({"wav"}),
    ".aac": frozenset({"aac"}),
    ".flac": frozenset({"flac"}),
    ".m4a": frozenset({"mov"}),
    ".ogg": frozenset({"ogg"}),
    ".webm": frozenset({"matroska", "webm"}),
    ".mp4": frozenset({"mov"}),
    ".mov": frozenset({"mov"}),
    ".avi": frozenset({"avi"}),
    ".mkv": frozenset({"matroska", "webm"}),
    ".wmv": frozenset({"asf"}),
}


def sha256_file(path: str | Path) -> str:
    source = Path(path)
    digest = hashlib.sha256()
    with source.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def validate_upload_file(
    path: str | Path,
    *,
    extension: str,
    allowed_extensions: Iterable[str],
    run_malware_scan: bool = True,
    malware_scan_mode: Optional[str] = None,
    repair_pdf_xref: bool = False,
) -> UploadSecurityVerdict:
    """
    Validate a saved quarantine file before it is promoted to clean storage.

    This function deliberately trusts neither filename nor client-provided MIME.
    It validates declared extension against an allowlist, verifies file content,
    runs malware scanning when configured, then checks format-specific active-content risks.
    """
    source = Path(path)
    normalized_extension = _normalize_extension(extension)
    allowed = {_normalize_extension(item) for item in allowed_extensions}

    if normalized_extension not in allowed:
        raise UploadSecurityError(
            f"Unsupported file extension: {normalized_extension}. Allowed: {', '.join(sorted(allowed))}."
        )

    if not source.exists() or not source.is_file():
        raise UploadSecurityError("Uploaded file was not saved correctly.")

    if source.stat().st_size <= 0:
        raise UploadSecurityError("Uploaded file is empty.")

    _reject_dangerous_filename(source.name)
    _assert_magic_signature(source, normalized_extension)

    if os.getenv("REDOCX_SCANNER_BACKEND", "local") == "remote":
        # Remote production mode is fail-closed even if a caller requests an override.
        run_malware_scan = True
        malware_scan_mode = "required"
    # Cheap checks above; malware verdict BEFORE expensive format parsers.
    # The PDF recovery path additionally scans the repaired byte sequence.
    scanner_used = None
    scanned_digest = None
    if run_malware_scan:
        before_scan_digest = sha256_file(source)
        scanner_used = (
            scan_with_malware_scanner(source, mode=malware_scan_mode)
            if malware_scan_mode is not None else scan_with_malware_scanner(source)
        )
        if scanner_used:
            scanned_digest = before_scan_digest
            if sha256_file(source) != scanned_digest:
                raise UploadSecurityError("Uploaded file changed during security verification.")
    detected_type = normalized_extension.lstrip(".")
    if normalized_extension == ".pdf":
        # Repair is opt-in for the private quarantine ingestion paths only.
        # Never normalize a caller's file when scanning has been disabled.
        if repair_pdf_xref and run_malware_scan:
            repaired = _repair_shifted_pdf_xref(source, original_scanner=scanner_used)
            if repaired is not None:
                return repaired
        _assert_safe_pdf(source)
        detected_type = "pdf"
    elif normalized_extension == ".docx":
        _assert_safe_docx(source)
        detected_type = "docx"
    elif normalized_extension in {".xlsx", ".pptx"}:
        _assert_safe_conversion_ooxml(source, normalized_extension)
        detected_type = normalized_extension.lstrip(".")
    elif normalized_extension in {".html", ".htm"}:
        _assert_safe_html(source)
        detected_type = "html"
    elif normalized_extension in {".jpg", ".jpeg", ".png"}:
        _assert_safe_image(source)
        detected_type = "image"
    elif normalized_extension == ".txt":
        _assert_safe_text(source)
        detected_type = "text"
    elif normalized_extension in {
        ".mp3",
        ".wav",
        ".aac",
        ".flac",
        ".webm",
        ".m4a",
        ".ogg",
        ".mp4",
        ".mov",
        ".avi",
        ".mkv",
        ".wmv",
    }:
        _assert_safe_media_container(source, normalized_extension)
        detected_type = "media"

    final_digest = sha256_file(source)
    if scanned_digest is not None and final_digest != scanned_digest:
        raise UploadSecurityError("Uploaded file changed during security verification.")
    return UploadSecurityVerdict(
        sha256=final_digest,
        extension=normalized_extension,
        detected_type=detected_type,
        scanner=scanner_used,
    )


def scan_with_malware_scanner(path: str | Path, *, mode: Optional[str] = None) -> Optional[str]:
    """
    Scan with ClamAV-compatible CLI.

    Modes:
    - required: fail closed when scanner is missing or errors.
    - best_effort: scan when available, but do not block if unavailable.
    - disabled: skip scanning; useful only for local development.
    """
    if os.getenv("REDOCX_SCANNER_BACKEND", "local") == "remote":
        from backend.scanner_client import ScannerError, scan
        try:
            result = scan(path)
        except ScannerError as exc:
            logger.warning("Remote file scan failed: reason=%s", exc.reason)
            if exc.reason == "uninspectable":
                raise UploadSecurityError("File security inspection limit exceeded.") from exc
            if exc.reason == "busy":
                raise MalwareScannerUnavailableError("File security scanner capacity reached.") from exc
            if exc.reason == "timeout":
                raise MalwareScannerUnavailableError("File security scanning timed out.") from exc
            raise MalwareScannerUnavailableError("File security scanning is temporarily unavailable.") from exc
        if result == "detected":
            raise MalwareDetectedError("Malware detected in uploaded file.")
        if result != "clean":
            raise UploadSecurityError("File security inspection limit exceeded.")
        return "remote-clamav"
    mode = (mode if mode is not None else os.getenv("UPLOAD_MALWARE_SCAN_MODE", "required")).strip().lower()
    if mode in {"0", "false", "off", "disabled", "none"}:
        return None
    if mode not in {"required", "best_effort"}:
        raise MalwareScannerUnavailableError(
            "Upload security is temporarily unavailable because malware scanning is misconfigured."
        )

    scanner = _resolve_scanner_binary()
    if scanner is None:
        if mode == "required":
            raise MalwareScannerUnavailableError(
                "File security scanning is temporarily unavailable; the upload was rejected by the required fail-closed policy."
            )
        return None

    scanner_name = Path(scanner).name

    if scanner_name == "clamdscan":
        command = [*_clamdscan_client(scanner), "--no-summary", "--fdpass", str(Path(path))]
    else:
        command = [scanner, "--no-summary", str(Path(path))]
    try:
        result = subprocess.run(
            command,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            timeout=DEFAULT_SCAN_TIMEOUT_SECONDS,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        if mode == "best_effort":
            return None
        raise MalwareScannerUnavailableError(
            "File security scanning timed out; the upload was rejected by the required fail-closed policy."
        ) from exc
    except OSError as exc:
        if mode == "best_effort":
            return None
        raise MalwareScannerUnavailableError(
            "File security scanning is temporarily unavailable; the upload was rejected by the required fail-closed policy."
        ) from exc

    if result.returncode == 1:
        raise MalwareDetectedError("Malware detected in uploaded file.")

    if result.returncode != 0:
        # Never log the scanner command, source path, filename, stdout, or
        # stderr because scanner output commonly repeats the customer filename.
        logger.error(
            "Upload malware scanner failed: scanner=%s returncode=%s",
            scanner_name,
            result.returncode,
        )

        if mode == "best_effort":
            return None

        raise MalwareScannerUnavailableError(
            "File security scanning is temporarily unavailable; the upload was rejected by the required fail-closed policy."
        )

    return scanner


def _clamdscan_client(scanner: str) -> list[str]:
    # Match the socket configuration used by the daemon started by this container.
    config = os.getenv("REDOCX_CLAMD_CONFIG")
    return [scanner, f"--config-file={config}"] if config else [scanner]


def _resolve_scanner_binary() -> Optional[str]:
    configured = os.getenv("UPLOAD_MALWARE_SCANNER", "").strip()
    candidates = [configured] if configured else ["clamdscan", "clamscan"]
    for candidate in candidates:
        if candidate and shutil.which(candidate):
            return candidate
    return None


def _normalize_extension(value: str) -> str:
    normalized = (value or "").strip().lower()
    if not normalized.startswith("."):
        normalized = f".{normalized}"
    if normalized == ".jpe":
        normalized = ".jpg"
    return normalized


def _reject_dangerous_filename(filename: str) -> None:
    lowered = filename.lower()
    if "\x00" in filename:
        raise UploadSecurityError("Filename contains a null byte.")

    dangerous_extensions = (
        ".exe", ".dll", ".bat", ".cmd", ".sh", ".js", ".mjs", ".php", ".py",
        ".jar", ".scr", ".vbs", ".ps1", ".msi", ".apk", ".com", ".pif",
    )
    parts = Path(lowered).suffixes
    if len(parts) > 1 and any(part in dangerous_extensions for part in parts[:-1]):
        raise UploadSecurityError("Filename contains a dangerous double extension.")


def _assert_magic_signature(path: Path, extension: str) -> None:
    if extension == ".mp3":
        _assert_mp3_magic(path)
        return
    if extension in {".mp4", ".mov", ".m4a"}:
        _assert_mp4_mov_magic(path, allow_classic_quicktime=extension == ".mov")
        return
    if extension == ".flac":
        if not _read_tagged_audio_header(path).startswith(b"fLaC"):
            raise UploadSecurityError("File content does not match valid FLAC audio.")
        return
    if extension == ".wav":
        _assert_riff_magic(path, expected_form_type=b"WAVE", label="WAV")
        return
    if extension == ".avi":
        _assert_riff_magic(path, expected_form_type=b"AVI ", label="AVI")
        return
    if extension == ".aac":
        _assert_aac_magic(path)
        return

    signatures = MAGIC_SIGNATURES.get(extension)
    if not signatures:
        return

    with path.open("rb") as handle:
        header = handle.read(16)

    if not any(header.startswith(signature) for signature in signatures):
        raise UploadSecurityError(
            f"File content does not match declared extension '{extension}'."
        )


def _read_tagged_audio_header(path: Path, length: int = 32) -> bytes:
    """Read a bounded signature after a correctly sized optional ID3v2 tag."""
    with path.open("rb") as handle:
        header = handle.read(max(10, length))
        if not header.startswith(b"ID3"):
            return header[:length]
        if (
            len(header) < 10
            or header[3] not in {2, 3, 4}
            or any(byte & 0x80 for byte in header[6:10])
        ):
            raise UploadSecurityError("Audio ID3 metadata header is malformed.")
        tag_size = sum(byte << shift for byte, shift in zip(header[6:10], (21, 14, 7, 0)))
        footer_size = 10 if header[3] == 4 and header[5] & 0x10 else 0
        offset = 10 + tag_size + footer_size
        if offset >= path.stat().st_size:
            raise UploadSecurityError("Audio ID3 metadata exceeds the available media data.")
        handle.seek(offset)
        return handle.read(length)


def _assert_mp3_magic(path: Path) -> None:
    """Accept ID3-tagged MP3 or structurally valid MPEG Layer III frame sync.

    The previous allowlist accepted only a few common second-byte values (FB/F3/F2),
    which rejected valid CRC-protected and MPEG-2.5 Layer III MP3 files that the
    browser-side validator already accepted.
    """

    header = _read_tagged_audio_header(path)
    if len(header) < 2 or header[0] != 0xFF or (header[1] & 0xE0) != 0xE0:
        raise UploadSecurityError("File content does not match valid MP3 audio.")

    version_bits = (header[1] >> 3) & 0x03
    layer_bits = (header[1] >> 1) & 0x03
    if version_bits == 0x01 or layer_bits != 0x01:
        raise UploadSecurityError("File content does not match valid MP3 audio.")


def _assert_mp4_mov_magic(path: Path, *, allow_classic_quicktime: bool = False) -> None:
    file_size = path.stat().st_size
    offset = 0
    with path.open("rb") as handle:
        for _ in range(64):
            if offset + 8 > file_size:
                break
            handle.seek(offset)
            header = handle.read(16)
            if len(header) < 8:
                break
            kind = header[4:8]
            size = int.from_bytes(header[:4], "big")
            header_size = 8
            if size == 1:
                if len(header) < 16:
                    break
                size = int.from_bytes(header[8:16], "big")
                header_size = 16
            elif size == 0:
                size = file_size - offset
            if size < header_size or size > file_size - offset:
                break
            if kind == b"ftyp" and size >= header_size + 8:
                return
            if allow_classic_quicktime and kind in {b"moov", b"mdat"} and size > header_size:
                return
            if kind not in {b"free", b"wide", b"skip", b"uuid"}:
                break
            if kind == b"uuid" and size < header_size + 16:
                break
            offset += size
    raise UploadSecurityError("File content does not match a valid MP4/MOV container.")


def _assert_riff_magic(path: Path, *, expected_form_type: bytes, label: str) -> None:
    with path.open("rb") as handle:
        header = handle.read(12)
    if (
        len(header) < 12
        or header[:4] not in ({b"RIFF", b"RIFX", b"RF64", b"BW64"} if expected_form_type == b"WAVE" else {b"RIFF"})
        or header[8:12] != expected_form_type
    ):
        raise UploadSecurityError(
            f"File content does not match a valid {label} RIFF container."
        )


def _assert_aac_magic(path: Path) -> None:
    """Validate raw AAC in ADTS/ADIF form, including an optional ID3v2 prefix."""

    header = _read_tagged_audio_header(path)
    if len(header) < 4:
        raise UploadSecurityError("File content does not match valid AAC audio.")

    if header.startswith(b"ADIF"):
        return
    if len(header) >= 2 and header[0] == 0xFF and (header[1] & 0xF6) == 0xF0:
        return

    raise UploadSecurityError("File content does not match valid AAC ADTS/ADIF audio.")


def _check_pdf_object_names(root: Optional[PdfObject]) -> None:
    """Check direct PDF objects and stream dictionaries without interpreting stream data."""
    if root is None:
        raise UploadSecurityError("PDF object could not be safely parsed.")
    pending = [root]
    while pending:
        obj = pending.pop()
        if isinstance(obj, DictionaryObject):
            for key, value in obj.items():
                if key.lower() == "/s":
                    subtype = value.get_object()
                    if (
                        isinstance(subtype, NameObject)
                        and subtype[1:].lower() in PDF_DANGEROUS_ACTION_NAMES
                    ):
                        raise UploadSecurityError(f"PDF contains unsafe action subtype: {subtype.lower()}.")
                pending.extend((key, value))
        elif isinstance(obj, ArrayObject):
            pending.extend(obj)
        elif isinstance(obj, NameObject) and obj[1:].lower() in PDF_BLOCKED_ACTIVE_CONTENT_NAMES:
            raise UploadSecurityError(f"PDF contains unsafe active-content marker: {obj.lower()}.")


def _check_pdf_active_content(path: Path) -> None:
    with path.open("rb") as stream, PdfReader(stream, strict=True) as reader:
        # Inspect each indexed object, including compressed objects. Following
        # all dictionary references recursively would revisit cyclic page trees.
        _check_pdf_object_names(reader.trailer)
        for generation, entries in reader.xref.items():
            for number in entries:
                reference = IndirectObject(number, generation, reader)
                _check_pdf_object_names(reader.get_object(reference))
        for number in reader.xref_objStm:
            _check_pdf_object_names(reader.get_object(number))


def _assert_safe_pdf(path: Path) -> None:
    if fitz is None:
        raise UploadSecurityError("PyMuPDF is required for safe PDF validation.")

    try:
        with fitz.open(path) as pdf:
            if (
                pdf.is_encrypted or pdf.needs_pass
                or bool((pdf.metadata or {}).get("encryption"))
                or pdf.xref_get_key(-1, "Encrypt")[0] != "null"
            ):
                raise UploadSecurityError("Encrypted or password-protected PDFs are not accepted.")
            if int(pdf.page_count) < 1:
                raise UploadSecurityError("PDF has no pages.")
        _check_pdf_active_content(path)
    except UploadSecurityError:
        raise
    except Exception as exc:
        raise UploadSecurityError("PDF could not be safely parsed.") from exc


# Compatibility is intentionally restricted to a single known scanner defect:
# a classic, contiguous xref subsection starts at 1 instead of 0 even though
# its first row is the canonical free object 0. No object/stream is rewritten.
_PDF_REPAIR_MAX_BYTES = 100 * 1024 * 1024
_PDF_REPAIR_MAX_OBJECTS = 4096
_PDF_REPAIR_TAIL_BYTES = 128 * 1024
_PDF_REPAIR_TIMEOUT = 30
_PDF_REPAIR_WORKER_SLOT = threading.BoundedSemaphore(1)
_PDF_REPAIR_WHITESPACE = rb"[\x09\x0a\x0c\x0d\x20]"
_PDF_REPAIR_ROW = re.compile(rb"([0-9]{10}) ([0-9]{5}) ([nf]) ?(?:\r\n|\r|\n)")
_PDF_REPAIR_EOF = re.compile(rb"startxref[\x09\x0a\x0c\x0d\x20]+([0-9]{1,12})[\x09\x0a\x0c\x0d\x20]+%%EOF[\x09\x0a\x0c\x0d\x20]*\Z")
_PDF_REPAIR_FORBIDDEN = frozenset({
    "/sig", "/byterange", "/docmdp", "/fieldmdp", "/perms", "/dss", "/acroform",
    "/encrypt", "/crypt", "/xref", "/objstm", "/embeddedfiles", "/filespec", "/ef",
    # Recovery is for static PDFs only; interactive and external content needs
    # a trusted re-export rather than automatic repair. Normal PDFs keep the
    # existing feature policy.
    "/aa", "/openaction", "/annots", "/uri", "/gotor", "/gotoe", "/fileattachment",
    "/collection", "/3d", "/screen", "/movie", "/sound", "/richmedia",
})


def _pdf_repair_rejected() -> UploadSecurityError:
    return UploadSecurityError("PDF could not be safely parsed; cross-reference recovery was rejected.")


def _classic_repair_index(path: Path, *, shifted: bool):
    """Return exact offsets only for the supported single classic xref layout.

    A non-matching PDF uses the existing strict validator. A recognized but
    inconsistent layout fails closed. No global byte search/replace is used.
    """
    size = path.stat().st_size
    with path.open("rb") as stream:
        base = max(0, size - _PDF_REPAIR_TAIL_BYTES)
        stream.seek(base)
        tail = stream.read(_PDF_REPAIR_TAIL_BYTES)
    eof = _PDF_REPAIR_EOF.search(tail)
    if eof is None:
        return None
    xref = int(eof.group(1))
    if not base <= xref < base + eof.start():
        return None
    local = xref - base
    expected = b"1" if shifted else b"0"
    header = re.match(rb"xref(?:\r\n|\r|\n)(" + expected + rb") ([1-9][0-9]{0,5})(?:\r\n|\r|\n)", tail[local:])
    if header is None:
        return None
    count = int(header.group(2))
    if size > _PDF_REPAIR_MAX_BYTES or not 2 <= count <= _PDF_REPAIR_MAX_OBJECTS + 1:
        raise _pdf_repair_rejected()
    pos = local + header.end()
    offsets = []
    for index in range(count):
        row = _PDF_REPAIR_ROW.match(tail, pos)
        if row is None:
            raise _pdf_repair_rejected()
        offset, generation, flag = int(row[1]), int(row[2]), row[3]
        if index == 0:
            if (offset, generation, flag) != (0, 65535, b"f"):
                raise _pdf_repair_rejected()
        else:
            if generation != 0 or flag != b"n" or not 0 < offset < xref or (offsets and offset <= offsets[-1]):
                raise _pdf_repair_rejected()
            offsets.append(offset)
        pos = row.end()
    trailer = re.match(rb"trailer" + _PDF_REPAIR_WHITESPACE + rb"+(?=<<)", tail[pos:])
    if trailer is None:
        raise _pdf_repair_rejected()
    return (xref, xref + header.start(1), tuple(offsets), base + pos + trailer.end(), size)


def _inspect_repair_object(root, count: int) -> None:
    # Every reference must target an indexed generation-zero object. No
    # implicit lookup, missing-object recovery or signature invalidation.
    pending = [root]
    visited = 0
    while pending:
        obj = pending.pop()
        visited += 1
        if visited > 200_000:
            raise _pdf_repair_rejected()
        if isinstance(obj, IndirectObject):
            if obj.generation != 0 or not 1 <= obj.idnum <= count:
                raise _pdf_repair_rejected()
        elif isinstance(obj, NameObject):
            if obj.lower() in _PDF_REPAIR_FORBIDDEN:
                raise _pdf_repair_rejected()
        elif isinstance(obj, DictionaryObject):
            if isinstance(obj, StreamObject) and any(key in obj for key in ("/F", "/FFilter", "/FDecodeParms")):
                raise _pdf_repair_rejected()
            for key, value in obj.items():
                pending.extend((key, value))
        elif isinstance(obj, ArrayObject):
            pending.extend(obj)
    _check_pdf_object_names(root)


def _validate_repaired_pdf(path: Path) -> None:
    """Worker-only validation of all physical objects, not just reachable pages."""
    info = _classic_repair_index(path, shifted=False)
    if info is None:
        raise _pdf_repair_rejected()
    xref, _, offsets, trailer_pos, size = info
    expected = dict(enumerate(offsets, 1))
    with path.open("rb") as stream, PdfReader(stream, strict=True) as reader:
        if reader.is_encrypted or reader.xref_objStm or reader.xref_index != 0 or reader.xref.get(0) != expected:
            raise _pdf_repair_rejected()
        if any(entries for gen, entries in reader.xref.items() if gen != 0):
            raise _pdf_repair_rejected()
        if not 0 < offsets[0] <= 1024:
            raise _pdf_repair_rejected()
        stream.seek(0)
        if not re.fullmatch(rb"%PDF-(?:1\.[0-7]|2\.0)(?:\r\n|\r|\n)(?:%[^\r\n]*(?:\r\n|\r|\n))*[ \t\r\n]*", stream.read(offsets[0])):
            raise _pdf_repair_rejected()
        stream.seek(trailer_pos)
        trailer = read_object(stream, reader)
        if not isinstance(trailer, DictionaryObject) or not {"/Root", "/Size"}.issubset(trailer) or set(trailer) - {"/Root", "/Size", "/Info", "/ID"}:
            raise _pdf_repair_rejected()
        if trailer.get("/Size") != len(offsets) + 1 or not isinstance(trailer.raw_get("/Root"), IndirectObject):
            raise _pdf_repair_rejected()
        if not _PDF_REPAIR_EOF.fullmatch(stream.read().lstrip(b"\t\n\f\r ")):
            raise _pdf_repair_rejected()
        _inspect_repair_object(trailer, len(offsets))
        for number, (start, end) in enumerate(zip(offsets, (*offsets[1:], xref)), 1):
            stream.seek(start)
            if not re.match(rb"%d[ \t]+0[ \t]+obj(?=[\x09\x0a\x0c\x0d\x20<\[/])" % number, stream.read(min(64, end - start))):
                raise _pdf_repair_rejected()
            stream.seek(start)
            if reader.read_object_header(stream) != (number, 0):
                raise _pdf_repair_rejected()
            obj = read_object(stream, reader)
            remaining = end - stream.tell()
            if not 0 < remaining <= 256 or not re.fullmatch(_PDF_REPAIR_WHITESPACE + rb"*endobj" + _PDF_REPAIR_WHITESPACE + rb"*", stream.read(remaining)):
                raise _pdf_repair_rejected()
            _inspect_repair_object(obj, len(offsets))
        if reader.xref.get(0) != expected or reader.xref_objStm or reader.xref_index:
            raise _pdf_repair_rejected()
        count = len(reader.pages)
        if reader.xref.get(0) != expected or reader.xref_objStm or reader.xref_index:
            raise _pdf_repair_rejected()
        if not 1 <= count <= len(offsets):
            raise _pdf_repair_rejected()
    # Independent parser must no longer need recovery. Reuse all existing
    # encryption/active-content checks as an additional gate.
    _assert_safe_pdf(path)
    with fitz.open(path) as pdf:
        if pdf.is_repaired or pdf.page_count != count or pdf.xref_length() != len(offsets) + 1:
            raise _pdf_repair_rejected()


def _repair_validation_worker(path: Path) -> None:
    if not _PDF_REPAIR_WORKER_SLOT.acquire(timeout=15):
        raise UploadSecurityInfrastructureError("PDF security validation is temporarily unavailable.")
    try:
        result = subprocess.run(
            [sys.executable, str(Path(__file__).resolve()), "--validate-repaired-pdf", str(path.resolve())],
            # Do not inherit cloud credentials or application secrets. This is
            # resource/process isolation, not an OS security sandbox.
            env={"PATH": os.defpath, "LANG": "C.UTF-8", "OMP_NUM_THREADS": "1",
                 "OPENBLAS_NUM_THREADS": "1"},
            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            timeout=_PDF_REPAIR_TIMEOUT, check=False,
        )
    except OSError as exc:
        raise UploadSecurityInfrastructureError("PDF security validation is temporarily unavailable.") from exc
    except subprocess.TimeoutExpired as exc:
        logger.warning("PDF xref recovery rejected: validation_timeout")
        raise _pdf_repair_rejected() from exc
    finally:
        _PDF_REPAIR_WORKER_SLOT.release()
    if result.returncode != 0:
        logger.warning("PDF xref recovery rejected: validation_worker_status=%s", result.returncode)
        raise _pdf_repair_rejected()


def _signature_versions(directory: Path, name: str) -> set[int]:
    found = set()
    for suffix in ("cvd", "cld"):
        candidate = directory / f"{name}.{suffix}"
        try:
            if candidate.stat().st_size <= 512:
                continue
            with candidate.open("rb") as handle:
                parts = handle.read(512).split(b":")
            # ClamAV database header: magic, build time, version, signatures.
            if len(parts) >= 4 and parts[0] == b"ClamAV-VDB" and int(parts[2]) > 0 and int(parts[3]) > 0:
                found.add(int(parts[2]))
        except (OSError, ValueError):
            continue
    return found


def _require_repair_scanner_ready() -> None:
    """Repair never uses best-effort scanning or a bytecode-only local daemon.

    The deployment owns the trusted signature directory. VERSION confirms the
    daemon reports the installed daily database version; the main database must
    also be present. This is a readiness check, not a malware-free guarantee.
    """
    unavailable = "File security scanning is temporarily unavailable; PDF recovery requires complete malware signature databases."
    if os.getenv("REDOCX_SCANNER_BACKEND", "local") == "remote":
        from backend.scanner_client import ScannerError, ready
        try:
            ready()
        except ScannerError as exc:
            raise MalwareScannerUnavailableError(unavailable) from exc
        return
    scanner = _resolve_scanner_binary()
    if not scanner or Path(scanner).name != "clamdscan":
        raise MalwareScannerUnavailableError(unavailable)
    directory = Path(os.getenv("CLAMAV_DB_DIR", "/var/lib/clamav"))

    daily = _signature_versions(directory, "daily")
    if not daily or not _signature_versions(directory, "main"):
        raise MalwareScannerUnavailableError(unavailable)
    try:
        result = subprocess.run([*_clamdscan_client(scanner), "--version"], stdin=subprocess.DEVNULL,
                                capture_output=True, timeout=5, check=False)
        version = re.search(rb"ClamAV\s+[^/\s]+/(\d+)/", result.stdout)
        if result.returncode != 0 or version is None or int(version[1]) not in daily:
            raise MalwareScannerUnavailableError(unavailable)
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise MalwareScannerUnavailableError(unavailable) from exc


def _repair_shifted_pdf_xref(source: Path, *, original_scanner: Optional[str] = None) -> Optional[UploadSecurityVerdict]:
    info = _classic_repair_index(source, shifted=True)
    if info is None:
        return None
    _, digit, _, _, size = info
    # A private temporary file in the same quarantine directory permits atomic
    # replacement. The original is untouched unless all gates succeed.
    candidate = None
    try:
        fd, name = tempfile.mkstemp(prefix=".pdf-xref-", suffix=".pdf", dir=source.parent)
        candidate = Path(name)
        with os.fdopen(fd, "w+b") as target, source.open("rb") as original:
            shutil.copyfileobj(original, target, length=1024 * 1024)
            if target.tell() != size:
                raise _pdf_repair_rejected()
            target.seek(digit)
            if target.read(1) != b"1":
                raise _pdf_repair_rejected()
            target.seek(digit)
            target.write(b"0")
            target.flush()
        _require_repair_scanner_ready()
        # The original was already scanned on the mandatory production path;
        # development modes must still obtain its required independent verdict.
        if not original_scanner or os.getenv("REDOCX_SCANNER_BACKEND", "local") != "remote":
            original_scanner = scan_with_malware_scanner(source, mode="required")
        candidate_digest = sha256_file(candidate)
        normalized_scanner = scan_with_malware_scanner(candidate, mode="required")
        _repair_validation_worker(candidate)
        if not original_scanner or not normalized_scanner:
            raise MalwareScannerUnavailableError("File security scanning is temporarily unavailable; PDF recovery requires both scans.")
        digest = sha256_file(candidate)
        if digest != candidate_digest:
            raise UploadSecurityError("Uploaded file changed during security verification.")
        os.replace(candidate, source)
        logger.info("PDF upload normalized: classic_xref_origin_1_to_0")
        return UploadSecurityVerdict(sha256=digest, extension=".pdf", detected_type="pdf", scanner=normalized_scanner)
    finally:
        if candidate is not None:
            candidate.unlink(missing_ok=True)


def _assert_safe_docx(path: Path) -> None:
    try:
        with zipfile.ZipFile(path) as archive:
            names = archive.namelist()
            lowered_names = [name.lower() for name in names]
            canonical_names = [name.replace("\\", "/").casefold() for name in names]
            if len(canonical_names) != len(set(canonical_names)):
                raise UploadSecurityError(
                    "DOCX contains duplicate or case-colliding package entries."
                )

            required = {"[content_types].xml", "_rels/.rels", "word/document.xml"}
            if not required.issubset(set(lowered_names)):
                raise UploadSecurityError("DOCX is missing required Office document parts.")

            for marker in DOCX_FORBIDDEN_PART_MARKERS:
                if any(marker in name for name in lowered_names):
                    raise UploadSecurityError(
                        "DOCX contains macros, embedded objects, ActiveX, or custom UI content."
                    )

            total_uncompressed = 0
            total_compressed = 0
            for info in archive.infolist():
                name_path = Path(info.filename)
                if (
                    info.filename.startswith("/")
                    or "\\" in info.filename
                    or ".." in name_path.parts
                ):
                    raise UploadSecurityError("DOCX contains unsafe path traversal entries.")

                if info.flag_bits & 0x1:
                    raise UploadSecurityError("DOCX contains encrypted package entries.")

                total_uncompressed += int(info.file_size)
                total_compressed += max(int(info.compress_size), 1)

                if info.filename.lower().endswith(".rels"):
                    _assert_safe_docx_relationship_part(archive, info)

            if total_uncompressed > MAX_DOCX_TOTAL_UNCOMPRESSED_BYTES:
                raise UploadSecurityError("DOCX expands to an unsafe size.")

            compression_ratio = total_uncompressed / max(total_compressed, 1)
            if compression_ratio > MAX_DOCX_COMPRESSION_RATIO:
                raise UploadSecurityError("DOCX has a suspicious compression ratio.")

    except UploadSecurityError:
        raise
    except zipfile.BadZipFile as exc:
        raise UploadSecurityError("DOCX is not a valid Office ZIP package.") from exc


def _assert_safe_docx_relationship_part(
    archive: zipfile.ZipFile,
    info: zipfile.ZipInfo,
) -> None:
    """Validate one OOXML relationship part without dereferencing its targets."""
    if int(info.file_size) > MAX_DOCX_RELATIONSHIP_PART_BYTES:
        raise UploadSecurityError("DOCX relationship metadata is too large.")

    relationship_xml = archive.read(info)
    lowered_xml = relationship_xml.lower()
    if b"<!doctype" in lowered_xml or b"<!entity" in lowered_xml:
        raise UploadSecurityError(
            "DOCX relationship metadata contains forbidden XML declarations."
        )

    try:
        root = ET.fromstring(relationship_xml)
    except ET.ParseError as exc:
        raise UploadSecurityError("DOCX contains malformed relationship metadata.") from exc

    namespace, local_name = _split_xml_name(root.tag)
    if local_name != "Relationships" or namespace not in DOCX_RELATIONSHIP_NAMESPACES:
        raise UploadSecurityError("DOCX contains invalid relationship metadata.")

    relationship_ids: set[str] = set()
    relationship_count = 0

    for relationship in root:
        child_namespace, child_name = _split_xml_name(relationship.tag)
        if child_name != "Relationship" or child_namespace != namespace:
            raise UploadSecurityError("DOCX contains invalid relationship metadata.")

        relationship_count += 1
        if relationship_count > MAX_DOCX_RELATIONSHIPS_PER_PART:
            raise UploadSecurityError("DOCX contains too many relationships.")

        relationship_id = relationship.attrib.get("Id", "").strip()
        relationship_type = relationship.attrib.get("Type", "").strip()
        target = relationship.attrib.get("Target", "")
        target_mode = relationship.attrib.get("TargetMode", "").strip().casefold()

        if not relationship_id or not relationship_type or not target:
            raise UploadSecurityError("DOCX contains incomplete relationship metadata.")
        if relationship_id in relationship_ids:
            raise UploadSecurityError("DOCX contains duplicate relationship identifiers.")
        relationship_ids.add(relationship_id)

        if target_mode not in {"", "internal", "external"}:
            raise UploadSecurityError("DOCX contains an invalid relationship target mode.")

        if target_mode == "external":
            if relationship_type not in DOCX_HYPERLINK_RELATIONSHIP_TYPES:
                raise UploadSecurityError(
                    "DOCX contains an unsafe external content relationship."
                )
            _assert_safe_docx_hyperlink_target(target)
        elif _looks_like_external_relationship_target(target):
            # TargetMode defaults to Internal. An absolute URI or network/local
            # path without an explicit External mode is malformed and must not
            # be allowed to bypass the external-target policy.
            raise UploadSecurityError(
                "DOCX contains an external target with an invalid target mode."
            )


def _split_xml_name(value: str) -> tuple[str, str]:
    if value.startswith("{") and "}" in value:
        namespace, local_name = value[1:].split("}", 1)
        return namespace, local_name
    return "", value


def _looks_like_external_relationship_target(target: str) -> bool:
    normalized = target.strip()
    if not normalized:
        return False
    if "\\" in normalized or normalized.startswith("//"):
        return True
    try:
        return bool(urlsplit(normalized).scheme)
    except ValueError:
        return True


def _assert_safe_docx_hyperlink_target(target: str) -> None:
    if target != target.strip() or not target:
        raise UploadSecurityError("DOCX contains an invalid external hyperlink target.")
    if "\\" in target or target.startswith("//"):
        raise UploadSecurityError("DOCX contains an unsafe external hyperlink target.")
    if any(
        character.isspace() or ord(character) < 32 or ord(character) == 127
        for character in target
    ):
        raise UploadSecurityError("DOCX contains an unsafe external hyperlink target.")

    try:
        parsed = urlsplit(target)
    except ValueError as exc:
        raise UploadSecurityError("DOCX contains an invalid external hyperlink target.") from exc

    scheme = parsed.scheme.casefold()
    if scheme not in DOCX_ALLOWED_HYPERLINK_SCHEMES:
        raise UploadSecurityError("DOCX contains an unsafe external hyperlink scheme.")

    if scheme in {"http", "https"}:
        try:
            has_host = bool(parsed.netloc and parsed.hostname)
        except ValueError as exc:
            raise UploadSecurityError(
                "DOCX contains an invalid external hyperlink target."
            ) from exc
        if not has_host:
            raise UploadSecurityError("DOCX contains an invalid external hyperlink target.")
    elif not parsed.path:
        raise UploadSecurityError("DOCX contains an invalid external hyperlink target.")



def _assert_safe_conversion_ooxml(path: Path, extension: str) -> None:
    """Validate XLSX/PPTX packages before LibreOffice or parsers receive them."""
    required_by_extension = {
        ".xlsx": {"[content_types].xml", "_rels/.rels", "xl/workbook.xml"},
        ".pptx": {"[content_types].xml", "_rels/.rels", "ppt/presentation.xml"},
    }
    forbidden_markers = (
        "vbaproject.bin", "activex/", "embeddings/", "oleobject", "customui/",
    )
    required = required_by_extension[extension]

    try:
        with zipfile.ZipFile(path) as archive:
            names = archive.namelist()
            canonical_names = [name.replace("\\", "/").casefold() for name in names]
            if len(canonical_names) != len(set(canonical_names)):
                raise UploadSecurityError("Office file contains duplicate or case-colliding package entries.")
            if not required.issubset(set(canonical_names)):
                raise UploadSecurityError(f"{extension.upper().lstrip('.')} is missing required Office package parts.")

            total_uncompressed = 0
            total_compressed = 0
            for info in archive.infolist():
                normalized_name = info.filename.replace("\\", "/")
                name_path = Path(normalized_name)
                lowered = normalized_name.casefold()
                if normalized_name.startswith("/") or ".." in name_path.parts:
                    raise UploadSecurityError("Office file contains unsafe path traversal entries.")
                if info.flag_bits & 0x1:
                    raise UploadSecurityError("Office file contains encrypted package entries.")
                if any(marker in lowered for marker in forbidden_markers):
                    raise UploadSecurityError("Office file contains macros, embedded objects, ActiveX, or custom UI content.")

                total_uncompressed += int(info.file_size)
                total_compressed += max(int(info.compress_size), 1)
                if lowered.endswith(".rels"):
                    _assert_safe_conversion_ooxml_relationship_part(archive, info)

            if total_uncompressed > MAX_DOCX_TOTAL_UNCOMPRESSED_BYTES:
                raise UploadSecurityError("Office file expands to an unsafe size.")
            if total_uncompressed / max(total_compressed, 1) > MAX_DOCX_COMPRESSION_RATIO:
                raise UploadSecurityError("Office file has a suspicious compression ratio.")
    except UploadSecurityError:
        raise
    except zipfile.BadZipFile as exc:
        raise UploadSecurityError("Office file is not a valid OOXML ZIP package.") from exc


def _assert_safe_conversion_ooxml_relationship_part(
    archive: zipfile.ZipFile,
    info: zipfile.ZipInfo,
) -> None:
    if int(info.file_size) > MAX_DOCX_RELATIONSHIP_PART_BYTES:
        raise UploadSecurityError("Office relationship metadata is too large.")
    payload = archive.read(info)
    lowered = payload.lower()
    if b"<!doctype" in lowered or b"<!entity" in lowered:
        raise UploadSecurityError("Office relationship metadata contains forbidden XML declarations.")
    try:
        root = ET.fromstring(payload)
    except ET.ParseError as exc:
        raise UploadSecurityError("Office file contains malformed relationship metadata.") from exc

    relationship_count = 0
    for relationship in root:
        relationship_count += 1
        if relationship_count > MAX_DOCX_RELATIONSHIPS_PER_PART:
            raise UploadSecurityError("Office file contains too many relationships.")
        target = relationship.attrib.get("Target", "").strip()
        target_mode = relationship.attrib.get("TargetMode", "").strip().casefold()
        relationship_type = relationship.attrib.get("Type", "").strip().casefold()
        if target_mode == "external":
            # External hyperlinks are inert conversion metadata; all other external
            # resources are rejected so LibreOffice cannot be used as an SSRF client.
            if not relationship_type.endswith("/hyperlink"):
                raise UploadSecurityError("Office file contains an unsafe external content relationship.")
            _assert_safe_docx_hyperlink_target(target)
        elif _looks_like_external_relationship_target(target):
            raise UploadSecurityError("Office file contains an external target with an invalid target mode.")


def _assert_safe_html(path: Path) -> None:
    """Accept UTF-8 HTML while rejecting active/embedded executable content."""
    _assert_safe_text(path)
    text = path.read_text(encoding="utf-8").casefold()
    forbidden = ("<script", "<object", "<embed", "<iframe", "<applet")
    if any(marker in text for marker in forbidden):
        raise UploadSecurityError("HTML contains active or embedded content that is not allowed for conversion.")

def _assert_safe_image(path: Path) -> None:
    if Image is None:
        raise UploadSecurityError("Pillow is required for safe image validation.")

    try:
        with Image.open(path) as image:
            image.verify()
    except (UnidentifiedImageError, OSError) as exc:
        raise UploadSecurityError("Image could not be safely parsed.") from exc


def _assert_safe_text(path: Path) -> None:
    data = path.read_bytes()
    if b"\x00" in data:
        raise UploadSecurityError("Text file contains null bytes.")

    try:
        data.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise UploadSecurityError("Text file must be valid UTF-8.") from exc

    if data:
        control_chars = sum(1 for byte in data if byte < 32 and byte not in {9, 10, 13})
        if control_chars / len(data) > MAX_TEXT_CONTROL_CHAR_RATIO:
            raise UploadSecurityError("Text file contains too many control characters.")


def _assert_safe_media_container(path: Path, extension: str) -> None:
    allowed_formats = MEDIA_CONTAINER_FORMATS.get(extension)
    if not allowed_formats:
        raise UploadSecurityError("Unsupported media container.")

    # Confirm real local media before promotion from quarantine. A MIME alias or
    # a forged magic prefix cannot bypass this parser gate or malware scanning.
    try:
        result = subprocess.run(
            [
                "ffprobe", "-v", "error",
                "-protocol_whitelist", "file,pipe",
                "-format_whitelist", ",".join(sorted(allowed_formats)),
                "-show_entries", "format=format_name:stream=codec_type,codec_name,sample_rate,channels,width,height",
                "-of", "json", str(path),
            ],
            check=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            text=True,
            timeout=MEDIA_CONTAINER_PROBE_TIMEOUT_SECONDS,
        )
    except OSError as exc:
        raise UploadSecurityInfrastructureError(
            "ffprobe is required for authoritative media validation but is unavailable."
        ) from exc
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as exc:
        raise UploadSecurityError("Uploaded media could not be parsed safely.") from exc

    try:
        payload = json.loads(result.stdout)
        format_names = set(payload["format"]["format_name"].split(","))
        streams = payload["streams"]
    except (ValueError, TypeError, KeyError, AttributeError) as exc:
        raise UploadSecurityError("Uploaded media could not be parsed safely.") from exc
    if not allowed_formats.intersection(format_names) or not isinstance(streams, list):
        raise UploadSecurityError(f"File content does not match declared extension '{extension}'.")

    def positive(value: object) -> bool:
        try:
            return int(value) > 0
        except (TypeError, ValueError, OverflowError):
            return False

    usable_streams = [
        stream for stream in streams
        if isinstance(stream, dict)
        and stream.get("codec_type") in ("audio", "video")
        and isinstance(stream.get("codec_name"), str)
        and stream.get("codec_name") not in {"", "unknown"}
        and (
            stream.get("codec_type") == "audio"
            and positive(stream.get("sample_rate")) and positive(stream.get("channels"))
            or stream.get("codec_type") == "video"
            and positive(stream.get("width")) and positive(stream.get("height"))
        )
    ]
    if not usable_streams:
        raise UploadSecurityError("Uploaded media contains no usable audio or video stream.")
    expected_codec = {".mp3": "mp3", ".aac": "aac", ".flac": "flac"}.get(extension)
    if expected_codec and not any(
        stream.get("codec_type") == "audio" and stream.get("codec_name") == expected_codec
        for stream in usable_streams
    ):
        raise UploadSecurityError(f"File content does not match declared extension '{extension}'.")


__all__ = [
    "MalwareDetectedError",
    "MalwareScannerUnavailableError",
    "UploadSecurityError",
    "UploadSecurityInfrastructureError",
    "UploadSecurityVerdict",
    "validate_upload_file",
    "scan_with_malware_scanner",
    "sha256_file",
]


if __name__ == "__main__":
    if sys.argv[1:] == ["--check-clamd-databases"]:
        directory = Path(os.getenv("CLAMAV_DB_DIR", "/var/lib/clamav"))
        sys.exit(0 if all(_signature_versions(directory, name) for name in ("main", "daily")) else 1)
    if sys.argv[1:] == ["--check-clamd-ready"]:
        try:
            _require_repair_scanner_ready()
        except MalwareScannerUnavailableError:
            sys.exit(1)
        sys.exit(0)
    # Internal bounded worker only. No network calls or document logging.
    if len(sys.argv) != 3 or sys.argv[1] != "--validate-repaired-pdf":
        sys.exit(2)
    try:
        import resource
        resource.setrlimit(resource.RLIMIT_AS, (512 * 1024 * 1024, 512 * 1024 * 1024))
        resource.setrlimit(resource.RLIMIT_CPU, (20, 21))
        resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
        _validate_repaired_pdf(Path(sys.argv[2]))
    except Exception:
        sys.exit(2)
    sys.exit(0)

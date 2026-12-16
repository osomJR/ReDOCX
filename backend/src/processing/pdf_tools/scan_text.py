"""OCR and local raster repair used only by Edit PDF.

Recognition is an estimate, never a claim that the scan's original font was
recovered. Only selected OCR word regions are changed. Users must review the
generated PDF. Handwriting, stamps and artwork remain image content.
"""
from __future__ import annotations

from collections import OrderedDict, defaultdict
from contextlib import contextmanager
from contextvars import ContextVar
import re
from .edit_safety import checkpoint, verify_region
from functools import lru_cache
from io import StringIO
import csv
import os
import shutil
import subprocess
import threading
import time

import fitz
import numpy as np
from PIL import Image

_CACHE: OrderedDict[tuple, tuple[float, list[dict]]] = OrderedDict()
_CACHE_TTL_SECONDS = 120
_LOCK = threading.Lock()
_SLOTS = threading.BoundedSemaphore(2)
MAX_PIXELS = 12_000_000


class ScanTextError(ValueError):
    pass


_preferred = ContextVar("edit_ocr_language", default="auto")


@contextmanager
def ocr_language(language):
    if language != "auto" and (not re.fullmatch(r"[a-z]{3}(?:_[a-zA-Z]{3,8})?", language)
                               or language not in installed_languages()):
        raise ScanTextError("The selected OCR language is unavailable.")
    token = _preferred.set(language)
    try:
        yield
    finally:
        _preferred.reset(token)


@lru_cache(maxsize=1)
def installed_languages() -> tuple[str, ...]:
    binary = shutil.which("tesseract")
    if not binary:
        raise ScanTextError("OCR is unavailable: install Tesseract to edit scanned text.")
    try:
        result = subprocess.run([binary, "--list-langs"], capture_output=True,
                                text=True, check=True, timeout=5)
    except (OSError, subprocess.SubprocessError) as exc:
        raise ScanTextError("OCR language data is unavailable.") from exc
    return tuple(sorted(code for code in result.stdout.splitlines()[1:]
                        if re.fullmatch(r"[a-z]{3}(?:_[a-zA-Z]{3,8})?", code) and code != "osd"))


def _languages() -> str:
    if _preferred.get() != "auto":
        return _preferred.get()
    available = installed_languages()
    requested = os.getenv("REDOCX_EDIT_OCR_LANGUAGES", "eng+fra").split("+")
    chosen = [language for language in requested if language in available]
    if not chosen:
        raise ScanTextError("Install the OCR language data configured for Edit PDF.")
    return "+".join(chosen)


def needs_ocr(page: fitz.Page) -> bool:
    area = max(1, page.cropbox.get_area())
    # Logos and small photographs do not trigger recognition of a native page.
    images = page.get_image_info()
    # Small cards and partial scans may occupy only a few percent of a sheet.
    threshold = .005 if not page.get_text().strip() else .08
    if any(fitz.Rect(image["bbox"]).get_area() > area * threshold for image in images):
        return True
    return not page.get_text().strip() and len(page.get_drawings()) > 500


def recognize_lines(page: fitz.Page, checksum: str, native_rects: list[fitz.Rect]) -> list[dict]:
    if not needs_ocr(page):
        return []
    checkpoint()
    language = _languages()
    key = (checksum, page.number, language, tuple(tuple(rect) for rect in native_rects))
    with _LOCK:
        now = time.monotonic()
        for old_key, (expires, _) in list(_CACHE.items()):
            if expires <= now:
                del _CACHE[old_key]
        cached = _CACHE.get(key)
        if cached is not None:
            _CACHE.move_to_end(key)
            return cached[1]
    if not _SLOTS.acquire(blocking=False):
        raise ScanTextError("OCR is busy. Please retry shortly.")
    rotation = page.rotation
    try:
        page.set_rotation(0)
        # Choose a denser raster when a small scan sits on a large sheet.
        images = page.get_image_info()
        small = len(images) == 1 and fitz.Rect(images[0]["bbox"]).get_area() < page.rect.get_area() * .25
        scale = min(5.0 if small else 3.0, (MAX_PIXELS / max(1, page.rect.get_area())) ** 0.5)
        if scale < 0.5:
            raise ScanTextError("The scanned page is too large for safe OCR.")
        clip = (fitz.Rect(images[0]["bbox"]) & page.rect) if small else page.rect
        pix = page.get_pixmap(matrix=fitz.Matrix(scale, scale), clip=clip, alpha=False, annots=False)
        environment = {**os.environ, "OMP_THREAD_LIMIT": "1"}
        try:
            result = subprocess.run([shutil.which("tesseract"), "stdin", "stdout", "-l", language,
                                     "--psm", "11", "tsv"], input=pix.tobytes("png"),
                                    capture_output=True, check=True, timeout=40, env=environment)
        except (OSError, subprocess.SubprocessError) as exc:
            raise ScanTextError("Scanned text could not be recognized. Retry or use Add text / Whiteout.") from exc
        if len(result.stdout) > 4 * 1024 * 1024:
            raise ScanTextError("The OCR response exceeds the page safety limit.")
        groups: dict[tuple, list[dict]] = defaultdict(list)
        for row in csv.DictReader(StringIO(result.stdout.decode("utf-8", errors="replace")), delimiter="\t"):
            if row.get("level") != "5" or not row.get("text", "").strip():
                continue
            confidence = float(row["conf"])
            # Low-confidence detections are usually ornaments / handwriting.
            if confidence < 35:
                continue
            x, y, width, height = (float(row[field]) / scale for field in ("left", "top", "width", "height"))
            x += pix.x / scale
            y += pix.y / scale
            rect = fitz.Rect(x, y, x + width, y + height)
            if rect.is_empty or not page.rect.contains(rect):
                continue
            if any((rect & native).get_area() > rect.get_area() * 0.25 for native in native_rects):
                continue
            group = tuple(row[field] for field in ("block_num", "par_num", "line_num"))
            groups[group].append({"text": row["text"].strip(), "rect": tuple(rect), "confidence": confidence})
        lines = []
        for words in groups.values():
            # Preserve the OCR engine's within-line reading order, including RTL.
            rectangle = fitz.Rect(words[0]["rect"])
            for word in words[1:]:
                rectangle |= fitz.Rect(word["rect"])
            lines.append({"text": " ".join(word["text"] for word in words), "rect": tuple(rectangle),
                          "words": words, "confidence": round(sum(word["confidence"] for word in words) / len(words), 1),
                          "language": language})
        lines.sort(key=lambda line: (line["rect"][1], line["rect"][0]))
        with _LOCK:
            _CACHE[key] = (time.monotonic() + _CACHE_TTL_SECONDS, lines)
            while len(_CACHE) > 4:
                _CACHE.popitem(last=False)
        return lines
    finally:
        page.set_rotation(rotation)
        _SLOTS.release()


def draft_background(pixmap, words, scale):
    """Repair display pixels only. Publishing still verifies real PDF redaction."""
    if not words:
        return pixmap.tobytes("png")
    try:
        import cv2
    except ImportError as exc:
        raise ScanTextError("Scanned editing requires opencv-python-headless.") from exc
    from io import BytesIO
    rgb = np.frombuffer(pixmap.samples, np.uint8).reshape(pixmap.height, pixmap.width, 3).copy()
    # Limit inpainting to local patches. Avoid creating hundreds of temporary
    # image XObjects and redaction annotations during a page inspection.
    cost = 0
    for word in words:
        x0,y0,x1,y1 = tuple((word * fitz.Matrix(scale,scale)).irect)
        left,top = max(0,x0-4),max(0,y0-4)
        right,bottom = min(pixmap.width,x1+4),min(pixmap.height,y1+4)
        crop = rgb[top:bottom,left:right]
        if not crop.size:
            continue
        cost += crop.shape[0]*crop.shape[1]
        if cost > MAX_PIXELS:
            raise ScanTextError("The scan exceeds the draft repair budget.")
        mask = np.zeros(crop.shape[:2],np.uint8)
        mask[max(0,y0-top):y1-top,max(0,x0-left):x1-left] = 255
        crop[:] = cv2.inpaint(crop,mask,3,cv2.INPAINT_TELEA)
    output = BytesIO()
    Image.fromarray(rgb).save(output,format="PNG")
    return output.getvalue()


def erase_scan_words(page: fitz.Page, rectangles: list[fitz.Rect]) -> None:
    """Remove selected scan pixels and restore their local paper background.

    MuPDF redaction removes the source pixels, rather than hiding recoverable
    content behind an opaque box. Local inpainting fills the remaining paper;
    pixels outside the selected OCR word rectangles are not replaced.
    """
    if not rectangles:
        return
    if len(rectangles) > 1024:
        raise ScanTextError("Too many words to repair in one selection.")
    try:
        import cv2
    except ImportError as exc:
        raise ScanTextError("Scanned editing requires opencv-python-headless.") from exc
    scale = min(3.0, (MAX_PIXELS / max(1, page.rect.get_area())) ** 0.5)
    pix = page.get_pixmap(matrix=fitz.Matrix(scale, scale), alpha=False, annots=False)
    rgb = np.frombuffer(pix.samples, np.uint8).reshape(pix.height, pix.width, pix.n).copy()[:, :, :3]
    patches = []
    for rectangle in rectangles:
        rect = fitz.Rect(rectangle) & page.rect
        if rect.is_empty:
            continue
        # A few paper pixels around the detected glyphs provide the fill colour.
        outer = (rect + (-2, -2, 2, 2)) & page.rect
        x0, y0 = max(0, int(outer.x0 * scale)), max(0, int(outer.y0 * scale))
        x1, y1 = min(pix.width, int(outer.x1 * scale + 1)), min(pix.height, int(outer.y1 * scale + 1))
        crop = rgb[y0:y1, x0:x1].copy()
        if not crop.size:
            continue
        mask = np.zeros(crop.shape[:2], dtype=np.uint8)
        a, b = max(0, int(rect.x0 * scale) - x0), max(0, int(rect.y0 * scale) - y0)
        c, d = min(crop.shape[1], int(rect.x1 * scale + 1) - x0), min(crop.shape[0], int(rect.y1 * scale + 1) - y0)
        mask[b:d, a:c] = 255
        repaired = cv2.inpaint(crop, mask, 3, cv2.INPAINT_TELEA)
        # Only the selected word rectangle is copied back into the PDF.
        image = Image.fromarray(repaired[b:d, a:c])
        from io import BytesIO
        data = BytesIO()
        image.save(data, format="PNG")
        patches.append((rect, data.getvalue()))
    if len(patches) != len(rectangles):
        raise ScanTextError("Some scanned words could not be removed safely.")
    checkpoint()
    with verify_region(page, rectangles):
        _apply_repairs(page, patches)


def _apply_repairs(page, patches):
    for rect, _data in patches:
        page.add_redact_annot(rect, fill=None, cross_out=False)
    page.apply_redactions(images=fitz.PDF_REDACT_IMAGE_PIXELS,
                          graphics=fitz.PDF_REDACT_LINE_ART_REMOVE_IF_COVERED,
                          text=fitz.PDF_REDACT_TEXT_REMOVE)
    for rect, data in patches:
        page.insert_image(rect, stream=data, keep_proportion=False, overlay=True)


def prune_expired() -> None:
    """Release expired OCR text from process memory on the existing retention sweep."""
    with _LOCK:
        now = time.monotonic()
        for key, (expires, _) in list(_CACHE.items()):
            if expires <= now:
                del _CACHE[key]

"""Resource limits, cooperative cancellation and independent edit checks."""
from __future__ import annotations

from collections import Counter
from contextlib import contextmanager
from contextvars import ContextVar
import math

import fitz
import numpy as np

MAX_OUTPUT_BYTES = 250 * 1024 * 1024
MAX_PAGES = 1000
MAX_PIXEL_WORK = 1_200_000_000
_progress = ContextVar("edit_progress", default=None)


class EditCancelled(ValueError):
    pass


@contextmanager
def reporting(callback):
    token = _progress.set(callback)
    try:
        yield
    finally:
        _progress.reset(token)


def checkpoint(stage=None):
    callback = _progress.get()
    if callback:
        callback(stage)


def preflight(document, operations):
    if document.page_count > MAX_PAGES:
        raise ValueError(f"Edit PDF supports at most {MAX_PAGES} pages.")
    counts = Counter(int(op.page_number) - 1 for op in operations)
    if max(counts.values(), default=0) > 250:
        raise ValueError("Split edits into batches of 250 changes per page or fewer.")
    work = 0
    for index, page in enumerate(document):
        checkpoint()
        w, h = page.rect.width, page.rect.height
        if not all(math.isfinite(v) and 0 < v <= 100_000 for v in (w, h)):
            raise ValueError("The page dimensions exceed safe editing limits.")
        work += min(4 * w * h, 8_000_000) * 2 + min(w * h, 8_000_000) * counts[index]
        if work > MAX_PIXEL_WORK:
            raise ValueError("This document exceeds the verification budget. Split it before editing.")
        # Check dimensions without decoding embedded pixels for hash comparisons.
        images = page.get_image_info()
        if sum(im["width"] * im["height"] for im in images) > 100_000_000:
            raise ValueError("The embedded images exceed the page decoding budget.")


def _render(page):
    width, height = page.rect.width, page.rect.height
    # At low zoom MuPDF can subsample a JPEG in its decoder, whereas the
    # lossless stream produced by redaction is resampled after decoding. Use
    # the same full decode for both comparisons where the pixel budget allows.
    scale = min(5.0, math.sqrt(12_000_000 / (width * height)), 8192 / max(width, height))
    if scale < 0.25:
        raise ValueError("This page is too large for a reliable region comparison.")
    pix = page.get_pixmap(matrix=fitz.Matrix(scale, scale), colorspace=fitz.csRGB, annots=False)
    return scale, np.frombuffer(pix.samples, np.uint8).reshape(pix.height, pix.width, 3)


def _bounds(rect, scale, shape, margin):
    x0, y0, x1, y1 = tuple(rect)
    return (slice(max(0, math.floor(y0 * scale) - margin), min(shape[0], math.ceil(y1 * scale) + margin)),
            slice(max(0, math.floor(x0 * scale) - margin), min(shape[1], math.ceil(x1 * scale) + margin)))


@contextmanager
def verify_region(page, rectangles, *, white=False):
    """Check visible pixels outside a bounded antialiasing fringe and extracted text."""
    from .edit import _text_characters
    regions = [fitz.Rect(r) & page.rect for r in rectangles]
    if not regions or any(r.is_empty for r in regions):
        raise ValueError("Select a non-empty area inside this page.")
    if len(regions) > 1024:
        raise ValueError("Split this scan into smaller edits.")
    for path in page.get_drawings():
        pad = max(0.25, (path.get("width") or 0) / 2)
        box = fitz.Rect(path["rect"]) + (-pad, -pad, pad, pad)
        if not white and path.get("fill") is not None and box.contains(page.rect):
            continue
        if any(r.intersects(box) for r in regions) and (not white or not any(r.contains(box) for r in regions)):
            raise ValueError("The selection crosses artwork. Select a region clear of overlapping graphics.")
    before = Counter(_text_characters(page))
    targets = Counter()
    for item, count in before.items():
        box = fitz.Rect(item[1])
        if any(r.intersects(box) for r in regions):
            if white and item[0].strip() and not any((r + (-0.5, -0.5, 0.5, 0.5)).contains(box) for r in regions):
                raise ValueError("Whiteout must fully cover each affected character.")
            targets[item] = count
    if not white:
        for trace in page.get_texttrace():
            if trace.get("type") != 3 and trace.get("opacity", 1) > 0 and any(
                r.intersects(fitz.Rect(char[3])) for char in trace["chars"] for r in regions
            ):
                raise ValueError("The scanned words overlap native text. Refine the selection.")
    scale, original = _render(page)
    yield
    if Counter(_text_characters(page)) != before - targets:
        raise ValueError("The selected text could not be removed without changing surrounding text.")
    _, after = _render(page)
    changed = original[:,:,0] != after[:,:,0]
    for channel in (1,2):
        changed |= original[:,:,channel] != after[:,:,channel]
    for rect in regions:
        inside = _bounds(rect, scale, changed.shape, -2)
        if white:
            if not after[inside].size or np.any(after[inside] < 252):
                raise ValueError("The selected region could not be verified as white.")
            if not np.any(changed[inside]) and not targets:
                raise ValueError("no_target_found: the selected region is already white.")
        elif not np.any(changed[_bounds(rect, scale, changed.shape, 0)]):
            raise ValueError("The scan repair did not change the selected words.")
    for rect in regions:
        changed[_bounds(rect, scale, changed.shape, 3)] = False
    if np.any(changed):
        raise ValueError("The removal changed pixels outside the selected area.")


def verify_addition(page, op, operation, before, after, rect):
    """Require the requested object, beyond a generic difference in page state."""
    if op in {"add_signature", "add_comment", "highlight"}:
        expected = {"add_signature": fitz.PDF_ANNOT_STAMP, "add_comment": fitz.PDF_ANNOT_TEXT,
                    "highlight": fitz.PDF_ANNOT_HIGHLIGHT}[op]
        if after["annotations"][:-1] != before["annotations"] or len(after["annotations"]) != len(before["annotations"]) + 1:
            raise ValueError("Existing annotations changed unexpectedly.")
        ann = list(page.annots())[-1]
        if ann.type[0] != expected or not ann.rect.intersects(rect):
            raise ValueError("The requested annotation could not be placed at this location.")
        if op == "add_comment" and ann.info["content"] != operation.comment.strip():
            raise ValueError("The comment text did not survive PDF encoding.")
        if op == "add_signature":
            pix = ann.get_pixmap(matrix=fitz.Matrix(min(2, 2048 / max(rect.width, rect.height)),
                                                   min(2, 2048 / max(rect.width, rect.height))), alpha=True)
            pixels = np.frombuffer(pix.samples, np.uint8).reshape(-1, pix.n)
            if not np.any((pixels[:, -1] > 15) & (np.min(pixels[:, :3], axis=1).astype(int) + 8 < pixels[:, -1])):
                raise ValueError("The signature has no visible ink. Use a darker image or draw again.")
    elif op in {"add_shape", "draw"}:
        added = after["drawings"][len(before["drawings"]):]
        if not added or not any((fitz.Rect(d["rect"]) + (-1,-1,1,1)).intersects(rect) for d in added):
            raise ValueError("The drawing could not be verified at the requested position.")
    elif op == "add_image":
        added = Counter(after["images"]) - Counter(before["images"])
        if not any(fitz.Rect(box).intersects(rect) for box, digest in added):
            raise ValueError("The image could not be verified at the requested position.")
    elif op in {"add_text", "replace_text"} and getattr(operation, "link_url", None):
        if not any(link.get("uri") == operation.link_url and fitz.Rect(link["from"]).intersects(rect)
                   for link in page.get_links()):
            raise ValueError("The text link could not be verified.")


"""Resource limits, cooperative cancellation and independent edit checks."""
from __future__ import annotations

from collections import Counter, defaultdict
from contextlib import contextmanager
from contextvars import ContextVar
import json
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


def subtract_characters(actual, expected):
    """Subtract glyphs one-to-one, allowing tiny PDF rewrite roundoff in points."""
    extra = actual - expected
    missing = expected - actual
    if not missing:
        return extra
    # Do not round both pages more coarsely. Nearly identical coordinates
    # can still fall on opposite sides of a rounding boundary.
    cells = defaultdict(list)
    for char, box in extra:
        cells[char, math.floor(box[0] * 100), math.floor(box[1] * 100)].append(box)
    for char, box in missing.elements():
        x, y = math.floor(box[0] * 100), math.floor(box[1] * 100)
        match = next((candidate for i in (x, x-1, x+1) for j in (y, y-1, y+1)
                      for candidate in cells.get((char, i, j), ())
                      if extra[char, candidate] and all(abs(a-b) <= .005 for a,b in zip(box, candidate))), None)
        if match is None:
            # Extraction can infer or suppress a space at a line boundary
            # when MuPDF rewrites the positioning instructions.
            if not char.isspace():
                return None
        else:
            extra[char, match] -= 1
    return +extra


def same_characters(actual, expected):
    extra = subtract_characters(actual, expected)
    return extra is not None and all(char.isspace() for char, _ in extra)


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


def overlaps_native_text(traces, regions):
    """Use the same visible text test during scan inspection and removal."""
    for trace in traces:
        if trace.get("type") == 3 or trace.get("opacity", 1) <= 0:
            continue
        span = fitz.Rect(trace["bbox"])
        for region in regions:
            if span.intersects(region) and any(region.intersects(fitz.Rect(c[3])) for c in trace["chars"]):
                return True
    return False


@contextmanager
def verify_region(page, rectangles, *, white=False, text_targets=None):
    """Check visible pixels outside a bounded antialiasing fringe and extracted text."""
    from .edit import _text_characters
    from .source_text import SourceTextError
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
            raise SourceTextError("EDIT_PROTECTED_REGION", "The selection crosses artwork. Select a region clear of overlapping graphics.")
    before = Counter(_text_characters(page))
    targets = text_targets
    if targets is None:
        targets = Counter({item: count for item, count in before.items()
                           if any(r.intersects(fitz.Rect(item[1])) for r in regions)})
    if not white and overlaps_native_text(page.get_texttrace(), regions):
        raise SourceTextError("SOURCE_OVERLAPPING_TEXT", "The scanned words overlap native text. Refine the selection.")
    scale, original = _render(page)
    # A low-resolution scan can have fewer pixels than the verification
    # render. Redaction rounds outwards to whole source pixels. Bound that
    # fringe to one source pixel and at most one point on the page.
    scan_images = []
    if not white:
        for image in page.get_image_info():
            box = fitz.Rect(image["bbox"])
            pixel = max(box.width / max(1, image["width"]), box.height / max(1, image["height"]))
            if pixel * scale > 3:
                scan_images.append((box, math.ceil(min(1, pixel) * scale)))
    yield
    if not same_characters(Counter(_text_characters(page)), before - targets):
        raise SourceTextError("EDIT_WHITEOUT_SELECTION" if white else "EDIT_TEXT_SELECTION",
                              "The selected text could not be removed without changing surrounding text.")
    _, after = _render(page)
    changed = original[:,:,0] != after[:,:,0]
    for channel in (1,2):
        changed |= original[:,:,channel] != after[:,:,channel]
    for rect in regions:
        inside = _bounds(rect, scale, changed.shape, -2)
        if white:
            if not after[inside].size or np.any(after[inside] < 252):
                raise SourceTextError("EDIT_WHITEOUT_SELECTION", "The selected region could not be verified as white.")
            if not np.any(changed[inside]) and not targets:
                raise SourceTextError("EDIT_WHITEOUT_EMPTY", "no_target_found: the selected region is already white.")
        elif not np.any(changed[_bounds(rect, scale, changed.shape, 0)]):
            raise ValueError("The scan repair did not change the selected words.")
    for rect in regions:
        fringe = max((pad for box, pad in scan_images if box.contains(rect)), default=3)
        changed[_bounds(rect, scale, changed.shape, max(3, fringe))] = False
    if np.any(changed):
        raise SourceTextError("EDIT_WHITEOUT_SELECTION" if white else "EDIT_TEXT_SELECTION",
                              "The removal changed pixels outside the selected area.")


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
        # Annotation appearances are painted *after* the page contents.
        # A new path may therefore precede existing paths and renumber them.
        # Compare each path once, preserving duplicate counts.
        def path_key(path):
            return json.dumps({k: v for k, v in path.items() if k != "seqno"}, sort_keys=True)

        previous = Counter(path_key(path) for path in before["drawings"])
        added = []
        for path in after["drawings"]:
            key = path_key(path)
            if previous[key]:
                previous[key] -= 1
            else:
                added.append(path)
        if any(previous.values()):
            raise ValueError("An existing drawing changed during placement.")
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


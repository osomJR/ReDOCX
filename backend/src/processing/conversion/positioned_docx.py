"""Editable Word layout for pages that cannot be represented by flowing paragraphs."""

from __future__ import annotations

import csv
import io
import math
import os
import re
import subprocess
import unicodedata
from bisect import bisect_left, bisect_right
from collections import Counter
from dataclasses import dataclass
from functools import lru_cache
from itertools import groupby
from pathlib import Path
from tempfile import TemporaryDirectory

import fitz
import numpy as np
from docx import Document
from docx.enum.section import WD_ORIENT, WD_SECTION
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from docx.opc.part import Part
from docx.opc.packuri import PackURI
from docx.oxml.shape import CT_Inline
from docx.shared import Pt, RGBColor
from docx.text.paragraph import Paragraph
from PIL import Image, ImageChops, ImageFont


class ReconstructionError(ValueError):
    pass


@dataclass
class Line:
    text: str
    box: fitz.Rect
    origin: fitz.Point
    size: float
    family: str
    bold: bool = False
    italic: bool = False
    color: int = 0
    direction: int = 0
    target: str = ""


@dataclass
class PageAudit:
    ocr_text: str
    visible_text: str
    decorations: list[fitz.Rect]
    locations: list[tuple[str, fitz.Rect]]

    @property
    def text(self):
        return self.visible_text + "\n" + self.ocr_text


def _image(page, dpi, *, gray=False):
    # Bound both raster allocation and Tesseract work on unusually large pages.
    scale = min(dpi / 72, math.sqrt(15_000_000 / max(1, page.rect.get_area())),
                6000 / max(page.rect.width, page.rect.height))
    pix = page.get_pixmap(matrix=fitz.Matrix(scale, scale), colorspace=fitz.csGRAY if gray else fitz.csRGB, alpha=False)
    return Image.frombytes("L" if gray else "RGB", (pix.width, pix.height), pix.samples), scale


def _pixels(rect, scale, image):
    return (max(0, min(image.width, math.floor(rect.x0 * scale))),
            max(0, min(image.height, math.floor(rect.y0 * scale))),
            max(0, min(image.width, math.ceil(rect.x1 * scale))),
            max(0, min(image.height, math.ceil(rect.y1 * scale))))


def _font_family(name, families):
    base = re.sub(r"^[A-Z]{6}\+", "", name)
    family = families.get(base, base)
    family = re.sub(r"(?:,|[- ](?:Bold|Italic|Oblique|Regular)).*$", "", family, flags=re.I)
    return family or "Arial"


@lru_cache(maxsize=256)
def _font(family, bold, italic):
    style = ("Bold" if bold else "") + (" Italic" if italic else "")
    try:
        result = subprocess.run(["fc-match", "-f", "%{file}", "--", family + (":style=" + style.strip() if style else "")],
                                capture_output=True, text=True, timeout=3, check=True)
        return ImageFont.truetype(result.stdout, 100)
    except (OSError, ValueError, subprocess.SubprocessError):
        return ImageFont.truetype("DejaVuSans.ttf", 100)


class _ImageFile(Part):
    """The OPC writer requests one part at a time. Keep prior pages off the worker heap."""

    def __init__(self, path, package):
        super().__init__(PackURI("/word/media/" + path.name), "image/png", package=package)
        self.path = path

    @property
    def blob(self):
        return self.path.read_bytes()


def _positioned_picture(paragraph, image, rect, *, behind, ident, directory, target=""):
    path = directory / f"image-{ident}.png"
    image.save(path, format="PNG")
    part = _ImageFile(path, paragraph.part.package)
    rid = paragraph.part.relate_to(part, RT.IMAGE)
    inline = CT_Inline.new_pic_inline(ident, rid, path.name, Pt(rect.width), Pt(rect.height))
    anchor = _anchor(rect, ident, behind)
    frame = anchor.find(qn("wp:docPr"))
    if target:
        link = OxmlElement("a:hlinkClick")
        link.set(qn("r:id"), paragraph.part.relate_to(target, RT.HYPERLINK, is_external=True))
        frame.append(link)
    anchor.append(inline.graphic)
    drawing = OxmlElement("w:drawing")
    drawing.append(anchor)
    paragraph.add_run()._r.append(drawing)


def _anchor(rect, ident, behind):
    def to_emu(points):
        return round(points * 12700)

    return parse_xml(f'''<wp:anchor {nsdecls('wp', 'a')} distT="0" distB="0" distL="0" distR="0"
        simplePos="0" relativeHeight="{0 if behind else ident + 1}" behindDoc="{int(behind)}"
        locked="0" layoutInCell="0" allowOverlap="1">
        <wp:simplePos x="0" y="0"/>
        <wp:positionH relativeFrom="page"><wp:posOffset>{to_emu(rect.x0)}</wp:posOffset></wp:positionH>
        <wp:positionV relativeFrom="page"><wp:posOffset>{to_emu(rect.y0)}</wp:posOffset></wp:positionV>
        <wp:extent cx="{max(1,to_emu(rect.width))}" cy="{max(1,to_emu(rect.height))}"/>
        <wp:wrapNone/><wp:docPr id="{ident}" name="Object {ident}"/><wp:cNvGraphicFramePr/>
        </wp:anchor>''')


def _add_line(paragraph, line, ident):
    size = max(1, min(300, round(line.size * 2) / 2))
    advance = line.box.width if line.direction == 0 else line.box.height
    width = advance + max(3, size * 0.45)
    height = 1.5 * size
    if line.direction == 0:
        x, y = line.origin.x, line.origin.y - size * .80
        vert = "horz"
    elif line.direction == -90:
        x, y = line.origin.x - size * .80, line.origin.y - width
        width, height = height, width
        vert = "vert270"
    else:
        x, y = line.origin.x - height + size * .80, line.origin.y
        width, height = height, width
        vert = "vert"
    rect = fitz.Rect(x, y, x + width, y + height)
    anchor = _anchor(rect, ident, False)
    shape_ns = "http://schemas.microsoft.com/office/word/2010/wordprocessingShape"
    graphic = parse_xml(f'''<a:graphic {nsdecls('a', 'w')} xmlns:wps="{shape_ns}">
       <a:graphicData uri="{shape_ns}"><wps:wsp><wps:cNvSpPr txBox="1"/><wps:spPr>
       <a:xfrm><a:off x="0" y="0"/><a:ext cx="{round(width*12700)}" cy="{round(height*12700)}"/></a:xfrm>
       <a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></wps:spPr>
       <wps:txbx><w:txbxContent><w:p/></w:txbxContent></wps:txbx>
       <wps:bodyPr vert="{vert}" lIns="0" tIns="0" rIns="0" bIns="0" anchor="t" wrap="none"><a:noAutofit/></wps:bodyPr>
       </wps:wsp></a:graphicData></a:graphic>''')
    drawing = OxmlElement("w:drawing")
    drawing.append(anchor)
    anchor.append(graphic)
    paragraph.add_run()._r.append(drawing)
    text = Paragraph(next(graphic.iter(qn("w:p"))), paragraph._parent)
    fmt = text.paragraph_format
    fmt.space_before = fmt.space_after = Pt(0)
    fmt.line_spacing = Pt(size)
    run = text.add_run(line.text)
    run.bold, run.italic = line.bold, line.italic
    run.font.name, run.font.size = line.family, Pt(size)
    run.font.color.rgb = RGBColor.from_string(f"{line.color & 0xffffff:06X}")
    properties = run._r.get_or_add_rPr()
    for name in ("eastAsia", "cs"):
        properties.rFonts.set(qn("w:" + name), line.family)
    measured = _font(line.family, line.bold, line.italic).getlength(line.text) * size / 100
    if measured > 0:
        scale = max(10, min(600, round(100 * advance / measured)))
        stretch = OxmlElement("w:w")
        stretch.set(qn("w:val"), str(scale))
        properties.insert_element_before(stretch, "w:sz", "w:szCs")
    if line.target:
        link = OxmlElement("w:hyperlink")
        link.set(qn("r:id"), paragraph.part.relate_to(line.target, RT.HYPERLINK, is_external=True))
        link.append(run._r)
        text._p.append(link)


def _native_lines(page, families, original, empty, scale, links, decorations):
    flags = fitz.TEXTFLAGS_TEXT & ~fitz.TEXT_PRESERVE_LIGATURES
    delta = ImageChops.difference(original, empty).convert("L")
    for block in page.get_text("rawdict", flags=flags)["blocks"]:
        for row in block.get("lines", ()):
            angle = round(math.degrees(math.atan2(row["dir"][1], row["dir"][0])))
            # Keep oblique lettering (typically a seal or watermark) in the artwork.
            if angle not in (0, -90, 90) or row.get("wmode"):
                decorations.append(fitz.Rect(row["bbox"]) & page.rect)
                continue
            for span in row["spans"]:
                if not span.get("alpha", 255) or not span.get("char_flags", 16) & 24:
                    continue
                def target(char):
                    box = fitz.Rect(char["bbox"])
                    center = (box.tl + box.br) * .5
                    return next((url for area, url in links if center in area), "")
                for url, group in groupby(span["chars"], key=target):
                    chars = list(group)
                    # Word shape boxes cannot reproduce glyphs outside the displayed page.
                    chars = [c for c in chars if fitz.Rect(c["bbox"]).intersects(page.rect)]
                    while chars and chars[0]["c"].isspace():
                        chars = chars[1:]
                    while chars and chars[-1]["c"].isspace():
                        chars.pop()
                    if not chars:
                        continue
                    # A nonprinting layer or an opaque cover does not constitute visible text.
                    # Check each word, so a partially obscured line never resurrects covered words.
                    visible = []
                    for space, part in groupby(chars, key=lambda c: c["c"].isspace()):
                        word = list(part)
                        if not space and any(
                            c["c"].isalnum() and not delta.crop(_pixels(fitz.Rect(c["bbox"]), scale, original)).getbbox()
                            for c in word
                        ):
                            if visible:
                                yield from _native_segment(visible, span, families, angle, url)
                                visible = []
                            continue
                        visible += word
                    yield from _native_segment(visible, span, families, angle, url)


def _native_segment(chars, span, families, angle, url):
    while chars and chars[-1]["c"].isspace():
        chars.pop()
    while chars and chars[0]["c"].isspace():
        chars = chars[1:]
    if not chars:
        return
    text = "".join(c["c"] for c in chars)
    box = fitz.Rect(chars[0]["bbox"])
    for c in chars[1:]:
        box |= fitz.Rect(c["bbox"])
    if box.is_empty or not text.strip():
        return
    yield Line(text, box, fitz.Point(chars[0]["origin"]), span["size"],
               _font_family(span["font"], families), bool(span["flags"] & 16),
               bool(span["flags"] & 2), span["color"], angle, url)


def _ocr_words(image, lang, dpi, psm):
    stream = io.BytesIO()
    image.save(stream, format="PNG")
    try:
        process = subprocess.run(["tesseract", "stdin", "stdout", "-l", lang, "--dpi", str(dpi),
                                  "--psm", str(psm), "tsv"], input=stream.getvalue(), capture_output=True,
                                 timeout=90, check=True, env={**os.environ, "OMP_THREAD_LIMIT": "1"})
    except (OSError, subprocess.SubprocessError) as exc:
        raise ReconstructionError("OCR could not read a PDF page with the configured language.") from exc
    rows = csv.DictReader(io.StringIO(process.stdout.decode("utf-8", "replace")), delimiter="\t",
                          quoting=csv.QUOTE_NONE)
    words = []
    for row in rows:
        text = row["text"].strip() if row["text"] else ""
        if row["level"] != "5" or not text or float(row["conf"]) < 42:
            continue
        x, y, width, height = (int(row[k]) for k in ("left", "top", "width", "height"))
        if width > 0 and height > 0:
            key = (row["block_num"], row["par_num"], row["line_num"])
            words.append((key, text, (x, y, x + width, y + height)))
    return words


def _erase_ink(image, box):
    """Interpolate local paper colour across OCR strokes, retaining the surrounding artwork."""
    x0, y0, x1, y1 = box
    margin = 2
    x0, y0 = max(0, x0 - 1), max(0, y0 - 1)
    x1, y1 = min(image.width, x1 + 1), min(image.height, y1 + 1)
    if x1 <= x0 or y1 <= y0:
        return 0
    patch = np.asarray(image.crop((x0, y0, x1, y1)), dtype=np.float32)
    # Neighbor colours along both axes preserve gradients and patterned paper better than a white rectangle.
    top = np.asarray(image.crop((x0, max(0, y0-margin), x1, max(1, y0))), dtype=np.float32).mean(axis=0)
    bottom = np.asarray(image.crop((x0, min(image.height-1, y1), x1, min(image.height, y1+margin))), dtype=np.float32).mean(axis=0)
    left = np.asarray(image.crop((max(0, x0-margin), y0, max(1, x0), y1)), dtype=np.float32).mean(axis=1)
    right = np.asarray(image.crop((min(image.width-1, x1), y0, min(image.width, x1+margin), y1)), dtype=np.float32).mean(axis=1)
    fy = np.linspace(0, 1, y1-y0)[:, None, None]
    fx = np.linspace(0, 1, x1-x0)[None, :, None]
    vertical = top * (1-fy) + bottom * fy
    horizontal = left[:, None] * (1-fx) + right[:, None] * fx
    vt = 4 + abs(top-bottom).mean(axis=1)[None, :, None]
    ht = 4 + abs(left-right).mean(axis=1)[:, None, None]
    paper = (vertical * ht + horizontal * vt) / (ht + vt)
    contrast = abs(patch-paper).max(axis=2)
    ink = patch[contrast >= max(15, np.percentile(contrast, 90))]
    color = np.median(ink, axis=0) if len(ink) else np.zeros(3)
    corrected = np.where((contrast > 10)[:, :, None], paper, patch)
    image.paste(Image.fromarray(corrected.clip(0, 255).astype("uint8")), (x0, y0))
    r, g, b = (int(v) for v in color)
    return (r << 16) | (g << 8) | b


def _ocr_lines(graphics, scale, ocr_image, ocr_scale, language):
    dpi = max(70, round(72 * ocr_scale))
    words = _ocr_words(ocr_image, language, dpi, 3)
    if sum(len(word) for _, word, _ in words) < 80:
        sparse = _ocr_words(ocr_image, language, dpi, 11)
        if sum(len(word) for _, word, _ in sparse) > sum(len(word) for _, word, _ in words):
            words = sparse
    for _, items in groupby(words, key=lambda word: word[0]):
        row = list(items)
        heights = [item[2][3] - item[2][1] for item in row]
        height = float(np.median(heights)) / ocr_scale
        size = max(1, height / .71)
        base = float(np.median([w[2][3] for w in row])) / ocr_scale - .035 * size
        # Break widely separated fields on the same OCR row into independent Word boxes.
        group = []
        for _, word, coords in row:
            rect = fitz.Rect(*(v / ocr_scale for v in coords))
            color = _erase_ink(graphics, _pixels(rect, scale, graphics))
            if group and rect.x0 - group[-1][1].x1 > max(1.75 * size, 4):
                yield _ocr_line(group, base, size)
                group = []
            group.append((word, rect, color))
        if group:
            yield _ocr_line(group, base, size)


def _ocr_line(group, baseline, size):
    box = fitz.Rect(group[0][1])
    for _, rect, _ in group[1:]:
        box |= rect
    colors = np.array([[(n >> 16) & 255, (n >> 8) & 255, n & 255] for _, _, n in group])
    r, g, b = (int(n) for n in np.median(colors, axis=0))
    return Line(" ".join(word for word, _, _ in group), box, fitz.Point(box.x0, baseline), size,
                "Arial", color=(r << 16) | (g << 8) | b)


def needs_ocr(page):
    images = page.get_image_info()
    native = [s for b in page.get_text("dict", flags=fitz.TEXTFLAGS_TEXT)["blocks"]
              for row in b.get("lines", ()) for s in row["spans"]
              if s.get("alpha", 255) and s.get("char_flags", 16) & 24 and s["text"].strip()]
    if not native:
        return bool(images) or any(kind in {"fill-path", "stroke-path", "fill-shade"} for kind, _ in page.get_bboxlog())
    if not images:
        return False
    late_image = None
    for item in images:
        box = fitz.Rect(item["bbox"]) & (page.rect * page.derotation_matrix)
        if box.get_area() >= .22 * page.rect.get_area() and min(item["width"], item["height"]) >= 220:
            if sum(len(s["text"]) for s in native if box.contains(fitz.Rect(s["bbox"]))) < 50:
                return True
            if late_image is None:
                # A final opaque scan can cover a completely different native text layer.
                ops = page.get_bboxlog()
                seen_text = False
                late_image = []
                for kind, bounds in ops:
                    if kind in ("fill-text", "stroke-text"):
                        seen_text = True
                    elif seen_text and kind == "fill-image":
                        late_image.append(fitz.Rect(bounds))
            if any((area & box).get_area() >= .9 * box.get_area() for area in late_image):
                return True
    return False


def write(source, destination, font_families, *, graphics_dpi, ocr_dpi, language, minimum_chars):
    document = Document()
    audits = []
    fonts = {}
    ident = 1
    with TemporaryDirectory(prefix="word-media-", dir=destination.parent) as temp, fitz.open(source) as pdf:
        directory = Path(temp)
        for index in range(len(pdf)):
            # Normalize rotation on a private one-page copy, keeping all subsequent coordinates in display space.
            with fitz.open() as working:
                working.insert_pdf(pdf, from_page=index, to_page=index)
                page = working[0]
                if page.rotation:
                    page.remove_rotation()
                    page = working.reload_page(page)
                links = [(fitz.Rect(link["from"]) & page.rect, link["uri"])
                         for link in page.get_links() if link.get("uri")]
                decorations = []
                families = font_families(pdf[index], fonts)  # Font xrefs belong to the source document.
                original, scale = _image(page, max(96, graphics_dpi))
                ocr = needs_ocr(page)
                with fitz.open() as clean:
                    clean.insert_pdf(working)
                    bg = clean[0]
                    bg.add_redact_annot(bg.rect, fill=False, cross_out=False)
                    bg.apply_redactions(images=0, graphics=0, text=0)
                    empty, _ = _image(bg, max(96, graphics_dpi))
                    native = list(_native_lines(page, families, original, empty, scale, links, decorations))
                    artwork = original.copy()
                    for line in native:
                        box = _pixels(line.box, scale, artwork)
                        artwork.paste(empty.crop(box), box)
                    recognized = []
                    if ocr:
                        del original, empty
                        ocr_image, ocr_scale = _image(bg, max(96, ocr_dpi), gray=True)
                        recognized = list(_ocr_lines(artwork, scale, ocr_image, ocr_scale, language))
                        del ocr_image
                lines = sorted(native + recognized, key=lambda item: (round(item.box.y0, 1), item.box.x0))
                section = document.add_section(WD_SECTION.NEW_PAGE) if index else document.sections[0]
                section.orientation = WD_ORIENT.LANDSCAPE if page.rect.width > page.rect.height else WD_ORIENT.PORTRAIT
                section.page_width, section.page_height = Pt(page.rect.width), Pt(page.rect.height)
                section.left_margin = section.right_margin = section.top_margin = section.bottom_margin = Pt(0)
                section.header_distance = section.footer_distance = Pt(0)
                container = document.add_paragraph()
                container.paragraph_format.line_spacing = Pt(1)
                container.paragraph_format.space_before = container.paragraph_format.space_after = Pt(0)
                crop = ImageChops.difference(artwork, Image.new("RGB", artwork.size, "white")).getbbox()
                if crop:
                    rect = fitz.Rect(*(v/scale for v in crop)) & page.rect
                    _positioned_picture(container, artwork.crop(crop), rect, behind=True, ident=ident, directory=directory)
                    ident += 1
                for line in lines:
                    _add_line(container, line, ident)
                    ident += 1
                for rect, target in links:
                    if not rect.is_empty and not any(line.target == target and line.box.intersects(rect) for line in native):
                        _positioned_picture(container, Image.new("RGBA", (1,1), (255,255,255,0)),
                                            rect, behind=False, ident=ident, directory=directory, target=target)
                        ident += 1
                audits.append(PageAudit("\n".join(line.text for line in recognized),
                                        "\n".join(line.text for line in native), decorations,
                                        [(line.text, line.box) for line in lines]))
        if not any(page.visible_text for page in audits):
            recognized_chars = sum(c.isalnum() for page in audits for c in page.ocr_text)
            if recognized_chars < max(1, minimum_chars):
                raise ReconstructionError("The PDF has too little readable text for an editable reconstruction.")
        document.save(destination)
    return audits


def located_text_coverage(page, expected):
    """Include short numeric fields and check their neighborhood in the actual Office render."""
    words = page.get_text("words")
    by_y = sorted(((word[1] + word[3]) / 2, i) for i, word in enumerate(words))
    heights = [y for y, _ in by_y]

    def tokens(text):
        return re.findall(r"[^\W_]+", unicodedata.normalize("NFKC", text).casefold())

    matched = total = 0
    for value, rect in expected:
        wanted = Counter(tokens(value))
        if not wanted:
            continue
        total += sum(wanted.values())
        pad = max(3, min(8, .45 * rect.height))
        area = rect + (-pad, -pad, pad, pad)
        lo, hi = bisect_left(heights, area.y0), bisect_right(heights, area.y1)
        nearby = [words[i][4] for _, i in by_y[lo:hi]
                  if words[i][2] > area.x0 and words[i][0] < area.x1]
        available = Counter(tokens(" ".join(nearby)))
        matched += sum((wanted & available).values())
    return matched / total if total else 1.0

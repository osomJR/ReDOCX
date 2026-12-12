"use client";

import { fetchReDOCXDownload } from "@/lib/direct_download_client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eraser,
  FileImage,
  FilePenLine,
  Highlighter,
  Image as ImageIcon,
  Loader2,
  MessageSquareText,
  MousePointer2,
  PenLine,
  Plus,
  Redo2,
  Replace,
  RotateCcw,
  Square,
  Trash2,
  Type,
  Undo2,
  UploadCloud,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { ChevronDown, Printer, Share2, Users } from "lucide-react";
import { useAccount } from "@/components/account_provider";
import { useLanguage } from "@/components/language_provider";
import { normalizeAnalyzerArtifactUrl, postAnalyzerFeature } from "@/lib/api_client";
import {
  getMyOrganizations,
  getOrganization,
  createConversation,
  sendConversationAttachment,
  forwardConversationMessage,
} from "@/lib/api_client";
import { buildAnalyzerArtifactUrl } from "@/lib/api_client";
import { createEditPdfDocumentSession, editPdfCanvasScale } from "@/lib/edit_pdf_document";
import SourceTextBlock, { SourceTextInspector } from "@/components/edit_pdf_source_text";
import EditPdfReview from "@/components/edit_pdf_review";
import {
  SOURCE_TEXT_KINDS, sourceCopy, sourceErrorMessage, installSourceFonts,
  sourceTextOperation, insertionRectangle,
} from "@/lib/edit_pdf_source";
import {
  editPdfPageTranslations,
  editPdfVisualTranslations,
  processedOutputActionTranslations,
  resolveErrorMessage,
  resolveErrorTranslationKey,
  getPageRuntimeCopy,
} from "@/lib/translations";
import AppSidebarLayout from "@/components/app_sidebar";
import {
  FILE_SECURITY_POLICY,
  getFileExtension,
  validateBrowserUpload,
} from "@/lib/secure_upload_policy";

const FEATURE_PATH = "pdf/edit";
const BASE_RENDER_SCALE = 1.25;
const MIN_RECT_SIZE = 0.012;
const MAX_HISTORY = 60;
const copy = editPdfPageTranslations;
const VISUAL_COPY = editPdfVisualTranslations;

const TOOL_DEFINITIONS = [
  { id: "edit_text", label: "editText", icon: Type, group: "addAndMarkTools" },
  { id: "add_text", label: "addText", icon: Plus, group: "addAndMarkTools" },
  { id: "remove_text", label: "removeText", icon: Trash2, group: "removeTools" },
  { id: "select", label: "select", icon: MousePointer2, group: "addAndMarkTools" },
  { id: "add_shape", label: "shape", icon: Square, group: "addAndMarkTools" },
  { id: "add_comment", label: "comment", icon: MessageSquareText, group: "addAndMarkTools" },
  { id: "highlight", label: "highlight", icon: Highlighter, group: "addAndMarkTools" },
  { id: "whiteout", label: "whiteout", icon: Eraser, group: "removeTools" },
  { id: "draw", label: "draw", icon: PenLine, group: "addAndMarkTools" },
  { id: "add_image", label: "image", icon: ImageIcon, group: "addAndMarkTools" },
  { id: "add_signature", label: "signature", icon: FilePenLine, group: "addAndMarkTools" },
  { id: "remove_image", label: "removeImage", icon: FileImage, group: "removeTools" },
  { id: "remove_signature", label: "removeSignature", icon: FilePenLine, group: "removeTools" },
];

const TOOL_GROUPS = ["addAndMarkTools", "removeTools"];
const FONT_OPTIONS = [
  { value: "Helvetica", label: "Helvetica" },
  { value: "Times-Roman", label: "Times New Roman" },
  { value: "Courier", label: "Courier New" },
  { value: "Carlito", label: "Carlito (Calibri compatible)" },
  { value: "Caladea", label: "Caladea (Cambria compatible)" },
  { value: "Noto Sans", label: "Noto Sans" },
  { value: "Noto Serif", label: "Noto Serif" },
];
const TEXT_ALIGNMENTS = [
  { value: "left", label: "alignLeft" },
  { value: "center", label: "alignCenter" },
  { value: "right", label: "alignRight" },
  { value: "justify", label: "justify" },
];

function systemLanguageFor(language) {
  return language === "fr" ? "french" : "english";
}

function normalizePdfFilename(value, fallback) {
  const raw = String(value || "").trim() || fallback;
  const withoutExtension = raw.replace(/\.pdf$/i, "");
  const safeStem = withoutExtension
    .replace(/[\\/\u0000-\u001f]+/g, "-")
    .replace(/\s+/g, " ")
    .replace(/^[.\s-]+|[.\s-]+$/g, "")
    .slice(0, 175);
  return `${safeStem || "edited-document"}.pdf`;
}

function normalizeArtifactUrl(url) {
  return normalizeAnalyzerArtifactUrl(url);
}

function inlineArtifactUrl(url) {
  const normalized = normalizeArtifactUrl(url);
  if (!normalized || /^https?:\/\//i.test(normalized)) return normalized;
  if (!normalized.startsWith("/api/analyzer/artifacts/")) return normalized;
  return `${normalized}${normalized.includes("?") ? "&" : "?"}disposition=inline`;
}

function uid(prefix = "op") {
  return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function assetFilename(operationId, file) {
  return `${operationId}${getFileExtension(file?.name) || ".png"}`;
}

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

function normalizedPoint(event, element) {
  const bounds = element.getBoundingClientRect();
  return {
    x: clamp((event.clientX - bounds.left) / bounds.width, 0, 1),
    y: clamp((event.clientY - bounds.top) / bounds.height, 0, 1),
  };
}

function rectangleFromPoints(start, end) {
  return {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y),
  };
}

function validRectangle(rectangle) {
  return (
    rectangle &&
    rectangle.width >= MIN_RECT_SIZE &&
    rectangle.height >= MIN_RECT_SIZE &&
    rectangle.x >= 0 &&
    rectangle.y >= 0 &&
    rectangle.x + rectangle.width <= 1.000001 &&
    rectangle.y + rectangle.height <= 1.000001
  );
}

function fitRectangle(rectangle) {
  const width = clamp(rectangle.width, MIN_RECT_SIZE, 1);
  const height = clamp(rectangle.height, MIN_RECT_SIZE, 1);
  return {
    x: clamp(rectangle.x, 0, 1 - width),
    y: clamp(rectangle.y, 0, 1 - height),
    width,
    height,
  };
}

function isCurrentPageRender(rendered, expected) {
  return Boolean(
    rendered &&
      rendered.file === expected.file &&
      rendered.document === expected.document &&
      rendered.pageNumber === expected.pageNumber &&
      rendered.zoom === expected.zoom &&
      rendered.canvas === expected.canvas &&
      rendered.revision === expected.revision,
  );
}

function imagePreviewStyle(item, pageMetrics) {
  const rotation = ((Number(item.rotation) || 0) % 360 + 360) % 360;
  const swapAxes = rotation === 90 || rotation === 270;
  return {
    position: "absolute",
    left: "50%",
    top: "50%",
    width: swapAxes
      ? `${item.rectangle.height * pageMetrics.height}px`
      : "100%",
    height: swapAxes
      ? `${item.rectangle.width * pageMetrics.width}px`
      : "100%",
    // Match text and PDF insertion: positive angles are counterclockwise.
    transform: `translate(-50%, -50%) rotate(${-rotation}deg)`,
    transformOrigin: "center",
  };
}

function multiplyTransforms(left, right) {
  return [
    left[0] * right[0] + left[2] * right[1],
    left[1] * right[0] + left[3] * right[1],
    left[0] * right[2] + left[2] * right[3],
    left[1] * right[2] + left[3] * right[3],
    left[0] * right[4] + left[2] * right[5] + left[4],
    left[1] * right[4] + left[3] * right[5] + left[5],
  ];
}

function normalizedTextRuns(textContent, viewport) {
  if (!textContent?.items?.length || !viewport?.width || !viewport?.height) return [];
  const styles = textContent.styles || {};
  return textContent.items.flatMap((item, index) => {
    const text = String(item?.str || "");
    if (!text.trim() || !Array.isArray(item.transform)) return [];
    const transform = multiplyTransforms(viewport.transform, item.transform);
    const angle = Math.atan2(transform[1], transform[0]);
    const width = Math.max(1, Math.abs(Number(item.width || 0) * viewport.scale));
    const height = Math.max(1, Math.hypot(transform[2], transform[3]));
    const baseline = { x: transform[4], y: transform[5] };
    const direction = { x: Math.cos(angle) * width, y: Math.sin(angle) * width };
    const ascent = {
      x: Math.sin(angle) * height,
      y: -Math.cos(angle) * height,
    };
    const points = [
      baseline,
      { x: baseline.x + direction.x, y: baseline.y + direction.y },
      { x: baseline.x + ascent.x, y: baseline.y + ascent.y },
      {
        x: baseline.x + direction.x + ascent.x,
        y: baseline.y + direction.y + ascent.y,
      },
    ];
    const left = clamp(Math.min(...points.map((point) => point.x)) / viewport.width, 0, 1);
    const top = clamp(Math.min(...points.map((point) => point.y)) / viewport.height, 0, 1);
    const right = clamp(Math.max(...points.map((point) => point.x)) / viewport.width, 0, 1);
    const bottom = clamp(Math.max(...points.map((point) => point.y)) / viewport.height, 0, 1);
    if (right <= left || bottom <= top) return [];

    const style = styles[item.fontName] || {};
    const fontDescriptor = `${item.fontName || ""} ${style.fontFamily || ""}`;
    const sourceFontSize = Math.hypot(item.transform[2], item.transform[3]);
    const family = /courier|mono/i.test(fontDescriptor)
      ? "Courier"
      : /times/i.test(fontDescriptor) || (/serif/i.test(fontDescriptor) && !/sans/i.test(fontDescriptor))
        ? "Times-Roman"
        : "Helvetica";
    return [
      {
        id: `pdf-text-${index}`,
        text,
        hasEOL: Boolean(item.hasEOL),
        rectangle: {
          x: left,
          y: top,
          width: right - left,
          height: bottom - top,
        },
        fontSize: clamp(
          Number.isFinite(sourceFontSize) && sourceFontSize > 0
            ? Math.round(sourceFontSize * 10) / 10
            : 12,
          4,
          144,
        ),
        fontFamily: family,
        bold: /bold|black|heavy/i.test(fontDescriptor),
        italic: /italic|oblique/i.test(fontDescriptor),
      },
    ];
  });
}

function rectangleIntersection(first, second) {
  const left = Math.max(first.x, second.x);
  const top = Math.max(first.y, second.y);
  const right = Math.min(first.x + first.width, second.x + second.width);
  const bottom = Math.min(first.y + first.height, second.y + second.height);
  return {
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
  };
}

function textDefaultsForRectangle(textRuns, rectangle) {
  const selected = (textRuns || [])
    .filter((run) => {
      const intersection = rectangleIntersection(run.rectangle, rectangle);
      if (!intersection.width || !intersection.height) return false;
      const intersectionArea = intersection.width * intersection.height;
      const runArea = run.rectangle.width * run.rectangle.height;
      return runArea > 0 && intersectionArea / runArea >= 0.18;
    })
    .sort((first, second) => {
      const lineTolerance = Math.max(first.rectangle.height, second.rectangle.height) * 0.6;
      if (Math.abs(first.rectangle.y - second.rectangle.y) > lineTolerance) {
        return first.rectangle.y - second.rectangle.y;
      }
      return first.rectangle.x - second.rectangle.x;
    });
  if (!selected.length) return {};

  let text = "";
  selected.forEach((run, index) => {
    if (index) {
      const previous = selected[index - 1];
      const lineTolerance = Math.max(previous.rectangle.height, run.rectangle.height) * 0.6;
      const newLine =
        previous.hasEOL ||
        Math.abs(previous.rectangle.y - run.rectangle.y) > lineTolerance;
      if (newLine) text += "\n";
      else if (!/[\s-]$/.test(text) && !/^[,.;:!?%)\]}]/.test(run.text)) text += " ";
    }
    text += run.text;
  });

  const primary = selected[0];
  return {
    text,
    fontSize: primary.fontSize,
    fontFamily: primary.fontFamily,
    bold: primary.bold,
    italic: primary.italic,
  };
}

function textItemStyle(item, pageMetrics) {
  const pagePointScale = pageMetrics?.pdfWidth
    ? pageMetrics.width / pageMetrics.pdfWidth
    : 1;
  const textSize = Math.max(1, (item.fontSize || 12) * pagePointScale);
  const decoration = [
    item.underline ? "underline" : "",
    item.strikethrough ? "line-through" : "",
  ]
    .filter(Boolean)
    .join(" ");
  return {
    color: item.colorHex,
    fontFamily:
      item.fontFamily === "Times-Roman"
        ? '"Times New Roman", Times, serif'
        : item.fontFamily === "Courier"
          ? '"Courier New", Courier, monospace'
          : "Helvetica, Arial, sans-serif",
    fontSize: `${textSize}px`,
    fontWeight: item.bold ? 700 : 400,
    fontStyle: item.italic ? "italic" : "normal",
    textDecoration: decoration || "none",
    textAlign: item.textAlignment || "left",
    lineHeight: item.lineHeight || 1.2,
    opacity: item.opacity ?? 1,
    boxSizing: "border-box",
    backgroundColor: item.backgroundColorHex || "transparent",
    border:
      item.borderColorHex && item.borderWidth > 0
        ? `${Math.max(1, item.borderWidth * pagePointScale)}px solid ${item.borderColorHex}`
        : "none",
    padding: `${Math.max(0, (item.padding ?? 1.5) * pagePointScale)}px`,
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    transform: item.rotation ? `rotate(${-item.rotation}deg)` : undefined,
    transformOrigin: "center",
  };
}

function strokesToSvgPath(strokes) {
  return (strokes || [])
    .filter((stroke) => stroke.length >= 2)
    .map((stroke) =>
      stroke
        .map(
          (point, index) =>
            `${index ? "L" : "M"} ${point.x.toFixed(5)} ${point.y.toFixed(5)}`,
        )
        .join(" "),
    )
    .join(" ");
}

function drawingFromPagePoints(pagePoints) {
  if (!Array.isArray(pagePoints) || pagePoints.length < 2) return null;
  const padding = 0.006;
  const minX = clamp(Math.min(...pagePoints.map((point) => point.x)) - padding, 0, 1);
  const minY = clamp(Math.min(...pagePoints.map((point) => point.y)) - padding, 0, 1);
  const maxX = clamp(Math.max(...pagePoints.map((point) => point.x)) + padding, 0, 1);
  const maxY = clamp(Math.max(...pagePoints.map((point) => point.y)) + padding, 0, 1);
  const rectangle = {
    x: minX,
    y: minY,
    width: Math.max(MIN_RECT_SIZE, maxX - minX),
    height: Math.max(MIN_RECT_SIZE, maxY - minY),
  };
  const strokes = [
    pagePoints.map((point) => ({
      x: clamp((point.x - rectangle.x) / rectangle.width, 0, 1),
      y: clamp((point.y - rectangle.y) / rectangle.height, 0, 1),
    })),
  ];
  return { rectangle: fitRectangle(rectangle), strokes };
}

function strokesToPngFile(strokes, filename) {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 360;
    const context = canvas.getContext("2d");
    if (!context) {
      reject(Object.assign(new Error("SIGNATURE_IMAGE_PREPARE_FAILED"), { code: "SIGNATURE_IMAGE_PREPARE_FAILED" }));
      return;
    }
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = "#111111";
    context.lineWidth = 7;
    context.lineCap = "round";
    context.lineJoin = "round";
    for (const stroke of strokes || []) {
      if (stroke.length < 2) continue;
      context.beginPath();
      context.moveTo(stroke[0].x * canvas.width, stroke[0].y * canvas.height);
      for (const point of stroke.slice(1)) {
        context.lineTo(point.x * canvas.width, point.y * canvas.height);
      }
      context.stroke();
    }
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(Object.assign(new Error("SIGNATURE_IMAGE_PREPARE_FAILED"), { code: "SIGNATURE_IMAGE_PREPARE_FAILED" }));
        return;
      }
      resolve(new File([blob], filename, { type: "image/png" }));
    }, "image/png");
  });
}

function isAnnotationItem(item) {
  return ["add_comment", "highlight", "add_signature"].includes(item.kind);
}

function itemLabel(item, vt) {
  if (SOURCE_TEXT_KINDS.has(item.kind)) return item.kind === "source_insert" ? vt.insertedText : vt.editedText;
  const labels = {
    replace_text: vt.correction,
    add_text: vt.textAddition,
    remove_text: vt.textRemoval,
    highlight: vt.highlight,
    whiteout: vt.whiteout,
    draw: vt.drawing,
    add_image: vt.imageAddition,
    add_shape: vt.shapeAddition,
    add_comment: vt.commentAddition,
    remove_image: vt.imageRemoval,
    add_signature: vt.signatureAddition,
    remove_signature: vt.signatureRemoval,
  };
  return labels[item.kind] || item.kind;
}

function toolInstruction(tool, vt) {
  if (tool === "edit_text") return vt.instruction;
  if (tool === "select") return vt.selectInstruction;
  if (tool === "replace_text") return vt.correctTextInstruction;
  if (tool === "draw") return vt.drawInstruction;
  if (tool === "add_image") return vt.imageInstruction;
  if (["remove_text", "remove_image", "remove_signature", "whiteout"].includes(tool)) {
    return vt.removeInstruction;
  }
  return vt.dragInstruction;
}

function makeItem(kind, pageNumber, rectangle, assetFile = null, properties = {}) {
  const common = {
    id: uid("op"),
    kind,
    page_number: pageNumber,
    rectangle: fitRectangle(rectangle),
  };
  if (kind === "replace_text" || kind === "add_text") {
    return {
      ...common,
      text: "",
      fontSize: 12,
      fontFamily: "Helvetica",
      colorHex: "#111111",
      bold: false,
      italic: false,
      underline: false,
      strikethrough: false,
      textAlignment: "left",
      lineHeight: 1.2,
      opacity: 1,
      backgroundColorHex: null,
      backgroundOpacity: 1,
      borderColorHex: null,
      borderWidth: 0,
      padding: 1.5,
      rotation: 0,
      linkUrl: "",
      autoFit: true,
      minimumFontSize: 4,
      ...properties,
      ...(kind === "replace_text" ? {
        originalText: properties.text || "",
        sourceRectangle: { ...rectangle },
        sourcePageNumber: pageNumber,
      } : {}),
    };
  }
  if (kind === "highlight") {
    return { ...common, colorHex: "#fff176", opacity: 0.35 };
  }
  if (["whiteout", "remove_text", "remove_image", "remove_signature"].includes(kind)) {
    return common;
  }
  if (kind === "add_image") {
    return {
      ...common,
      assetFile,
      fitMode: "contain",
      rotation: 0,
      opacity: 1,
      borderColorHex: null,
      borderWidth: 0,
      ...properties,
    };
  }
  if (kind === "add_shape") {
    return {
      ...common,
      shapeType: "rectangle",
      strokeColorHex: "#2563eb",
      strokeWidth: 1.5,
      fillColorHex: null,
      opacity: 1,
      ...properties,
    };
  }
  if (kind === "add_comment") {
    return {
      ...common,
      comment: "",
      author: "",
      colorHex: "#facc15",
      opacity: 1,
      ...properties,
    };
  }
  if (kind === "add_signature") {
    return {
      ...common,
      signatureType: "typed",
      typedName: "",
      signatureStrokes: [],
      signatureImageFile: null,
      consentAccepted: false,
    };
  }
  return { ...common, ...properties };
}

function AssetPreview({ file, alt, className = "", fitMode = "contain" }) {
  const previewRef = useRef(null);

  useEffect(() => {
    const preview = previewRef.current;
    if (!preview || !file) return undefined;

    const url = URL.createObjectURL(file);
    preview.style.backgroundImage = `url("${url}")`;

    return () => {
      preview.style.backgroundImage = "";
      URL.revokeObjectURL(url);
    };
  }, [file]);

  if (!file) return null;

  return (
    <div
      ref={previewRef}
      role="img"
      aria-label={alt}
      className={className}
      style={{
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat",
        backgroundSize: fitMode === "stretch" ? "100% 100%" : "contain",
      }}
    />
  );
}

function SignaturePad({ strokes, onChange, vt }) {
  const canvasRef = useRef(null);
  const activeStrokes = useRef(strokes || []);
  const drawing = useRef(false);

  function redraw(nextStrokes = activeStrokes.current) {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = "#111111";
    context.lineWidth = 5;
    context.lineCap = "round";
    context.lineJoin = "round";
    for (const stroke of nextStrokes || []) {
      if (stroke.length < 2) continue;
      context.beginPath();
      context.moveTo(stroke[0].x * canvas.width, stroke[0].y * canvas.height);
      for (const point of stroke.slice(1)) {
        context.lineTo(point.x * canvas.width, point.y * canvas.height);
      }
      context.stroke();
    }
  }

  useEffect(() => {
    activeStrokes.current = strokes || [];
    redraw(strokes || []);
  }, [strokes]);

  function pointFor(event) {
    return normalizedPoint(event, canvasRef.current);
  }

  function start(event) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drawing.current = true;
    activeStrokes.current = [...activeStrokes.current, [pointFor(event)]];
  }

  function move(event) {
    if (!drawing.current) return;
    event.preventDefault();
    const next = [...activeStrokes.current];
    next[next.length - 1] = [...next[next.length - 1], pointFor(event)];
    activeStrokes.current = next;
    redraw(next);
  }

  function finish(event) {
    if (!drawing.current) return;
    drawing.current = false;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    onChange(activeStrokes.current.filter((stroke) => stroke.length >= 2));
  }

  return (
    <div>
      <p className="text-sm font-medium app-text">{vt.signaturePad}</p>
      <canvas
        ref={canvasRef}
        width="900"
        height="240"
        className="mt-2 h-40 w-full touch-none rounded-2xl border bg-white cursor-crosshair"
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={finish}
        onPointerCancel={finish}
        aria-label={vt.signaturePad}
      />
      <button
        type="button"
        onClick={() => onChange([])}
        className="mt-2 rounded-xl border app-surface px-3 py-2 text-xs font-semibold app-text"
      >
        {vt.clearSignature}
      </button>
    </div>
  );
}

function actionFileExtension(filename = "") {
  const value = String(filename || "");
  const lastDot = value.lastIndexOf(".");
  if (lastDot === -1) return "";
  return value.slice(lastDot).toLowerCase();
}

const TEAM_SHARE_MAX_FILE_BYTES = 20 * 1024 * 1024;
const TEAM_SHARE_MAX_RECIPIENTS = 50;
const OFFICE_PRINT_EXTENSIONS = new Set([".docx", ".xlsx", ".pptx"]);
const TEXT_PRINT_EXTENSIONS = new Set([".txt", ".csv", ".json", ".md"]);
const IMAGE_PRINT_EXTENSIONS = new Set([".jpg", ".jpeg", ".png"]);
const TEAM_SHARE_ALLOWED_EXTENSIONS = new Set([
  ".pdf",
  ".docx",
  ".xlsx",
  ".pptx",
  ".txt",
  ".csv",
  ".md",
  ".json",
  ".png",
  ".jpg",
  ".jpeg",
  ".mp3",
  ".mp4",
  ".mov",
  ".mkv",
]);
const OUTPUT_ACTION_COPY = processedOutputActionTranslations;

function actionFirstString(values = []) {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

function sanitizeSharedFilename(value = "") {
  const normalized = String(value || "")
    .normalize("NFKC")
    .replace(/[\\/\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, "_")
    .trim()
    .slice(0, 180);

  return normalized || "redocx-output";
}

function mimeTypeForFilename(filename = "") {
  switch (actionFileExtension(filename)) {
    case ".pdf":
      return "application/pdf";
    case ".docx":
      return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    case ".xlsx":
      return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    case ".pptx":
      return "application/vnd.openxmlformats-officedocument.presentationml.presentation";
    case ".csv":
      return "text/csv";
    case ".json":
      return "application/json";
    case ".txt":
    case ".md":
      return "text/plain";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".png":
      return "image/png";
    case ".zip":
      return "application/zip";
    default:
      return "application/octet-stream";
  }
}

function actionDownloadFilenameFromUrl(url = "") {
  try {
    return (
      new URL(
        String(url || ""),
        typeof window !== "undefined" ? window.location.origin : "http://local",
      ).searchParams.get("download_name") || ""
    );
  } catch {
    return "";
  }
}

function normalizeOutputArtifact({
  artifactUrl = "",
  storageKey = "",
  filename = "",
  contentType = "",
} = {}) {
  const normalizedStorageKey = actionFirstString([storageKey]);
  const normalizedUrl =
    normalizeAnalyzerArtifactUrl(actionFirstString([artifactUrl])) ||
    buildAnalyzerArtifactUrl(normalizedStorageKey);

  if (!normalizedUrl) return null;

  const resolvedFilename = sanitizeSharedFilename(
    actionFirstString([filename, actionDownloadFilenameFromUrl(normalizedUrl)]) ||
      "redocx-output",
  );

  return {
    url: normalizedUrl,
    storageKey: normalizedStorageKey,
    filename: resolvedFilename,
    contentType: actionFirstString([
      contentType,
      mimeTypeForFilename(resolvedFilename),
    ]),
    key: `${normalizedUrl}|${resolvedFilename}`,
  };
}

function textOutputKey(text = "") {
  let hash = 2166136261;
  const value = String(text || "");
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

function normalizeTextOutputArtifact(textContent = "", textFilename = "") {
  const text = String(textContent || "");
  if (!text.trim()) return null;
  const filename = sanitizeSharedFilename(textFilename || "redocx-output.txt");
  return {
    url: "",
    storageKey: "",
    filename,
    contentType: mimeTypeForFilename(filename) || "text/plain",
    textContent: text,
    key: `text:${filename}:${text.length}:${textOutputKey(text)}`,
  };
}

function collectDownloadableArtifacts(value) {
  const artifacts = [];
  const seenObjects = new WeakSet();
  const seenArtifacts = new Set();

  function visit(node) {
    if (!node || typeof node !== "object") return;
    if (seenObjects.has(node)) return;
    seenObjects.add(node);

    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }

    const artifact = normalizeOutputArtifact({
      artifactUrl: actionFirstString([
        node.download_url,
        node.downloadUrl,
        node.artifact_url,
        node.artifactUrl,
      ]),
      storageKey: actionFirstString([node.storage_key, node.storageKey]),
      filename: actionFirstString([
        node.original_artifact_name,
        node.artifact_name,
        node.artifactName,
        node.output_filename,
        node.file_name,
        node.filename,
      ]),
      contentType: actionFirstString([
        node.content_type,
        node.contentType,
        node.mime_type,
        node.mimeType,
      ]),
    });

    if (artifact && !seenArtifacts.has(artifact.key)) {
      seenArtifacts.add(artifact.key);
      artifacts.push(artifact);
    }

    Object.values(node).forEach(visit);
  }

  visit(value);
  return artifacts;
}

async function readArtifactFetchError(response) {
  const contentType = String(response.headers.get("content-type") || "").toLowerCase();
  let payload = null;
  if (contentType.includes("application/json")) {
    payload = await response.json().catch(() => null);
  } else {
    await response.text().catch(() => "");
  }
  const error = new Error("OUTPUT_ARTIFACT_REQUEST_FAILED");
  error.code = resolveErrorTranslationKey(payload, "OUTPUT_ARTIFACT_REQUEST_FAILED");
  error.payload = payload;
  error.status = response.status;
  return error;
}

async function fetchArtifactAsFile(artifact, { signal } = {}) {
  if (artifact?.textContent != null) {
    if (typeof File === "undefined") {
      throw Object.assign(new Error("BROWSER_FILE_PREPARE_UNAVAILABLE"), { code: "BROWSER_FILE_PREPARE_UNAVAILABLE" });
    }
    return new File(
      [String(artifact.textContent)],
      sanitizeSharedFilename(artifact.filename),
      {
        type: artifact.contentType || "text/plain;charset=utf-8",
        lastModified: Date.now(),
      },
    );
  }

  if (!artifact?.url) throw Object.assign(new Error("OUTPUT_FILE_UNAVAILABLE"), { code: "OUTPUT_FILE_UNAVAILABLE" });

  const response = await fetchReDOCXDownload(artifact.url, {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    headers: { Accept: "*/*" },
    signal,
  });

  if (!response.ok) throw await readArtifactFetchError(response);

  const blob = await response.blob();
  if (!blob.size) throw Object.assign(new Error("OUTPUT_FILE_EMPTY"), { code: "OUTPUT_FILE_EMPTY" });
  if (typeof File === "undefined") {
    throw Object.assign(new Error("BROWSER_FILE_PREPARE_UNAVAILABLE"), { code: "BROWSER_FILE_PREPARE_UNAVAILABLE" });
  }

  const responseType = String(blob.type || "").split(";", 1)[0].trim();
  const resolvedType =
    responseType && responseType !== "application/octet-stream"
      ? responseType
      : artifact.contentType || mimeTypeForFilename(artifact.filename);

  return new File([blob], sanitizeSharedFilename(artifact.filename), {
    type: resolvedType || "application/octet-stream",
    lastModified: Date.now(),
  });
}

function createShareClientMessageId(prefix = "share") {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}:${crypto.randomUUID()}`;
  }
  return `${prefix}:${Date.now()}:${Math.random().toString(16).slice(2)}`;
}

function escapeHtml(value = "") {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function renderPrintMessage(printWindow, title, message, { isError = false } = {}) {
  const safeTitle = escapeHtml(title || "ReDOCX");
  const safeMessage = escapeHtml(message || "");
  const toneClass = isError ? "error" : "status";

  printWindow.document.open();
  printWindow.document.write(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${safeTitle}</title>
    <style>
      body { margin: 0; font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #0b1220; color: #e5eefc; }
      main { min-height: 100vh; display: grid; place-items: center; padding: 32px; box-sizing: border-box; }
      .card { width: min(560px, 100%); border: 1px solid rgba(148,163,184,.28); border-radius: 18px; background: rgba(15,23,42,.96); padding: 24px; box-sizing: border-box; }
      h1 { margin: 0 0 10px; font-size: 18px; }
      p { margin: 0; line-height: 1.6; color: #cbd5e1; }
      .error { color: #fecaca; }
      .status { color: #bae6fd; }
    </style>
  </head>
  <body><main><div class="card"><h1>${safeTitle}</h1><p class="${toneClass}">${safeMessage}</p></div></main></body>
</html>`);
  printWindow.document.close();
}

async function renderPrintableFile(printWindow, file, title, copy) {
  const extension = actionFileExtension(file.name);
  const contentType = String(file.type || "").split(";", 1)[0].toLowerCase();
  const safeTitle = escapeHtml(title || file.name || copy.outputTitle);

  if (extension === ".zip") throw Object.assign(new Error("PRINT_ARCHIVE_UNSUPPORTED"), { code: "PRINT_ARCHIVE_UNSUPPORTED" });

  if (
    TEXT_PRINT_EXTENSIONS.has(extension) ||
    contentType.startsWith("text/") ||
    contentType === "application/json"
  ) {
    const text = await file.text();
    const safeText = escapeHtml(text);
    printWindow.document.open();
    printWindow.document.write(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${safeTitle}</title>
    <style>
      @page { margin: 16mm; }
      body { margin: 0; background: white; color: #111827; font: 11pt/1.55 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
      pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
    </style>
  </head>
  <body><pre>${safeText}</pre><script>window.addEventListener("load",()=>setTimeout(()=>{window.focus();window.print();},100),{once:true});</script></body>
</html>`);
    printWindow.document.close();
    return;
  }

  const isImage =
    contentType.startsWith("image/") || IMAGE_PRINT_EXTENSIONS.has(extension);
  const isPdf = contentType === "application/pdf" || extension === ".pdf";
  if (!isImage && !isPdf) throw Object.assign(new Error("PRINT_UNSUPPORTED"), { code: "PRINT_UNSUPPORTED" });

  const objectUrl = URL.createObjectURL(file);
  const safeUrl = escapeHtml(objectUrl);
  printWindow.document.open();
  printWindow.document.write(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${safeTitle}</title>
    <style>
      html, body { margin: 0; width: 100%; min-height: 100%; background: white; }
      .screen-note { position: fixed; z-index: 5; top: 12px; left: 50%; transform: translateX(-50%); padding: 8px 12px; border-radius: 999px; background: rgba(15,23,42,.92); color: white; font: 13px/1.4 ui-sans-serif, system-ui, sans-serif; }
      iframe { display: block; width: 100vw; height: 100vh; border: 0; }
      img { display: block; max-width: 100%; height: auto; margin: 0 auto; }
      @media print { .screen-note { display: none !important; } iframe { width: 100%; height: 100vh; } img { max-width: 100%; max-height: 100vh; object-fit: contain; } }
    </style>
  </head>
  <body>
    <div class="screen-note">${escapeHtml(copy.securePrintPreview)}</div>
    ${
      isImage
        ? `<img id="print-image" src="${safeUrl}" alt="${safeTitle}" />`
        : `<iframe id="print-document" src="${safeUrl}" title="${safeTitle}"></iframe>`
    }
    <script>
      (() => {
        let attempted = false;
        const trigger = () => {
          if (attempted) return;
          attempted = true;
          setTimeout(() => {
            try {
              const frame = document.getElementById("print-document");
              if (frame && frame.contentWindow) {
                frame.contentWindow.focus();
                frame.contentWindow.print();
                return;
              }
              window.focus();
              window.print();
            } catch (_) {
              window.focus();
              window.print();
            }
          }, 250);
        };
        const printable = document.getElementById("print-image") || document.getElementById("print-document");
        if (printable) printable.addEventListener("load", trigger, { once: true });
        setTimeout(trigger, 1800);
      })();
    </script>
  </body>
</html>`);
  printWindow.document.close();
  try {
    printWindow.focus();
  } catch {
    // The preview remains usable even when focus is denied by the browser.
  }

  const revoke = () => URL.revokeObjectURL(objectUrl);
  try {
    printWindow.addEventListener("beforeunload", revoke, { once: true });
  } catch {
    // Timed cleanup below remains authoritative.
  }
  setTimeout(revoke, 10 * 60 * 1000);
}

function ProductionOutputActions({
  result = null,
  artifacts: artifactList = [],
  artifactUrl = "",
  storageKey = "",
  filename = "",
  contentType = "",
  textContent = "",
  textFilename = "",
  title = "",
  language: languageOverride = "",
  account: accountOverride = null,
  verifiedFile = null,
}) {
  const { language: contextLanguage } = useLanguage();
  const accountContext = useAccount();
  const language = languageOverride || contextLanguage || "en";
  const account = accountOverride || accountContext;
  const copy = OUTPUT_ACTION_COPY[language] || OUTPUT_ACTION_COPY.en;
  const fileCacheRef = useRef(new Map());
  const filePromiseCacheRef = useRef(new Map());
  const directArtifact = useMemo(
    () =>
      normalizeOutputArtifact({ artifactUrl, storageKey, filename, contentType }) ||
      normalizeTextOutputArtifact(textContent, textFilename),
    [artifactUrl, storageKey, filename, contentType, textContent, textFilename],
  );
  const providedArtifacts = useMemo(() => {
    if (!Array.isArray(artifactList)) return [];
    const seen = new Set();
    return artifactList
      .map((item) =>
        normalizeOutputArtifact({
          artifactUrl: actionFirstString([
            item?.url,
            item?.download_url,
            item?.downloadUrl,
            item?.artifact_url,
            item?.artifactUrl,
          ]),
          storageKey: actionFirstString([item?.storage_key, item?.storageKey]),
          filename: actionFirstString([
            item?.filename,
            item?.file_name,
            item?.original_artifact_name,
            item?.artifact_name,
          ]),
          contentType: actionFirstString([
            item?.contentType,
            item?.mimeType,
            item?.content_type,
            item?.mime_type,
          ]),
        }),
      )
      .filter((artifact) => {
        if (!artifact || seen.has(artifact.key)) return false;
        seen.add(artifact.key);
        return true;
      });
  }, [artifactList]);
  const artifacts = useMemo(
    () =>
      directArtifact
        ? [directArtifact]
        : providedArtifacts.length
          ? providedArtifacts
          : collectDownloadableArtifacts(result),
    [directArtifact, providedArtifacts, result],
  );

  const [shareMenuKey, setShareMenuKey] = useState("");
  const [preparingShareKey, setPreparingShareKey] = useState("");
  const [preparedShareKey, setPreparedShareKey] = useState("");
  const [busyAction, setBusyAction] = useState("");
  const [actionMessage, setActionMessage] = useState(null);

  const [memberShareArtifact, setMemberShareArtifact] = useState(null);
  const [shareOrganizations, setShareOrganizations] = useState([]);
  const [shareOrganizationId, setShareOrganizationId] = useState("");
  const [shareMembers, setShareMembers] = useState([]);
  const [selectedMemberIds, setSelectedMemberIds] = useState([]);
  const [shareUserId, setShareUserId] = useState("");
  const [memberShareLoading, setMemberShareLoading] = useState(false);
  const [memberShareBusy, setMemberShareBusy] = useState(false);
  const [memberShareMessage, setMemberShareMessage] = useState(null);

  const isSignedIn = Boolean(
    account?.isSignedIn || account?.user?.id || account?.account?.user?.id,
  );

  async function prepareArtifactFile(artifact) {
    const cached = fileCacheRef.current.get(artifact.key);
    if (cached) return cached;

    if (verifiedFile instanceof File) {
      if (artifact.key !== directArtifact?.key) throw new Error("Verified output is unavailable for this artifact.");
      fileCacheRef.current.set(artifact.key, verifiedFile);
      return verifiedFile;
    }
    let pending = filePromiseCacheRef.current.get(artifact.key);
    if (!pending) {
      pending = fetchArtifactAsFile(artifact).then((file) => {
        fileCacheRef.current.set(artifact.key, file);
        return file;
      });
      filePromiseCacheRef.current.set(artifact.key, pending);
    }

    try {
      return await pending;
    } finally {
      filePromiseCacheRef.current.delete(artifact.key);
    }
  }

  async function openShareMenu(artifact) {
    if (shareMenuKey === artifact.key) {
      setShareMenuKey("");
      setActionMessage(null);
      return;
    }

    setShareMenuKey(artifact.key);
    setPreparedShareKey(fileCacheRef.current.has(artifact.key) ? artifact.key : "");
    setActionMessage(null);
    if (fileCacheRef.current.has(artifact.key)) return;

    setPreparingShareKey(artifact.key);
    try {
      await prepareArtifactFile(artifact);
      setPreparedShareKey(artifact.key);
    } catch (shareError) {
      setActionMessage({
        type: "error",
        text: resolveErrorMessage(shareError, language, "OUTPUT_SHARE_PREPARE_FAILED"),
      });
    } finally {
      setPreparingShareKey((current) => (current === artifact.key ? "" : current));
    }
  }

  function shareToThirdPartyApps(artifact) {
    const file = fileCacheRef.current.get(artifact.key);
    if (!file) {
      setActionMessage({ type: "error", text: copy.preparingShare });
      return;
    }

    if (typeof navigator === "undefined" || typeof navigator.share !== "function") {
      setActionMessage({ type: "error", text: copy.nativeShareUnsupported });
      return;
    }

    const shareData = {
      title,
      text: copy.sharedFrom.replace("{filename}", file.name),
      files: [file],
    };

    if (typeof navigator.canShare === "function" && !navigator.canShare(shareData)) {
      setActionMessage({ type: "error", text: copy.nativeShareUnsupported });
      return;
    }

    let sharePromise;
    try {
      // Invoke navigator.share synchronously from the click handler so transient
      // user activation is preserved for browsers that enforce it strictly.
      sharePromise = navigator.share(shareData);
    } catch (shareError) {
      setActionMessage({
        type: "error",
        text: copy.nativeShareUnsupported,
      });
      return;
    }

    setBusyAction(`external:${artifact.key}`);
    setActionMessage(null);
    Promise.resolve(sharePromise)
      .then(() => {
        setActionMessage({ type: "success", text: copy.fileShared });
        setShareMenuKey("");
      })
      .catch((shareError) => {
        if (shareError?.name !== "AbortError") {
          setActionMessage({
            type: "error",
            text: copy.nativeShareUnsupported,
          });
        }
      })
      .finally(() => setBusyAction(""));
  }

  async function preparePrintableFile(artifact) {
    const sourceFile = await prepareArtifactFile(artifact);
    const extension = actionFileExtension(sourceFile.name);
    if (extension === ".zip") throw Object.assign(new Error("PRINT_ARCHIVE_UNSUPPORTED"), { code: "PRINT_ARCHIVE_UNSUPPORTED" });
    if (!OFFICE_PRINT_EXTENSIONS.has(extension)) return sourceFile;

    const formData = new FormData();
    formData.append("file", sourceFile, sourceFile.name);
    formData.append("output_format", "pdf");
    formData.append("system_language", language === "fr" ? "french" : "english");

    const responseData = await postAnalyzerFeature("convert", formData);
    const resultNode =
      responseData?.analyzer_response?.result ||
      responseData?.response?.result ||
      responseData?.result ||
      responseData?.data ||
      responseData ||
      {};
    const preview = normalizeOutputArtifact({
      artifactUrl: actionFirstString([
        resultNode?.download_url,
        resultNode?.downloadUrl,
        responseData?.download_url,
        responseData?.downloadUrl,
      ]),
      storageKey: actionFirstString([
        resultNode?.storage_key,
        resultNode?.storageKey,
        responseData?.storage_key,
        responseData?.storageKey,
      ]),
      filename:
        actionFirstString([
          resultNode?.filename,
          resultNode?.file_name,
          resultNode?.name,
          actionDownloadFilenameFromUrl(resultNode?.download_url || resultNode?.downloadUrl),
        ]) || `${getFileStem(sourceFile.name)}.pdf`,
      contentType: actionFirstString([
        resultNode?.content_type,
        resultNode?.contentType,
        "application/pdf",
      ]),
    });

    if (!preview) throw Object.assign(new Error("PRINT_FAILED"), { code: "PRINT_FAILED" });
    return fetchArtifactAsFile(preview);
  }

  function handlePrint(artifact) {
    if (typeof window === "undefined") return;

    const printWindow = window.open("", "_blank", "popup=yes,width=1100,height=800");
    if (!printWindow) {
      setActionMessage({ type: "error", text: copy.printPopupBlocked });
      return;
    }
    try {
      printWindow.opener = null;
    } catch {
      // Some browsers expose opener as read-only.
    }

    renderPrintMessage(printWindow, title, copy.printPreparing);
    setBusyAction(`print:${artifact.key}`);
    setActionMessage(null);

    preparePrintableFile(artifact)
      .then((file) => renderPrintableFile(printWindow, file, title, copy))
      .catch((printError) => {
        const message = resolveErrorMessage(printError, language, "PRINT_FAILED");
        renderPrintMessage(printWindow, title, message, { isError: true });
        setActionMessage({ type: "error", text: message });
      })
      .finally(() => setBusyAction(""));
  }

  async function loadMembersForOrganization(organizationId, currentUserId) {
    setMemberShareLoading(true);
    setMemberShareMessage(null);
    setSelectedMemberIds([]);
    try {
      const organizationData = await getOrganization(organizationId);
      const members = Array.isArray(organizationData?.members)
        ? organizationData.members
        : [];
      setShareMembers(
        members.filter(
          (member) =>
            member?.status === "active" &&
            !member?.is_email_invitation &&
            String(member?.user_id || "") !== String(currentUserId || ""),
        ),
      );
    } catch (organizationError) {
      setShareMembers([]);
      setMemberShareMessage({
        type: "error",
        text:
          resolveErrorMessage(organizationError, language, "ORGANIZATION_MEMBERS_LOAD_FAILED"),
      });
    } finally {
      setMemberShareLoading(false);
    }
  }

  async function openMemberShare(artifact) {
    if (!isSignedIn) {
      setActionMessage({ type: "error", text: copy.signInRequired });
      return;
    }

    const preparedFile = fileCacheRef.current.get(artifact.key);
    if (!preparedFile) {
      setActionMessage({ type: "error", text: copy.preparingShare });
      return;
    }
    if (preparedFile.size > TEAM_SHARE_MAX_FILE_BYTES) {
      setActionMessage({ type: "error", text: copy.teamFileTooLarge });
      return;
    }
    if (!TEAM_SHARE_ALLOWED_EXTENSIONS.has(actionFileExtension(preparedFile.name))) {
      setActionMessage({ type: "error", text: copy.teamFileTypeUnsupported });
      return;
    }

    setMemberShareArtifact(artifact);
    setShareMenuKey("");
    setShareOrganizations([]);
    setShareOrganizationId("");
    setShareMembers([]);
    setSelectedMemberIds([]);
    setMemberShareMessage(null);
    setMemberShareLoading(true);

    try {
      const organizationsData = await getMyOrganizations();
      const currentUserId = actionFirstString([
        organizationsData?.user?.id,
        account?.user?.id,
        account?.account?.user?.id,
      ]);
      const organizations = (Array.isArray(organizationsData?.organizations)
        ? organizationsData.organizations
        : []
      ).filter((organization) =>
        ["business", "enterprise"].includes(
          String(organization?.subscription?.plan || "").toLowerCase(),
        ),
      );

      setShareUserId(currentUserId);
      setShareOrganizations(organizations);

      if (!organizations.length) {
        setMemberShareMessage({ type: "error", text: copy.noOrganizations });
        return;
      }

      const firstOrganizationId = String(organizations[0].id);
      setShareOrganizationId(firstOrganizationId);
      await loadMembersForOrganization(firstOrganizationId, currentUserId);
    } catch (organizationsError) {
      setMemberShareMessage({
        type: "error",
        text: resolveErrorMessage(organizationsError, language, "ORGANIZATION_MEMBERS_LOAD_FAILED"),
      });
    } finally {
      setMemberShareLoading(false);
    }
  }

  async function handleOrganizationChange(event) {
    const nextOrganizationId = event.target.value;
    setShareOrganizationId(nextOrganizationId);
    await loadMembersForOrganization(nextOrganizationId, shareUserId);
  }

  function toggleShareMember(userId) {
    const normalizedUserId = String(userId || "");
    if (!normalizedUserId || memberShareBusy) return;

    setSelectedMemberIds((current) => {
      if (current.includes(normalizedUserId)) {
        return current.filter((item) => item !== normalizedUserId);
      }
      if (current.length >= TEAM_SHARE_MAX_RECIPIENTS) {
        setMemberShareMessage({ type: "error", text: copy.memberLimit });
        return current;
      }
      setMemberShareMessage(null);
      return [...current, normalizedUserId];
    });
  }

  async function shareWithSelectedMembers() {
    if (!memberShareArtifact || !shareOrganizationId) return;
    if (!selectedMemberIds.length) {
      setMemberShareMessage({ type: "error", text: copy.selectRecipients });
      return;
    }

    const file = fileCacheRef.current.get(memberShareArtifact.key);
    if (!file) {
      setMemberShareMessage({ type: "error", text: copy.preparingShare });
      return;
    }
    if (file.size > TEAM_SHARE_MAX_FILE_BYTES) {
      setMemberShareMessage({ type: "error", text: copy.teamFileTooLarge });
      return;
    }
    if (!TEAM_SHARE_ALLOWED_EXTENSIONS.has(actionFileExtension(file.name))) {
      setMemberShareMessage({ type: "error", text: copy.teamFileTypeUnsupported });
      return;
    }

    const recipientIds = [...selectedMemberIds];
    const [firstRecipientId, ...remainingRecipientIds] = recipientIds;
    setMemberShareBusy(true);
    setMemberShareMessage(null);

    try {
      const conversationData = await createConversation(shareOrganizationId, {
        type: "dm",
        member_user_ids: [firstRecipientId],
      });
      const conversationId = conversationData?.conversation?.id;
      if (!conversationId) {
        throw Object.assign(new Error("SECURE_CONVERSATION_RESOLVE_FAILED"), { code: "SECURE_CONVERSATION_RESOLVE_FAILED" });
      }

      const uploadResult = await sendConversationAttachment(conversationId, file, {
        caption: copy.sharedFrom.replace("{filename}", file.name),
        clientMessageId: createShareClientMessageId("artifact-share"),
      });
      const sourceMessageId = uploadResult?.message?.id;
      if (!sourceMessageId) {
        throw Object.assign(new Error("SECURE_ATTACHMENT_REFERENCE_MISSING"), { code: "SECURE_ATTACHMENT_REFERENCE_MISSING" });
      }

      if (!remainingRecipientIds.length) {
        setSelectedMemberIds([]);
        setMemberShareMessage({ type: "success", text: copy.shareSuccess });
        return;
      }

      let forwardResult;
      try {
        forwardResult = await forwardConversationMessage(
          shareOrganizationId,
          sourceMessageId,
          remainingRecipientIds,
          { clientMessageId: createShareClientMessageId("artifact-forward") },
        );
      } catch (forwardError) {
        setSelectedMemberIds(remainingRecipientIds);
        setMemberShareMessage({
          type: "warning",
          text: copy.shareOneOfMany
            .replace("{total}", String(recipientIds.length))
            .replace("{error}", resolveErrorMessage(forwardError, language, "DELIVERY_CONFIRMATION_FAILED")),
        });
        return;
      }

      const failures = Array.isArray(forwardResult?.failures)
        ? forwardResult.failures
        : [];
      if (failures.length) {
        const failedIds = failures
          .map((failure) => String(failure?.recipient_user_id || ""))
          .filter(Boolean);
        const deliveredCount = Math.max(
          1,
          1 + Number(forwardResult?.delivered_count || 0),
        );
        setSelectedMemberIds(failedIds);
        setMemberShareMessage({
          type: "warning",
          text: copy.shareManyOfMany
            .replace("{delivered}", String(deliveredCount))
            .replace("{total}", String(recipientIds.length)),
        });
        return;
      }

      setSelectedMemberIds([]);
      setMemberShareMessage({ type: "success", text: copy.shareSuccess });
    } catch (memberError) {
      setMemberShareMessage({
        type: "error",
        text: resolveErrorMessage(memberError, language, "SECURE_SHARE_FAILED"),
      });
    } finally {
      setMemberShareBusy(false);
    }
  }

  if (!artifacts.length) return null;

  return (
    <div className="mt-3 space-y-2" aria-label={copy.outputActions}>
      {artifacts.map((artifact, index) => {
        const isPreparingShare = preparingShareKey === artifact.key;
        const isPrepared =
          preparedShareKey === artifact.key || fileCacheRef.current.has(artifact.key);
        const isPrinting = busyAction === `print:${artifact.key}`;
        const isExternalSharing = busyAction === `external:${artifact.key}`;

        return (
          <div
            key={artifact.key}
            className="rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3"
          >
            {artifacts.length > 1 ? (
              <p
                className="mb-2 truncate text-xs font-medium app-text-muted"
                title={artifact.filename}
              >
                {index + 1}. {artifact.filename}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handlePrint(artifact)}
                disabled={Boolean(busyAction)}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-strong)] px-3 py-2 text-xs font-semibold app-text-muted transition hover:border-[var(--app-accent-border)] hover:text-[var(--app-text)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isPrinting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Printer className="h-4 w-4" />
                )}
                {copy.print}
              </button>

              <button
                type="button"
                onClick={() => openShareMenu(artifact)}
                disabled={Boolean(busyAction)}
                aria-expanded={shareMenuKey === artifact.key}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-strong)] px-3 py-2 text-xs font-semibold app-text-muted transition hover:border-[var(--app-accent-border)] hover:text-[var(--app-text)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isPreparingShare ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Share2 className="h-4 w-4" />
                )}
                {copy.share}
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
            </div>

            {shareMenuKey === artifact.key ? (
              <div className="mt-2 grid gap-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-panel)] p-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => shareToThirdPartyApps(artifact)}
                  disabled={!isPrepared || isExternalSharing}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs font-medium app-text-muted transition hover:border-[var(--app-accent-border)] hover:text-[var(--app-text)] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isExternalSharing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Share2 className="h-4 w-4" />
                  )}
                  {isPreparingShare ? copy.preparingShare : copy.shareToApps}
                </button>
                <button
                  type="button"
                  onClick={() => openMemberShare(artifact)}
                  disabled={!isPrepared || !isSignedIn}
                  title={!isSignedIn ? copy.signInRequired : undefined}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs font-medium app-text-muted transition hover:border-[var(--app-accent-border)] hover:text-[var(--app-text)] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Users className="h-4 w-4" />
                  {copy.shareToMembers}
                </button>
              </div>
            ) : null}
          </div>
        );
      })}

      {actionMessage ? (
        <p
          className={`rounded-xl border px-3 py-2 text-xs leading-5 ${
            actionMessage.type === "error"
              ? "border-red-400/20 bg-red-400/10 text-red-100"
              : "border-emerald-400/20 bg-emerald-400/10 text-emerald-100"
          }`}
          role={actionMessage.type === "error" ? "alert" : "status"}
        >
          {actionMessage.text}
        </p>
      ) : null}

      {memberShareArtifact ? (
        <div className="rounded-2xl border border-[var(--app-accent-border)] bg-[var(--app-panel)] p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-[var(--app-text)]">
                {copy.memberShareTitle}
              </h3>
              <p
                className="mt-1 truncate text-xs app-text-soft"
                title={memberShareArtifact.filename}
              >
                {memberShareArtifact.filename}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (memberShareBusy) return;
                setMemberShareArtifact(null);
                setMemberShareMessage(null);
                setSelectedMemberIds([]);
              }}
              disabled={memberShareBusy}
              aria-label={copy.close}
              className="rounded-lg p-1.5 app-text-soft transition hover:bg-[var(--app-surface)] hover:text-[var(--app-text)] disabled:opacity-60"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {shareOrganizations.length ? (
            <label className="mt-3 block">
              <span className="mb-1 block text-xs font-medium app-text-muted">
                {copy.organization}
              </span>
              <select
                value={shareOrganizationId}
                onChange={handleOrganizationChange}
                disabled={memberShareBusy || memberShareLoading}
                className="w-full rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-sm text-[var(--app-text)] outline-none focus:border-[var(--app-accent-border)] disabled:opacity-60"
              >
                {shareOrganizations.map((organization) => (
                  <option key={organization.id} value={String(organization.id)}>
                    {organization.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          <div className="mt-3">
            <div className="mb-2 flex items-center justify-between gap-3">
              <span className="text-xs font-medium app-text-muted">{copy.recipients}</span>
              <span className="text-[11px] app-text-soft">
                {selectedMemberIds.length}/{TEAM_SHARE_MAX_RECIPIENTS}
              </span>
            </div>

            {memberShareLoading ? (
              <div className="flex items-center gap-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-3 text-xs app-text-soft">
                <Loader2 className="h-4 w-4 animate-spin" />
                {copy.preparingShare}
              </div>
            ) : shareMembers.length ? (
              <div className="max-h-52 space-y-2 overflow-y-auto pr-1">
                {shareMembers.map((member) => {
                  const memberUserId = String(member.user_id || "");
                  const checked = selectedMemberIds.includes(memberUserId);
                  const label =
                    actionFirstString([member.name, member.email]) || copy.organizationMember;
                  return (
                    <label
                      key={memberUserId}
                      className="flex cursor-pointer items-center gap-3 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2.5 text-sm transition hover:border-[var(--app-accent-border)]"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleShareMember(memberUserId)}
                        disabled={memberShareBusy}
                        className="h-4 w-4"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-[var(--app-text)]">
                          {label}
                        </span>
                        {member.email && member.email !== label ? (
                          <span className="block truncate text-xs app-text-soft">
                            {member.email}
                          </span>
                        ) : null}
                      </span>
                    </label>
                  );
                })}
              </div>
            ) : shareOrganizations.length && !memberShareMessage ? (
              <p className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-3 text-xs app-text-soft">
                {copy.noMembers}
              </p>
            ) : null}
          </div>

          {memberShareMessage ? (
            <p
              className={`mt-3 rounded-xl border px-3 py-2 text-xs leading-5 ${
                memberShareMessage.type === "success"
                  ? "border-emerald-400/20 bg-emerald-400/10 text-emerald-100"
                  : memberShareMessage.type === "warning"
                    ? "border-amber-400/20 bg-amber-400/10 text-amber-100"
                    : "border-red-400/20 bg-red-400/10 text-red-100"
              }`}
              role={memberShareMessage.type === "error" ? "alert" : "status"}
            >
              {memberShareMessage.text}
            </p>
          ) : null}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={shareWithSelectedMembers}
              disabled={
                memberShareBusy ||
                memberShareLoading ||
                !selectedMemberIds.length ||
                !shareOrganizationId
              }
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--app-button-bg)] px-3 py-2 text-xs font-semibold text-[var(--app-button-text)] transition hover:scale-[1.01] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {memberShareBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Users className="h-4 w-4" />
              )}
              {memberShareBusy ? copy.sharing : copy.shareSelected}
            </button>
            <button
              type="button"
              onClick={() => {
                if (memberShareBusy) return;
                setMemberShareArtifact(null);
                setMemberShareMessage(null);
                setSelectedMemberIds([]);
              }}
              disabled={memberShareBusy}
              className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs font-medium app-text-muted transition hover:text-[var(--app-text)] disabled:opacity-60"
            >
              {copy.cancel}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SourceTextRun({ run, onEdit, vt }) {
  return (
    <button
      type="button"
      title={`${vt.inlineEdit}: ${run.text}`}
      aria-label={`${vt.detectedText}: ${run.text}`}
      className="absolute z-10 border border-transparent bg-blue-400/0 transition hover:border-blue-500 hover:bg-blue-400/15 focus:border-blue-500 focus:bg-blue-400/15 focus:outline-none"
      style={{
        left: `${run.rectangle.x * 100}%`,
        top: `${run.rectangle.y * 100}%`,
        width: `${run.rectangle.width * 100}%`,
        height: `${run.rectangle.height * 100}%`,
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        onEdit(run);
      }}
    />
  );
}

function OverlayItem({
  item,
  selected,
  editing,
  interactive,
  pageMetrics,
  onSelect,
  onMoveStart,
  onResizeStart,
  onKeyboardAdjust,
  onStartTextEdit,
  onChangeText,
  onFinishTextEdit,
  vt,
}) {
  const style = {
    left: `${item.rectangle.x * 100}%`,
    top: `${item.rectangle.y * 100}%`,
    width: `${item.rectangle.width * 100}%`,
    height: `${item.rectangle.height * 100}%`,
    zIndex: isAnnotationItem(item) ? 40 : 30,
  };
  const pagePointScale = pageMetrics?.pdfWidth
    ? pageMetrics.width / pageMetrics.pdfWidth
    : 1;
  const textSize = Math.max(1, (item.fontSize || 12) * pagePointScale);
  const textStyle = textItemStyle(item, pageMetrics);

  return (
    <div
      role="button"
      tabIndex={interactive ? 0 : -1}
      aria-label={itemLabel(item, vt)}
      className={`absolute overflow-hidden select-none ${
        interactive && !editing ? "cursor-move" : editing ? "cursor-text" : "pointer-events-none"
      } ${selected ? "ring-2 ring-blue-500 ring-offset-1" : ""}`}
      style={style}
      onPointerDown={(event) => {
        if (!interactive || editing) return;
        onSelect(item.id);
        onMoveStart(event, item);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect(item.id);
          return;
        }
        if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
          event.preventDefault();
          const amount = event.altKey ? 0.001 : 0.005;
          onKeyboardAdjust(item, {
            deltaX:
              event.key === "ArrowLeft"
                ? -amount
                : event.key === "ArrowRight"
                  ? amount
                  : 0,
            deltaY:
              event.key === "ArrowUp"
                ? -amount
                : event.key === "ArrowDown"
                  ? amount
                  : 0,
            resize: event.shiftKey,
          });
        }
      }}
    >
      {item.kind === "replace_text" || item.kind === "add_text" ? (
        editing ? (
          <textarea
            autoFocus
            value={item.text}
            aria-label={item.kind === "replace_text" ? vt.replacementText : vt.insertedText}
            className="h-full w-full resize-none overflow-hidden outline-none"
            style={textStyle}
            onPointerDown={(event) => event.stopPropagation()}
            onChange={(event) => onChangeText(item.id, event.target.value)}
            onBlur={onFinishTextEdit}
            onKeyDown={(event) => {
              if (event.key === "Escape" || ((event.ctrlKey || event.metaKey) && event.key === "Enter")) {
                event.preventDefault();
                event.currentTarget.blur();
              }
            }}
          />
        ) : (
          <div
            className="h-full w-full overflow-hidden"
            style={textStyle}
            title={vt.inlineEdit}
            onDoubleClick={(event) => {
              if (!interactive) return;
              event.preventDefault();
              event.stopPropagation();
              onStartTextEdit(item.id);
            }}
          >
            {item.text || (item.kind === "replace_text" ? vt.replacementText : vt.insertedText)}
          </div>
        )
      ) : null}
      {item.kind === "highlight" ? (
        <div
          className="h-full w-full"
          style={{ backgroundColor: item.colorHex, opacity: item.opacity }}
        />
      ) : null}
      {item.kind === "whiteout" ? (
        <div className="h-full w-full border border-slate-300 bg-white/95" />
      ) : null}
      {["remove_text", "remove_image", "remove_signature"].includes(item.kind) ? (
        <div className="flex h-full w-full items-center justify-center border-2 border-dashed border-red-500 bg-red-500/15 px-1 text-center text-[10px] font-semibold text-red-700">
          {itemLabel(item, vt)}
        </div>
      ) : null}
      {item.kind === "draw" ? (
        <svg viewBox="0 0 1 1" preserveAspectRatio="none" className="h-full w-full overflow-visible">
          {(item.strokes || []).map((stroke, index) => (
            <polyline
              key={`${item.id}-stroke-${index}`}
              points={stroke.map((point) => `${point.x},${point.y}`).join(" ")}
              fill="none"
              stroke={item.colorHex || "#111111"}
              strokeWidth={(item.strokeWidth || 2) / 500}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
        </svg>
      ) : null}
      {item.kind === "add_image" ? (
        <div
          className="relative h-full w-full"
          style={{
            opacity: item.opacity ?? 1,
            border:
              item.borderColorHex && item.borderWidth > 0
                ? `${Math.max(1, item.borderWidth * pagePointScale)}px solid ${item.borderColorHex}`
                : "none",
          }}
        >
          <div style={imagePreviewStyle(item, pageMetrics)}>
            <AssetPreview
              file={item.assetFile}
              alt={vt.imageAddition}
              className="h-full w-full"
              fitMode={item.fitMode}
            />
          </div>
        </div>
      ) : null}
      {item.kind === "add_shape" ? (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-full w-full overflow-visible">
          {item.shapeType === "rectangle" ? (
            <rect
              x="1"
              y="1"
              width="98"
              height="98"
              fill={item.fillColorHex || "none"}
              stroke={item.strokeColorHex}
              strokeWidth={item.strokeWidth}
              vectorEffect="non-scaling-stroke"
              opacity={item.opacity}
            />
          ) : null}
          {item.shapeType === "ellipse" ? (
            <ellipse
              cx="50"
              cy="50"
              rx="49"
              ry="49"
              fill={item.fillColorHex || "none"}
              stroke={item.strokeColorHex}
              strokeWidth={item.strokeWidth}
              vectorEffect="non-scaling-stroke"
              opacity={item.opacity}
            />
          ) : null}
          {item.shapeType === "line" || item.shapeType === "arrow" ? (
            <>
              <defs>
                <marker
                  id={`arrow-${item.id}`}
                  markerWidth="8"
                  markerHeight="8"
                  refX="7"
                  refY="4"
                  orient="auto"
                  markerUnits="strokeWidth"
                >
                  <path d="M 0 0 L 8 4 L 0 8 z" fill={item.strokeColorHex} />
                </marker>
              </defs>
              <line
                x1="2"
                y1="98"
                x2="98"
                y2="2"
                stroke={item.strokeColorHex}
                strokeWidth={item.strokeWidth}
                vectorEffect="non-scaling-stroke"
                markerEnd={item.shapeType === "arrow" ? `url(#arrow-${item.id})` : undefined}
                opacity={item.opacity}
              />
            </>
          ) : null}
        </svg>
      ) : null}
      {item.kind === "add_comment" ? (
        <div
          title={item.comment || vt.commentText}
          className="flex h-[18px] w-[18px] items-center justify-center rounded-sm border border-amber-500/70 text-amber-950"
          style={{ backgroundColor: item.colorHex, opacity: item.opacity }}
        >
          <MessageSquareText className="h-3 w-3 shrink-0" />
        </div>
      ) : null}
      {item.kind === "add_signature" && item.signatureType === "typed" ? (
        <div
          className="flex h-full w-full items-center justify-center overflow-hidden px-1 text-center italic text-slate-900"
          style={{
            fontFamily: "Helvetica, Arial, sans-serif",
            fontSize: `${Math.max(9, textSize * 1.2)}px`,
          }}
        >
          {item.typedName || vt.signatureAddition}
        </div>
      ) : null}
      {item.kind === "add_signature" && item.signatureType === "drawn" ? (
        <svg viewBox="0 0 1 1" preserveAspectRatio="none" className="h-full w-full overflow-visible">
          {(item.signatureStrokes || []).map((stroke, index) => (
            <polyline
              key={`${item.id}-signature-${index}`}
              points={stroke.map((point) => `${point.x},${point.y}`).join(" ")}
              fill="none"
              stroke="#111111"
              strokeWidth="0.012"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
        </svg>
      ) : null}
      {item.kind === "add_signature" && item.signatureType === "uploaded_image" ? (
        <AssetPreview
          file={item.signatureImageFile}
          alt={vt.signatureAddition}
          className="h-full w-full object-contain"
        />
      ) : null}
      {selected && interactive && !editing ? (
        <button
          type="button"
          aria-label={vt.resize}
          className="absolute bottom-0 right-0 h-5 w-5 cursor-se-resize rounded-tl bg-blue-600 shadow"
          onPointerDown={(event) => {
            event.stopPropagation();
            onResizeStart(event, item);
          }}
        />
      ) : null}
    </div>
  );
}

function EditInspector({
  item,
  vt,
  pageCount,
  fontOptions = FONT_OPTIONS,
  onUpdate,
  onDelete,
  onDuplicate,
  onBringForward,
  onSendBackward,
  canBringForward,
  canSendBackward,
  onPickImage,
  onPickSignatureImage,
}) {
  if (!item) {
    return (
      <section className="rounded-3xl border app-surface-strong p-5">
        <h2 className="text-lg font-semibold app-text">{vt.inspector}</h2>
        <p className="mt-3 rounded-2xl border border-dashed app-surface p-5 text-sm app-text-muted">
          {vt.noSelection}
        </p>
      </section>
    );
  }

  return (
    <section className="rounded-3xl border app-surface-strong p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] app-text-soft">
            {vt.inspector}
          </p>
          <h2 className="mt-1 text-lg font-semibold app-text">{itemLabel(item, vt)}</h2>
        </div>
        <label className="flex items-center gap-2 rounded-full border app-surface px-3 py-1 text-xs app-text-muted">
          <span>{vt.currentPage}</span>
          <input
            type="number"
            min="1"
            max={pageCount || 1}
            value={item.page_number}
            onChange={(event) =>
              onUpdate({
                page_number: clamp(Number(event.target.value) || 1, 1, pageCount || 1),
              })
            }
            className="w-10 bg-transparent text-center app-text outline-none"
            aria-label={vt.currentPage}
          />
        </label>
      </div>

      {["remove_text", "remove_image", "remove_signature", "whiteout"].includes(item.kind) ? (
        <p className="mt-3 rounded-2xl border border-amber-400/25 bg-amber-400/10 p-3 text-xs text-amber-100">
          {vt.removeInstruction}
        </p>
      ) : null}

      {(item.kind === "replace_text" || item.kind === "add_text") && (
        <div className="mt-4 space-y-4">
          <label className="block text-sm font-medium app-text">
            {item.kind === "replace_text" ? vt.replacementText : vt.insertedText}
            <textarea
              value={item.text}
              rows={4}
              autoFocus
              onChange={(event) => onUpdate({ text: event.target.value })}
              className="mt-2 w-full rounded-2xl border app-surface px-4 py-3 app-text"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm font-medium app-text">
              {vt.fontFamily}
              <select
                value={item.fontFamily}
                onChange={(event) => onUpdate({ fontFamily: event.target.value })}
                className="mt-2 w-full rounded-2xl border app-surface px-3 py-3 app-text"
              >
                {fontOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-medium app-text">
              {vt.fontSize}
              <input
                type="number"
                min="4"
                max="144"
                step="1"
                value={item.fontSize}
                onChange={(event) => {
                  const fontSize = clamp(Number(event.target.value) || 12, 4, 144);
                  onUpdate({
                    fontSize,
                    minimumFontSize: Math.min(item.minimumFontSize, fontSize),
                  });
                }}
                className="mt-2 w-full rounded-2xl border app-surface px-4 py-3 app-text"
              />
            </label>
          </div>
          <div className="grid grid-cols-4 gap-2" role="group" aria-label={vt.fontFamily}>
            {[
              ["bold", "B", vt.bold],
              ["italic", "I", vt.italic],
              ["underline", "U", vt.underline],
              ["strikethrough", "S", vt.strikethrough],
            ].map(([field, label, title]) => (
              <button
                key={field}
                type="button"
                title={title}
                aria-pressed={Boolean(item[field])}
                onClick={() => onUpdate({ [field]: !item[field] })}
                className={`rounded-xl border px-3 py-2 text-sm font-semibold ${
                  item[field] ? "border-blue-400 bg-blue-500/15 text-blue-100" : "app-surface app-text"
                } ${field === "italic" ? "italic" : ""} ${
                  field === "underline" ? "underline" : ""
                } ${field === "strikethrough" ? "line-through" : ""}`}
              >
                {label}
              </button>
            ))}
          </div>
          <div>
            <p className="text-sm font-medium app-text">{vt.alignment}</p>
            <div className="mt-2 grid grid-cols-4 gap-2">
              {TEXT_ALIGNMENTS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  title={vt[option.label]}
                  aria-pressed={item.textAlignment === option.value}
                  onClick={() => onUpdate({ textAlignment: option.value })}
                  className={`rounded-xl border px-2 py-2 text-xs font-semibold ${
                    item.textAlignment === option.value
                      ? "border-blue-400 bg-blue-500/15 text-blue-100"
                      : "app-surface app-text"
                  }`}
                >
                  {option.value === "left"
                    ? "≡"
                    : option.value === "center"
                      ? "≣"
                      : option.value === "right"
                        ? "≡"
                        : "☰"}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm font-medium app-text">
              {vt.color}
              <input
                type="color"
                value={item.colorHex}
                onChange={(event) => onUpdate({ colorHex: event.target.value })}
                className="mt-2 h-12 w-full rounded-2xl border app-surface p-1"
              />
            </label>
            <label className="text-sm font-medium app-text">
              {vt.lineSpacing}
              <input
                type="number"
                min="0.8"
                max="3"
                step="0.1"
                value={item.lineHeight}
                onChange={(event) =>
                  onUpdate({ lineHeight: clamp(Number(event.target.value) || 1.2, 0.8, 3) })
                }
                className="mt-2 w-full rounded-2xl border app-surface px-4 py-3 app-text"
              />
            </label>
          </div>
          <label className="block text-sm font-medium app-text">
            {vt.textOpacity}: {Math.round((item.opacity ?? 1) * 100)}%
            <input
              type="range"
              min="5"
              max="100"
              step="5"
              value={Math.round((item.opacity ?? 1) * 100)}
              onChange={(event) => onUpdate({ opacity: Number(event.target.value) / 100 })}
              className="mt-3 w-full"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="rounded-2xl border app-surface p-3 text-sm font-medium app-text">
              <span className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(item.backgroundColorHex)}
                  onChange={(event) =>
                    onUpdate({ backgroundColorHex: event.target.checked ? "#ffffff" : null })
                  }
                />
                {vt.background}
              </span>
              <input
                type="color"
                value={item.backgroundColorHex || "#ffffff"}
                disabled={!item.backgroundColorHex}
                onChange={(event) => onUpdate({ backgroundColorHex: event.target.value })}
                className="mt-3 h-10 w-full rounded-xl border app-surface p-1 disabled:opacity-40"
              />
            </label>
            <label className="rounded-2xl border app-surface p-3 text-sm font-medium app-text">
              <span className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(item.borderColorHex)}
                  onChange={(event) =>
                    onUpdate({
                      borderColorHex: event.target.checked ? "#111111" : null,
                      borderWidth: event.target.checked ? Math.max(item.borderWidth || 0, 1) : 0,
                    })
                  }
                />
                {vt.border}
              </span>
              <input
                type="color"
                value={item.borderColorHex || "#111111"}
                disabled={!item.borderColorHex}
                onChange={(event) => onUpdate({ borderColorHex: event.target.value })}
                className="mt-3 h-10 w-full rounded-xl border app-surface p-1 disabled:opacity-40"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm font-medium app-text">
              {vt.borderWidth}
              <input
                type="number"
                min="0"
                max="12"
                step="0.25"
                disabled={!item.borderColorHex}
                value={item.borderWidth}
                onChange={(event) =>
                  onUpdate({ borderWidth: clamp(Number(event.target.value) || 0, 0, 12) })
                }
                className="mt-2 w-full rounded-2xl border app-surface px-4 py-3 app-text disabled:opacity-40"
              />
            </label>
            <label className="text-sm font-medium app-text">
              {vt.padding}
              <input
                type="number"
                min="0"
                max="36"
                step="0.5"
                value={item.padding}
                onChange={(event) =>
                  onUpdate({ padding: clamp(Number(event.target.value) || 0, 0, 36) })
                }
                className="mt-2 w-full rounded-2xl border app-surface px-4 py-3 app-text"
              />
            </label>
          </div>
          <label className="block text-sm font-medium app-text">
            {vt.rotation}
            <select
              value={item.rotation}
              onChange={(event) => onUpdate({ rotation: Number(event.target.value) })}
              className="mt-2 w-full rounded-2xl border app-surface px-4 py-3 app-text"
            >
              {[0, 90, 180, 270].map((value) => (
                <option key={value} value={value}>
                  {value}°
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium app-text">
            {vt.link}
            <input
              type="url"
              value={item.linkUrl}
              placeholder="https://"
              onChange={(event) => onUpdate({ linkUrl: event.target.value })}
              className="mt-2 w-full rounded-2xl border app-surface px-4 py-3 app-text"
            />
            <span className="mt-1 block text-xs app-text-muted">{vt.linkHelp}</span>
          </label>
          <label className="flex items-start gap-3 rounded-2xl border app-surface p-3 text-sm app-text">
            <input
              type="checkbox"
              checked={item.autoFit}
              onChange={(event) => onUpdate({ autoFit: event.target.checked })}
              className="mt-1"
            />
            <span className="flex-1">{vt.autoFit}</span>
            <input
              type="number"
              min="4"
              max={item.fontSize}
              step="1"
              disabled={!item.autoFit}
              value={item.minimumFontSize}
              aria-label={vt.minimumFontSize}
              onChange={(event) =>
                onUpdate({
                  minimumFontSize: clamp(
                    Number(event.target.value) || 4,
                    4,
                    item.fontSize,
                  ),
                })
              }
              className="w-16 rounded-lg border app-surface px-2 py-1 text-center app-text disabled:opacity-40"
            />
          </label>
        </div>
      )}

      {item.kind === "highlight" ? (
        <div className="mt-4 grid grid-cols-2 gap-3">
          <label className="text-sm font-medium app-text">
            {vt.color}
            <input
              type="color"
              value={item.colorHex}
              onChange={(event) => onUpdate({ colorHex: event.target.value })}
              className="mt-2 h-12 w-full rounded-2xl border app-surface p-1"
            />
          </label>
          <label className="text-sm font-medium app-text">
            {vt.opacity}: {Math.round(item.opacity * 100)}%
            <input
              type="range"
              min="5"
              max="100"
              step="5"
              value={Math.round(item.opacity * 100)}
              onChange={(event) => onUpdate({ opacity: Number(event.target.value) / 100 })}
              className="mt-4 w-full"
            />
          </label>
        </div>
      ) : null}

      {item.kind === "draw" ? (
        <div className="mt-4 grid grid-cols-2 gap-3">
          <label className="text-sm font-medium app-text">
            {vt.strokeWidth}
            <input
              type="number"
              min="0.25"
              max="25"
              step="0.25"
              value={item.strokeWidth}
              onChange={(event) =>
                onUpdate({ strokeWidth: clamp(Number(event.target.value) || 2, 0.25, 25) })
              }
              className="mt-2 w-full rounded-2xl border app-surface px-4 py-3 app-text"
            />
          </label>
          <label className="text-sm font-medium app-text">
            {vt.color}
            <input
              type="color"
              value={item.colorHex}
              onChange={(event) => onUpdate({ colorHex: event.target.value })}
              className="mt-2 h-12 w-full rounded-2xl border app-surface p-1"
            />
          </label>
        </div>
      ) : null}

      {item.kind === "add_image" ? (
        <div className="mt-4 space-y-4">
          <button
            type="button"
            onClick={onPickImage}
            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border app-surface px-4 py-3 text-sm font-semibold app-text"
          >
            <FileImage className="h-4 w-4" />
            {vt.replaceImage}
          </button>
          {item.assetFile ? (
            <p className="mt-2 truncate text-xs app-text-muted">{item.assetFile.name}</p>
          ) : null}
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm font-medium app-text">
              {vt.imageFit}
              <select
                value={item.fitMode}
                onChange={(event) => onUpdate({ fitMode: event.target.value })}
                className="mt-2 w-full rounded-2xl border app-surface px-3 py-3 app-text"
              >
                <option value="contain">{vt.contain}</option>
                <option value="stretch">{vt.stretch}</option>
              </select>
            </label>
            <label className="text-sm font-medium app-text">
              {vt.rotation}
              <select
                value={item.rotation}
                onChange={(event) => onUpdate({ rotation: Number(event.target.value) })}
                className="mt-2 w-full rounded-2xl border app-surface px-3 py-3 app-text"
              >
                {[0, 90, 180, 270].map((value) => (
                  <option key={value} value={value}>
                    {value}°
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="block text-sm font-medium app-text">
            {vt.opacity}: {Math.round((item.opacity ?? 1) * 100)}%
            <input
              type="range"
              min="5"
              max="100"
              step="5"
              value={Math.round((item.opacity ?? 1) * 100)}
              onChange={(event) => onUpdate({ opacity: Number(event.target.value) / 100 })}
              className="mt-3 w-full"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm font-medium app-text">
              {vt.border}
              <input
                type="color"
                value={item.borderColorHex || "#111111"}
                onChange={(event) =>
                  onUpdate({
                    borderColorHex: event.target.value,
                    borderWidth: Math.max(item.borderWidth || 0, 1),
                  })
                }
                className="mt-2 h-12 w-full rounded-2xl border app-surface p-1"
              />
            </label>
            <label className="text-sm font-medium app-text">
              {vt.borderWidth}
              <input
                type="number"
                min="0"
                max="12"
                step="0.25"
                value={item.borderWidth}
                onChange={(event) => {
                  const borderWidth = clamp(Number(event.target.value) || 0, 0, 12);
                  onUpdate({
                    borderWidth,
                    borderColorHex: borderWidth > 0 ? item.borderColorHex || "#111111" : null,
                  });
                }}
                className="mt-2 w-full rounded-2xl border app-surface px-4 py-3 app-text"
              />
            </label>
          </div>
        </div>
      ) : null}

      {item.kind === "add_shape" ? (
        <div className="mt-4 space-y-4">
          <label className="block text-sm font-medium app-text">
            {vt.shapeType}
            <select
              value={item.shapeType}
              onChange={(event) => onUpdate({ shapeType: event.target.value })}
              className="mt-2 w-full rounded-2xl border app-surface px-4 py-3 app-text"
            >
              <option value="rectangle">{vt.rectangleShape}</option>
              <option value="ellipse">{vt.ellipseShape}</option>
              <option value="line">{vt.lineShape}</option>
              <option value="arrow">{vt.arrowShape}</option>
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm font-medium app-text">
              {vt.color}
              <input
                type="color"
                value={item.strokeColorHex}
                onChange={(event) => onUpdate({ strokeColorHex: event.target.value })}
                className="mt-2 h-12 w-full rounded-2xl border app-surface p-1"
              />
            </label>
            <label className="text-sm font-medium app-text">
              {vt.strokeWidth}
              <input
                type="number"
                min="0.25"
                max="25"
                step="0.25"
                value={item.strokeWidth}
                onChange={(event) =>
                  onUpdate({ strokeWidth: clamp(Number(event.target.value) || 1.5, 0.25, 25) })
                }
                className="mt-2 w-full rounded-2xl border app-surface px-4 py-3 app-text"
              />
            </label>
          </div>
          {!["line", "arrow"].includes(item.shapeType) ? (
            <label className="rounded-2xl border app-surface p-3 text-sm font-medium app-text">
              <span className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(item.fillColorHex)}
                  onChange={(event) =>
                    onUpdate({ fillColorHex: event.target.checked ? "#dbeafe" : null })
                  }
                />
                {item.fillColorHex ? vt.fill : vt.noFill}
              </span>
              <input
                type="color"
                value={item.fillColorHex || "#dbeafe"}
                disabled={!item.fillColorHex}
                onChange={(event) => onUpdate({ fillColorHex: event.target.value })}
                className="mt-3 h-10 w-full rounded-xl border app-surface p-1 disabled:opacity-40"
              />
            </label>
          ) : null}
          <label className="block text-sm font-medium app-text">
            {vt.opacity}: {Math.round((item.opacity ?? 1) * 100)}%
            <input
              type="range"
              min="5"
              max="100"
              step="5"
              value={Math.round((item.opacity ?? 1) * 100)}
              onChange={(event) => onUpdate({ opacity: Number(event.target.value) / 100 })}
              className="mt-3 w-full"
            />
          </label>
        </div>
      ) : null}

      {item.kind === "add_comment" ? (
        <div className="mt-4 space-y-4">
          <label className="block text-sm font-medium app-text">
            {vt.commentText}
            <textarea
              rows={5}
              value={item.comment}
              onChange={(event) => onUpdate({ comment: event.target.value })}
              className="mt-2 w-full rounded-2xl border app-surface px-4 py-3 app-text"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm font-medium app-text">
              {vt.commentAuthor}
              <input
                value={item.author}
                onChange={(event) => onUpdate({ author: event.target.value })}
                className="mt-2 w-full rounded-2xl border app-surface px-4 py-3 app-text"
              />
            </label>
            <label className="text-sm font-medium app-text">
              {vt.color}
              <input
                type="color"
                value={item.colorHex}
                onChange={(event) => onUpdate({ colorHex: event.target.value })}
                className="mt-2 h-12 w-full rounded-2xl border app-surface p-1"
              />
            </label>
          </div>
          <label className="block text-sm font-medium app-text">
            {vt.opacity}: {Math.round((item.opacity ?? 1) * 100)}%
            <input
              type="range"
              min="5"
              max="100"
              step="5"
              value={Math.round((item.opacity ?? 1) * 100)}
              onChange={(event) => onUpdate({ opacity: Number(event.target.value) / 100 })}
              className="mt-3 w-full"
            />
          </label>
        </div>
      ) : null}

      {item.kind === "add_signature" ? (
        <div className="mt-4 space-y-4">
          <label className="block text-sm font-medium app-text">
            {vt.signatureType}
            <select
              value={item.signatureType}
              onChange={(event) => onUpdate({ signatureType: event.target.value })}
              className="mt-2 w-full rounded-2xl border app-surface px-4 py-3 app-text"
            >
              <option value="typed">{vt.typed}</option>
              <option value="drawn">{vt.drawn}</option>
              <option value="uploaded_image">{vt.uploaded}</option>
            </select>
          </label>
          {item.signatureType === "typed" ? (
            <label className="block text-sm font-medium app-text">
              {vt.typedName}
              <input
                value={item.typedName}
                onChange={(event) => onUpdate({ typedName: event.target.value })}
                className="mt-2 w-full rounded-2xl border app-surface px-4 py-3 app-text"
              />
            </label>
          ) : null}
          {item.signatureType === "drawn" ? (
            <SignaturePad
              strokes={item.signatureStrokes}
              onChange={(signatureStrokes) => onUpdate({ signatureStrokes })}
              vt={vt}
            />
          ) : null}
          {item.signatureType === "uploaded_image" ? (
            <div>
              <button
                type="button"
                onClick={onPickSignatureImage}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border app-surface px-4 py-3 text-sm font-semibold app-text"
              >
                <FileImage className="h-4 w-4" />
                {vt.chooseSignatureImage}
              </button>
              {item.signatureImageFile ? (
                <p className="mt-2 truncate text-xs app-text-muted">
                  {item.signatureImageFile.name}
                </p>
              ) : null}
            </div>
          ) : null}
          <label className="flex items-start gap-3 rounded-2xl border app-surface p-3 text-sm app-text">
            <input
              type="checkbox"
              checked={item.consentAccepted}
              onChange={(event) => onUpdate({ consentAccepted: event.target.checked })}
              className="mt-1"
            />
            <span>{vt.signatureConsent}</span>
          </label>
        </div>
      ) : null}

      <div className="mt-5 grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={onBringForward}
          disabled={!canBringForward}
          title={vt.layerHelp}
          className="rounded-2xl border app-surface px-3 py-2 text-xs font-semibold app-text"
        >
          {vt.bringForward}
        </button>
        <button
          type="button"
          onClick={onSendBackward}
          disabled={!canSendBackward}
          title={vt.layerHelp}
          className="rounded-2xl border app-surface px-3 py-2 text-xs font-semibold app-text"
        >
          {vt.sendBackward}
        </button>
        <button
          type="button"
          onClick={onDuplicate}
          className="inline-flex items-center justify-center gap-2 rounded-2xl border app-surface px-3 py-3 text-sm font-semibold app-text"
        >
          <Plus className="h-4 w-4" />
          {vt.duplicateEdit}
        </button>
        <button
          type="button"
          onClick={onDelete}
          className="inline-flex items-center justify-center gap-2 rounded-2xl border border-red-400/30 bg-red-400/10 px-3 py-3 text-sm font-semibold text-red-200"
        >
          <Trash2 className="h-4 w-4" />
          {vt.deleteEdit}
        </button>
      </div>
    </section>
  );
}

function textOperationForItem(base, item, operationId, vt) {
  const linkUrl = String(item.linkUrl || "").trim();
  if (
    linkUrl &&
    (!/^(?:https?:\/\/|mailto:)\S+$/i.test(linkUrl) || linkUrl.length > 2048)
  ) {
    throw new Error(vt.badLink);
  }
  return {
    ...base,
    operation_id: operationId,
    operation: "add_text",
    text: item.text.trim(),
    font_size: item.fontSize,
    font_family: item.fontFamily,
    color_hex: item.colorHex,
    font_weight: item.bold ? "bold" : "normal",
    font_style: item.italic ? "italic" : "normal",
    underline: Boolean(item.underline),
    strikethrough: Boolean(item.strikethrough),
    text_alignment: item.textAlignment,
    line_height: item.lineHeight,
    opacity: item.opacity,
    background_color_hex: item.backgroundColorHex || null,
    background_opacity: item.backgroundOpacity ?? 1,
    border_color_hex: item.borderColorHex || null,
    border_width: item.borderColorHex ? item.borderWidth : 0,
    padding: item.padding,
    rotation: item.rotation,
    link_url: linkUrl || null,
    auto_fit: Boolean(item.autoFit),
    minimum_font_size: Math.min(item.minimumFontSize, item.fontSize),
  };
}

async function serializeItems(items, vt) {
  const operations = [];
  for (const item of items) {
    if (SOURCE_TEXT_KINDS.has(item.kind)) {
      if (item.kind === "source_insert" && !item.text.trim()) continue;
      operations.push(sourceTextOperation(item));
      continue;
    }
    const base = {
      page_number: item.page_number,
      rectangle: item.rectangle,
    };
    if (!validRectangle(item.rectangle)) throw new Error(vt.badPlacement);

    if (item.kind === "replace_text") {
      if (!item.text.trim()) throw new Error(vt.noText);
      if (!item.originalText?.trim() || !validRectangle(item.sourceRectangle)) {
        throw new Error(vt.noSourceText);
      }
      operations.push({
        ...textOperationForItem(base, item, item.id, vt),
        operation: "replace_text",
        original_text: item.originalText,
        source_rectangle: item.sourceRectangle,
        source_page_number: item.sourcePageNumber,
      });
      continue;
    }

    if (item.kind === "add_text") {
      if (!item.text.trim()) throw new Error(vt.noText);
      operations.push(textOperationForItem(base, item, item.id, vt));
      continue;
    }

    if (item.kind === "remove_text") {
      operations.push({
        ...base,
        operation_id: item.id,
        operation: "remove_text",
        removal_mode: "whiteout_region",
      });
      continue;
    }

    if (item.kind === "highlight") {
      operations.push({
        ...base,
        operation_id: item.id,
        operation: "highlight",
        color_hex: item.colorHex,
        opacity: item.opacity,
      });
      continue;
    }

    if (item.kind === "whiteout") {
      operations.push({ ...base, operation_id: item.id, operation: "whiteout" });
      continue;
    }

    if (item.kind === "draw") {
      const path = strokesToSvgPath(item.strokes);
      if (!path) throw new Error(vt.noDrawing);
      operations.push({
        ...base,
        operation_id: item.id,
        operation: "draw",
        path_svg: path,
        stroke_width: item.strokeWidth,
        stroke_color_hex: item.colorHex,
      });
      continue;
    }

    if (item.kind === "add_image") {
      if (!item.assetFile) throw new Error(vt.noImage);
      operations.push({
        ...base,
        operation_id: item.id,
        operation: "add_image",
        image_storage_key: `asset:${item.id}`,
        image_mime_type: item.assetFile.type || "image/png",
        fit_mode: item.fitMode,
        rotation: item.rotation,
        opacity: item.opacity,
        border_color_hex: item.borderColorHex || null,
        border_width: item.borderColorHex ? item.borderWidth : 0,
        _assetFile: item.assetFile,
      });
      continue;
    }

    if (item.kind === "add_shape") {
      operations.push({
        ...base,
        operation_id: item.id,
        operation: "add_shape",
        shape_type: item.shapeType,
        stroke_color_hex: item.strokeColorHex,
        stroke_width: item.strokeWidth,
        fill_color_hex: item.fillColorHex || null,
        opacity: item.opacity,
      });
      continue;
    }

    if (item.kind === "add_comment") {
      if (!item.comment.trim()) throw new Error(vt.noComment);
      operations.push({
        ...base,
        operation_id: item.id,
        operation: "add_comment",
        comment: item.comment.trim(),
        author: item.author.trim() || null,
        color_hex: item.colorHex,
        opacity: item.opacity,
      });
      continue;
    }

    if (item.kind === "remove_image") {
      operations.push({
        ...base,
        operation_id: item.id,
        operation: "remove_image",
        removal_mode: "whiteout_region",
      });
      continue;
    }

    if (item.kind === "add_signature") {
      if (!item.consentAccepted) throw new Error(vt.noConsent);
      if (item.signatureType === "typed") {
        if (!item.typedName.trim()) throw new Error(vt.noSignature);
        operations.push({
          ...base,
          operation_id: item.id,
          operation: "add_signature",
          signature_type: "typed",
          typed_name: item.typedName.trim(),
          consent_accepted: true,
        });
        continue;
      }
      if (item.signatureType === "drawn") {
        if (!strokesToSvgPath(item.signatureStrokes)) throw new Error(vt.noSignature);
        const file = await strokesToPngFile(item.signatureStrokes, `${item.id}.png`);
        operations.push({
          ...base,
          operation_id: item.id,
          operation: "add_signature",
          signature_type: "drawn",
          signature_svg_storage_key: `asset:${item.id}`,
          consent_accepted: true,
          _assetFile: file,
        });
        continue;
      }
      if (!item.signatureImageFile) throw new Error(vt.noSignature);
      operations.push({
        ...base,
        operation_id: item.id,
        operation: "add_signature",
        signature_type: "uploaded_image",
        signature_image_storage_key: `asset:${item.id}`,
        consent_accepted: true,
        _assetFile: item.signatureImageFile,
      });
      continue;
    }

    if (item.kind === "remove_signature") {
      operations.push({
        ...base,
        operation_id: item.id,
        operation: "remove_signature",
        removal_mode: "whiteout_region",
      });
    }
  }
  if (operations.length > 2000) throw new Error(vt.tooManyOperations);
  if (operations.filter((operation) => operation._assetFile).length > 25) {
    throw new Error(vt.tooManyAssets);
  }
  return operations;
}

export default function EditPdfPage() {
  const router = useRouter();
  const { language } = useLanguage();
  const { user, authChecked } = useAccount();
  const t = useMemo(() => copy[language] || copy.en, [language]);
  const vt = useMemo(() => ({ ...(VISUAL_COPY[language] || VISUAL_COPY.en), ...sourceCopy(language) }), [language]);

  const fileInputRef = useRef(null);
  const imageInputRef = useRef(null);
  const replaceImageInputRef = useRef(null);
  const signatureImageInputRef = useRef(null);
  const canvasRef = useRef(null);
  const overlayRef = useRef(null);
  const renderTaskRef = useRef(null);
  const interactionRef = useRef(null);
  const inlineEditSnapshotRef = useRef(null);
  const pendingImageRef = useRef(null);
  const submitControllerRef = useRef(null);
  const editRevisionRef = useRef(0);
  const filePickRevisionRef = useRef(0);
  const loadedDocumentRef = useRef(null);
  const pageRenderRevisionRef = useRef(0);
  const renderedPageRef = useRef(null);
  const sourceCacheRef = useRef(new Map());
  const editSourceRef = useRef(null);
  const sourceOwnerKey = String(user?.id || user?.sub || user?.user_id || (user ? "authenticated" : "guest"));

  const [file, setFile] = useState(null);
  const [pdfDocument, setPdfDocument] = useState(null);
  const [pageCount, setPageCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [zoom, setZoom] = useState(1);
  const [pageMetrics, setPageMetrics] = useState(null);
  const [pageTextRuns, setPageTextRuns] = useState([]);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState("");

  const [tool, setTool] = useState("edit_text");
  const [sourceProfile, setSourceProfile] = useState(null);
  const [sourceLoading, setSourceLoading] = useState(false);
  const [sourceError, setSourceError] = useState("");
  const [sourceRetry, setSourceRetry] = useState(0);
  const [activeSourceId, setActiveSourceId] = useState(null);
  const [focusedSourceId, setFocusedSourceId] = useState(null);
  const [items, setItems] = useState([]);
  const itemsRef = useRef([]);
  const [past, setPast] = useState([]);
  const [future, setFuture] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [inlineEditingId, setInlineEditingId] = useState(null);
  const [draftRectangle, setDraftRectangle] = useState(null);
  const [draftStroke, setDraftStroke] = useState([]);

  const [outputFilename, setOutputFilename] = useState("edited-document.pdf");
  const [generatePreview, setGeneratePreview] = useState(true);
  const [busy, setBusy] = useState(false);
  const [busyStage, setBusyStage] = useState("");
  const [error, setError] = useState("");
  const [response, setResponse] = useState(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [reviewedFile, setReviewedFile] = useState(null);

  const isRenderedPageReady = useCallback(() => {
    return (
      !pdfLoading && !pdfError &&
      isCurrentPageRender(renderedPageRef.current, {
        file, document: pdfDocument, pageNumber: currentPage, zoom,
        canvas: canvasRef.current, revision: pageRenderRevisionRef.current,
      })
    );
  }, [file, pdfDocument, currentPage, zoom, pdfLoading, pdfError]);

  const canEditRenderedPage = useCallback(
    () => !busy && !submitControllerRef.current && isRenderedPageReady(),
    [busy, isRenderedPageReady],
  );

  const pageRendered = isRenderedPageReady();
  const pageReady = canEditRenderedPage();

  const invalidateRenderedPage = useCallback(() => {
    pageRenderRevisionRef.current += 1;
    renderedPageRef.current = null;
    renderTaskRef.current?.cancel?.();
    const interaction = interactionRef.current;
    if (interaction?.snapshot && interaction.snapshot !== itemsRef.current) {
      itemsRef.current = interaction.snapshot;
      editRevisionRef.current += 1;
      setItems(interaction.snapshot);
      setResponse(null);
    }
    interactionRef.current = null;
    setPdfError("");
    setPageMetrics(null);
    setPageTextRuns([]);
    setDraftRectangle(null);
    setDraftStroke([]);
  }, []);

  const selectedItem = useMemo(
    () => items.find((item) => item.id === selectedId) || null,
    [items, selectedId],
  );
  const selectedLayerItems = selectedItem
    ? items.filter((item) => item.page_number === selectedItem.page_number && isAnnotationItem(item) === isAnnotationItem(selectedItem))
    : [];
  const selectedLayerPosition = selectedLayerItems.findIndex((item) => item.id === selectedId);
  const currentPageItems = useMemo(
    () => items.filter((item) => item.page_number === currentPage && !SOURCE_TEXT_KINDS.has(item.kind))
      .sort((first, second) => Number(isAnnotationItem(first)) - Number(isAnnotationItem(second))),
    [items, currentPage],
  );

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    setPageInput(String(currentPage));
  }, [currentPage]);

  useEffect(() => {
    sourceCacheRef.current.clear();
    editSourceRef.current = null;
    setActiveSourceId(null);
  }, [file, sourceOwnerKey]);

  useEffect(() => {
    setReviewed(false);
    setReviewedFile(null);
    if (!response) setPreviewOpen(false);
  }, [response]);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    let removeFonts = () => {};
    setSourceProfile(null); setSourceError(""); setActiveSourceId(null); setFocusedSourceId(null);
    if (!file || !pdfDocument || loadedDocumentRef.current?.file !== file) {
      setSourceLoading(false);
      return () => controller.abort();
    }
    setSourceLoading(true);
    async function readSource() {
      try {
        let profile = sourceCacheRef.current.get(currentPage);
        if (!profile) {
          const ref = editSourceRef.current;
          const token = ref?.file === file && ref.owner === sourceOwnerKey && ref.expires > Date.now() ? ref.id : null;
          const inspect = (id) => {
            const form = new FormData();
            if (id) form.append("edit_session_id", id);
            else { form.append("file", file); form.append("reuse_source", "true"); }
            form.append("page_number", String(currentPage));
            return postAnalyzerFeature("pdf/edit/inspect", form, Boolean(user), { signal: controller.signal });
          };
          try { profile = await inspect(token); }
          catch (caught) {
            if (!token || controller.signal.aborted || String(caught?.rawCode || caught?.code).toUpperCase() !== "SOURCE_SESSION_EXPIRED") throw caught;
            editSourceRef.current = null;
            profile = await inspect(null); // Safe: inspection consumes no processing credit.
          }
          if (cancelled || controller.signal.aborted) return;
          if (profile.page_number !== currentPage || profile.page_count !== pdfDocument.numPages ||
            !/^[a-f0-9]{64}$/.test(profile.source_checksum_sha256) || !Array.isArray(profile.blocks)) {
            throw Object.assign(new Error("SOURCE_DOCUMENT_CHANGED"), { code: "SOURCE_DOCUMENT_CHANGED" });
          }
          if (ref?.file === file && ref.owner === sourceOwnerKey && ref.checksum && ref.checksum !== profile.source_checksum_sha256) {
            sourceCacheRef.current.clear();
            editSourceRef.current = null;
            throw Object.assign(new Error("SOURCE_DOCUMENT_CHANGED"), { code: "SOURCE_DOCUMENT_CHANGED" });
          }
          if (/^[A-Za-z0-9_-]{43}$/.test(profile.edit_session_id || "") && Number.isFinite(profile.edit_session_ttl_seconds)) {
            editSourceRef.current = { file, owner: sourceOwnerKey, id: profile.edit_session_id,
              checksum: profile.source_checksum_sha256,
              expires: Date.now() + Math.max(0, profile.edit_session_ttl_seconds - 10) * 1000 };
          }
          sourceCacheRef.current.set(currentPage, profile);
          // Cache only a small number of pages; fonts and backing images can be large.
          while (sourceCacheRef.current.size > 3) sourceCacheRef.current.delete(sourceCacheRef.current.keys().next().value);
        }
        const release = await installSourceFonts(profile, controller.signal);
        if (cancelled) { release(); return; }
        removeFonts = release;
        setSourceProfile(profile);
      } catch (caught) {
        if (!cancelled && caught?.name !== "AbortError") {
          setSourceError(sourceErrorMessage(caught, language, resolveErrorMessage(caught, language, "PREVIEW_UNAVAILABLE")));
        }
      } finally {
        if (!cancelled) setSourceLoading(false);
      }
    }
    void readSource();
    return () => { cancelled = true; controller.abort(); removeFonts(); };
  }, [file, pdfDocument, currentPage, sourceRetry, language, sourceOwnerKey]);

  useEffect(() => {
    function warnBeforeUnload(event) {
      if (!itemsRef.current.length || response) return;
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, [response]);

  useEffect(
    () => () => {
      submitControllerRef.current?.abort();
    },
    [],
  );

  const pushHistory = useCallback((snapshot) => {
    setPast((current) => [...current, snapshot].slice(-MAX_HISTORY));
    setFuture([]);
  }, []);

  function setItemsWithoutHistory(updater) {
    const current = itemsRef.current;
    const next = typeof updater === "function" ? updater(current) : updater;
    if (next === current) return;
    itemsRef.current = next;
    editRevisionRef.current += 1;
    setItems(next);
    setResponse(null);
  }

  const commitItems = useCallback(
    (updater) => {
      const current = itemsRef.current;
      const next = typeof updater === "function" ? updater(current) : updater;
      if (next === current) return;
      pushHistory(current);
      editRevisionRef.current += 1;
      itemsRef.current = next;
      setItems(next);
      setResponse(null);
    },
    [pushHistory],
  );

  function updateSelected(patch) {
    if (!canEditRenderedPage() || !selectedId || selectedItem?.page_number !== currentPage) return;
    commitItems((current) =>
      current.map((item) =>
        item.id === selectedId ? { ...item, ...patch } : item,
      ),
    );
    if (patch.page_number && patch.page_number !== currentPage) {
      invalidateRenderedPage();
      setCurrentPage(patch.page_number);
      setPageInput(String(patch.page_number));
    }
  }

  function moveSelectedLayer(direction) {
    if (!canEditRenderedPage() || !selectedId || selectedItem?.page_number !== currentPage) return;
    commitItems((current) => {
      const index = current.findIndex((item) => item.id === selectedId);
      if (index < 0) return current;
      const pageNumber = current[index].page_number;
      const layerIndices = current
        .map((item, itemIndex) =>
          item.page_number === pageNumber && isAnnotationItem(item) === isAnnotationItem(current[index]) ? itemIndex : -1,
        )
        .filter((itemIndex) => itemIndex >= 0);
      const layerPosition = layerIndices.indexOf(index);
      const targetPosition = clamp(
        layerPosition + direction,
        0,
        layerIndices.length - 1,
      );
      if (targetPosition === layerPosition) return current;
      const target = layerIndices[targetPosition];
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function startInlineTextEdit(itemId) {
    if (!canEditRenderedPage() || !itemsRef.current.some((item) => item.id === itemId && item.page_number === currentPage)) return;
    inlineEditSnapshotRef.current = itemsRef.current;
    setSelectedId(itemId);
    setInlineEditingId(itemId);
  }

  function updateInlineText(itemId, text) {
    if (!canEditRenderedPage() || submitControllerRef.current) return;
    setItemsWithoutHistory((current) =>
      current.map((item) => (item.id === itemId && item.page_number === currentPage ? { ...item, text } : item)),
    );
  }

  function selectItemOnRenderedPage(itemId) {
    if (!canEditRenderedPage() || !itemsRef.current.some((item) => item.id === itemId && item.page_number === currentPage)) return;
    setSelectedId(itemId);
  }

  function finishInlineTextEdit() {
    const snapshot = inlineEditSnapshotRef.current;
    inlineEditSnapshotRef.current = null;
    setInlineEditingId(null);
    if (snapshot && (snapshot.length !== itemsRef.current.length || snapshot.some((item, index) => item !== itemsRef.current[index]))) pushHistory(snapshot);
    setActiveSourceId(null);
  }

  function beginSourceText(block, item = null) {
    if (!canEditRenderedPage() || sourceLoading || !block.editable) return;
    inlineEditSnapshotRef.current = itemsRef.current;
    setActiveSourceId(item?.kind === "source_insert" ? item.id : block.id);
    setFocusedSourceId(block.id);
    setSelectedId(item?.id || itemsRef.current.find((candidate) => candidate.sourceBlock?.id === block.id && candidate.kind === "source_text")?.id || null);
  }

  function changeSourceText(block, text, insertedItem = null) {
    if (!canEditRenderedPage() || !sourceProfile || submitControllerRef.current) return;
    const isInserted = insertedItem?.kind === "source_insert";
    const existing = isInserted ? insertedItem : itemsRef.current.find((candidate) => candidate.kind === "source_text" && candidate.sourceBlock?.id === block.id);
    if (!isInserted && text === block.text && !Object.keys(existing?.sourceFormat || {}).length) {
      if (existing) setItemsWithoutHistory((current) => current.filter((candidate) => candidate.id !== existing.id));
      setSelectedId(null);
      return;
    }
    const next = { ...(existing || {}), id: existing?.id || uid("source"),
      kind: isInserted ? "source_insert" : "source_text", page_number: currentPage,
      rectangle: existing?.rectangle || block.rectangle, sourceBlock:block,
      sourceChecksum:sourceProfile.source_checksum_sha256, text };
    setItemsWithoutHistory((current) => existing ? current.map((candidate) => candidate.id === existing.id ? next : candidate) : [...current,next]);
    setSelectedId(next.id);
  }

  function updateSourceFormat(patch) {
    if (!canEditRenderedPage() || !sourceProfile || sourceProfile.rotation) return;
    const targetId = selectedItem?.kind === "source_text" && selectedItem.page_number === currentPage ? selectedItem.sourceBlock.id : focusedSourceId;
    const block = sourceProfile.blocks.find((candidate) => candidate.id === targetId);
    if (!block?.editable || block.source_kind !== "native" || Math.abs(Number(block.angle) || 0) > 0.1) return;
    const existing = itemsRef.current.find((candidate) => candidate.kind === "source_text" && candidate.sourceBlock.id === block.id);
    const format = patch === null ? {} : { ...(existing?.sourceFormat || {}), ...patch };
    for (const key of ["font_scale", "line_spacing_scale", "width_scale", "height_scale"]) {
      if (format[key] === 1) delete format[key];
    }
    if (format.color_hex?.toLowerCase() === String(block.color).toLowerCase() && (block.spans || []).every((span) => span.color === block.color)) delete format.color_hex;
    const text = existing?.text ?? block.text;
    if (!Object.keys(format).length && text === block.text) {
      if (existing) commitItems((current) => current.filter((candidate) => candidate.id !== existing.id));
      setSelectedId(null);
      return;
    }
    const next = { ...(existing || {}), id: existing?.id || uid("source"), kind: "source_text",
      page_number: currentPage, rectangle: block.rectangle, sourceBlock: block,
      sourceChecksum: sourceProfile.source_checksum_sha256, text, sourceFormat: format };
    commitItems((current) => existing ? current.map((candidate) => candidate.id === existing.id ? next : candidate) : [...current, next]);
    setSelectedId(next.id);
  }

  const deleteSelected = useCallback(() => {
    if (!canEditRenderedPage() || !selectedId) return;
    commitItems((current) => current.filter((item) => item.id !== selectedId));
    setSelectedId(null);
    setInlineEditingId(null);
  }, [canEditRenderedPage, commitItems, selectedId]);

  function duplicateSelected() {
    if (!canEditRenderedPage() || !selectedItem || selectedItem.page_number !== currentPage) return;
    const duplicate = {
      ...selectedItem,
      // A duplicate copies the replacement text; it must not delete the same
      // original text twice or erase content at the duplicate's destination.
      kind: selectedItem.kind === "replace_text" ? "add_text" : selectedItem.kind,
      id: uid("op"),
      rectangle: fitRectangle({
        ...selectedItem.rectangle,
        x: selectedItem.rectangle.x + 0.02,
        y: selectedItem.rectangle.y + 0.02,
      }),
    };
    commitItems((current) => [...current, duplicate]);
    setSelectedId(duplicate.id);
    setInlineEditingId(null);
  }

  function adjustItemWithKeyboard(item, { deltaX, deltaY, resize }) {
    if (!canEditRenderedPage() || !item || item.page_number !== currentPage) return;
    commitItems((current) =>
      current.map((candidate) => {
        if (candidate.id !== item.id) return candidate;
        const rectangle = resize
          ? fitRectangle({
              ...candidate.rectangle,
              width: candidate.rectangle.width + deltaX,
              height: candidate.rectangle.height + deltaY,
            })
          : fitRectangle({
              ...candidate.rectangle,
              x: candidate.rectangle.x + deltaX,
              y: candidate.rectangle.y + deltaY,
            });
        return { ...candidate, rectangle };
      }),
    );
    setSelectedId(item.id);
  }

  const undo = useCallback(() => {
    if (!canEditRenderedPage() || !past.length) return;
    const previous = past[past.length - 1];
    setPast(past.slice(0, -1));
    setFuture([itemsRef.current, ...future].slice(0, MAX_HISTORY));
    editRevisionRef.current += 1;
    setResponse(null);
    inlineEditSnapshotRef.current = null;
    itemsRef.current = previous;
    setItems(previous);
    setSelectedId(null);
    setInlineEditingId(null);
    setActiveSourceId(null);
  }, [canEditRenderedPage, future, past]);

  const redo = useCallback(() => {
    if (!canEditRenderedPage() || !future.length) return;
    const next = future[0];
    setPast([...past, itemsRef.current].slice(-MAX_HISTORY));
    setFuture(future.slice(1));
    editRevisionRef.current += 1;
    setResponse(null);
    inlineEditSnapshotRef.current = null;
    itemsRef.current = next;
    setItems(next);
    setSelectedId(null);
    setInlineEditingId(null);
    setActiveSourceId(null);
  }, [canEditRenderedPage, future, past]);

  useEffect(() => {
    function onKeyDown(event) {
      if (previewOpen) return;
      const target = event.target;
      const editingField =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable;
      const modifier = event.ctrlKey || event.metaKey;
      if (!editingField && modifier && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (
        !editingField &&
        (event.key === "Delete" || event.key === "Backspace")
      ) {
        if (selectedId) {
          event.preventDefault();
          deleteSelected();
        }
      }
      if (event.key === "Escape") {
        setTool("select");
        setDraftRectangle(null);
        setDraftStroke([]);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [deleteSelected, redo, selectedId, undo, previewOpen]);

  useEffect(() => {
    let cancelled = false;
    let pdfSession = null;
    async function loadPdf() {
      loadedDocumentRef.current = null;
      invalidateRenderedPage();
      setPdfDocument(null);
      setPageCount(0);
      if (!file) {
        setPdfDocument(null);
        setPageCount(0);
        setPageMetrics(null);
        setPageTextRuns([]);
        return;
      }
      setPdfLoading(true);
      setPdfError("");
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (cancelled) return;
        pdfSession = createEditPdfDocumentSession(bytes, {
          onWorkerError(caught) {
            if (cancelled) return;
            loadedDocumentRef.current = null;
            invalidateRenderedPage();
            renderTaskRef.current?.cancel?.();
            setPdfError(resolveErrorMessage(caught, language, "PREVIEW_UNAVAILABLE"));
            setPdfDocument(null);
            setPageCount(0);
            setPageTextRuns([]);
            setPdfLoading(false);
          },
        });
        const documentProxy = await pdfSession.promise;
        if (cancelled) {
          await pdfSession.destroy();
          return;
        }
        loadedDocumentRef.current = { file, document: documentProxy };
        setPdfDocument(documentProxy);
        setPageCount(documentProxy.numPages);
        setCurrentPage(1);
        setPageTextRuns([]);
      } catch (caught) {
        if (!cancelled) {
          setPdfError(resolveErrorMessage(caught, language, "PREVIEW_UNAVAILABLE"));
          setPdfDocument(null);
          setPageCount(0);
          setPageTextRuns([]);
        }
      } finally {
        if (!cancelled) setPdfLoading(false);
      }
    }
    loadPdf();
    return () => {
      cancelled = true;
      invalidateRenderedPage();
      renderTaskRef.current?.cancel?.();
      void pdfSession?.destroy();
    };
  }, [file, vt.renderFailed, invalidateRenderedPage]);

  useEffect(() => {
    let cancelled = false;
    let activeRenderTask = null;
    const revision = ++pageRenderRevisionRef.current;
    const canvas = canvasRef.current;
    renderedPageRef.current = null;
    setPageMetrics(null);
    setPageTextRuns([]);
    const isLatestRender = () =>
      !cancelled && revision === pageRenderRevisionRef.current &&
      canvas === canvasRef.current &&
      loadedDocumentRef.current?.file === file &&
      loadedDocumentRef.current?.document === pdfDocument;
    async function renderPage() {
      if (!pdfDocument || !canvas || pdfLoading || !isLatestRender()) return;
      renderTaskRef.current?.cancel?.();
      setPdfError("");
      try {
        const page = await pdfDocument.getPage(currentPage);
        if (!isLatestRender()) return;
        const unitViewport = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: BASE_RENDER_SCALE * zoom });
        // Paint offscreen, then commit only the latest complete page. An old
        // render must never overwrite the visible canvas after page navigation.
        const bufferCanvas = document.createElement("canvas");
        const outputScale = editPdfCanvasScale(viewport.width, viewport.height, window.devicePixelRatio || 1);
        bufferCanvas.width = Math.max(1, Math.floor(viewport.width * outputScale));
        bufferCanvas.height = Math.max(1, Math.floor(viewport.height * outputScale));
        const context = bufferCanvas.getContext("2d", { alpha: false });
        if (!context) throw new Error("PDF canvas is unavailable.");
        const renderTask = page.render({
          canvasContext: context,
          viewport,
          transform:
            outputScale === 1 ? null : [outputScale, 0, 0, outputScale, 0, 0],
        });
        activeRenderTask = renderTask;
        renderTaskRef.current = renderTask;
        await renderTask.promise;
        if (isLatestRender()) {
          let textRuns = [];
          try {
            const textContent = await page.getTextContent({ disableNormalization: true });
            textRuns = normalizedTextRuns(textContent, viewport);
          } catch {
            // Scanned/image-only pages support overlays, but source text
            // correction requires selectable text or a separate OCR workflow.
          }
          if (!isLatestRender()) return;
          canvas.width = bufferCanvas.width;
          canvas.height = bufferCanvas.height;
          canvas.style.width = `${viewport.width}px`;
          canvas.style.height = `${viewport.height}px`;
          canvas.getContext("2d", { alpha: false }).drawImage(bufferCanvas, 0, 0);
          renderedPageRef.current = {
            file, document: pdfDocument, pageNumber: currentPage, zoom,
            canvas, revision,
          };
          setPageMetrics({
            width: viewport.width,
            height: viewport.height,
            pdfWidth: unitViewport.width,
            pdfHeight: unitViewport.height,
          });
          setPageTextRuns(textRuns);
        }
      } catch (caught) {
        if (isLatestRender() && caught?.name !== "RenderingCancelledException") {
          setPdfError(resolveErrorMessage(caught, language, "PREVIEW_UNAVAILABLE"));
        }
      }
    }
    renderPage();
    return () => {
      cancelled = true;
      activeRenderTask?.cancel?.();
      if (pageRenderRevisionRef.current === revision) {
        renderedPageRef.current = null;
      }
    };
  }, [file, pdfDocument, currentPage, zoom, pdfLoading, vt.renderFailed]);

  async function validateImage(nextFile) {
    if (!nextFile) return null;
    const securityError = await validateBrowserUpload(
      nextFile,
      FILE_SECURITY_POLICY.pdfEditImage,
    );
    if (securityError) {
      setError(securityError);
      return null;
    }
    setError("");
    return nextFile;
  }

  async function handlePickedPdfFile(nextFile) {
    if (!nextFile || busy || submitControllerRef.current) return;
    const pickRevision = ++filePickRevisionRef.current;
    const securityError = await validateBrowserUpload(
      nextFile,
      FILE_SECURITY_POLICY.pdfTool,
    );
    if (pickRevision !== filePickRevisionRef.current || submitControllerRef.current) return;
    if (securityError) {
      setError(securityError);
      return;
    }
    setError("");
    invalidateRenderedPage();
    loadedDocumentRef.current = null;
    editRevisionRef.current += 1;
    setResponse(null);
    itemsRef.current = [];
    setItems([]);
    setPast([]);
    setFuture([]);
    setSelectedId(null);
    setInlineEditingId(null);
    setPageTextRuns([]);
    setFile(nextFile);
    setOutputFilename(
      normalizePdfFilename(
        `${nextFile.name.replace(/\.pdf$/i, "")}.edited`,
        "edited-document.pdf",
      ),
    );
  }

  function removePdf() {
    if (busy || submitControllerRef.current) return;
    if (items.length && !window.confirm(vt.removeFileConfirm)) return;
    invalidateRenderedPage();
    loadedDocumentRef.current = null;
    filePickRevisionRef.current += 1;
    editRevisionRef.current += 1;
    setFile(null);
    setPdfDocument(null);
    setPageCount(0);
    itemsRef.current = [];
    setItems([]);
    setPast([]);
    setFuture([]);
    setSelectedId(null);
    setInlineEditingId(null);
    setPageTextRuns([]);
    setResponse(null);
    setPdfError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function chooseTool(nextTool) {
    if (!canEditRenderedPage()) return;
    setError("");
    setSelectedId(null);
    setInlineEditingId(null);
    setFocusedSourceId(null);
    if (nextTool !== "add_image") pendingImageRef.current = null;
    if (nextTool === "add_image") {
      imageInputRef.current?.click();
      return;
    }
    setTool(nextTool);
  }

  async function handlePendingImage(nextFile) {
    const revision = pageRenderRevisionRef.current;
    const validated = await validateImage(nextFile);
    if (imageInputRef.current) imageInputRef.current.value = "";
    if (!validated || !canEditRenderedPage() || revision !== pageRenderRevisionRef.current) return;
    pendingImageRef.current = validated;
    setTool("add_image");
  }

  function createCorrectionFromTextRun(run) {
    if (!canEditRenderedPage() || !run) return;
    const rectangle = fitRectangle({
      x: run.rectangle.x - 0.002,
      y: run.rectangle.y - 0.002,
      width: run.rectangle.width + 0.004,
      height: run.rectangle.height + 0.004,
    });
    const item = makeItem("replace_text", currentPage, rectangle, null, {
      text: run.text,
      fontSize: run.fontSize,
      fontFamily: run.fontFamily,
      bold: run.bold,
      italic: run.italic,
    });
    commitItems((current) => [...current, item]);
    setSelectedId(item.id);
    setTool("select");
    startInlineTextEdit(item.id);
  }

  function beginPageInteraction(event) {
    if (
      !canEditRenderedPage() ||
      !overlayRef.current ||
      event.target !== overlayRef.current ||
      tool === "select"
    )
      return;
    event.preventDefault();
    if (tool === "edit_text") {
      if (!sourceProfile || sourceLoading) return;
      const point = normalizedPoint(event, overlayRef.current);
      const available = sourceProfile.blocks.filter((block) => block.editable);
      const reference = [...available].sort((first, second) =>
        (Math.abs(first.rectangle.y-point.y)+Math.abs(first.rectangle.x-point.x)) -
        (Math.abs(second.rectangle.y-point.y)+Math.abs(second.rectangle.x-point.x)))[0];
      if (!reference) { setError(vt.noSourceText); return; }
      const rectangle = insertionRectangle(point, sourceProfile, reference);
      if (!rectangle) { setError(vt.SOURCE_TEXT_OVERFLOW); return; }
      const item = { id:uid("source"),kind:"source_insert",page_number:currentPage,rectangle,
        sourceBlock:reference,sourceChecksum:sourceProfile.source_checksum_sha256,text:"" };
      inlineEditSnapshotRef.current = itemsRef.current;
      setItemsWithoutHistory((current) => [...current,item]);
      setSelectedId(item.id); setActiveSourceId(item.id);
      return;
    }
    overlayRef.current.setPointerCapture(event.pointerId);
    const point = normalizedPoint(event, overlayRef.current);
    interactionRef.current = {
      type: tool === "draw" ? "draw-new" : "rect-new",
      renderRevision: pageRenderRevisionRef.current,
      start: point,
      last: point,
      points: tool === "draw" ? [point] : undefined,
    };
    if (tool === "draw") setDraftStroke([point]);
    else setDraftRectangle({ x: point.x, y: point.y, width: 0, height: 0 });
  }

  function beginItemInteraction(event, item, mode) {
    if (!canEditRenderedPage() || item.page_number !== currentPage) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const point = normalizedPoint(event, overlayRef.current);
    interactionRef.current = {
      type: mode,
      renderRevision: pageRenderRevisionRef.current,
      itemId: item.id,
      start: point,
      original: item.rectangle,
      snapshot: items,
    };
  }

  function movePageInteraction(event) {
    const interaction = interactionRef.current;
    if (!interaction || !overlayRef.current) return;
    if (!canEditRenderedPage() || interaction.renderRevision !== pageRenderRevisionRef.current) {
      cancelPageInteraction(event);
      return;
    }
    event.preventDefault();
    const point = normalizedPoint(event, overlayRef.current);

    if (interaction.type === "rect-new") {
      setDraftRectangle(rectangleFromPoints(interaction.start, point));
      return;
    }
    if (interaction.type === "draw-new") {
      const points = [...(interaction.points || []), point];
      interaction.points = points;
      interaction.last = point;
      setDraftStroke(points);
      return;
    }
    if (interaction.type === "move") {
      const deltaX = point.x - interaction.start.x;
      const deltaY = point.y - interaction.start.y;
      const nextRectangle = fitRectangle({
        ...interaction.original,
        x: interaction.original.x + deltaX,
        y: interaction.original.y + deltaY,
      });
      setItemsWithoutHistory((current) =>
        current.map((item) =>
          item.id === interaction.itemId
            ? { ...item, rectangle: nextRectangle }
            : item,
        ),
      );
      return;
    }
    if (interaction.type === "resize") {
      const nextRectangle = fitRectangle({
        ...interaction.original,
        width: interaction.original.width + point.x - interaction.start.x,
        height: interaction.original.height + point.y - interaction.start.y,
      });
      setItemsWithoutHistory((current) =>
        current.map((item) =>
          item.id === interaction.itemId
            ? { ...item, rectangle: nextRectangle }
            : item,
        ),
      );
    }
  }

  function finishPageInteraction(event) {
    const interaction = interactionRef.current;
    if (!interaction) return;
    if (!canEditRenderedPage() || interaction.renderRevision !== pageRenderRevisionRef.current) {
      cancelPageInteraction(event);
      return;
    }
    interactionRef.current = null;
    if (event.currentTarget?.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    if (interaction.type === "rect-new") {
      const endPoint = overlayRef.current
        ? normalizedPoint(event, overlayRef.current)
        : interaction.start;
      const rectangle = rectangleFromPoints(interaction.start, endPoint);
      setDraftRectangle(null);
      if (!validRectangle(rectangle)) {
        setError(vt.badPlacement);
        return;
      }
      const assetFile = tool === "add_image" ? pendingImageRef.current : null;
      const properties =
        tool === "replace_text"
          ? textDefaultsForRectangle(pageTextRuns, rectangle)
          : {};
      const item = makeItem(
        tool,
        currentPage,
        rectangle,
        assetFile,
        properties,
      );
      pendingImageRef.current = null;
      commitItems((current) => [...current, item]);
      setSelectedId(item.id);
      setTool("select");
      if (
        tool === "replace_text" ||
        tool === "add_text" ||
        tool === "add_comment"
      ) {
        if (tool !== "add_comment") startInlineTextEdit(item.id);
      }
      return;
    }

    if (interaction.type === "draw-new") {
      const endPoint = overlayRef.current
        ? normalizedPoint(event, overlayRef.current)
        : interaction.start;
      const points = [...(interaction.points || [interaction.start])];
      const lastPoint = points[points.length - 1];
      if (
        !lastPoint ||
        Math.abs(lastPoint.x - endPoint.x) > 0.00001 ||
        Math.abs(lastPoint.y - endPoint.y) > 0.00001
      ) {
        points.push(endPoint);
      }
      const drawing = drawingFromPagePoints(points);
      setDraftStroke([]);
      if (!drawing) {
        setError(vt.noDrawing);
        return;
      }
      const item = {
        ...makeItem("draw", currentPage, drawing.rectangle),
        strokes: drawing.strokes,
        strokeWidth: 2,
        colorHex: "#111111",
      };
      commitItems((current) => [...current, item]);
      setSelectedId(item.id);
      setTool("select");
      return;
    }

    if (interaction.snapshot) pushHistory(interaction.snapshot);
  }

  function cancelPageInteraction(event) {
    const interaction = interactionRef.current;
    if (!interaction) return;
    interactionRef.current = null;
    if (event.currentTarget?.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDraftRectangle(null);
    setDraftStroke([]);
    if (interaction.snapshot) {
      setItemsWithoutHistory(interaction.snapshot);
    }
  }

  function clearAllEdits() {
    if (!canEditRenderedPage() || !items.length) return;
    if (!window.confirm(vt.clearConfirm)) return;
    commitItems([]);
    setSelectedId(null);
    setInlineEditingId(null);
  }

  function goToPage(nextPage) {
    const resolvedPage = clamp(Number(nextPage) || 1, 1, pageCount || 1);
    if (resolvedPage === currentPage) {
      setPageInput(String(resolvedPage));
      return;
    }
    finishInlineTextEdit();
    invalidateRenderedPage();
    setCurrentPage(resolvedPage);
    setPageInput(String(resolvedPage));
    setSelectedId(null);
    setInlineEditingId(null);
    setActiveSourceId(null);
    setDraftRectangle(null);
    setDraftStroke([]);
  }

  function commitPageInput() {
    goToPage(Number.parseInt(pageInput, 10));
  }

  function changeZoom(delta) {
    const nextZoom = clamp(zoom + delta, 0.6, 2.2);
    if (nextZoom === zoom) return;
    finishInlineTextEdit();
    invalidateRenderedPage();
    setZoom(nextZoom);
  }

  function cancelProcessing() {
    submitControllerRef.current?.abort();
  }

  async function replaceSelectedImage(nextFile) {
    const validated = await validateImage(nextFile);
    if (validated) updateSelected({ assetFile: validated });
    if (replaceImageInputRef.current) replaceImageInputRef.current.value = "";
  }

  async function replaceSignatureImage(nextFile) {
    const validated = await validateImage(nextFile);
    if (validated) updateSelected({ signatureImageFile: validated });
    if (signatureImageInputRef.current)
      signatureImageInputRef.current.value = "";
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!canEditRenderedPage() || submitControllerRef.current) return;
    setError("");
    setResponse(null);
    if (!file) {
      setError(t.noFile);
      return;
    }
    if (!items.length) {
      setError(t.noOperations);
      return;
    }
    finishInlineTextEdit();
    const includesPermanentRemoval = items.some((item) =>
      [
        "replace_text",
        "remove_text",
        "remove_image",
        "remove_signature",
        "whiteout",
      ].includes(item.kind),
    ) || items.some((item) => item.kind === "source_text" && !item.text.trim());
    if (
      includesPermanentRemoval &&
      !window.confirm(t.permanentRemovalWarning)
    ) {
      return;
    }

    setBusy(true);
    setBusyStage(vt.preparingRequest);
    const controller = new AbortController();
    const submittedRevision = editRevisionRef.current;
    const submittedItems = itemsRef.current;
    submitControllerRef.current = controller;
    try {
      const operations = await serializeItems(submittedItems, vt);
      if (!operations.length) throw Object.assign(new Error("SOURCE_TEXT_UNCHANGED"), { code:"SOURCE_TEXT_UNCHANGED" });
      const formData = new FormData();
      const source = editSourceRef.current;
      const reuseSource = source?.file === file && source.owner === sourceOwnerKey && source.expires > Date.now();
      if (reuseSource) {
        formData.append("edit_session_id", source.id);
      } else {
        formData.append("file", file);
      }
      formData.append(
        "operations_json",
        JSON.stringify(
          operations.map(({ _assetFile, ...operation }) => operation),
        ),
      );
      for (const operation of operations) {
        if (operation._assetFile) {
          formData.append(
            "edit_assets",
            operation._assetFile,
            assetFilename(operation.operation_id, operation._assetFile),
          );
        }
      }
      formData.append(
        "output_filename",
        normalizePdfFilename(outputFilename, "edited-document.pdf"),
      );
      formData.append("generate_preview", "true");
      formData.append("system_language", systemLanguageFor(language));
      setBusyStage(vt.secureProcessing);
      const nextResponse = await postAnalyzerFeature(
        FEATURE_PATH,
        formData,
        Boolean(user),
        {
          signal: controller.signal,
        },
      );
      if (controller.signal.aborted || editRevisionRef.current !== submittedRevision) return;
      if (
        (reuseSource && nextResponse?.result?.source_checksum_sha256 !== source.checksum) ||
        nextResponse?.result?.operations_applied !== operations.length ||
        nextResponse?.result?.operation_results?.length !== operations.length ||
        nextResponse.result.operation_results.some((entry, index) =>
          entry.status !== "applied" || entry.targets_changed < 1 ||
          entry.operation_id !== operations[index].operation_id ||
          entry.operation !== operations[index].operation ||
          entry.page_number !== operations[index].page_number ||
          (entry.source_page_number ?? null) !== (operations[index].source_page_number ?? null) ||
          (operations[index].operation === "edit_source_text" || operations[index].operation === "insert_source_text") &&
            (!["native", "ocr"].includes(entry.source_kind) || typeof entry.font_substituted !== "boolean")
        )
      ) {
        throw new Error(vt.incompleteResult);
      }
      setResponse(nextResponse);
      setReviewed(false);
      setPreviewOpen(true);
    } catch (caught) {
      if (String(caught?.rawCode || caught?.code).toUpperCase() === "SOURCE_SESSION_EXPIRED") {
        // Never silently repeat a quota-bearing final edit request.
        editSourceRef.current = null;
      }
      setError(
        caught?.name === "AbortError"
          ? vt.processingCancelled
          : sourceErrorMessage(caught, language, resolveErrorMessage(caught, language, "PROCESSING_FAILED")),
      );
    } finally {
      if (submitControllerRef.current === controller) submitControllerRef.current = null;
      setBusy(false);
      setBusyStage("");
    }
  }

  const result = response?.result || null;
  const outputUrl = normalizeArtifactUrl(
    result?.download_url ||
      result?.pdf_artifact?.download_url ||
      result?.file?.download_url,
  );
  const previewUrl = normalizeArtifactUrl(
    result?.preview?.download_url || result?.preview_pdf?.download_url,
  );
  const inlinePreviewUrl = inlineArtifactUrl(previewUrl || outputUrl);

  function downloadReviewedFile(verifiedFile) {
    const url = URL.createObjectURL(verifiedFile);
    const link = document.createElement("a");
    link.href = url; link.download = verifiedFile.name;
    document.body.appendChild(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url),60_000);
    setReviewedFile(verifiedFile);
    setReviewed(true); setPreviewOpen(false);
  }

  const selectedSourceBlock = SOURCE_TEXT_KINDS.has(selectedItem?.kind)
    ? selectedItem.sourceBlock
    : sourceProfile?.blocks.find((block) => block.id === focusedSourceId);

  function navigateBack() {
    if (busy) return;
    if (items.length && !response && !window.confirm(vt.unsavedLeaveConfirm))
      return;
    router.back();
  }

  if (!authChecked) {
    return (
      <AppSidebarLayout>
        <main className="app-page min-h-screen p-6 app-text">{t.loading}</main>
      </AppSidebarLayout>
    );
  }

  return (
    <AppSidebarLayout>
      <main className="app-page min-h-screen px-4 py-6 app-text md:px-8">
        <button
          type="button"
          onClick={navigateBack}
          disabled={busy}
          className="mb-6 inline-flex items-center gap-2 text-sm app-text-muted disabled:opacity-50"
        >
          <ArrowLeft className="h-4 w-4" />
          {t.back}
        </button>

        <section className="mb-6 rounded-3xl border app-surface-strong p-6">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] app-text-soft">
            {t.badge}
          </p>
          <h1 className="mt-3 text-3xl font-semibold app-text md:text-4xl">
            {t.title}
          </h1>
          <p className="mt-3 max-w-3xl app-text-muted">{vt.instruction}</p>
          <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-xs text-emerald-200">
            <CheckCircle2 className="h-4 w-4" />
            {vt.hiddenCoordinates}
          </div>
        </section>

        {!file ? (
          <section className="mx-auto max-w-3xl rounded-3xl border app-surface-strong p-6">
            <h2 className="text-xl font-semibold app-text">
              1. {t.uploadTitle}
            </h2>
            <p className="mt-2 text-sm app-text-muted">{t.uploadHelp}</p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-5 flex w-full flex-col items-center justify-center rounded-3xl border border-dashed app-surface p-12 text-center transition hover:border-blue-400/60"
            >
              <UploadCloud className="h-12 w-12 app-text-muted" />
              <span className="mt-4 text-base font-semibold app-text">
                {t.chooseFile}
              </span>
              <span className="mt-2 text-xs app-text-muted">
                {getPageRuntimeCopy("editPdf", language).pdfLimit}
              </span>
            </button>
          </section>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            <section className="rounded-3xl border app-surface-strong p-4 md:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] app-text-soft">
                    {vt.selectedFile}
                  </p>
                  <p className="mt-1 truncate text-sm font-semibold app-text">
                    {file.name}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={removePdf}
                  disabled={busy}
                  className="inline-flex items-center gap-2 rounded-xl border app-surface px-3 py-2 text-xs font-semibold app-text disabled:opacity-50"
                >
                  <RotateCcw className="h-4 w-4" />
                  {vt.changePdf}
                </button>
              </div>
            </section>

            <section className="overflow-hidden rounded-3xl border app-surface-strong">
              <div className="border-b p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] app-text-soft">
                      2. {vt.visualWorkflow}
                    </p>
                    <h2 className="mt-1 text-xl font-semibold app-text">
                      {vt.editorTitle}
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={undo}
                      disabled={busy || !pageReady || !past.length}
                      title={vt.undo}
                      className="rounded-xl border app-surface p-2.5 app-text disabled:opacity-35"
                    >
                      <Undo2 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={redo}
                      disabled={busy || !pageReady || !future.length}
                      title={vt.redo}
                      className="rounded-xl border app-surface p-2.5 app-text disabled:opacity-35"
                    >
                      <Redo2 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={clearAllEdits}
                      disabled={busy || !pageReady || !items.length}
                      title={vt.clearAll}
                      className="rounded-xl border border-red-400/20 bg-red-400/5 p-2.5 text-red-200 disabled:opacity-35"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="mt-4 grid gap-3 xl:grid-cols-2">
                  {TOOL_GROUPS.map((group) => (
                    <fieldset
                      key={group}
                      className="rounded-2xl border app-surface p-3"
                    >
                      <legend className="px-2 text-xs font-semibold uppercase tracking-[0.12em] app-text-soft">
                        {vt[group]}
                      </legend>
                      <div className="flex flex-wrap gap-2">
                        {TOOL_DEFINITIONS.filter(
                          (definition) => definition.group === group,
                        ).map(({ id, label, icon: Icon }) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => chooseTool(id)}
                            disabled={busy || !pageReady || (id === "edit_text" && (!sourceProfile || sourceLoading))}
                            className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold transition disabled:opacity-50 ${
                              tool === id
                                ? "border-blue-400 bg-blue-500/15 text-blue-100"
                                : "app-surface app-text"
                            }`}
                          >
                            <Icon className="h-4 w-4" />
                            {vt[label]}
                          </button>
                        ))}
                      </div>
                    </fieldset>
                  ))}
                </div>
                <p className="mt-3 text-sm app-text-muted">
                  {toolInstruction(tool, vt)}
                </p>
                <p className="mt-1 text-xs app-text-soft">{vt.keyboardHelp}</p>
                {sourceProfile?.has_ocr ? <p role="status" className="mt-3 rounded-xl border border-amber-400/30 p-3 text-sm app-text">{vt.ocrNotice}</p> : null}
                {sourceProfile?.has_font_substitutions ? <p role="status" className="mt-3 rounded-xl border border-amber-400/30 p-3 text-sm app-text">{vt.fontNotice}</p> : null}
                {sourceProfile?.draft_font_fallback ? <p role="status" className="mt-3 rounded-xl border border-amber-400/30 p-3 text-sm app-text">{vt.draftFontNotice}</p> : null}
                {sourceProfile?.warnings?.includes("SOURCE_OCR_UNAVAILABLE") ? <p role="status" className="mt-3 rounded-xl border border-amber-400/30 p-3 text-sm app-text">{vt.SOURCE_OCR_UNAVAILABLE}</p> : null}
                {sourceLoading ? <p role="status" className="mt-3 text-xs app-text-muted">{vt.preparing}</p> : null}
                {sourceError ? <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-amber-400/30 p-3 text-sm app-text">
                  <span>{sourceError}</span><button type="button" onClick={() => {sourceCacheRef.current.delete(currentPage);setSourceRetry((value) => value+1);}}
                    className="rounded-lg border app-surface px-2 py-1 text-xs">{vt.retry}</button>
                </div> : null}
                {sourceProfile && !sourceProfile.blocks.some((block) => block.editable) ?
                  <p className="mt-3 text-xs app-text-muted">{vt.noSourceText}</p> : null}
              </div>

              <div className="grid min-h-[720px] lg:grid-cols-[minmax(0,1fr)_340px]">
                <div className="min-w-0 border-b lg:border-b-0 lg:border-r">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b p-3">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => goToPage(currentPage - 1)}
                        disabled={currentPage <= 1}
                        title={vt.previousPage}
                        className="rounded-xl border app-surface p-2 app-text disabled:opacity-35"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <label className="flex items-center gap-2 text-sm font-semibold app-text">
                        <span>{vt.currentPage}</span>
                        <input
                          type="number"
                          min="1"
                          max={pageCount || 1}
                          value={pageInput}
                          onChange={(event) => setPageInput(event.target.value)}
                          onBlur={commitPageInput}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              commitPageInput();
                              event.currentTarget.blur();
                            }
                          }}
                          aria-label={vt.goToPage}
                          className="w-16 rounded-lg border app-surface px-2 py-1 text-center app-text"
                        />
                        <span>/ {pageCount || "—"}</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => goToPage(currentPage + 1)}
                        disabled={!pageCount || currentPage >= pageCount}
                        title={vt.nextPage}
                        className="rounded-xl border app-surface p-2 app-text disabled:opacity-35"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          changeZoom(-0.1)
                        }
                        title={vt.zoomOut}
                        className="rounded-xl border app-surface p-2 app-text"
                      >
                        <ZoomOut className="h-4 w-4" />
                      </button>
                      <span className="min-w-14 text-center text-xs font-semibold app-text-muted">
                        {Math.round(zoom * 100)}%
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          changeZoom(0.1)
                        }
                        title={vt.zoomIn}
                        className="rounded-xl border app-surface p-2 app-text"
                      >
                        <ZoomIn className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="h-[650px] overflow-auto bg-slate-950/25 p-5">
                    {pdfLoading ? (
                      <div className="flex h-full items-center justify-center gap-3 text-sm app-text-muted">
                        <Loader2 className="h-5 w-5 animate-spin" />
                        {vt.loadingPdf}
                      </div>
                    ) : pdfError ? (
                      <div className="mx-auto mt-16 max-w-xl rounded-2xl border border-red-400/30 bg-red-400/10 p-5 text-sm text-red-200">
                        <AlertTriangle className="mr-2 inline h-4 w-4" />
                        {pdfError}
                      </div>
                    ) : (
                      <div
                        className="relative mx-auto bg-white shadow-2xl"
                        style={{
                          width: pageMetrics
                            ? `${pageMetrics.width}px`
                            : undefined,
                          height: pageMetrics
                            ? `${pageMetrics.height}px`
                            : undefined,
                        }}
                      >
                        <canvas
                          ref={canvasRef}
                          className="block"
                          style={{ visibility: pageRendered ? "visible" : "hidden" }}
                          aria-label={`PDF page ${currentPage}`}
                        />
                        {!pageRendered && pdfDocument ? (
                          <div
                            className="absolute inset-0 z-20 flex items-center justify-center gap-3 bg-white text-sm text-slate-700"
                            role="status"
                            aria-live="polite"
                          >
                            <Loader2 className="h-5 w-5 animate-spin" />
                            {vt.loadingPdf}
                          </div>
                        ) : null}
                        {pageMetrics ? (
                          <div
                            ref={overlayRef}
                            className={`absolute inset-0 touch-none ${
                              tool === "select"
                                ? "cursor-default"
                                : "cursor-crosshair"
                            }`}
                            onPointerDown={beginPageInteraction}
                            onPointerMove={movePageInteraction}
                            onPointerUp={finishPageInteraction}
                            onPointerCancel={cancelPageInteraction}
                          >
                            {sourceProfile ? sourceProfile.blocks.map((block) => {
                              const changed = items.find((item) => item.kind === "source_text" && item.sourceBlock.id === block.id);
                              if (tool !== "edit_text" && !changed) return null;
                              return <SourceTextBlock key={block.id} block={block} item={changed} profile={sourceProfile}
                                pageMetrics={pageMetrics} active={activeSourceId === block.id}
                                enabled={pageReady && tool === "edit_text" && !sourceLoading}
                                onBegin={beginSourceText} onChange={changeSourceText} onFinish={finishInlineTextEdit} copy={vt} />;
                            }) : null}
                            {sourceProfile ? items.filter((item) => item.kind === "source_insert" && item.page_number === currentPage).map((item) =>
                              <SourceTextBlock key={item.id} block={item.sourceBlock} item={item} profile={sourceProfile} inserted
                                pageMetrics={pageMetrics} active={activeSourceId === item.id}
                                enabled={pageReady && tool === "edit_text" && !sourceLoading}
                                onBegin={beginSourceText} onChange={changeSourceText} onFinish={finishInlineTextEdit} copy={vt} />) : null}
                            {currentPageItems.map((item) => (
                              <OverlayItem
                                key={item.id}
                                item={item}
                                selected={item.id === selectedId}
                                editing={item.id === inlineEditingId}
                                interactive={tool === "select" && !busy && pageReady}
                                pageMetrics={pageMetrics}
                                onSelect={selectItemOnRenderedPage}
                                onMoveStart={(event, selected) =>
                                  beginItemInteraction(event, selected, "move")
                                }
                                onResizeStart={(event, selected) =>
                                  beginItemInteraction(
                                    event,
                                    selected,
                                    "resize",
                                  )
                                }
                                onKeyboardAdjust={adjustItemWithKeyboard}
                                onStartTextEdit={startInlineTextEdit}
                                onChangeText={updateInlineText}
                                onFinishTextEdit={finishInlineTextEdit}
                                vt={vt}
                              />
                            ))}
                            {draftRectangle ? (
                              <div
                                className="pointer-events-none absolute border-2 border-dashed border-blue-500 bg-blue-500/10"
                                style={{
                                  left: `${draftRectangle.x * 100}%`,
                                  top: `${draftRectangle.y * 100}%`,
                                  width: `${draftRectangle.width * 100}%`,
                                  height: `${draftRectangle.height * 100}%`,
                                }}
                              />
                            ) : null}
                            {draftStroke.length > 1 ? (
                              <svg
                                viewBox="0 0 1 1"
                                preserveAspectRatio="none"
                                className="pointer-events-none absolute inset-0 h-full w-full"
                              >
                                <polyline
                                  points={draftStroke
                                    .map((point) => `${point.x},${point.y}`)
                                    .join(" ")}
                                  fill="none"
                                  stroke="#2563eb"
                                  strokeWidth="0.004"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              </svg>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    )}
                  </div>
                </div>

                <aside className="space-y-4 p-4 lg:max-h-[720px] lg:overflow-y-auto">
                  <fieldset disabled={!pageReady} className="min-w-0 border-0 p-0">
                    {tool === "edit_text" || selectedSourceBlock ? <SourceTextInspector block={selectedSourceBlock} copy={vt}
                      format={selectedItem?.sourceFormat || {}}
                      canFormat={Boolean(tool === "edit_text" && selectedSourceBlock?.editable && selectedSourceBlock.source_kind === "native" && !sourceProfile?.rotation && Math.abs(Number(selectedSourceBlock.angle) || 0) <= 0.1 && selectedItem?.kind !== "source_insert")}
                      onFormat={updateSourceFormat}
                      changed={SOURCE_TEXT_KINDS.has(selectedItem?.kind)} onRestore={deleteSelected} /> : <EditInspector
                      fontOptions={Array.from(new Set([...FONT_OPTIONS.map((option) => option.value), ...(sourceProfile?.font_families || []), ...(sourceProfile?.fonts || []).map((font) => font.name)])).map((value) => ({value, label:FONT_OPTIONS.find((option) => option.value === value)?.label || value}))}
                      item={selectedItem}
                      vt={vt}
                      pageCount={pageCount}
                      onUpdate={updateSelected}
                      onDelete={deleteSelected}
                      onDuplicate={duplicateSelected}
                      canBringForward={selectedLayerPosition >= 0 && selectedLayerPosition < selectedLayerItems.length - 1}
                      canSendBackward={selectedLayerPosition > 0}
                      onBringForward={() => moveSelectedLayer(1)}
                      onSendBackward={() => moveSelectedLayer(-1)}
                      onPickImage={() => replaceImageInputRef.current?.click()}
                      onPickSignatureImage={() =>
                        signatureImageInputRef.current?.click()
                      }
                    />}
                  </fieldset>

                  <section className="rounded-3xl border app-surface-strong p-5">
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="text-lg font-semibold app-text">
                        {vt.edits}
                      </h2>
                      <span className="rounded-full border app-surface px-3 py-1 text-xs app-text-muted">
                        {items.length} {vt.editCount}
                      </span>
                    </div>
                    {items.length ? (
                      <div className="mt-4 max-h-72 space-y-2 overflow-auto pr-1">
                        {items.map((item, index) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              goToPage(item.page_number);
                              setSelectedId(item.id);
                              setTool("select");
                            }}
                            className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-3 text-left ${
                              selectedId === item.id
                                ? "border-blue-400 bg-blue-500/10"
                                : "app-surface"
                            }`}
                          >
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-semibold app-text">
                                {index + 1}. {itemLabel(item, vt)}
                              </span>
                              <span className="mt-1 block text-xs app-text-muted">
                                {vt.currentPage} {item.page_number}
                              </span>
                            </span>
                            <ChevronRight className="h-4 w-4 shrink-0 app-text-muted" />
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-4 rounded-2xl border border-dashed app-surface p-4 text-sm app-text-muted">
                        {vt.noEdits}
                      </p>
                    )}
                  </section>
                </aside>
              </div>
            </section>

            <section className="grid gap-6 lg:grid-cols-[1fr_0.8fr]">
              <div className="rounded-3xl border app-surface-strong p-5">
                <h2 className="text-lg font-semibold app-text">
                  3. {t.outputSettings}
                </h2>
                <label className="mt-4 block text-sm font-medium app-text">
                  {t.outputFilename}
                  <input
                    value={outputFilename}
                    maxLength={180}
                    disabled={busy}
                    onChange={(event) => { editRevisionRef.current += 1; setResponse(null); setOutputFilename(event.target.value); }}
                    onBlur={() =>
                      setOutputFilename((current) =>
                        normalizePdfFilename(current, "edited-document.pdf"),
                      )
                    }
                    className="mt-2 w-full rounded-2xl border app-surface px-4 py-3 app-text"
                  />
                </label>
                <p className="mt-4 rounded-xl border app-surface p-3 text-sm app-text-muted">{vt.previewHelp}</p>
              </div>

              <div className="rounded-3xl border app-surface-strong p-5">
                <h2 className="text-lg font-semibold app-text">4. {vt.preview}</h2>
                <p className="mt-2 text-sm app-text-muted">
                  {vt.readyToProcess}
                </p>
                <p className="mt-2 text-xs app-text-soft">
                  {vt.unsavedWarning}
                </p>
                <p className="mt-3 rounded-2xl border border-amber-400/25 bg-amber-400/10 p-3 text-xs text-amber-100">
                  {vt.processingNote}
                </p>
                <p className="mt-2 rounded-2xl border border-amber-400/25 bg-amber-400/10 p-3 text-xs text-amber-100">
                  {vt.digitalSignatureWarning}
                </p>
                {error ? (
                  <p className="mt-4 rounded-2xl border border-red-400/30 bg-red-400/10 p-4 text-sm text-red-200">
                    <AlertTriangle className="mr-2 inline h-4 w-4" />
                    {error}
                  </p>
                ) : null}
                {busyStage ? (
                  <p
                    className="mt-4 flex items-center gap-2 rounded-2xl border app-surface p-3 text-sm app-text"
                    role="status"
                    aria-live="polite"
                  >
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {busyStage}
                  </p>
                ) : null}
                <div className="mt-4 flex gap-2">
                  <button
                    type="submit"
                    disabled={busy || !pageReady}
                    className="inline-flex min-w-0 flex-1 items-center justify-center gap-2 rounded-2xl bg-[var(--app-button-bg)] px-5 py-4 text-sm font-semibold text-[var(--app-button-text)] disabled:opacity-60"
                  >
                    {busy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <FilePenLine className="h-4 w-4" />
                    )}
                    {busy ? t.editing : vt.preview}
                  </button>
                  {busy ? (
                    <button
                      type="button"
                      onClick={cancelProcessing}
                      className="inline-flex items-center justify-center gap-2 rounded-2xl border app-surface px-4 py-4 text-sm font-semibold app-text"
                    >
                      <X className="h-4 w-4" />
                      {vt.cancelProcessing}
                    </button>
                  ) : null}
                </div>
              </div>
            </section>

            {result ? (
              <section className="rounded-3xl border border-emerald-400/30 bg-emerald-400/10 p-5">
                <h2 className="flex items-center gap-2 text-lg font-semibold app-text">
                  <CheckCircle2 className="h-5 w-5" />
                  {t.resultTitle}
                </h2>
                <p className="mt-3 text-sm app-text-muted">
                  {t.requested}: {result.operations_requested ?? items.length} ·{" "}
                  {t.applied}: {result.operations_applied ?? "—"}
                </p>
                {result.output_checksum_sha256 ? (
                  <p className="mt-2 text-xs app-text-soft">
                    {vt.verifiedOutput}: {result.page_count ?? "—"} {getPageRuntimeCopy("editPdf", language).pagesHash}{" "}
                    {result.output_checksum_sha256.slice(0, 16)}…
                  </p>
                ) : null}
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" onClick={() => setPreviewOpen(true)}
                    className="rounded-xl bg-[var(--app-button-bg)] px-4 py-2 text-sm font-semibold text-[var(--app-button-text)]">{vt.previewTitle}</button>
                </div>
                {reviewed && reviewedFile ? <ProductionOutputActions
                  key={result.output_checksum_sha256}
                  verifiedFile={reviewedFile}
                  result={result}
                  artifactUrl={outputUrl}
                  filename={result.filename || outputFilename}
                  contentType="application/pdf"
                  title={getPageRuntimeCopy("editPdf", language).outputTitle}
                /> : <p className="mt-3 text-xs app-text-muted">{vt.previewHelp}</p>}
              </section>
            ) : null}
          </form>
        )}

        <EditPdfReview open={previewOpen} result={result} copy={vt} onClose={() => setPreviewOpen(false)} onDownload={downloadReviewedFile} />
        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(event) =>
            handlePickedPdfFile(event.target.files?.[0] || null)
          }
        />
        <input
          ref={imageInputRef}
          type="file"
          accept="image/png,image/jpeg,.png,.jpg,.jpeg"
          className="hidden"
          onChange={(event) =>
            handlePendingImage(event.target.files?.[0] || null)
          }
        />
        <input
          ref={replaceImageInputRef}
          type="file"
          accept="image/png,image/jpeg,.png,.jpg,.jpeg"
          className="hidden"
          onChange={(event) =>
            replaceSelectedImage(event.target.files?.[0] || null)
          }
        />
        <input
          ref={signatureImageInputRef}
          type="file"
          accept="image/png,image/jpeg,.png,.jpg,.jpeg"
          className="hidden"
          onChange={(event) =>
            replaceSignatureImage(event.target.files?.[0] || null)
          }
        />
      </main>
    </AppSidebarLayout>
  );
}

"use client";

import { fetchReDOCXDownload } from "@/lib/direct_download_client";

import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft, CheckCircle2, Download, Files, GripVertical, Loader2, UploadCloud, X } from "lucide-react";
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
import {
  combinePdfPageTranslations,
  hidePdfUploadLimitDetails,
  processedOutputActionTranslations,
  resolveErrorMessage,
  resolveErrorTranslationKey,
  getPageRuntimeCopy,
} from "@/lib/translations";
import AppSidebarLayout from "@/components/app_sidebar";
import { FILE_SECURITY_POLICY, partitionDuplicateBrowserUploads, validateBrowserUploads } from "@/lib/secure_upload_policy";

const FEATURE_PATH = "pdf/combine";
const MAX_PDF_SIZE_MB = 100;
const MAX_FILES = 25;

const copy = combinePdfPageTranslations;

function systemLanguageFor(language) { return language === "fr" ? "french" : "english"; }
function isPdf(file) { const type = String(file?.type || "").toLowerCase(); const name = String(file?.name || "").toLowerCase(); return type === "application/pdf" || type === "application/x-pdf" || name.endsWith(".pdf"); }
function fileSizeMb(file) { return file.size / (1024 * 1024); }
function getFileStem(filename = "") { const name = String(filename || ""); const lastDot = name.lastIndexOf("."); return (lastDot > 0 ? name.slice(0, lastDot) : name) || "document"; }
function normalizePdfFilename(value, fallback) { const raw = String(value || "").trim() || fallback; return raw.toLowerCase().endsWith(".pdf") ? raw : `${raw}.pdf`; }
function normalizeArtifactUrl(url) { return normalizeAnalyzerArtifactUrl(url); }
function resolveCombinePdfError(caught, language) {
  const code = String(
    caught?.payload?.error?.code || caught?.payload?.detail?.error?.code ||
    caught?.response?.data?.error?.code || caught?.code ||
    resolveErrorTranslationKey(caught, "PROCESSING_FAILED"),
  ).toUpperCase();
  if (code === "PDF_BOOKMARK_PRESERVATION_FAILED") {
    return language === "fr"
      ? "Certains signets PDF n'ont pas pu être conservés en toute sécurité. Aucun PDF fusionné n'a été créé. Réparez le PDF source ou désactivez « Conserver les signets »."
      : "Some PDF bookmarks could not be preserved safely. No combined PDF was created. Repair the source PDF or turn off Preserve bookmarks.";
  }
  if (code === "PDF_METADATA_PRESERVATION_FAILED") {
    return language === "fr"
      ? "Certaines métadonnées PDF n'ont pas pu être conservées en toute sécurité. Aucun PDF fusionné n'a été créé. Réparez le PDF source ou désactivez « Conserver les métadonnées »."
      : "Some PDF metadata could not be preserved safely. No combined PDF was created. Repair the source PDF or turn off Preserve metadata.";
  }
  return resolveErrorMessage(caught, language, "PROCESSING_FAILED");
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

// Combine-only copy keeps the shared translations and other feature pages unchanged.
const combineOrderCopy = {
  en: {
    title: "Combine order",
    help: "Drag the handles to reorder, or choose a position. PDFs are combined from top to bottom.",
    count: (n) => `${n} PDF${n === 1 ? "" : "s"} selected`,
    grip: (name, position, total) => `Reorder ${name}, position ${position} of ${total}. Use Up, Down, Home or End.`,
    position: (name) => `Move ${name} to position`,
    remove: (name) => `Remove ${name}`,
    moved: (name, position, total) => `${name} moved to position ${position} of ${total}.`,
    checking: "Checking PDFs...",
    duplicates: (n) => `${n} duplicate PDF${n === 1 ? " was" : "s were"} rejected. The remaining PDFs are ready.`,
    validationFailed: "Could not check the selected PDFs. Please try again.",
  },
  fr: {
    title: "Ordre de combinaison",
    help: "Faites glisser les poignées ou choisissez une position. Les PDF sont combinés de haut en bas.",
    count: (n) => `${n} PDF sélectionné${n === 1 ? "" : "s"}`,
    grip: (name, position, total) => `Réorganiser ${name}, position ${position} sur ${total}. Utilisez les flèches haut et bas, Début ou Fin.`,
    position: (name) => `Déplacer ${name} à la position`,
    remove: (name) => `Retirer ${name}`,
    moved: (name, position, total) => `${name} déplacé à la position ${position} sur ${total}.`,
    checking: "Vérification des PDF...",
    duplicates: (n) => `${n} PDF en double ${n === 1 ? "a été rejeté" : "ont été rejetés"}. Les autres PDF sont prêts.`,
    validationFailed: "Impossible de vérifier les PDF sélectionnés. Veuillez réessayer.",
  },
};

function moveCombineFile(files, file, targetIndex) {
  const from = files.indexOf(file);
  if (from < 0 || !Number.isInteger(targetIndex)) return files;
  const to = Math.max(0, Math.min(files.length - 1, targetIndex));
  if (from === to) return files;
  const next = [...files];
  next.splice(from, 1);
  next.splice(to, 0, file);
  return next;
}

function formatCombineFileSize(bytes, language) {
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 1 });
  if (bytes < 1024) return `${number.format(bytes)} ${language === "fr" ? "o" : "B"}`;
  if (bytes < 1024 * 1024) return `${number.format(bytes / 1024)} ${language === "fr" ? "Ko" : "KB"}`;
  return `${number.format(bytes / (1024 * 1024))} ${language === "fr" ? "Mo" : "MB"}`;
}

function CombineOrderList({ files, language, disabled, onMove, onRemove, onDragStateChange }) {
  const t = combineOrderCopy[language] || combineOrderCopy.en;
  const listRef = useRef(null);
  const rowRefs = useRef(new Map());
  const ids = useRef(new WeakMap());
  const nextId = useRef(0);
  const dragRef = useRef(null);
  const [preview, setPreview] = useState(null);
  const [announcement, setAnnouncement] = useState("");
  const canReorder = !disabled && files.length > 1;

  // File identity survives changes of position, even when names are identical.
  function fileKey(file) {
    if (!ids.current.has(file)) ids.current.set(file, ++nextId.current);
    return ids.current.get(file);
  }

  function targetAt(y) {
    let closest = -1;
    let distance = Infinity;
    files.forEach((file, index) => {
      const rect = rowRefs.current.get(file)?.getBoundingClientRect();
      if (!rect) return;
      const delta = Math.abs(y - (rect.top + rect.bottom) / 2);
      if (delta < distance) {
        distance = delta;
        closest = index;
      }
    });
    return closest;
  }

  function pointerInside(drag) {
    const rect = listRef.current?.getBoundingClientRect();
    return Boolean(rect && drag.x >= rect.left && drag.x <= rect.right &&
      drag.y >= Math.max(0, rect.top) && drag.y <= Math.min(window.innerHeight, rect.bottom));
  }

  function updatePreview(drag) {
    const inside = pointerInside(drag);
    const target = inside ? targetAt(drag.y) : -1;
    if (drag.target !== target || !drag.previewed) {
      drag.target = target;
      drag.previewed = true;
      setPreview({ file: drag.file, target });
    }
  }

  function scrollWhileDragging() {
    const drag = dragRef.current;
    if (!drag?.active) return;
    const list = listRef.current;
    if (list && pointerInside(drag)) {
      const rect = list.getBoundingClientRect();
      const top = Math.max(0, rect.top);
      const bottom = Math.min(window.innerHeight, rect.bottom);
      const edge = Math.min(56, (bottom - top) / 3);
      let speed = 0;
      if (edge > 0 && drag.y < top + edge) speed = -Math.ceil(18 * (top + edge - drag.y) / edge);
      else if (edge > 0 && drag.y > bottom - edge) speed = Math.ceil(18 * (drag.y - bottom + edge) / edge);
      if (speed) {
        const previous = list.scrollTop;
        list.scrollTop += speed;
        // If the list is partially outside the viewport, allow the page to
        // follow once the internal scroll boundary has been reached.
        if (list.scrollTop === previous && ((speed < 0 && rect.top < 0) || (speed > 0 && rect.bottom > window.innerHeight))) {
          window.scrollBy(0, speed);
        }
      }
    }
    updatePreview(drag);
    drag.frame = window.requestAnimationFrame(scrollWhileDragging);
  }

  function move(file, index) {
    const next = moveCombineFile(files, file, index);
    if (next === files) return;
    onMove(file, index);
    setAnnouncement(t.moved(file.name, next.indexOf(file) + 1, next.length));
  }

  function startDrag(event, file) {
    if (!canReorder || dragRef.current || !event.isPrimary || event.button !== 0) return;
    const handle = event.currentTarget;
    // Keep native focus behavior, but prevent text selection / touch scrolling
    // on the dedicated grip via touch-action and user-select CSS.
    try {
      handle.setPointerCapture(event.pointerId);
    } catch {
      return; // Position selectors and keyboard movement remain available.
    }
    // Window-level listeners also receive the release when auto-scrolling
    // moves the original grip outside the visible scroll area.
    const onUp = (nativeEvent) => finishDrag(nativeEvent, true);
    const onCancel = (nativeEvent) => finishDrag(nativeEvent, false);
    const detach = () => {
      window.removeEventListener("pointermove", dragMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onCancel, true);
    };
    dragRef.current = {
      file, handle, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY,
      x: event.clientX, y: event.clientY, target: files.indexOf(file), active: false, frame: 0, detach,
    };
    window.addEventListener("pointermove", dragMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onCancel, true);
    onDragStateChange(true);
  }

  function dragMove(event) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (!drag.active) {
      if (Math.hypot(drag.x - drag.startX, drag.y - drag.startY) < 5) return;
      drag.active = true;
      updatePreview(drag);
      drag.frame = window.requestAnimationFrame(scrollWhileDragging);
    } else {
      updatePreview(drag);
    }
  }

  function finishDrag(event, commit) {
    const drag = dragRef.current;
    if (!drag || (event?.pointerId != null && event.pointerId !== drag.pointerId)) return;
    if (commit) {
      drag.x = event.clientX;
      drag.y = event.clientY;
    }
    const target = commit && drag.active && pointerInside(drag) ? targetAt(drag.y) : -1;
    dragRef.current = null;
    window.cancelAnimationFrame(drag.frame);
    drag.detach();
    if (drag.handle.hasPointerCapture(drag.pointerId)) drag.handle.releasePointerCapture(drag.pointerId);
    setPreview(null);
    onDragStateChange(false);
    if (target >= 0 && !disabled) move(drag.file, target);
  }

  useEffect(() => {
    function cancelDrag() {
      const drag = dragRef.current;
      if (!drag) return;
      dragRef.current = null;
      window.cancelAnimationFrame(drag.frame);
      drag.detach();
      if (drag.handle.hasPointerCapture(drag.pointerId)) drag.handle.releasePointerCapture(drag.pointerId);
      onDragStateChange(false);
    }
    function cancelOnBlur() {
      cancelDrag();
      setPreview(null);
    }
    window.addEventListener("blur", cancelOnBlur);
    return () => {
      window.removeEventListener("blur", cancelOnBlur);
      cancelDrag();
    };
  }, [onDragStateChange]);

  function onHandleKeyDown(event, file, index) {
    if (event.key === "Escape" && dragRef.current) {
      event.preventDefault();
      finishDrag(null, false);
      return;
    }
    if (!canReorder || dragRef.current) return;
    const destinations = { ArrowUp: index - 1, ArrowDown: index + 1, Home: 0, End: files.length - 1 };
    if (!Object.prototype.hasOwnProperty.call(destinations, event.key)) return;
    event.preventDefault();
    move(file, destinations[event.key]);
    // Stable keys preserve focus; reveal the new position within the list.
    window.requestAnimationFrame(() => rowRefs.current.get(file)?.scrollIntoView({ block: "nearest", inline: "nearest" }));
  }

  if (!files.length) return null;
  const sourceIndex = preview ? files.indexOf(preview.file) : -1;
  return (
    <section className="mt-5 min-w-0" aria-label={t.title}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-sm font-semibold app-text">{t.title}</h3>
        <span className="text-xs tabular-nums app-text-muted">{t.count(files.length)}</span>
      </div>
      <p className="mb-3 mt-1 text-xs leading-relaxed app-text-muted">{t.help}</p>
      <ol
        ref={listRef}
        className="max-h-[min(48vh,28rem)] min-h-[4rem] space-y-2 overflow-y-auto overscroll-contain rounded-2xl p-1 pr-2"
        aria-label={t.title}
      >
        {files.map((file, index) => {
          const dragging = preview?.file === file;
          const dropTarget = preview?.target === index && !dragging;
          return (
            <li
              key={fileKey(file)}
              ref={(node) => {
                if (node) rowRefs.current.set(file, node);
                else rowRefs.current.delete(file);
              }}
              className={`relative flex min-w-0 items-center gap-2 rounded-xl border app-surface px-2 py-2 sm:gap-3 sm:px-3 ${dragging ? "opacity-50" : ""}`}
            >
              {dropTarget ? (
                <span aria-hidden="true" className={`pointer-events-none absolute inset-x-1 z-10 h-1 rounded-full bg-[var(--app-text)] ${index < sourceIndex ? "-top-1" : "-bottom-1"}`} />
              ) : null}
              <button
                type="button"
                disabled={!canReorder}
                aria-label={t.grip(file.name, index + 1, files.length)}
                title={t.grip(file.name, index + 1, files.length)}
                className="flex h-11 w-9 shrink-0 touch-none select-none items-center justify-center rounded-lg app-text-muted cursor-grab active:cursor-grabbing focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-default disabled:opacity-40"
                onPointerDown={(event) => startDrag(event, file)}
                onKeyDown={(event) => onHandleKeyDown(event, file, index)}
              >
                <GripVertical aria-hidden="true" className="h-5 w-5" />
              </button>
              <select
                aria-label={t.position(file.name)}
                title={t.position(file.name)}
                value={index + 1}
                disabled={!canReorder || Boolean(preview)}
                onChange={(event) => {
                  if (dragRef.current) return;
                  move(file, Number(event.target.value) - 1);
                  window.requestAnimationFrame(() => rowRefs.current.get(file)?.scrollIntoView({ block: "nearest", inline: "nearest" }));
                }}
                className="h-10 w-14 shrink-0 rounded-lg border app-surface px-1 text-center text-xs font-semibold tabular-nums app-text focus-visible:outline focus-visible:outline-2 disabled:opacity-60"
              >
                {files.map((_, position) => <option key={position} value={position + 1}>{position + 1}</option>)}
              </select>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium app-text" title={file.name}>{file.name}</p>
                <p className="mt-0.5 text-xs app-text-muted">{formatCombineFileSize(file.size, language)}</p>
              </div>
              <button
                type="button"
                disabled={disabled || Boolean(preview)}
                onClick={() => { if (!dragRef.current) onRemove(file); }}
                aria-label={t.remove(file.name)}
                title={t.remove(file.name)}
                className="flex h-11 w-10 shrink-0 items-center justify-center rounded-lg text-red-500 hover:bg-red-500/10 focus-visible:outline focus-visible:outline-2 disabled:opacity-40"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </li>
          );
        })}
      </ol>
      <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">{announcement}</p>
    </section>
  );
}

export default function CombinePdfPage() {
  const router = useRouter();
  const { language } = useLanguage();
  const { user, authChecked } = useAccount();
  const t = useMemo(() => copy[language] || copy.en, [language]);
  const orderCopy = combineOrderCopy[language] || combineOrderCopy.en;
  const [files, setFiles] = useState([]);
  const outputFilename = files[0] ? `${getFileStem(files[0].name)}.combined.pdf` : "combined-document.pdf";
  const [preserveBookmarks, setPreserveBookmarks] = useState(true);
  const [preserveMetadata, setPreserveMetadata] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [dragging, setDragging] = useState(false);
  const checkingRef = useRef(false);
  const busyRef = useRef(false);
  const draggingRef = useRef(false);
  const [error, setError] = useState("");
  const [response, setResponse] = useState(null);
  const selectionLocked = busy || checking;

  const updateDragState = useCallback((active) => {
    draggingRef.current = active;
    setDragging(active);
  }, []);

  async function addFiles(fileList) {
    const incomingFiles = Array.from(fileList || []);
    if (!incomingFiles.length || checkingRef.current || busyRef.current || draggingRef.current) return;
    checkingRef.current = true;
    setChecking(true);
    try {
      const { message } = await validateBrowserUploads(incomingFiles, FILE_SECURITY_POLICY.pdfTool);
      if (message) {
        setError(hidePdfUploadLimitDetails(message, language));
        return;
      }
      const submittedFiles = [...files, ...incomingFiles];
      const { acceptedFiles, duplicates } = await partitionDuplicateBrowserUploads(submittedFiles);
      setError([
        duplicates.length ? orderCopy.duplicates(duplicates.length) : "",
        acceptedFiles.length > MAX_FILES ? t.tooMany : "",
      ].filter(Boolean).join(" "));
      const next = acceptedFiles.slice(0, MAX_FILES);
      if (next.length !== files.length || next.some((file, index) => file !== files[index])) {
        setFiles(next);
        setResponse(null);
      }
    } catch {
      setError(orderCopy.validationFailed);
    } finally {
      checkingRef.current = false;
      setChecking(false);
    }
  }

  function reorderFile(file, targetIndex) {
    if (busyRef.current || checkingRef.current) return;
    const next = moveCombineFile(files, file, targetIndex);
    if (next === files) return;
    setFiles(next);
    setResponse(null);
  }

  function removeFile(file) {
    if (busyRef.current || checkingRef.current || draggingRef.current) return;
    setFiles((current) => current.filter((item) => item !== file));
    setResponse(null);
  }

  function validate() {
    if (files.length < 2) return t.noFiles;
    if (files.length > MAX_FILES) return t.tooMany;
    if (files.some((file) => !isPdf(file))) return t.invalidFile;
    if (files.some((file) => fileSizeMb(file) > MAX_PDF_SIZE_MB)) return t.tooLarge;
    return "";
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (busyRef.current || checkingRef.current || draggingRef.current) return;
    setError("");
    setResponse(null);
    const validationError = validate();
    if (validationError) return setError(validationError);
    const formData = new FormData();
    // The visible list is the sole source of truth for the merge sequence.
    // FormData and the existing staged-upload manifest preserve this order.
    files.forEach((file) => formData.append("files", file));
    formData.append("output_filename", normalizePdfFilename(outputFilename, "combined-document.pdf"));
    formData.append("preserve_bookmarks", String(preserveBookmarks));
    formData.append("preserve_metadata", String(preserveMetadata));
    formData.append("system_language", systemLanguageFor(language));
    busyRef.current = true;
    setBusy(true);
    try {
      setResponse(await postAnalyzerFeature(FEATURE_PATH, formData, Boolean(user)));
    } catch (caught) {
      setError(hidePdfUploadLimitDetails(resolveCombinePdfError(caught, language), language));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const result = response?.result || null;
  const downloadUrl = normalizeArtifactUrl(result?.download_url || result?.pdf_artifact?.download_url);

  if (!authChecked) return (
    <AppSidebarLayout>
      <main className="app-page min-h-screen p-6 app-text">{t.loading}</main>
    </AppSidebarLayout>
  );
  return (
    <AppSidebarLayout>
      <main className="app-page min-h-screen px-4 py-6 app-text md:px-8">
        <button type="button" onClick={() => router.back()} className="mb-6 inline-flex items-center gap-2 text-sm app-text-muted"><ArrowLeft className="h-4 w-4" />{t.back}</button>
        <section className="mb-6 rounded-3xl border app-surface-strong px-6 py-5">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] app-text-soft">{t.badge}</p>
          <h1 className="mt-2 text-3xl font-semibold app-text md:text-4xl">{t.title}</h1>
        </section>
        <form onSubmit={handleSubmit} className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]">
          <section className="min-w-0 rounded-3xl border app-surface-strong p-4 sm:p-5">
            <h2 className="text-lg font-semibold app-text">{t.uploadTitle}</h2>
            <p className="mt-1 text-sm app-text-muted">{t.uploadHelp}</p>
            <label className={`mt-4 flex flex-col items-center justify-center rounded-3xl border border-dashed app-surface p-6 text-center focus-within:outline focus-within:outline-2 ${selectionLocked || dragging ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}>
              {checking ? <Loader2 className="h-10 w-10 animate-spin app-text-muted" /> : <UploadCloud className="h-10 w-10 app-text-muted" />}
              <span className="mt-3 text-sm font-semibold app-text">{checking ? orderCopy.checking : t.chooseFiles}</span>
              <input type="file" multiple accept="application/pdf,.pdf" className="sr-only" disabled={selectionLocked || dragging} onChange={(event) => {
                const chosen = Array.from(event.target.files || []);
                event.target.value = "";
                void addFiles(chosen);
              }} />
            </label>
            <CombineOrderList files={files} language={language} disabled={selectionLocked} onMove={reorderFile} onRemove={removeFile} onDragStateChange={updateDragState} />
          </section>
          <section className="min-w-0 space-y-6">
            <div className="rounded-3xl border app-surface-strong p-5">
              <input value={outputFilename} readOnly className="w-full rounded-2xl border app-surface px-4 py-3 app-text" />
              <label className="mt-4 flex items-center gap-3 text-sm app-text"><input type="checkbox" checked={preserveBookmarks} onChange={(event) => setPreserveBookmarks(event.target.checked)} />{t.preserveBookmarks}</label>
              <label className="mt-3 flex items-center gap-3 text-sm app-text"><input type="checkbox" checked={preserveMetadata} onChange={(event) => setPreserveMetadata(event.target.checked)} />{t.preserveMetadata}</label>
            </div>
            {error ? <p className="rounded-2xl border border-red-400/30 bg-red-400/10 p-4 text-sm text-red-200"><AlertTriangle className="mr-2 inline h-4 w-4" />{error}</p> : null}
            <button type="submit" disabled={selectionLocked || dragging} className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--app-button-bg)] px-5 py-4 text-sm font-semibold text-[var(--app-button-text)] disabled:opacity-60">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Files className="h-4 w-4" />}{busy ? t.combining : t.combine}
            </button>
            {result ? <section className="rounded-3xl border border-emerald-400/30 bg-emerald-400/10 p-5"><h2 className="flex items-center gap-2 text-lg font-semibold app-text"><CheckCircle2 className="h-5 w-5" />{t.resultTitle}</h2>{downloadUrl ? <a href={downloadUrl} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[var(--app-button-bg)] px-4 py-2 text-sm font-semibold text-[var(--app-button-text)]"><Download className="h-4 w-4" />{t.download}</a> : null}<ProductionOutputActions result={result} artifactUrl={downloadUrl} filename={outputFilename} contentType="application/pdf" title={getPageRuntimeCopy("combinePdf", language).outputTitle} /></section> : null}
          </section>
        </form>
      </main>
    </AppSidebarLayout>
  );
}

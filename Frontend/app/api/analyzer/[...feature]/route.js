import { NextResponse } from "next/server";
import { auth0 } from "@/lib/auth0";
import {
  validateBrowserAuxiliaryPromptText,
  validateBrowserInlineText,
} from "@/lib/secure_upload_policy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_FEATURE_PATHS = new Set([
  "uploads/stage",
  "compliance/preview",
  "compliance/set",
  "convert",
  "summarize",
  "grammar-correct",
  "translate",
  "transcribe",
  "text-to-speech",
  "vault",
  "explain",
  "generate-questions",
  "generate-answers",
  "redact",
  "redact/detect-document-type",
  "redact/review",
  "data-mask",
  "data-mask/review",
  "data-mask/detect-document-type",
  "compliance",
  "structured-extraction",
  "structured-extraction/review",
  "structured-extraction/result",
  "e-signature",
  "e-signature/layout",
  "pdf/combine",
  "pdf/split",
  "pdf/edit",
  "pdf/edit/inspect",
  "pdf/compress",
  "pdf/lock",
  "batch/convert",
  "batch/summarize",
  "batch/grammar-correct",
  "batch/translate",
  "batch/explain",
  "batch/generate-questions",
  "batch/generate-answers",
  "batch/pdf/compress",
  "batch/pdf/lock",
  "batch/transcribe",
  "batch/vault",
]);

const INLINE_TEXT_FEATURE_PATHS = new Set([
  "summarize",
  "grammar-correct",
  "translate",
  "explain",
  "generate-questions",
  "generate-answers",
]);

const QUESTIONS_JSON_FEATURE_PATHS = new Set([
  "generate-answers",
  "batch/generate-answers",
]);

function nonEmptyStringFields(formData, fieldName) {
  return formData
    .getAll(fieldName)
    .filter((value) => typeof value === "string" && value.trim().length > 0);
}

function validateAnalyzerFormData(featurePath, formData) {
  if (INLINE_TEXT_FEATURE_PATHS.has(featurePath)) {
    const textValues = nonEmptyStringFields(formData, "text");

    if (textValues.length > 1) {
      return {
        error: "duplicate_inline_text",
        message: "Provide the inline text field only once.",
      };
    }

    if (textValues.length === 1) {
      const message = validateBrowserInlineText(textValues[0]);
      if (message) {
        return { error: "unsafe_inline_text", message };
      }
    }
  }

  if (QUESTIONS_JSON_FEATURE_PATHS.has(featurePath)) {
    const questionValues = nonEmptyStringFields(formData, "questions_json");

    if (questionValues.length > 1) {
      return {
        error: "duplicate_questions_json",
        message: "Provide the questions_json field only once.",
      };
    }

    if (questionValues.length === 1) {
      const message = validateBrowserAuxiliaryPromptText(
        questionValues[0],
        "Generated questions",
      );
      if (message) {
        return { error: "unsafe_questions_input", message };
      }
    }
  }

  return null;
}


function normalizeFeaturePath(feature) {
  return (Array.isArray(feature) ? feature : [feature])
    .map((segment) => String(segment || "").trim())
    .filter(Boolean)
    .join("/");
}

function getBackendBaseUrl() {
  return String(
    process.env.BACKEND_URL ||
      process.env.BACKEND_BASE_URL ||
      process.env.BACKEND_API_URL ||
      process.env.API_BASE_URL ||
      "",
  ).replace(/\/+$/, "");
}

function jsonNoStore(payload, status = 200) {
  // Large analyzer metadata (e.g. layout images, extraction previews) is not a
  // file download. Preserve JSON semantics while streaming instead of buffering
  // the response through the Vercel function payload limit.
  let response;
  if (status >= 200 && status < 300 && status !== 204) {
    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    if (bytes.byteLength > 4 * 1024 * 1024) {
      let offset = 0;
      const stream = new ReadableStream({pull(controller) {
        if(offset >= bytes.length) { controller.close(); return; }
        const end = Math.min(bytes.length, offset + 65536);
        controller.enqueue(bytes.subarray(offset,end)); offset=end;
      }});
      response = new NextResponse(stream,{status,headers:{"Content-Type":"application/json; charset=utf-8"}});
    } else {
      // Small status envelopes already have a UTF-8 representation.
      response = new NextResponse(bytes, { status, headers: { "Content-Type": "application/json" } });
    }
  }
  response ||= NextResponse.json(payload, { status });
  response.headers.set(
    "Cache-Control",
    "private, no-cache, no-store, must-revalidate, max-age=0",
  );
  response.headers.set("Pragma", "no-cache");
  response.headers.set("Expires", "0");
  return response;
}

function backendUrlNotConfiguredResponse() {
  return jsonNoStore(
    {
      detail: {
        error: "backend_url_not_configured",
        message:
          "Backend URL is not configured. Set BACKEND_URL, BACKEND_BASE_URL, BACKEND_API_URL, or API_BASE_URL.",
      },
    },
    500,
  );
}

function normalizeClientIp(value) {
  const candidate = String(value || "")
    .split(",", 1)[0]
    .trim();

  if (!candidate || candidate.length > 128) return "";

  // Accept IPv4 / IPv6 textual forms only. Never forward an arbitrary client-
  // supplied X-Forwarded-For chain to FastAPI.
  return /^[0-9a-f:.]+$/i.test(candidate) ? candidate : "";
}

function getClientIp(req) {
  const candidates = [
    req.headers.get("cf-connecting-ip"),
    req.headers.get("x-vercel-forwarded-for"),
    req.headers.get("x-real-ip"),
    req.headers.get("x-forwarded-for"),
  ];

  for (const value of candidates) {
    const candidate = normalizeClientIp(value);
    if (candidate) return candidate;
  }

  return "";
}

function buildBackendHeaders(req, accessToken = "") {
  const headers = {};

  const incomingCookie = req.headers.get("cookie");
  if (incomingCookie) {
    headers.Cookie = incomingCookie;
  }

  const clientIp = getClientIp(req);

  if (clientIp) {
    // Rebuild trusted single-hop forwarding headers. This prevents a browser-
    // supplied X-Forwarded-For chain from becoming the rate-limit identity.
    headers["X-Forwarded-For"] = clientIp;
    headers["X-Real-IP"] = clientIp;
  }

  const userAgent = req.headers.get("user-agent");
  if (userAgent) {
    headers["User-Agent"] = userAgent;
  }

  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  return headers;
}

async function getBackendAccessToken(req) {
  try {
    // getAccessToken() is valid directly in an App Router route handler and
    // refreshes the web-session token when required. A separate getSession()
    // guard can incorrectly suppress token retrieval in request contexts where
    // the session is available to the token API but was not materialized first.
    const tokenSet = await auth0.getAccessToken();
    const token =
      typeof tokenSet === "string" ? tokenSet : tokenSet?.token || "";

    if (token) {
      return token;
    }
  } catch {
    // Fall through to a caller-supplied Bearer token. FastAPI remains the
    // authority for signature, audience, issuer, expiry, and user validation.
  }

  const incomingAuthorization = req.headers.get("authorization") || "";
  const bearerMatch = incomingAuthorization.match(/^Bearer\s+(.+)$/i);
  return bearerMatch?.[1]?.trim() || "";
}

function forwardBackendSetCookies(backendRes, response) {
  const getSetCookie = backendRes.headers.getSetCookie;

  if (typeof getSetCookie === "function") {
    const setCookies = getSetCookie.call(backendRes.headers);

    if (Array.isArray(setCookies) && setCookies.length > 0) {
      for (const value of setCookies) {
        response.headers.append("Set-Cookie", value);
      }
      return response;
    }
  }

  const setCookie = backendRes.headers.get("set-cookie");
  if (setCookie) {
    response.headers.append("Set-Cookie", setCookie);
  }

  return response;
}

async function readBackendPayload(backendRes) {
  const contentType = backendRes.headers.get("content-type") || "";

  if (contentType.includes("application/json")) {
    return backendRes.json().catch(() => ({}));
  }

  const message = await backendRes.text().catch(() => "");
  return {
    detail: {
      message: message || "Request failed.",
    },
  };
}

const ANALYZER_ARTIFACT_ROUTE_PREFIX = "/api/analyzer/artifacts/";
const ANALYZER_ARTIFACT_API_PREFIXES = [
  "/api/analyzer/artifacts/",
  "/api/v1/analyzer/artifacts/",
];
const ANALYZER_ARTIFACT_RELATIVE_PREFIXES = [
  ...ANALYZER_ARTIFACT_API_PREFIXES,
  "/artifacts/",
];
const VAULT_BACKEND_DOWNLOAD_PATH_RE =
  /^\/api\/v1\/analyzer\/vault\/items\/([^/]+)\/download\/?$/u;
const VAULT_DOWNLOAD_ROUTE_PREFIX = "/api/analyzer/vault/items/";
const ARTIFACT_URL_PARSE_BASE = "https://redocx.invalid";

function normalizeArtifactUrl(value) {
  const raw = String(value || "")
    .trim()
    .replaceAll("\\", "/");
  if (!raw) return "";

  const isAbsoluteHttpUrl = /^https?:\/\//i.test(raw);
  let parsed;
  try {
    parsed = new URL(raw, ARTIFACT_URL_PARSE_BASE);
  } catch {
    return raw;
  }

  const vaultDownloadMatch = parsed.pathname.match(
    VAULT_BACKEND_DOWNLOAD_PATH_RE,
  );
  if (vaultDownloadMatch) {
    return `${VAULT_DOWNLOAD_ROUTE_PREFIX}${vaultDownloadMatch[1]}/download${parsed.search}${parsed.hash}`;
  }

  const prefixes = isAbsoluteHttpUrl
    ? ANALYZER_ARTIFACT_API_PREFIXES
    : ANALYZER_ARTIFACT_RELATIVE_PREFIXES;
  const matchedPrefix = prefixes.find((prefix) =>
    parsed.pathname.startsWith(prefix),
  );

  if (!matchedPrefix) return raw;

  const storageKey = parsed.pathname
    .slice(matchedPrefix.length)
    .replace(/^\/+/, "");
  if (!storageKey) return raw;

  return `${ANALYZER_ARTIFACT_ROUTE_PREFIX}${storageKey}${parsed.search}${parsed.hash}`;
}

function normalizeArtifactUrls(value, { preserveVaultText = false, preserveVaultFilename = false, preserveExtractionValues = false } = {}) {
  if (Array.isArray(value)) {
    return value.map((item) =>
      normalizeArtifactUrls(item, { preserveVaultText, preserveVaultFilename, preserveExtractionValues }),
    );
  }
  if (typeof value === "string") return preserveExtractionValues ? value : normalizeArtifactUrl(value);
  if (!value || typeof value !== "object") return value;

  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => {
      // Extraction previews are source data, including any columns that happen
      // to be named download_url. Never rewrite strings inside these containers.
      if (preserveExtractionValues && ["preview_payload", "preview_rows", "previewPayload", "previewRows", "preview", "review"].includes(key)) {
        return [key, item];
      }
      if (preserveExtractionValues && ["download_url", "downloadUrl"].includes(key) && typeof item === "string") {
        return [key, normalizeArtifactUrl(item)];
      }
      // These are literal user entries, even when they resemble artifact URLs.
      if (key === "custom_redaction_not_found") return [key, item];
      if (((preserveVaultText && key === "text") || (preserveVaultFilename && key === "filename")) && typeof item === "string") {
        return [key, item];
      }
      return [key, normalizeArtifactUrls(item, { preserveVaultText, preserveVaultFilename, preserveExtractionValues })];
    }),
  );
}

function jobOrigin(fallback, headers) {
  if (!process.env.REDOCX_JOB_ORIGIN) return fallback;
  const origin = new URL(process.env.REDOCX_JOB_ORIGIN);
  const key = process.env.REDOCX_INGRESS_TOKEN;
  if (origin.protocol !== "https:" || origin.username || origin.password || !key || key.length < 32) {
    throw new Error("Invalid server queue origin configuration.");
  }
  headers["X-ReDOCX-Ingress"] = key;
  return origin.origin;
}

const queuedFeatures = new Set((process.env.REDOCX_QUEUE_FEATURES || "").split(",").filter(Boolean));
// Only explicitly designated features require a job key. Legacy routes stay available.
const queueOnly = new Set((process.env.REDOCX_QUEUE_ONLY_FEATURES || "").split(",").map(s => s.trim()).filter(Boolean));
function jobAllowed(name) {
  return queuedFeatures.has(name);
}

export async function POST(req, context) {
  const params = await context.params;
  const featurePath = normalizeFeaturePath(params?.feature);

  if (!ALLOWED_FEATURE_PATHS.has(featurePath)) {
    return jsonNoStore(
      {
        detail: {
          error: "invalid_feature",
          message: "Unsupported analyzer feature.",
        },
      },
      400,
    );
  }

  const backendBaseUrl = getBackendBaseUrl();
  if (!backendBaseUrl) {
    return backendUrlNotConfiguredResponse();
  }

  const stagedUpload = req.headers.get("x-redocx-staged-upload");
  if (stagedUpload !== null) {
    if (featurePath === "uploads/stage" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u.test(stagedUpload)) {
      return jsonNoStore({ detail: { error: "invalid_staged_upload", message: "Invalid upload reference." } }, 400);
    }
  }

  const key = req.headers.get("x-redocx-job-key");
  if (key !== null) {
    if (!jobAllowed(featurePath) || !stagedUpload ||
        !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u.test(key) ||
        req.headers.get("sec-fetch-site") === "cross-site") {
      return jsonNoStore({detail:{error:"queue_unavailable"}}, 409);
    }
  }

  // An older browser build must not send queue-only work down the synchronous path.
  if (featurePath !== "uploads/stage" && queueOnly.has(featurePath) &&
      key === null) {
    return jsonNoStore({detail:{error:"queue_unavailable"}}, 409);
  }

  let outboundFormData;

  try {
    // Forward the parsed FormData directly. Rebuilding every File through
    // arrayBuffer() needlessly duplicates the complete upload in memory.
    outboundFormData = await req.formData();
  } catch {
    return jsonNoStore(
      {
        detail: {
          error: "invalid_multipart_form",
          message: "The multipart form data could not be read.",
        },
      },
      400,
    );
  }

  const formValidationError = validateAnalyzerFormData(
    featurePath,
    outboundFormData,
  );
  if (formValidationError) {
    return jsonNoStore({ detail: formValidationError }, 400);
  }

  if (featurePath === "uploads/stage") {
    const requested = outboundFormData.get("feature");
    if (queueOnly.has(requested) && !jobAllowed(requested)) {
      return jsonNoStore({detail:{error:"queue_unavailable"}}, 409);
    }
  }
  const accessToken = await getBackendAccessToken(req);
  const headers = buildBackendHeaders(req, accessToken);
  if (stagedUpload !== null) headers["X-ReDOCX-Staged-Upload"] = stagedUpload;
  if (featurePath === "pdf/edit" && req.headers.has("x-redocx-edit-key")) {
    const key = req.headers.get("x-redocx-edit-key");
    if (!/^[a-f0-9]{32}$/u.test(key)) return jsonNoStore({detail:{error:"invalid_edit_key"}}, 400);
    headers["X-ReDOCX-Edit-Key"] = key;
  }
  let target = backendBaseUrl + "/api/v1/analyzer/" + featurePath;
  let payload = outboundFormData;
  let backendRes;

  try {
    if (key !== null) {
      payload = outboundFormData.get("_redocx_chunks");
      if (typeof payload !== "string" || payload.length > 100000 || [...outboundFormData].length !== 1) {
        return jsonNoStore({detail:{error:"invalid_job_manifest"}}, 400);
      }
      headers["Content-Type"] = "application/json";
      headers["Idempotency-Key"] = key;
      target = jobOrigin(backendBaseUrl,headers) + "/api/v1/jobs/submit/" + featurePath;
    } else if (featurePath === "uploads/stage" && jobAllowed(outboundFormData.get("feature"))) {
      target = jobOrigin(backendBaseUrl,headers) + "/api/v1/analyzer/uploads/stage";
    }
    backendRes = await fetch(
      target,
      {
        method: "POST",
        headers,
        body: payload, redirect:"error",
        ...(featurePath.startsWith("pdf/edit") ? { signal: req.signal } : {}),
        cache: "no-store",
      },
    );
  } catch {
    return jsonNoStore(
      {
        detail: {
          error: "analyzer_backend_unreachable",
          message: "Could not reach backend analyzer service.",
        },
      },
      502,
    );
  }

  if (featurePath === "pdf/edit/inspect" && backendRes.ok) {
    const type = backendRes.headers.get("content-type")?.split(";")[0];
    if (type !== "application/json" && type !== "application/vnd.redocx.edit-profile-v1") {
      return jsonNoStore({ detail: { error: "invalid_edit_profile" } }, 502);
    }
    return forwardBackendSetCookies(backendRes, new NextResponse(backendRes.body, {
      status: backendRes.status, headers: { "Content-Type": type, "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff" },
    }));
  }
  const rawData = await readBackendPayload(backendRes);
  // Edit inspection contains literal PDF content, not downloadable artifacts.
  // Avoid normalizing strings in spans, font names, or document text.
  const data = featurePath === "pdf/edit/inspect" ? rawData : normalizeArtifactUrls(rawData, {
    preserveExtractionValues: featurePath === "structured-extraction" || featurePath.startsWith("structured-extraction/"),
    preserveVaultText: featurePath === "vault" || featurePath === "pdf/edit/inspect",
    preserveVaultFilename: featurePath === "vault",
  });
  const response = jsonNoStore(data, backendRes.status);
  const retryAfter = backendRes.headers.get("retry-after");
  if (retryAfter) response.headers.set("Retry-After", retryAfter);
  return forwardBackendSetCookies(backendRes, response);
}


async function editJob(req, context) {
  const feature = normalizeFeaturePath((await context.params)?.feature);
  if (/^jobs\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}(?:\/result)?$/u.test(feature)) {
    if (req.method !== "GET" && (req.method !== "DELETE" || feature.endsWith("/result") ||
        req.headers.get("x-redocx-cancel") !== "1" || req.headers.get("sec-fetch-site") === "cross-site")) {
      return jsonNoStore({detail:{error:"unsupported_job_operation"}},405);
    }
    try {
      const headers = buildBackendHeaders(req, await getBackendAccessToken(req));
      const base = jobOrigin(getBackendBaseUrl(),headers);
      const res = await fetch(base + "/api/v1/" + feature,{
        method:req.method,headers,redirect:"error",cache:"no-store",signal:req.signal
      });
      const data = await readBackendPayload(res);
      const reply = jsonNoStore(feature.endsWith("/result") ? normalizeArtifactUrls(data) : data,res.status);
      const after = res.headers.get("retry-after");
      if (after) reply.headers.set("Retry-After",after);
      return forwardBackendSetCookies(res,reply);
    } catch {
      return jsonNoStore({detail:{error:"job_status_unavailable"}},502);
    }
  }
  const key = req.headers.get("x-redocx-edit-key") || "";
  if (feature !== "pdf/edit/jobs" || !/^[a-f0-9]{32}$/u.test(key)) {
    return jsonNoStore({detail:{error:"invalid_edit_job"}}, 404);
  }
  const base = getBackendBaseUrl();
  if (!base) return backendUrlNotConfiguredResponse();
  const headers = buildBackendHeaders(req, await getBackendAccessToken(req));
  headers["X-ReDOCX-Edit-Key"] = key;
  try {
    const res = await fetch(base + "/api/v1/analyzer/pdf/edit/jobs", {
      method:req.method, headers, cache:"no-store", signal:req.signal,
    });
    const data = await readBackendPayload(res);
    if (data?.response) data.response = normalizeArtifactUrls(data.response);
    return forwardBackendSetCookies(res, jsonNoStore(data, res.status));
  } catch {
    return jsonNoStore({detail:{error:"edit_status_unavailable"}}, 502);
  }
}

export { editJob as GET, editJob as PUT, editJob as DELETE };

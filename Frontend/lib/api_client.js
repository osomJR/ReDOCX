import { jobFetch, queueEnabled } from "@/lib/job_client";
import { PROFILE_TYPE, readEditProfile } from "@/lib/edit_pdf_transport";
import { prepareAnalyzerUpload } from "@/lib/direct_upload_client";
import {
  downloadTeamConversationAttachment,
  sendTeamConversationAttachment,
} from "@/lib/team_attachment_client";
import { resolveErrorTranslationKey } from "@/lib/translations";

let cachedAccessToken = "";
let cachedAccessTokenExpiresAt = 0;
let pendingAccessTokenRequest = null;
let pendingForcedTokenRequest = null;
let accessTokenGeneration = 0;

export const ACCOUNT_INVALIDATED_EVENT = "redocx:account:invalidated";

const TERMINAL_AUTH_ERROR_CODES = new Set([
  "account_deleted",
  "user_deleted",
  "user_not_found",
  "invalid_token",
]);

const ANALYZER_ARTIFACT_ROUTE_PREFIX = "/api/analyzer/artifacts/";

const ANALYZER_ARTIFACT_API_PATH_PREFIXES = [
  "/api/analyzer/artifacts/",
  "/api/v1/analyzer/artifacts/",
];

const ANALYZER_ARTIFACT_RELATIVE_PATH_PREFIXES = [
  ...ANALYZER_ARTIFACT_API_PATH_PREFIXES,
  "/artifacts/",
];

const ARTIFACT_URL_PARSE_BASE = "https://redocx.invalid";

function isPlainObject(value) {
  return Object.prototype.toString.call(value) === "[object Object]";
}

function parseAnalyzerArtifactReference(value) {
  const raw = String(value || "")
    .trim()
    .replaceAll("\\", "/");

  if (!raw) return null;

  const isAbsoluteHttpUrl = /^https?:\/\//i.test(raw);
  let parsed;

  try {
    parsed = new URL(raw, ARTIFACT_URL_PARSE_BASE);
  } catch {
    return null;
  }

  const prefixes = isAbsoluteHttpUrl
    ? ANALYZER_ARTIFACT_API_PATH_PREFIXES
    : ANALYZER_ARTIFACT_RELATIVE_PATH_PREFIXES;
  const matchedPrefix = prefixes.find((prefix) =>
    parsed.pathname.startsWith(prefix),
  );

  if (!matchedPrefix) return null;

  const storageKey = parsed.pathname
    .slice(matchedPrefix.length)
    .replace(/^\/+/, "");

  if (!storageKey) return null;

  return {
    storageKey,
    search: parsed.search,
    hash: parsed.hash,
  };
}

export function cleanAnalyzerArtifactStorageKey(value) {
  const raw = String(value || "")
    .trim()
    .replaceAll("\\", "/");

  if (!raw) return "";

  const parsedReference = parseAnalyzerArtifactReference(raw);
  const key = parsedReference
    ? parsedReference.storageKey
    : raw.split(/[?#]/, 1)[0];

  return key.replace(/^\/+/, "");
}

export function buildAnalyzerArtifactUrl(storageKey) {
  const cleanStorageKey = cleanAnalyzerArtifactStorageKey(storageKey);
  return cleanStorageKey
    ? `${ANALYZER_ARTIFACT_ROUTE_PREFIX}${cleanStorageKey}`
    : "";
}

export function normalizeAnalyzerArtifactUrl(url) {
  const raw = String(url || "").trim();
  if (!raw) return "";

  const artifactReference = parseAnalyzerArtifactReference(raw);
  if (artifactReference) {
    return `${buildAnalyzerArtifactUrl(artifactReference.storageKey)}${artifactReference.search}${artifactReference.hash}`;
  }

  // Preserve true CDN, signed, and externally hosted URLs that are not the
  // FastAPI artifact endpoint. API artifact URLs must use the same-origin
  // Next.js bridge so the Auth0 web session can become a backend Bearer token.
  return raw;
}

export function withAnalyzerDownloadFilename(url, filename) {
  const normalizedUrl = normalizeAnalyzerArtifactUrl(url);
  const cleanFilename = String(filename || "").trim();
  if (!normalizedUrl || !cleanFilename) return normalizedUrl;

  let parsed;
  try {
    parsed = new URL(normalizedUrl, ARTIFACT_URL_PARSE_BASE);
  } catch {
    return normalizedUrl;
  }

  if (!parsed.pathname.startsWith(ANALYZER_ARTIFACT_ROUTE_PREFIX)) {
    return normalizedUrl;
  }

  if (parsed.searchParams.has("download_name")) {
    return normalizedUrl;
  }

  parsed.searchParams.set("download_name", cleanFilename);
  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}

export function getAnalyzerResultDownloadUrl(result) {
  if (!result || typeof result !== "object") return "";

  const url =
    normalizeAnalyzerArtifactUrl(result.download_url) ||
    buildAnalyzerArtifactUrl(result.storage_key);
  const filename =
    result.filename ||
    result.file_name ||
    result.original_artifact_name ||
    result.artifact_name ||
    "";

  return withAnalyzerDownloadFilename(url, filename);
}

export function normalizeAnalyzerResponseArtifactUrls(payload) {
  if (Array.isArray(payload)) {
    return payload.map((item) => normalizeAnalyzerResponseArtifactUrls(item));
  }

  if (!isPlainObject(payload)) {
    return payload;
  }

  const normalized = {};

  for (const [key, value] of Object.entries(payload)) {
    if (
      (key === "download_url" || key === "downloadUrl") &&
      typeof value === "string"
    ) {
      normalized[key] = normalizeAnalyzerArtifactUrl(value);
      continue;
    }

    normalized[key] = normalizeAnalyzerResponseArtifactUrls(value);
  }

  return normalized;
}

export function clearAccessTokenCache() {
  accessTokenGeneration += 1;
  cachedAccessToken = "";
  cachedAccessTokenExpiresAt = 0;
  pendingAccessTokenRequest = null;
  pendingForcedTokenRequest = null;
}

export async function getAccessToken({ forceRefresh = false } = {}) {
  const now = Date.now();

  // Account and organization sockets may request reauthentication together.
  // Never reuse a pre-refresh token while an explicit refresh is pending.
  if (pendingForcedTokenRequest) return pendingForcedTokenRequest;
  if (!forceRefresh && cachedAccessToken && now < cachedAccessTokenExpiresAt) {
    return cachedAccessToken;
  }

  if (!forceRefresh && pendingAccessTokenRequest) {
    return pendingAccessTokenRequest;
  }

  const generation = accessTokenGeneration;
  const request = fetch("/auth/access-token", {
    method: "GET",
    credentials: "include",
    cache: "no-store",
  })
    .then(async (res) => {
      if (!res.ok) {
        throw new ApiClientError("AUTH_PROVIDER_UNAVAILABLE", { fallbackCode: "AUTH_PROVIDER_UNAVAILABLE", status: res.status });
      }

      const data = await res.json();
      const token = data?.token;

      if (!token) {
        throw new ApiClientError("AUTH_PROVIDER_UNAVAILABLE", { fallbackCode: "AUTH_PROVIDER_UNAVAILABLE" });
      }

      if (generation !== accessTokenGeneration) throw new DOMException("Account session changed.", "AbortError");
      // An ordinary request may complete after a newer forced refresh. It can
      // serve its original caller but must never overwrite the new cache.
      if (pendingAccessTokenRequest !== request) return token;
      cachedAccessToken = token;
      // Keep this intentionally short because this client route does not expose
      // token expiry. It avoids duplicate token calls during page load while
      // still refreshing frequently enough for safety.
      cachedAccessTokenExpiresAt = Date.now() + 55_000;

      return token;
    })
    .finally(() => {
      if (pendingAccessTokenRequest === request) pendingAccessTokenRequest = null;
      if (pendingForcedTokenRequest === request) pendingForcedTokenRequest = null;
    });

  pendingAccessTokenRequest = request;
  if (forceRefresh) pendingForcedTokenRequest = request;
  return request;
}

function refreshAccountAfterBatchPlanDenial(url, status, data) {
  if (typeof window === "undefined" || status !== 403) return;
  const path = String(url || "").replace(/\/+$/, "");
  if (!path.startsWith("/api/analyzer/batch/") || path === "/api/analyzer/batch/vault") return;
  if (getAuthErrorCode(data) === "batch_upload_plan_required") {
    window.dispatchEvent(new CustomEvent("redocx:account:refresh"));
  }
}

// Authorize staged uploads via the same Auth0 session bridge as processing.
async function prepareHybridUpload(feature, formData, headers, signal, onProgress) {
  try {
    return await prepareAnalyzerUpload(feature, formData, { headers, signal, onProgress, queue:queueEnabled(feature),
    requestStage: async (featurePath, manifest) => {
      const body = new FormData();
      body.set("feature", featurePath);
      body.set("manifest", JSON.stringify(manifest));
      const url = "/api/analyzer/uploads/stage";
      const res = await fetch(url, { method: "POST", credentials: "include", cache: "no-store", headers, body, signal });
      const data = await readResponsePayload(res);
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) clearAccessTokenCache();
        notifyAccountInvalidated({ status: res.status, data, url });
        refreshAccountAfterBatchPlanDenial(`/api/analyzer/${featurePath}`, res.status, data);
        const error = new ApiClientError(getErrorMessage(data), { status: res.status, payload: data, url });
        error.rawCode = getAuthErrorCode(data);
        error.retryAfter = Number(res.headers.get("retry-after")) || 0;
        throw error;
      }
      return data;
    },
    });
  } catch (error) {
    if (error instanceof ApiClientError || error?.name === "AbortError" || signal?.aborted) throw error;
    throw new ApiClientError("Large file upload failed. Please try again.", { code: "staged_upload_failed", url: `/api/analyzer/${feature}` });
  }
}

// Raw-response variant for existing multi-step pages. Keeps their error and preview handling.
export async function fetchAnalyzerWithHybridUpload(url, options = {}) {
  if (typeof url !== "string" || !/^\/api\/analyzer\/[a-z0-9/-]+$/u.test(url)
      || (options.method || "GET").toUpperCase() !== "POST" || !(options.body instanceof FormData)) {
    return fetch(url, options);
  }
  const feature = url.slice("/api/analyzer/".length);
  const headers = Object.fromEntries(new Headers(options.headers || {}).entries());
  const upload = await prepareHybridUpload(feature, options.body, headers, options.signal, options.onProgress);
  return jobFetch(url, { ...options, body: upload.body, headers: upload.headers });
}

export async function postAnalyzerFeature(
  feature,
  formData,
  requiresAuth = false,
  { signal, onProgress, editKey } = {},
) {
  const headers = {};

  if (requiresAuth) {
    const token = await getAccessToken();
    headers.Authorization = `Bearer ${token}`;
  }

  const url = `/api/analyzer/${feature}`;
  const upload = await prepareHybridUpload(feature, formData, headers, signal, onProgress);
  const res = await jobFetch(url, {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    headers: editKey && feature === "pdf/edit" ? { ...upload.headers, "X-ReDOCX-Edit-Key":editKey } : upload.headers,
    body: upload.body,
    signal,
  });

  if (feature === "pdf/edit/inspect" && res.ok && res.headers.get("content-type")?.split(";")[0] === PROFILE_TYPE) {
    return readEditProfile(res);
  }
  const data = await readResponsePayload(res);

  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      clearAccessTokenCache();
    }

    notifyAccountInvalidated({ status: res.status, data, url });
    refreshAccountAfterBatchPlanDenial(url, res.status, data);

    const error = new ApiClientError(getErrorMessage(data), {
      status: res.status,
      payload: data,
      url,
    });
    error.retryAfter = Number(res.headers.get("retry-after")) || 0;
    error.rawCode = getAuthErrorCode(data);
    error.code = error.rawCode || error.code;
    throw error;
  }

  return feature === "pdf/edit/inspect" ? data : normalizeAnalyzerResponseArtifactUrls(data);
}

export async function postCompliancePreview(formData, { signal, onProgress } = {}) {
  const token = await getAccessToken();
  const url = "/api/analyzer/compliance/preview";
  const upload = await prepareHybridUpload("compliance/preview", formData, { Authorization: `Bearer ${token}` }, signal, onProgress);
  const res = await fetch(url, {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    signal,
    headers: upload.headers,
    body: upload.body,
  });

  const data = await readResponsePayload(res);

  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      clearAccessTokenCache();
    }
    notifyAccountInvalidated({ status: res.status, data, url });
    const error = new ApiClientError(getErrorMessage(data), {
      status: res.status,
      payload: data,
      url,
    });
    error.rawCode = getAuthErrorCode(data);
    error.code = error.rawCode || error.code;
    throw error;
  }

  return normalizeAnalyzerResponseArtifactUrls(data);
}

export async function postComplianceGenerate(formData, { signal } = {}) {
  if (!(formData instanceof FormData)) {
    throw new Error("Compliance report generation requires the original upload form data.");
  }
  // Preview and report are created from one prepared analysis so the findings
  // displayed to the user cannot diverge from the downloadable report.
  formData.set("generate_report", "true");
  return postCompliancePreview(formData, { signal });
}

export async function getComplianceOptions({ signal } = {}) {
  const token = await getAccessToken();
  const url = "/api/analyzer/compliance/options";
  const res = await fetch(url, {
    method: "GET",
    credentials: "include",
    cache: "no-store",
    signal,
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
    },
  });

  const data = await readResponsePayload(res);

  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      clearAccessTokenCache();
    }
    notifyAccountInvalidated({ status: res.status, data, url });
    const error = new ApiClientError(getErrorMessage(data), {
      status: res.status,
      payload: data,
      url,
    });
    error.rawCode = getAuthErrorCode(data);
    error.code = error.rawCode || error.code;
    throw error;
  }

  return data;
}

export async function postAnalyzerBatchFeature(
  feature,
  formData,
  { signal, onProgress } = {},
) {
  const normalizedFeature = String(feature || "")
    .trim()
    .replace(/^\/+/, "");

  if (!normalizedFeature) {
    throw new Error("Batch feature is required.");
  }

  const token = await getAccessToken();
  const url = `/api/analyzer/batch/${normalizedFeature}`;
  const upload = await prepareHybridUpload(`batch/${normalizedFeature}`, formData, { Authorization: `Bearer ${token}` }, signal, onProgress);
  const res = await jobFetch(url, {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    signal,
    headers: upload.headers,
    body: upload.body,
  });

  const data = await readResponsePayload(res);

  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      clearAccessTokenCache();
    }

    notifyAccountInvalidated({ status: res.status, data, url });
    refreshAccountAfterBatchPlanDenial(url, res.status, data);

    const error = new ApiClientError(getErrorMessage(data), {
      status: res.status,
      payload: data,
      url,
    });
    error.rawCode = getAuthErrorCode(data);
    error.code = error.rawCode || error.code;
    throw error;
  }

  return normalizeAnalyzerResponseArtifactUrls(data);
}

function getAuthErrorCode(data) {
  return String(
    data?.error?.code ||
      data?.detail?.error ||
      (typeof data?.error === "string" ? data.error : "") ||
      data?.code ||
      data?.errorCode ||
      "",
  )
    .trim()
    .toLowerCase();
}

function getErrorTranslationKey(data, fallbackCode = "INTERNAL_ERROR") {
  return resolveErrorTranslationKey(data, fallbackCode);
}

function shouldInvalidateAccount(status, data) {
  if (![401, 403].includes(Number(status))) return false;
  const code = getAuthErrorCode(data);
  return TERMINAL_AUTH_ERROR_CODES.has(code);
}

function notifyAccountInvalidated({ status, data, url }) {
  if (typeof window === "undefined") return;
  if (!shouldInvalidateAccount(status, data)) return;

  window.dispatchEvent(
    new CustomEvent(ACCOUNT_INVALIDATED_EVENT, {
      detail: {
        status,
        code: getAuthErrorCode(data),
        translationKey: getErrorTranslationKey(data, "INVALID_TOKEN"),
        message: getErrorMessage(data, ""),
        url: String(url || ""),
        at: Date.now(),
      },
    }),
  );
}

function getErrorMessage(data, fallback = "Request failed") {
  return (
    data?.error?.message ||
    data?.detail?.message ||
    data?.detail?.error ||
    (typeof data?.detail === "string" ? data.detail : "") ||
    data?.message ||
    fallback
  );
}

const AUTHENTICATED_BACKEND_API_PREFIXES = [
  "/api/organizations",
  "/api/conversations",
  "/api/calls",
  "/api/billing",
  "/api/account/push-subscriptions",
  "/api/analyzer/batch",
];

function shouldAttachAccessToken(url) {
  const path = typeof url === "string" ? url : url?.pathname || "";

  return AUTHENTICATED_BACKEND_API_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}

function normalizeAccountMe(data) {
  if (data?.user && data?.entitlement) {
    return data;
  }

  // Defensive fallback for older Auth0 profile-shaped responses.
  if (
    data &&
    (data.sub || data.id || data.email || data.name || data.picture)
  ) {
    return {
      user: {
        id: data.id || data.sub || null,
        name: data.name || data.nickname || null,
        email: data.email || null,
        picture: data.picture || null,
      },
      settings: data.settings || null,
      entitlement: data.entitlement || null,
    };
  }

  return data;
}

export async function getAccountMe({ signal, forceRefresh = false } = {}) {
  const query = forceRefresh ? `?refresh=${Date.now()}` : "";
  const res = await fetch(`/api/account/me${query}`, {
    method: "GET",
    credentials: "include",
    cache: "no-store",
    signal,
    headers: {
      Accept: "application/json",
      "Cache-Control": "no-cache",
      ...(forceRefresh ? { "X-Redocx-Account-Refresh": "1" } : {}),
    },
  });

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      clearAccessTokenCache();
    }

    notifyAccountInvalidated({
      status: res.status,
      data,
      url: "/api/account/me",
    });

    const error = new Error(getErrorMessage(data, "Could not load account."));
    error.name = shouldInvalidateAccount(res.status, data)
      ? "AccountInvalidatedError"
      : error.name;
    error.status = res.status;
    error.rawCode = getAuthErrorCode(data);
    error.code = error.rawCode || error.code;
    error.payload = data;
    throw error;
  }

  return normalizeAccountMe(data);
}

export async function deleteAccount({ signal } = {}) {
  const res = await fetch("/api/account/me", {
    method: "DELETE",
    credentials: "include",
    cache: "no-store",
    signal,
    headers: {
      Accept: "application/json",
      "Cache-Control": "no-cache",
    },
  });

  const data = await readResponsePayload(res);

  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      clearAccessTokenCache();
    }

    notifyAccountInvalidated({
      status: res.status,
      data,
      url: "/api/account/me",
    });

    const error = new Error(getErrorMessage(data, "Could not delete account."));
    error.status = res.status;
    error.rawCode = getAuthErrorCode(data);
    error.code = error.rawCode || error.code;
    error.payload = data;
    throw error;
  }

  clearAccessTokenCache();
  return data;
}

export async function restoreAccount({ signal } = {}) {
  const res = await fetch("/api/account/restore", {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    signal,
    headers: {
      Accept: "application/json",
      "Cache-Control": "no-cache",
    },
  });

  const data = await readResponsePayload(res);

  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      clearAccessTokenCache();
    }

    const error = new Error(getErrorMessage(data, "Could not restore account."));
    error.status = res.status;
    error.rawCode = getAuthErrorCode(data);
    error.code = error.rawCode || error.code;
    error.payload = data;
    throw error;
  }

  return data;
}


export async function requestPasswordChange({ signal, locale = "en" } = {}) {
  const res = await fetch("/api/account/change-password", {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    signal,
    headers: {
      Accept: "application/json",
      "Cache-Control": "no-cache",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ locale }),
  });

  const data = await readResponsePayload(res);

  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      clearAccessTokenCache();
    }

    notifyAccountInvalidated({
      status: res.status,
      data,
      url: "/api/account/change-password",
    });

    const error = new Error(
      getErrorMessage(data, "Could not start password change."),
    );
    error.status = res.status;
    error.rawCode = getAuthErrorCode(data);
    error.code = error.rawCode || error.code;
    error.payload = data;
    throw error;
  }

  return data;
}

export async function requestForgotPassword({
  email,
  locale = "en",
  signal,
} = {}) {
  const res = await fetch("/api/account/forgot-password", {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    signal,
    headers: {
      Accept: "application/json",
      "Cache-Control": "no-cache",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email, locale }),
  });

  const data = await readResponsePayload(res);

  if (!res.ok) {
    const error = new Error(
      getErrorMessage(data, "Could not start password reset."),
    );
    error.status = res.status;
    error.rawCode = getAuthErrorCode(data);
    error.code = error.rawCode || error.code;
    error.payload = data;
    throw error;
  }

  return data;
}

export class ApiClientError extends Error {
  constructor(
    message,
    { status = null, payload = null, url = null, code = "", fallbackCode = "INTERNAL_ERROR" } = {},
  ) {
    super(message || fallbackCode);
    this.name = "ApiClientError";
    this.status = status;
    this.payload = payload;
    this.url = url;
    this.rawCode = String(code || getAuthErrorCode(payload) || "").trim().toLowerCase();
    this.code = this.rawCode || String(fallbackCode || "INTERNAL_ERROR").toLowerCase();
    this.translationKey = getErrorTranslationKey(
      { payload, code: code || this.rawCode },
      fallbackCode,
    );
  }
}

async function readResponsePayload(res) {
  const contentType = res.headers.get("content-type") || "";

  if (contentType.includes("application/json")) {
    return await res.json().catch(() => null);
  }

  const text = await res.text().catch(() => "");

  if (!text) {
    return null;
  }

  return {
    detail: {
      message: text,
    },
  };
}

async function requestJson(url, options = {}) {
  const {
    method = "GET",
    body,
    headers = {},
    signal,
    cache = "no-store",
  } = options;

  const fetchOptions = {
    method,
    credentials: "include",
    cache,
    signal,
    headers: {
      Accept: "application/json",
      ...headers,
    },
  };

  if (body !== undefined) {
    fetchOptions.headers["Content-Type"] = "application/json";
    fetchOptions.body = JSON.stringify(body);
  }

  const usesBillingSessionRoute = /^\/api\/billing\/(seat-changes|payment-method|collection-retry)(?:[/?]|$)/u.test(url);
  const needsAccessToken = !usesBillingSessionRoute && shouldAttachAccessToken(url);

  if (needsAccessToken && !fetchOptions.headers.Authorization) {
    const token = await getAccessToken();
    fetchOptions.headers.Authorization = `Bearer ${token}`;
  }

  let res = await fetch(url, fetchOptions);
  let data = await readResponsePayload(res);

  if (!res.ok && res.status === 401 && needsAccessToken) {
    clearAccessTokenCache();

    const refreshedToken = await getAccessToken({ forceRefresh: true });
    fetchOptions.headers.Authorization = `Bearer ${refreshedToken}`;

    res = await fetch(url, fetchOptions);
    data = await readResponsePayload(res);
  }

  if (!res.ok) {
    notifyAccountInvalidated({ status: res.status, data, url });

    const error = new ApiClientError(getErrorMessage(data), {
      status: res.status,
      payload: data,
      url,
    });
    error.rawCode = getAuthErrorCode(data);
    error.code = error.rawCode || error.code;
    throw error;
  }

  return data;
}

function encodeRequiredPathId(value, label) {
  const normalized = String(value ?? "").trim();

  if (!normalized) {
    throw new ApiClientError(`${label} is required.`);
  }

  return encodeURIComponent(normalized);
}

function normalizeLiveKitCallResponse(data, fallbackActionLabel) {
  const token = data?.livekit?.token;
  const serverUrl = data?.livekit?.server_url;
  const roomName = data?.livekit?.room_name;

  if (!data?.success) {
    throw new ApiClientError(`Could not ${fallbackActionLabel}.`, {
      payload: data,
    });
  }

  if (!token || !serverUrl || !roomName) {
    throw new ApiClientError(
      `The call was prepared, but LiveKit connection details were missing.`,
      {
        payload: data,
      },
    );
  }

  return data;
}

/**
 * Start a LiveKit-backed call for an existing conversation.
 *
 * Proxies to:
 * POST /api/conversations/{conversationId}/calls
 */
export async function startConversationCall(conversationId, options = {}) {
  const encodedConversationId = encodeRequiredPathId(
    conversationId,
    "conversationId",
  );

  const data = await requestJson(
    `/api/conversations/${encodedConversationId}/calls`,
    {
      method: "POST",
      body: {
        media_type: options.mediaType === "audio" ? "audio" : "video",
      },
      signal: options.signal,
    },
  );

  return normalizeLiveKitCallResponse(data, "start call");
}

/**
 * Join an existing LiveKit-backed call.
 *
 * Proxies to:
 * POST /api/calls/{callSessionId}/join
 */
export async function joinCall(callSessionId, options = {}) {
  const encodedCallSessionId = encodeRequiredPathId(
    callSessionId,
    "callSessionId",
  );

  const data = await requestJson(`/api/calls/${encodedCallSessionId}/join`, {
    method: "POST",
    body: {
      recording_consent: Boolean(options.recordingConsent),
    },
    signal: options.signal,
  });

  return normalizeLiveKitCallResponse(data, "join call");
}

/** Create an organization-only scheduled call link. */
export async function createOrganizationCallLink(
  organizationId,
  callLink,
  options = {},
) {
  const encodedOrganizationId = encodeRequiredPathId(
    organizationId,
    "organizationId",
  );
  return requestJson(
    `/api/organizations/${encodedOrganizationId}/call-links`,
    {
      method: "POST",
      body: {
        title: String(callLink?.title || "").trim(),
        scheduled_start_at: callLink?.scheduledStartAt,
        duration_minutes: Number(callLink?.durationMinutes),
        max_participants: Number(callLink?.maxParticipants),
        media_type: callLink?.mediaType === "audio" ? "audio" : "video",
      },
      signal: options.signal,
    },
  );
}

/** List scheduled and currently active call links visible to an organization member. */
export async function listOrganizationCallLinks(
  organizationId,
  options = {},
) {
  const encodedOrganizationId = encodeRequiredPathId(
    organizationId,
    "organizationId",
  );
  const queryString = buildQueryString({
    include_past: Boolean(options.includePast),
  });
  return requestJson(
    `/api/organizations/${encodedOrganizationId}/call-links${queryString}`,
    { method: "GET", signal: options.signal },
  );
}

/** Resolve a call-link locator after server-side membership authorization. */
export async function getOrganizationCallLink(
  organizationId,
  publicId,
  options = {},
) {
  const encodedOrganizationId = encodeRequiredPathId(
    organizationId,
    "organizationId",
  );
  const encodedPublicId = encodeRequiredPathId(publicId, "publicId");
  return requestJson(
    `/api/organizations/${encodedOrganizationId}/call-links/${encodedPublicId}`,
    { method: "GET", signal: options.signal },
  );
}

/** Join a scheduled link. The URL is never treated as authorization. */
export async function joinOrganizationCallLink(
  organizationId,
  publicId,
  options = {},
) {
  const encodedOrganizationId = encodeRequiredPathId(
    organizationId,
    "organizationId",
  );
  const encodedPublicId = encodeRequiredPathId(publicId, "publicId");
  const data = await requestJson(
    `/api/organizations/${encodedOrganizationId}/call-links/${encodedPublicId}/join`,
    {
      method: "POST",
      body: { recording_consent: Boolean(options.recordingConsent) },
      signal: options.signal,
    },
  );
  return normalizeLiveKitCallResponse(data, "join scheduled call");
}

export async function cancelOrganizationCallLink(
  organizationId,
  publicId,
  options = {},
) {
  const encodedOrganizationId = encodeRequiredPathId(
    organizationId,
    "organizationId",
  );
  const encodedPublicId = encodeRequiredPathId(publicId, "publicId");
  return requestJson(
    `/api/organizations/${encodedOrganizationId}/call-links/${encodedPublicId}`,
    { method: "DELETE", signal: options.signal },
  );
}

export function getTeamCallNotifications(organizationId, options = {}) {
  const id = encodeRequiredPathId(organizationId, "organizationId");
  return requestJson(`/api/organizations/${id}/calls/notifications`, { signal: options.signal });
}

export function getCallRecordingState(callSessionId, options = {}) {
  const id = encodeRequiredPathId(callSessionId, "callSessionId");
  return requestJson(`/api/calls/${id}/recording-state`, { signal: options.signal });
}

export async function requestCallRecording(callSessionId, options = {}) {
  const encodedCallSessionId = encodeRequiredPathId(
    callSessionId,
    "callSessionId",
  );
  return requestJson(`/api/calls/${encodedCallSessionId}/recordings`, {
    method: "POST",
    signal: options.signal,
  });
}

export async function setCallRecordingConsent(
  callSessionId,
  recordingId,
  consent,
  options = {},
) {
  const encodedCallSessionId = encodeRequiredPathId(
    callSessionId,
    "callSessionId",
  );
  const encodedRecordingId = encodeRequiredPathId(recordingId, "recordingId");
  return requestJson(
    `/api/calls/${encodedCallSessionId}/recordings/${encodedRecordingId}/consent`,
    {
      method: "POST",
      body: { consent: Boolean(consent) },
      signal: options.signal,
    },
  );
}

export async function stopCallRecording(
  callSessionId,
  recordingId,
  options = {},
) {
  const encodedCallSessionId = encodeRequiredPathId(
    callSessionId,
    "callSessionId",
  );
  const encodedRecordingId = encodeRequiredPathId(recordingId, "recordingId");
  return requestJson(
    `/api/calls/${encodedCallSessionId}/recordings/${encodedRecordingId}`,
    { method: "DELETE", signal: options.signal },
  );
}

export async function listCallRecordings(callSessionId, options = {}) {
  const encodedCallSessionId = encodeRequiredPathId(
    callSessionId,
    "callSessionId",
  );
  return requestJson(`/api/calls/${encodedCallSessionId}/recordings`, {
    method: "GET",
    signal: options.signal,
  });
}

/**
 * Record bounded call connection and WebRTC quality telemetry.
 */
export async function reportCallTelemetry(callSessionId, event, options = {}) {
  const encodedCallSessionId = encodeRequiredPathId(
    callSessionId,
    "callSessionId",
  );
  const eventType = String(event?.eventType || event?.event_type || "").trim();
  const clientEventId = String(
    event?.clientEventId || event?.client_event_id || "",
  ).trim();

  if (!eventType || !clientEventId) {
    throw new ApiClientError("Call telemetry requires an event type and ID.");
  }

  return requestJson(`/api/calls/${encodedCallSessionId}/telemetry`, {
    method: "POST",
    signal: options.signal,
    body: {
      event_type: eventType,
      client_event_id: clientEventId,
      occurred_at: event?.occurredAt || event?.occurred_at || null,
      metrics:
        event?.metrics && typeof event.metrics === "object"
          ? event.metrics
          : {},
    },
  });
}

/**
 * Leave an existing call.
 *
 * Proxies to:
 * POST /api/calls/{callSessionId}/leave
 */
export async function leaveCall(callSessionId, options = {}) {
  const encodedCallSessionId = encodeRequiredPathId(
    callSessionId,
    "callSessionId",
  );

  return requestJson(`/api/calls/${encodedCallSessionId}/leave`, {
    method: "POST",
    signal: options.signal,
  });
}

/**
 * End a call for every participant. The backend authorizes this operation to
 * the call host or an organization owner/admin and revokes all media tokens.
 */
export async function endCall(callSessionId, options = {}) {
  const encodedCallSessionId = encodeRequiredPathId(
    callSessionId,
    "callSessionId",
  );

  return requestJson(`/api/calls/${encodedCallSessionId}/end`, {
    method: "POST",
    signal: options.signal,
  });
}

/**
 * Decline an incoming or invited call.
 *
 * Proxies to:
 * POST /api/calls/{callSessionId}/decline
 */
export async function declineCall(callSessionId, options = {}) {
  const encodedCallSessionId = encodeRequiredPathId(
    callSessionId,
    "callSessionId",
  );

  return requestJson(`/api/calls/${encodedCallSessionId}/decline`, {
    method: "POST",
    signal: options.signal,
  });
}

function normalizeWebSocketBaseUrl(value) {
  const raw = String(value || "").trim();

  if (!raw) return "";

  const withoutTrailingSlash = raw.replace(/\/+$/, "");

  if (
    withoutTrailingSlash.startsWith("wss://") ||
    withoutTrailingSlash.startsWith("ws://")
  ) {
    return withoutTrailingSlash;
  }

  if (withoutTrailingSlash.startsWith("https://")) {
    return `wss://${withoutTrailingSlash.slice("https://".length)}`;
  }

  if (withoutTrailingSlash.startsWith("http://")) {
    return `ws://${withoutTrailingSlash.slice("http://".length)}`;
  }

  return withoutTrailingSlash;
}

function getRealtimeBackendBaseUrl() {
  const configured =
    process.env.NEXT_PUBLIC_BACKEND_WS_URL ||
    process.env.NEXT_PUBLIC_BACKEND_BASE_URL ||
    process.env.NEXT_PUBLIC_BACKEND_URL ||
    "";

  if (configured) {
    return normalizeWebSocketBaseUrl(configured);
  }

  if (typeof window === "undefined") {
    return "";
  }

  const { hostname } = window.location;

  if (hostname === "localhost" || hostname === "127.0.0.1") {
    return "ws://localhost:8000";
  }

  return "";
}
function buildQueryString(params = {}) {
  const searchParams = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") {
      continue;
    }

    searchParams.set(key, String(value));
  }

  const query = searchParams.toString();
  return query ? `?${query}` : "";
}

function assertObjectPayload(payload, label) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new ApiClientError(`${label} must be an object.`);
  }

  return payload;
}

function normalizeMessageBody(body) {
  const normalized = String(body ?? "").trim();

  if (!normalized) {
    throw new ApiClientError("Message body is required.");
  }

  return normalized;
}

function normalizeOptionalCaption(caption) {
  return String(caption ?? "")
    .trim()
    .slice(0, 5000);
}

function assertAttachmentFile(file) {
  if (!file || typeof file !== "object") {
    throw new ApiClientError("Attachment file is required.");
  }

  if (typeof File !== "undefined" && !(file instanceof File)) {
    throw new ApiClientError("Attachment must be a browser File object.");
  }

  return file;
}

function extractFilenameFromContentDisposition(value) {
  const header = String(value || "");
  if (!header) return "attachment";

  const encodedMatch = header.match(/filename\*=UTF-8''([^;]+)/i);
  if (encodedMatch?.[1]) {
    try {
      return decodeURIComponent(encodedMatch[1]);
    } catch {
      return encodedMatch[1];
    }
  }

  const plainMatch = header.match(/filename="?([^";]+)"?/i);
  return plainMatch?.[1] || "attachment";
}

function normalizePresenceStatus(status) {
  const normalized = String(status ?? "")
    .trim()
    .toLowerCase();

  if (!["online", "offline", "in_call"].includes(normalized)) {
    throw new ApiClientError(
      "Presence status must be one of: online, offline, in_call.",
    );
  }

  return normalized;
}

/**
 * Load every organization in which the current user has an active membership.
 *
 * Proxies to:
 * GET /api/organizations/me
 */
export async function getMyOrganizations(options = {}) {
  return requestJson("/api/organizations/me", {
    method: "GET",
    signal: options.signal,
  });
}

/**
 * Load one organization and its member roster.
 *
 * Proxies to:
 * GET /api/organizations/{organizationId}
 */
export async function getOrganization(organizationId, options = {}) {
  const encodedOrganizationId = encodeRequiredPathId(
    organizationId,
    "organizationId",
  );

  return requestJson(`/api/organizations/${encodedOrganizationId}`, {
    method: "GET",
    signal: options.signal,
  });
}

/**
 * Load conversations for a Business/Enterprise organization.
 *
 * Proxies to:
 * GET /api/organizations/{organizationId}/conversations
 */
export async function getOrganizationConversations(
  organizationId,
  options = {},
) {
  const encodedOrganizationId = encodeRequiredPathId(
    organizationId,
    "organizationId",
  );

  return requestJson(
    `/api/organizations/${encodedOrganizationId}/conversations`,
    {
      method: "GET",
      signal: options.signal,
    },
  );
}

/**
 * Load recent incoming team-message notifications for the current user.
 *
 * Optional options:
 * - afterMessageId: only return messages with id greater than this value
 * - limit: max number of notifications to return
 *
 * Proxies to:
 * GET /api/organizations/{organizationId}/message-notifications
 */
export async function getOrganizationMessageNotifications(
  organizationId,
  options = {},
) {
  const encodedOrganizationId = encodeRequiredPathId(
    organizationId,
    "organizationId",
  );

  const queryString = buildQueryString({
    after_message_id: options.afterMessageId,
    limit: options.limit,
  });

  return requestJson(
    `/api/organizations/${encodedOrganizationId}/message-notifications${queryString}`,
    {
      method: "GET",
      signal: options.signal,
    },
  );
}

/**
 * Build the WebSocket URL for organization realtime events.
 *
 * Do not place the Auth0 token in the URL. The realtime provider sends it as
 * the first WebSocket message so infrastructure access logs cannot capture it.
 */
export function getOrganizationRealtimeWebSocketUrl(organizationId) {
  const encodedOrganizationId = encodeRequiredPathId(
    organizationId,
    "organizationId",
  );
  const backendBase = getRealtimeBackendBaseUrl();

  if (!backendBase) {
    throw new ApiClientError(
      "Realtime backend URL is not configured. Set NEXT_PUBLIC_BACKEND_WS_URL.",
    );
  }

  return `${backendBase}/api/v1/organizations/${encodedOrganizationId}/realtime`;
}

export async function getOrganizationRealtimeWebSocketAuthToken(options = {}) {
  return getAccessToken(options);
}

/**
 * Build the user-scoped WebSocket URL for account/dashboard events.
 *
 * Do not place the Auth0 token in the URL. The realtime provider sends it as
 * the first WebSocket message so Railway/Uvicorn access logs do not capture it.
 */
export function getAccountRealtimeWebSocketUrl() {
  const backendBase = getRealtimeBackendBaseUrl();

  if (!backendBase) {
    throw new ApiClientError(
      "Realtime backend URL is not configured. Set NEXT_PUBLIC_BACKEND_WS_URL.",
    );
  }

  return `${backendBase}/api/v1/account/realtime`;
}

export async function getAccountRealtimeWebSocketAuthToken(options = {}) {
  return getAccessToken(options);
}

/**
 * Create a DM or the single organization-wide group conversation.
 *
 * Expected payload examples:
 *
 * DM:
 * { type: "dm", member_user_ids: ["auth0|member"] }
 *
 * Organization group:
 * { type: "group", name: "Organization Team Chat", member_user_ids: ["auth0|member"] }
 *
 * Proxies to:
 * POST /api/organizations/{organizationId}/conversations
 */
export async function createConversation(
  organizationId,
  payload,
  options = {},
) {
  const encodedOrganizationId = encodeRequiredPathId(
    organizationId,
    "organizationId",
  );

  const body = assertObjectPayload(payload, "conversation payload");

  return requestJson(
    `/api/organizations/${encodedOrganizationId}/conversations`,
    {
      method: "POST",
      body,
      signal: options.signal,
    },
  );
}

/**
 * Load messages for a conversation.
 *
 * Optional options:
 * - limit: number from 1 to 100
 * - beforeMessageId: message id for pagination
 *
 * Proxies to:
 * GET /api/conversations/{conversationId}/messages
 */
export async function getConversationMessages(conversationId, options = {}) {
  const encodedConversationId = encodeRequiredPathId(
    conversationId,
    "conversationId",
  );

  const queryString = buildQueryString({
    limit: options.limit,
    before_message_id: options.beforeMessageId,
    after_message_id: options.afterMessageId,
  });

  return requestJson(
    `/api/conversations/${encodedConversationId}/messages${queryString}`,
    {
      method: "GET",
      signal: options.signal,
    },
  );
}

/**
 * Send a text message to a conversation.
 *
 * Proxies to:
 * POST /api/conversations/{conversationId}/messages
 */
export async function sendConversationMessage(
  conversationId,
  body,
  options = {},
) {
  const encodedConversationId = encodeRequiredPathId(
    conversationId,
    "conversationId",
  );

  const clientMessageId = String(options.clientMessageId || "").trim();

  return requestJson(`/api/conversations/${encodedConversationId}/messages`, {
    method: "POST",
    body: {
      body: normalizeMessageBody(body),
      ...(clientMessageId ? { client_message_id: clientMessageId } : {}),
    },
    signal: options.signal,
  });
}

/**
 * Forward an existing text or attachment message to multiple organization
 * members. Each recipient receives the forwarded content in their canonical DM.
 * No subset group conversation is created.
 */
export async function forwardConversationMessage(
  organizationId,
  messageId,
  recipientUserIds,
  options = {},
) {
  const encodedOrganizationId = encodeRequiredPathId(
    organizationId,
    "organizationId",
  );
  const encodedMessageId = encodeRequiredPathId(messageId, "messageId");
  const recipients = Array.from(new Set(recipientUserIds || []))
    .map((value) => String(value || "").trim())
    .filter(Boolean);

  if (!recipients.length) {
    throw new ApiClientError("Choose at least one recipient.");
  }

  const clientMessageId = String(options.clientMessageId || "").trim();
  return requestJson(
    `/api/organizations/${encodedOrganizationId}/messages/${encodedMessageId}/forward`,
    {
      method: "POST",
      body: {
        recipient_user_ids: recipients,
        ...(clientMessageId ? { client_message_id: clientMessageId } : {}),
      },
      signal: options.signal,
    },
  );
}

/**
 * Send a file/image/audio/video attachment to a conversation.
 *
 * Proxies to:
 * POST /api/conversations/{conversationId}/attachments
 */
export async function sendConversationAttachment(
  conversationId,
  file,
  options = {},
) {
  return sendTeamConversationAttachment(conversationId, file, options);
}

/**
 * Download a conversation attachment through the cookie-authenticated Next.js
 * route. Browser JavaScript never receives or forwards the Auth0 bearer token.
 */
export async function downloadConversationAttachment(
  downloadUrl,
  options = {},
) {
  return downloadTeamConversationAttachment(downloadUrl, options);
}

/**
 * Load organization member presence.
 *
 * Proxies to:
 * GET /api/organizations/{organizationId}/presence
 */
export async function getOrganizationPresence(organizationId, options = {}) {
  const encodedOrganizationId = encodeRequiredPathId(
    organizationId,
    "organizationId",
  );

  return requestJson(`/api/organizations/${encodedOrganizationId}/presence`, {
    method: "GET",
    signal: options.signal,
  });
}

/**
 * Update the current user's presence inside an organization.
 *
 * Valid statuses:
 * - online
 * - offline
 * - in_call
 *
 * Proxies to:
 * POST /api/organizations/{organizationId}/presence
 */
export async function updateOrganizationPresence(
  organizationId,
  status,
  options = {},
) {
  const encodedOrganizationId = encodeRequiredPathId(
    organizationId,
    "organizationId",
  );

  return requestJson(`/api/organizations/${encodedOrganizationId}/presence`, {
    method: "POST",
    body: {
      status: normalizePresenceStatus(status),
    },
    signal: options.signal,
  });
}

export async function getBillingPlans(options = {}) {
  return requestJson("/api/billing/plans", {
    method: "GET",
    signal: options.signal,
  });
}

export function getSeatChange(options = {}) {
  const params = new URLSearchParams();
  if (options.jobId) params.set("job_id", String(options.jobId));
  else {
    params.set("organization_id", String(options.organizationId));
    params.set("seat_count", String(options.seatCount));
  }
  return requestJson(`/api/billing/seat-changes?${params}`, { method: "GET", signal: options.signal });
}

export function purchaseBillingSeats(quote, idempotencyKey) {
  return requestJson("/api/billing/seat-changes", {
    method: "POST", headers: { "Idempotency-Key": idempotencyKey },
    body: { organization_id: quote.organization_id, seat_count: quote.quantity, expected_amount: quote.amount },
  });
}

export function getPaymentMethodUpdateUrl(scope = "current") {
  return requestJson("/api/billing/payment-method", { method: "POST", body: { scope } });
}

export function retryBillingCollection(jobId, mode = "updated_method", { signal } = {}) {
  return requestJson("/api/billing/collection-retry", { method: "POST", signal, body: { job_id: jobId, mode } });
}

export function startBillingRenewal(scope = "current") {
  return requestJson("/api/billing/collection-retry", { method: "POST", body: { mode: "renew", scope } });
}

function createBillingIdempotencyKey(prefix = "billing") {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return `${prefix}:${crypto.randomUUID()}`;
  }

  return `${prefix}:${Date.now()}:${Math.random().toString(16).slice(2)}`;
}

export async function createBillingUpgradeIntent(targetPlan, options = {}) {
  const body = {
    target_plan: targetPlan,
  };

  const provider = options.provider || options.providerName;
  const regionHint = options.regionHint || options.region_hint;
  const organizationName =
    options.organizationName || options.organization_name;
  const seatCount = options.seatCount ?? options.seat_count;

  if (provider) {
    body.provider = provider;
  }

  if (regionHint) {
    body.region_hint = regionHint;
  }

  if (organizationName) {
    body.organization_name = organizationName;
  }

  if (seatCount !== undefined && seatCount !== null) {
    body.seat_count = seatCount;
  }

  const idempotencyKey =
    options.idempotencyKey ||
    options.idempotency_key ||
    createBillingIdempotencyKey("billing-upgrade");

  return requestJson("/api/billing/upgrade-intents", {
    method: "POST",
    headers: {
      "Idempotency-Key": idempotencyKey,
    },
    body,
  });
}

export async function confirmPaystackCheckout(reference, options = {}) {
  const normalizedReference = String(reference || "").trim();
  if (!normalizedReference) {
    throw new ApiClientError("Paystack transaction reference is required.", {
      status: 400,
      url: "/api/billing/checkout-confirmations/paystack",
    });
  }

  return requestJson("/api/billing/checkout-confirmations/paystack", {
    method: "POST",
    body: { reference: normalizedReference },
    signal: options.signal,
  });
}

export async function manageBillingSubscription(action, options = {}) {
  const body = { action, scope: options.scope || "current" };
  const targetPlan = options.targetPlan || options.target_plan;
  if (targetPlan) {
    body.target_plan = targetPlan;
  }

  const idempotencyKey =
    options.idempotencyKey ||
    options.idempotency_key ||
    createBillingIdempotencyKey(`billing-${action}`);

  return requestJson("/api/billing/subscription-actions", {
    method: "POST",
    headers: {
      "Idempotency-Key": idempotencyKey,
    },
    body,
  });
}

/** Replay committed messages missed while organization realtime was unavailable. */
export async function replayOrganizationMessages(
  organizationId,
  options = {},
) {
  const encodedOrganizationId = encodeRequiredPathId(
    organizationId,
    "organizationId",
  );
  const queryString = buildQueryString({
    after_message_id: options.afterMessageId || 0,
    after_sequence: options.afterSequence,
    limit: options.limit || 200,
  });
  return requestJson(
    `/api/organizations/${encodedOrganizationId}/messages/replay${queryString}`,
    { method: "GET", signal: options.signal },
  );
}

/** Replay missed calls for the signed-in member after reconnect or sign-in. */
export async function replayOrganizationMissedCalls(
  organizationId,
  options = {},
) {
  const encodedOrganizationId = encodeRequiredPathId(
    organizationId,
    "organizationId",
  );
  const queryString = buildQueryString({
    after_call_id: options.afterCallId || 0,
    limit: options.limit || 100,
  });
  return requestJson(
    `/api/organizations/${encodedOrganizationId}/calls/replay${queryString}`,
    { method: "GET", signal: options.signal },
  );
}

export async function getOrganizationCommunicationPolicy(
  organizationId,
  options = {},
) {
  const encodedOrganizationId = encodeRequiredPathId(
    organizationId,
    "organizationId",
  );
  return requestJson(
    `/api/organizations/${encodedOrganizationId}/communication-policy`,
    { method: "GET", signal: options.signal },
  );
}

export async function updateOrganizationCommunicationPolicy(
  organizationId,
  policy,
  options = {},
) {
  const encodedOrganizationId = encodeRequiredPathId(
    organizationId,
    "organizationId",
  );
  return requestJson(
    `/api/organizations/${encodedOrganizationId}/communication-policy`,
    { method: "PATCH", body: assertObjectPayload(policy, "communication policy"), signal: options.signal },
  );
}

export async function listOrganizationAuditEvents(
  organizationId,
  options = {},
) {
  const encodedOrganizationId = encodeRequiredPathId(
    organizationId,
    "organizationId",
  );
  const queryString = buildQueryString({
    before_id: options.beforeId,
    limit: options.limit,
  });
  return requestJson(
    `/api/organizations/${encodedOrganizationId}/audit-events${queryString}`,
    { method: "GET", signal: options.signal },
  );
}

export async function getOrganizationEncryptionKeyVersions(
  organizationId,
  options = {},
) {
  const encodedOrganizationId = encodeRequiredPathId(
    organizationId,
    "organizationId",
  );
  return requestJson(
    `/api/organizations/${encodedOrganizationId}/encryption-key-versions`,
    { method: "GET", signal: options.signal },
  );
}

export async function verifyOrganizationAuditChain(
  organizationId,
  options = {},
) {
  const encodedOrganizationId = encodeRequiredPathId(
    organizationId,
    "organizationId",
  );
  return requestJson(
    `/api/organizations/${encodedOrganizationId}/audit-events/verify`,
    { method: "GET", signal: options.signal },
  );
}

export async function updateConversationReadState(
  conversationId,
  lastReadMessageId,
  options = {},
) {
  const encodedConversationId = encodeRequiredPathId(
    conversationId,
    "conversationId",
  );
  return requestJson(`/api/conversations/${encodedConversationId}/read-state`, {
    method: "PUT",
    body: { last_read_message_id: Number(lastReadMessageId) },
    signal: options.signal,
  });
}

export async function getOrganizationUnreadCounts(
  organizationId,
  options = {},
) {
  const encodedOrganizationId = encodeRequiredPathId(
    organizationId,
    "organizationId",
  );
  return requestJson(
    `/api/organizations/${encodedOrganizationId}/unread-counts`,
    { method: "GET", signal: options.signal },
  );
}

export async function searchOrganizationMessages(
  organizationId,
  query,
  options = {},
) {
  const encodedOrganizationId = encodeRequiredPathId(
    organizationId,
    "organizationId",
  );
  const queryString = buildQueryString({
    q: String(query || "").trim(),
    conversation_id: options.conversationId,
    before_id: options.beforeId,
    limit: options.limit,
  });
  return requestJson(
    `/api/organizations/${encodedOrganizationId}/messages/search${queryString}`,
    { method: "GET", signal: options.signal },
  );
}

export async function registerTeamPushSubscription(subscription, options = {}) {
  return requestJson("/api/account/push-subscriptions", {
    method: "POST",
    body: subscription,
    signal: options.signal,
  });
}

export async function getTeamPushPublicKey(options = {}) {
  return requestJson("/api/account/push-subscriptions/public-key", {
    method: "GET",
    signal: options.signal,
  });
}

export async function revokeTeamPushSubscription(endpoint, options = {}) {
  const queryString = buildQueryString({ endpoint });
  return requestJson(`/api/account/push-subscriptions${queryString}`, {
    method: "DELETE",
    signal: options.signal,
  });
}

export async function editJob(key, method, authenticated, signal) {
  const headers = { "X-ReDOCX-Edit-Key": key };
  if (authenticated) headers.Authorization = "Bearer " + await getAccessToken();
  const res = await fetch("/api/analyzer/pdf/edit/jobs", {
    headers, method, signal, credentials:"include", cache:"no-store", keepalive:method === "DELETE",
  });
  const data = await readResponsePayload(res);
  if (!res.ok) throw new ApiClientError(getErrorMessage(data), {status:res.status, payload:data});
  return data;
}

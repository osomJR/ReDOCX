import { NextResponse } from "next/server";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { auth0 } from "@/lib/auth0";
function getBackendBaseUrl() {
  return String(
    process.env.BACKEND_URL ||
      process.env.BACKEND_BASE_URL ||
      process.env.BACKEND_API_URL ||
      process.env.API_BASE_URL ||
      "",
  ).replace(/\/+$/, "");
}

function backendUrlNotConfiguredResponse() {
  return NextResponse.json(
    {
      detail: {
        error: "backend_url_not_configured",
        message:
          "Backend URL is not configured. Set BACKEND_URL, BACKEND_BASE_URL, BACKEND_API_URL, or API_BASE_URL.",
      },
    },
    { status: 500 },
  );
}

function getClientIp(req) {
  const forwardedFor = req.headers.get("x-forwarded-for");
  const vercelForwardedFor = req.headers.get("x-vercel-forwarded-for");
  const realIp = req.headers.get("x-real-ip");
  const cloudflareIp = req.headers.get("cf-connecting-ip");

  return (
    cloudflareIp ||
    realIp ||
    vercelForwardedFor?.split(",")[0]?.trim() ||
    forwardedFor?.split(",")[0]?.trim() ||
    ""
  );
}

function buildBackendHeaders(req, accessToken = "") {
  const headers = {};

  const incomingCookie = req.headers.get("cookie");
  if (incomingCookie) {
    headers.Cookie = incomingCookie;
  }

  const forwardedFor = req.headers.get("x-forwarded-for");
  const clientIp = getClientIp(req);

  if (forwardedFor) {
    headers["X-Forwarded-For"] = forwardedFor;
  } else if (clientIp) {
    headers["X-Forwarded-For"] = clientIp;
  }

  if (clientIp) {
    headers["X-Real-IP"] = clientIp;
  }

  const userAgent = req.headers.get("user-agent");
  if (userAgent) {
    headers["User-Agent"] = userAgent;
  }

  const range = req.headers.get("range");
  if (range) {
    headers.Range = range;
  }

  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  return headers;
}

async function getBackendAccessToken(req) {
  try {
    // Route handlers can retrieve the access token directly from the encrypted
    // Auth0 web session. Do not gate this behind a separate getSession() call.
    const tokenSet = await auth0.getAccessToken();
    const token =
      typeof tokenSet === "string" ? tokenSet : tokenSet?.token || "";

    if (token) {
      return token;
    }
  } catch {
    // Fall through to a caller-supplied token. The backend validates it.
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


function cleanArtifactStorageKey(value) {
  let key = String(value || "")
    .trim()
    .replaceAll("\\", "/");

  const prefixes = [
    "/api/analyzer/artifacts/",
    "api/analyzer/artifacts/",
    "/api/v1/analyzer/artifacts/",
    "api/v1/analyzer/artifacts/",
    "/artifacts/",
    "artifacts/",
  ];

  let changed = true;

  while (changed) {
    changed = false;

    for (const prefix of prefixes) {
      if (key.startsWith(prefix)) {
        key = key.slice(prefix.length);
        changed = true;
      }
    }
  }

  return key.replace(/^\/+/, "");
}

function encodeStorageKeyPath(storageKey) {
  return cleanArtifactStorageKey(storageKey)
    .split("/")
    .filter(Boolean)
    .map((part) => encodeURIComponent(part))
    .join("/");
}

const INLINE_PREVIEW_CONTENT_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "audio/mpeg",
  "audio/mp4",
  "audio/ogg",
  "audio/webm",
  "audio/wav",
  "audio/aac",
  "audio/flac",
  "audio/opus",
  "audio/x-wav",
  "audio/x-flac",
  "audio/x-m4a",
  "video/mp4",
  "video/webm",
]);

function normalizeContentType(value) {
  return String(value || "")
    .split(";", 1)[0]
    .trim()
    .toLowerCase();
}

function inlineContentDisposition(value) {
  const current = String(value || "").trim();
  if (!current) return 'inline; filename="preview"';
  return current.replace(/^attachment\b/i, "inline");
}

function encodeRfc5987Value(value) {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function fallbackContentDisposition(filename, disposition = "attachment") {
  const raw = String(filename || "artifact")
    .replaceAll("\\", "/")
    .split("/")
    .pop();
  const clean = String(raw || "artifact")
    .replace(/[\x00-\x1F\x7F"]/g, "")
    .trim() || "artifact";
  const ascii = clean.replace(/[^\x20-\x7E]/g, "").trim() || "artifact";
  return `${disposition}; filename="${ascii}"; filename*=UTF-8''${encodeRfc5987Value(clean)}`;
}

// Explicitly validate the provider origin before releasing any signed capability.
// Set the exact origin from the presigned URL, not the application origin.
function checkedBucketUrl(value) {
  try {
    const url = new URL(value);
    const expected = new URL(process.env.RAILWAY_BUCKET_PUBLIC_ORIGIN || "");
    if (expected.protocol !== "https:" || url.protocol !== "https:" || url.origin !== expected.origin
        || url.username || url.password || url.hash
        || !/\/redocx-delivery\/v1\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u.test(url.pathname)
        || !url.searchParams.get("X-Amz-Signature") || !url.searchParams.get("X-Amz-Expires")) return null;
    return value;
  } catch { return null; }
}

// The original Next fetch + manual redirect path timed out even after Railway
// returned a 302. Use Node's non-redirecting HTTP client and complete a bounded
// response before returning it to Vercel. No upstream stream or cancellation
// promise is handed to the platform. Large bytes must NEVER traverse this bridge.
const DIRECT_DOWNLOAD_THRESHOLD = 4 * 1024 * 1024;
const DOWNLOAD_DEADLINE_MS = 240_000; // Below the observed 300 s function limit.
const NO_STORE = { "Cache-Control": "private, no-store, max-age=0", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };

function deliveryError(status, error, message) {
  return NextResponse.json({ detail: { error, message } }, { status, headers: NO_STORE });
}

function upstreamError(code) {
  return Object.assign(new Error(code), { code });
}

function upstreamDownload(url, method, headers, signal) {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const send = target.protocol === "https:" ? httpsRequest : target.protocol === "http:" ? httpRequest : null;
    if (!send) { reject(upstreamError("INVALID_BACKEND_URL")); return; }
    let request;
    let timer;
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      if (error) reject(error); else resolve(value);
    };
    const abort = () => {
      const error = upstreamError("DOWNLOAD_ABORTED");
      finish(error);
      request?.destroy();
    };
    if (signal?.aborted) { abort(); return; }
    signal?.addEventListener("abort", abort, { once: true });
    timer = setTimeout(() => {
      finish(upstreamError("DOWNLOAD_TIMEOUT"));
      request?.destroy();
    }, DOWNLOAD_DEADLINE_MS);
    try {
      request = send(target, { method, headers: { ...headers, "Accept-Encoding": "identity" } }, (response) => {
        response.once("error", (error) => finish(error));
        const responseHeaders = new Headers();
        for (let i = 0; i < response.rawHeaders.length; i += 2) {
          responseHeaders.append(response.rawHeaders[i], response.rawHeaders[i + 1]);
        }
        const status = response.statusCode || 502;
        const base = { status, headers: responseHeaders };
        // Old Railway deployments may still return a 302. Headers suffice:
        // don't wait for, cancel asynchronously, or follow a redirect body.
        if (method === "HEAD" || (status >= 300 && status < 400)) {
          finish(null, { ...base, body: null });
          response.destroy();
          return;
        }
        const contentLength = responseHeaders.get("content-length");
        const rangeTotal = /\/(\d+)$/u.exec(responseHeaders.get("content-range") || "")?.[1];
        const isSuccess = status >= 200 && status < 300;
        const descriptor = responseHeaders.get("x-redocx-bucket-delivery") === "1";
        const cap = descriptor ? 64 * 1024 : DIRECT_DOWNLOAD_THRESHOLD - 1;
        if ((contentLength !== null && Number(contentLength) > cap) ||
            (isSuccess && !descriptor && rangeTotal && Number(rangeTotal) >= DIRECT_DOWNLOAD_THRESHOLD)) {
          finish(upstreamError("DOWNLOAD_REQUIRES_BUCKET"));
          response.destroy();
          return;
        }
        let bytes = 0;
        const chunks = [];
        response.on("data", (chunk) => {
          bytes += chunk.length;
          if (bytes > cap) {
            finish(upstreamError("DOWNLOAD_REQUIRES_BUCKET"));
            response.destroy();
            return;
          }
          chunks.push(chunk);
        });
        response.once("aborted", () => finish(upstreamError("DOWNLOAD_TRUNCATED")));
        response.once("close", () => {
          if (!response.complete) finish(upstreamError("DOWNLOAD_TRUNCATED"));
        });
        response.once("end", () => {
          if (contentLength !== null && Number(contentLength) !== bytes) {
            finish(upstreamError("DOWNLOAD_TRUNCATED"));
            return;
          }
          finish(null, { ...base, body: Buffer.concat(chunks, bytes) });
        });
      });
      request.once("error", (error) => finish(error));
      request.end();
    } catch (error) { finish(error); request?.destroy(); }
  });
}

export async function bridgeDownload(req, path, { signing = false, query = new URLSearchParams(), wantsInlinePreview = false, fallbackName = "artifact", requireAuth = false, backendError = "artifact_backend_unreachable" } = {}) {
  const backendBaseUrl = getBackendBaseUrl();
  if (!backendBaseUrl) return backendUrlNotConfiguredResponse();
  let accessToken = "";
  if (!signing) {
    let authTimer;
    try {
      accessToken = await Promise.race([
        getBackendAccessToken(req),
        new Promise((_, reject) => {
          authTimer = setTimeout(() => reject(upstreamError("DOWNLOAD_AUTH_TIMEOUT")), 15_000);
        }),
      ]);
    } catch {
      return deliveryError(503, "download_authorization_unavailable", "Could not verify the download session. Please try again.");
    } finally {
      clearTimeout(authTimer);
    }
  }
  if (requireAuth && !accessToken) return deliveryError(401, "authorization_required", "You must be signed in.");
  const headers = signing ? {} : buildBackendHeaders(req, accessToken);
  if (signing) {
    const token = req.headers.get("x-redocx-signing-token");
    const ip = getClientIp(req);
    if (/^[0-9a-f:.]+$/i.test(ip)) headers["X-Real-IP"] = ip;
    const userAgent = req.headers.get("user-agent");
    if (userAgent) headers["User-Agent"] = userAgent;
    if (token) headers["X-ReDOCX-Signing-Token"] = token;
    const range = req.headers.get("range");
    if (range) headers.Range = range;
  }
  const descriptor = req.headers.get("x-redocx-download-link") === "1";
  const bucketRequested = req.method === "GET" && process.env.RAILWAY_BUCKET_DOWNLOADS === "true" && (!signing || descriptor);
  if (bucketRequested) {
    headers["X-ReDOCX-Bucket-Download"] = "1";
    headers["X-ReDOCX-Bucket-Descriptor"] = "1";
  }
  let backendRes;
  try {
    backendRes = await upstreamDownload(`${backendBaseUrl}${path}${query.size ? `?${query}` : ""}`,
      req.method === "HEAD" ? "HEAD" : "GET", headers, req.signal);
  } catch (error) {
    if (error?.code === "DOWNLOAD_REQUIRES_BUCKET") return deliveryError(503, "staged_download_unavailable", "Large downloads require temporary bucket delivery. Please try again.");
    if (error?.code === "DOWNLOAD_TIMEOUT") return deliveryError(504, "staged_download_timeout", "The download service took too long. Please try again.");
    return deliveryError(502, backendError, "Could not reach backend download service.");
  }
  const { status, body } = backendRes;
  const marked = backendRes.headers.get("x-redocx-bucket-delivery") === "1";
  if (marked || (status >= 300 && status < 400)) {
    let value = null;
    if (bucketRequested && marked) {
      if (status === 302) value = backendRes.headers.get("location");
      else if (status === 200 && (backendRes.headers.get("content-type") || "").includes("application/json")) {
        try { value = JSON.parse(body.toString("utf8")).download_url; } catch { /* reject below */ }
      }
    }
    const url = typeof value === "string" ? checkedBucketUrl(value) : null;
    if (!url) return deliveryError(502, "staged_download_unavailable", "Invalid temporary download location.");
    // Never redirect a signing-token fetch across origins. Only the browser
    // descriptor client may make the second request, without any credentials.
    const response = descriptor
      ? NextResponse.json({ download_url: url }, { status: 200, headers: { ...NO_STORE, "X-ReDOCX-Bucket-Delivery": "1" } })
      : new NextResponse(null, { status: 302, headers: { ...NO_STORE, Location: url, "Content-Length": "0" } });
    return forwardBackendSetCookies(backendRes, response);
  }
  if (status < 200 || status >= 300) {
    if (req.method === "HEAD") return forwardBackendSetCookies(backendRes, new NextResponse(null, { status, headers: NO_STORE }));
    const type = backendRes.headers.get("content-type") || "";
    let data;
    try { data = type.includes("application/json") ? JSON.parse(body.toString("utf8")) : { detail: { message: body.toString("utf8") } }; }
    catch { data = { detail: { message: "Download failed." } }; }
    const response = NextResponse.json(data, { status, headers: NO_STORE });
    for (const key of ["retry-after", "content-range"]) {
      const value = backendRes.headers.get(key); if (value) response.headers.set(key, value);
    }
    return forwardBackendSetCookies(backendRes, response);
  }
  const contentType = backendRes.headers.get("content-type") || "application/octet-stream";
  const backendContentDisposition = backendRes.headers.get("content-disposition") || fallbackContentDisposition(fallbackName);
  const contentDisposition = wantsInlinePreview && INLINE_PREVIEW_CONTENT_TYPES.has(normalizeContentType(contentType))
    ? inlineContentDisposition(backendContentDisposition) : backendContentDisposition;
  const responseHeaders = {
    ...NO_STORE, "content-type": contentType, "content-disposition": contentDisposition,
    "content-security-policy": "sandbox", "cross-origin-resource-policy": "same-origin",
  };
  for (const key of ["accept-ranges", "content-range", "content-length", "content-encoding"]) {
    const value = backendRes.headers.get(key); if (value) responseHeaders[key] = value;
  }
  if (req.method !== "HEAD" && body !== null) responseHeaders["content-length"] = String(body.length);
  return forwardBackendSetCookies(backendRes, new NextResponse(req.method === "HEAD" || status === 204 || status === 205 ? null : body, { status, headers: responseHeaders }));
}

export async function bridgeArtifact(req, context) {
  const params = await context.params;
  const rawKey = params?.storageKey ?? params?.storagekey;
  const storageKey = Array.isArray(rawKey) ? rawKey.join("/") : String(rawKey || "");
  const cleanStorageKey = cleanArtifactStorageKey(storageKey);
  if (!cleanStorageKey || cleanStorageKey.split("/").some(x => x === "." || x === "..")) {
    return NextResponse.json({detail:{error:"missing_storage_key",message:"Invalid artifact storage key."}},{status:400});
  }
  const requestUrl = new URL(req.url);
  const query = new URLSearchParams();
  for(const key of ["disposition","download_name","print_preview"]) {
    const value=requestUrl.searchParams.get(key); if(value!==null) query.set(key,value);
  }
  return bridgeDownload(req,`/api/v1/analyzer/artifacts/${encodeStorageKeyPath(cleanStorageKey)}`,{
    query,wantsInlinePreview:query.get("disposition")==="inline",fallbackName:query.get("download_name") || cleanStorageKey.split("/").pop(),
  });
}

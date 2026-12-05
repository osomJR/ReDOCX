// Context/submission only. Existing document upload/download bridges are unchanged.
import { NextResponse } from "next/server";
import { auth0 } from "@/lib/auth0";
const privateHeaders = {"Cache-Control":"private, no-store, max-age=0", "Pragma":"no-cache", "Referrer-Policy":"no-referrer", "X-Content-Type-Options":"nosniff"};
function failure(status, error, message) { return NextResponse.json({detail:{error,message}}, {status, headers:privateHeaders}); }
export async function bridgeESignature(req, path, { owner = false } = {}) {
  const base = String(process.env.BACKEND_URL || process.env.BACKEND_BASE_URL || process.env.BACKEND_API_URL || process.env.API_BASE_URL || "").replace(/\/+$/, "");
  if (!base) return failure(503,"signing_service_unavailable","The signing service is temporarily unavailable.");
  const headers = {Accept:"application/json"};
  if (owner) {
    try {
      const value = await auth0.getAccessToken();
      const token = typeof value === "string" ? value : value?.token;
      if (!token) return failure(401,"authentication_required","Sign in to continue.");
      headers.Authorization = `Bearer ${token}`;
    } catch { return failure(401,"authentication_required","Sign in to continue."); }
  } else {
    const token = req.headers.get("x-redocx-signing-token") || "";
    if (!/^[A-Za-z0-9_-]{43,256}$/.test(token)) return failure(404,"signing_link_invalid","This signing link is invalid or no longer available.");
    headers["X-ReDOCX-Signing-Token"] = token;
  }
  const ua = req.headers.get("user-agent"); if (ua) headers["User-Agent"] = ua.slice(0,512);
  let body;
  if (req.method === "POST") {
    if (!(req.headers.get("content-type") || "").includes("application/json")) return failure(415,"invalid_request","JSON is required.");
    const limit = 3_000_000;
    if (Number(req.headers.get("content-length") || 0)>limit) return failure(413,"invalid_request","Signing request is too large.");
    try {
      const reader = req.body?.getReader(); if (!reader) return failure(400,"invalid_request","A request body is required.");
      const chunks=[]; let count=0;
      for (;;) { const {done,value}=await reader.read(); if(done) break; count+=value.byteLength; if(count>limit){await reader.cancel();return failure(413,"invalid_request","Signing request is too large.");} chunks.push(value); }
      body=Buffer.concat(chunks).toString("utf8"); JSON.parse(body); headers["Content-Type"]="application/json";
    } catch { return failure(400,"invalid_request","Invalid JSON request."); }
  }
  try {
    const target = new URL(`${base}/api/v1/analyzer/e-signature/${path}`);
    if(owner && req.method==="GET") {const after=new URL(req.url).searchParams.get("offset");if(after)target.searchParams.set("offset",after);}
    const upstream=await fetch(target,{method:req.method,headers,body,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(120000)});
    const data=await upstream.json().catch(()=>null);
    if(data===null) return failure(502,"signing_service_unavailable","Invalid response from signing service.");
    return NextResponse.json(data,{status:upstream.status,headers:privateHeaders});
  } catch { return failure(503,"signing_service_unavailable","The signing service is temporarily unavailable. Check the request status before retrying."); }
}

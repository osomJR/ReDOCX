// Browser bridge for existing forms. It never resubmits an accepted document for processing.
const allowed = new Set((process.env.NEXT_PUBLIC_REDOCX_QUEUE_FEATURES || "").split(",").filter(Boolean));
export function queueEnabled(feature) {
  return allowed.has(feature) && typeof crypto !== "undefined" && !!crypto.subtle && !!crypto.randomUUID;
}
function path(id) {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u.test(id)) throw new Error("Invalid job reference");
  return "/api/analyzer/jobs/" + id;
}
function retryAfterMs(response) {
  const value = response?.headers.get("retry-after")?.trim();
  if (!value) return 0;
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  const when = Date.parse(value);
  return Number.isFinite(when) ? Math.max(0, when - Date.now()) : 0;
}
function delayFor(ms, response) {
  // Only add jitter. Never shorten a server-requested wait.
  const minimum = Math.max(ms, retryAfterMs(response));
  return Math.min(2_147_483_647, Math.ceil(minimum * (1 + Math.random() * 0.12)));
}
function pause(ms, signal) {
  return new Promise((resolve,reject) => {
    const cleanup = () => signal?.removeEventListener("abort",stop);
    const timer = setTimeout(() => { cleanup(); resolve(); },ms);
    function stop() { clearTimeout(timer); cleanup(); reject(signal.reason); }
    if (signal?.aborted) stop();
    else signal?.addEventListener("abort",stop,{once:true});
  });
}
function notify(id,state) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("redocx:job",{detail:{id,state}}));
  }
}
function auth(headers) {
  const bearer = new Headers(headers).get("authorization");
  return bearer ? {Authorization:bearer} : {};
}
export function cancelAnalyzerJob(id,headers={}) {
  return fetch(path(id),{method:"DELETE",cache:"no-store",credentials:"include",
    headers:{...auth(headers),"X-ReDOCX-Cancel":"1"}});
}
export async function resumeAnalyzerJob(id,{signal,headers}={}, accepted = null) {
  const url = path(id);
  const options = {credentials:"include",cache:"no-store",signal,headers:auth(headers)};
  let delay = delayFor(1200, accepted);
  let missed = 0;
  let previous = "";
  let unchanged = 0;
  while (true) {
    await pause(delay, signal);
    let status;
    try { status = await fetch(url,options); }
    catch (e) {
      if (signal?.aborted || ++missed > 6) throw e;
      delay = delayFor(Math.min(20000, 2500 * 2 ** missed));
      continue;
    }
    if ([429,502,503,504].includes(status.status) && ++missed <= 6) {
      delay = delayFor(Math.min(30000, 2500 * 2 ** missed), status);
      continue;
    }
    if (!status.ok) return status;
    missed = 0;
    const data = await status.json();
    notify(id,data.state);
    if (["queued","running"].includes(data.state)) {
      // Poll quickly after a transition. Slow down only for unchanged work.
      const stage = data.state + "/" + (data.phase || "");
      unchanged = stage === previous ? unchanged + 1 : 0;
      previous = stage;
      const ceiling = data.state === "queued" ? 15000 : 10000;
      const normal = Math.min(ceiling, 5000 + 2500 * Math.floor(unchanged / 2));
      const hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
      delay = delayFor(hidden ? 15000 : normal, status);
      continue;
    }
    if (data.state === "reconcile_required") {
      return Response.json({detail:{error:"reconcile_required",job_id:id,
        message:"This job needs review. Do not submit it again."}},{status:409});
    }
    return fetch(url+"/result",options);
  }
}
export async function jobFetch(url,options) {
  const key = new Headers(options.headers).get("x-redocx-job-key");
  if (!key) return fetch(url,options);
  // A transport error may follow a committed submission. Only replay the SAME key and ticket.
  let response;
  for (let i=0;i<3;i++) {
    try { response = await fetch(url,options); }
    catch (e) {
      if (options.signal?.aborted || i===2) throw e;
      response = null;
    }
    if (response && ![502,503,504].includes(response.status)) break;
    if (i<2) await pause(delayFor(2000*(i+1),response),options.signal);
  }
  if (response.status !== 202) return response;
  const {job_id:id} = await response.json();
  path(id);
  notify(id,"submitted");
  const handle = "redocx:job:" + id;
  try { sessionStorage.setItem(handle,JSON.stringify({url,time:Date.now()})); } catch {}
  const result = await resumeAnalyzerJob(id,options,response);
  if (result.ok) { try { sessionStorage.removeItem(handle); } catch {} }
  return result;
}

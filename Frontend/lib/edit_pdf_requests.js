"use client";

import { useEffect } from "react";
import { editJob, postAnalyzerFeature } from "@/lib/api_client";
import { DIRECT_UPLOAD_THRESHOLD } from "@/lib/direct_upload_client";

export function editFailure(error, copy, fallback) {
  const code = String(error?.rawCode || error?.code || error?.payload?.detail?.error || "").toUpperCase();
  if (error?.name === "AbortError") return copy.cancelPending;
  if (error?.editMessage || code === "EDIT_LIMIT") return error.message;
  if (code === "EDIT_RECEIPT_UNAVAILABLE") return copy.expiredJob;
  if (code === "EDIT_CANCELLED") return copy.processingCancelled;
  if (code.includes("STAGED_UPLOAD") || code.includes("DIRECT_UPLOAD")) return copy.staging;
  if (error?.retryAfter || code === "PROCESSING_CAPACITY_REACHED" || code === "SOURCE_INSPECTION_BUSY") {
    return copy.busyJob + (error.retryAfter ? " " + copy.retryIn + " " + error.retryAfter + " " + copy.seconds + "." : "");
  }
  return fallback;
}

function failure(message) {
  return Object.assign(new Error(message), {editMessage:true});
}

export async function submitEdit({form, authenticated, controller, receipt, revision, stage, copy}) {
  const {signal} = controller;
  const existing = receipt.current?.revision === revision;
  if (!existing) receipt.current = {revision, key:crypto.randomUUID().replaceAll("-", "")};
  const attempt = receipt.current;
  const status = method => editJob(attempt.key, method, authenticated, signal);
  const cancel = () => { void editJob(attempt.key,"DELETE",authenticated).catch(() => {}); };
  signal.throwIfAborted();
  signal.addEventListener("abort",cancel,{once:true});
  let timer, polling = false;
  try {
    const state = await status(existing ? "GET" : "PUT");
    if (state.stage === "complete") return state.response;
    if (state.stage === "cancelled" || state.stage === "failed") {
      receipt.current = null;
      throw failure(state.stage === "cancelled" ? copy.processingCancelled : copy.expiredJob);
    }
    if (state.stage !== "ready") throw failure(copy.pendingJob);
    if (state.staging_enabled === false &&
      [...form.values()].reduce((sum,f) => sum + (f instanceof File ? f.size : 0), 0) >= DIRECT_UPLOAD_THRESHOLD) {
      receipt.current = null;
      throw failure(copy.staging);
    }
    timer = setInterval(async () => {
      if (polling || signal.aborted) return;
      polling = true;
      try {
        const current = await status("GET");
        if (timer && !signal.aborted && ["checking","editing","verifying","publishing"].includes(current.stage)) {
          stage(copy[current.stage]);
        }
      } catch { /* A status outage does not determine the result of the POST. */ }
      finally { polling = false; }
    }, 1800);
    try {
      return await postAnalyzerFeature("pdf/edit",form,authenticated,{
        editKey:attempt.key,signal,
        onProgress:({uploadedBytes,totalBytes}) => stage(uploadedBytes === totalBytes ? copy.secureProcessing :
          copy.upload + " " + Math.floor(uploadedBytes * 100 / totalBytes) + "%"),
      });
    } catch (error) {
      signal.throwIfAborted();
      const current = await status("GET").catch(() => null);
      if (current?.stage === "complete") return current.response;
      if (current?.stage === "failed" || current?.stage === "cancelled") receipt.current = null;
      if (current && !["ready","failed","cancelled"].includes(current.stage)) throw failure(copy.pendingJob);
      throw error;
    }
  } catch (error) {
    // Never auto-submit under a new key after an ambiguous response.
    if (existing && error?.status === 409 && !signal.aborted) {
      receipt.current = null;
      throw failure(copy.expiredJob);
    }
    throw error;
  } finally {
    clearInterval(timer);
    timer = null;
    signal.removeEventListener("abort",cancel);
  }
}

export function useEditLeaveGuard(dirty, message) {
  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = event => { event.preventDefault(); event.returnValue = ""; };
    const link = event => {
      const a = event.target.closest?.("a[href]");
      if (!a || a.download || a.target === "_blank" || event.metaKey || event.ctrlKey ||
          event.shiftKey || event.defaultPrevented || a.hash && a.pathname === location.pathname) return;
      if (!window.confirm(message)) { event.preventDefault(); event.stopPropagation(); }
    };
    // Intercept cancellable browser back/forward traversals without adding
    // synthetic history entries or breaking Next's history state.
    const navigate = event => {
      if (event.navigationType === "traverse" && event.cancelable && !event.hashChange &&
          event.destination.sameDocument && !window.confirm(message)) event.preventDefault();
    };
    window.addEventListener("beforeunload",beforeUnload);
    document.addEventListener("click",link,true);
    window.navigation?.addEventListener("navigate",navigate);
    return () => {
      window.removeEventListener("beforeunload",beforeUnload);
      document.removeEventListener("click",link,true);
      window.navigation?.removeEventListener("navigate",navigate);
    };
  },[dirty,message]);
}


import {
  TEAM_REALTIME_EVENT_VERSION,
} from "./team_realtime_contract_generated.js";

export { TEAM_REALTIME_EVENT_VERSION };
export const TEAM_REALTIME_ACK_TIMEOUT_MS = 6_000;
export const TEAM_REALTIME_OUTBOX_MAX_ITEMS = 200;

const pendingOutboxes = new Map();

const CONTROL_EVENT_TYPES = new Set([
  "auth_failed",
  "error",
  "already_authenticated",
]);

export function withRealtimeContract(payload) {
  return {
    event_version: TEAM_REALTIME_EVENT_VERSION,
    ...payload,
  };
}

export function validateRealtimeServerEvent(event) {
  if (!event || typeof event !== "object" || Array.isArray(event)) {
    return false;
  }
  const type = String(event.type || "").trim();
  if (!type) return false;
  if (CONTROL_EVENT_TYPES.has(type) && event.event_version == null) return true;
  return Number(event.event_version) === TEAM_REALTIME_EVENT_VERSION;
}

export function reconnectDelayWithJitter(attempt, baseMs, maximumMs) {
  const exponential = Math.min(baseMs * 2 ** Math.max(0, attempt - 1), maximumMs);
  return Math.round(exponential * (0.75 + Math.random() * 0.5));
}

function parseStoredArray(value) {
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function realtimeOutboxKey(userId, organizationId) {
  return `redocx:team-realtime-outbox:v1:${userId}:${organizationId}`;
}

export function realtimeCursorKey(userId, organizationId) {
  return `redocx:team-realtime-cursor:v2:${userId}:${organizationId}`;
}

export function loadRealtimeOutbox(userId, organizationId) {
  if(typeof window === "undefined")return [];
  const key=realtimeOutboxKey(userId,organizationId);
  try{window.localStorage.removeItem(key);}catch{}
  return [...(pendingOutboxes.get(key)||[])];
}
export function saveRealtimeOutbox(userId, organizationId, items) {
  if(typeof window === "undefined")return;
  if(items.length>TEAM_REALTIME_OUTBOX_MAX_ITEMS)throw new Error("Pending message queue is full. Retry unsent messages before sending more.");
  const key=realtimeOutboxKey(userId,organizationId);
  if(items.length)pendingOutboxes.set(key,[...items]);else pendingOutboxes.delete(key);
}
export function clearRealtimeOrganizationState(userId,organizationId){
  saveRealtimeOutbox(userId,organizationId,[]);
  try{window.localStorage.removeItem(realtimeOutboxKey(userId,organizationId));window.localStorage.removeItem(realtimeCursorKey(userId,organizationId));window.localStorage.removeItem(`redocx:team-realtime-cursor:v1:${userId}:${organizationId}`);}catch{}
}
export function clearOtherRealtimeOutboxes(userId){
  for(const key of pendingOutboxes.keys())if(!userId||!key.startsWith(`redocx:team-realtime-outbox:v1:${userId}:`))pendingOutboxes.delete(key);
  if(typeof window!=="undefined")try{for(let i=window.localStorage.length-1;i>=0;i--){const key=window.localStorage.key(i);if(key?.startsWith("redocx:team-realtime-outbox:v1:"))window.localStorage.removeItem(key);}}catch{}
}
export function hasPendingRealtimeMessages(){return [...pendingOutboxes.values()].some(items=>items.length>0);}

export function readRealtimeCursor(userId, organizationId) {
  if (typeof window === "undefined") return 0;
  const value = Number.parseInt(
    window.localStorage.getItem(realtimeCursorKey(userId, organizationId)) || "0",
    10,
  );
  return Number.isSafeInteger(value) && value > 0 ? value : 0;
}

export function advanceRealtimeCursor(userId, organizationId, messageId) {
  if (typeof window === "undefined") return;
  const next = Number.parseInt(String(messageId || "0"), 10);
  if (!Number.isSafeInteger(next) || next < 1) return;
  const current = readRealtimeCursor(userId, organizationId);
  if (next > current) {
    window.localStorage.setItem(
      realtimeCursorKey(userId, organizationId),
      String(next),
    );
  }
}

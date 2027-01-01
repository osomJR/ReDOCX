"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { MessageCircle, PhoneCall, PhoneOff, X } from "lucide-react";
import { useRouter } from "next/navigation";

import { useAccount } from "@/components/account_provider";
import { useLanguage } from "@/components/language_provider";
import TeamCallRoom from "@/components/team_call_room";
import {
  TEAM_REALTIME_ACK_TIMEOUT_MS,
  advanceRealtimeCursor,
  clearRealtimeOrganizationState,
  clearOtherRealtimeOutboxes,
  hasPendingRealtimeMessages,
  loadRealtimeOutbox,
  readRealtimeCursor,
  reconnectDelayWithJitter,
  saveRealtimeOutbox,
  validateRealtimeServerEvent,
  withRealtimeContract,
} from "@/lib/team_realtime_contract";
import {
  getAccountRealtimeWebSocketAuthToken,
  getAccountRealtimeWebSocketUrl,
  getOrganizationRealtimeWebSocketAuthToken,
  getOrganizationRealtimeWebSocketUrl,
  joinOrganizationCallLink,
  getTeamCallNotifications,
  getCallRecordingState,
  replayOrganizationMissedCalls,
  replayOrganizationMessages,
  requestCallRecording,
  sendConversationMessage,
  setCallRecordingConsent,
  startConversationCall,
  stopCallRecording,
  joinCall,
  declineCall,
  reportCallTelemetry,
  endCall,
  leaveCall,
} from "@/lib/api_client";

const NOTIFICATION_VISIBLE_MS = 10_000;
const RECONNECT_BASE_MS = 1_000;
const RECONNECT_MAX_MS = 15_000;
const PING_INTERVAL_MS = 25_000;
const REALTIME_CONNECT_DELAY_MS = 750;
const MAX_SEEN_REALTIME_EVENT_IDS = 2_000;

const TeamRealtimeContext = createContext({
  activeCall: null,
  callMinimized: false,
  connectionState: "idle",
  realtimeReady: false,
  activateCall: () => {
    throw new Error("Call management is not ready.");
  },
  prepareOutgoingCall: () => {
    throw new Error("Call management is not ready.");
  },
  prepareIncomingCall: () => {
    throw new Error("Call management is not ready.");
  },
  prepareScheduledCall: () => {
    throw new Error("Scheduled call management is not ready.");
  },
  requestActiveCallRecording: async () => {},
  respondToActiveCallRecording: async () => {},
  stopActiveCallRecording: async () => {},
  declineIncomingCall: async () => {},
  endActiveCall: async () => {},
  leaveActiveCall: async () => {},
  minimizeCall: () => {},
  restoreCall: () => {},
  sendRealtimeEvent: () => {
    throw new Error("Realtime connection is not ready.");
  },
  sendRealtimeMessage: () => {
    throw new Error("Realtime connection is not ready.");
  },
});

export function useTeamRealtime() {
  return useContext(TeamRealtimeContext);
}

function createClientMessageId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return `client:${crypto.randomUUID()}`;
  }

  return `client:${Date.now()}:${Math.random().toString(16).slice(2)}`;
}

function isDuplicateRealtimeEvent(event, seenEventIds) {
  const eventId = String(event?.event_id || "").trim();
  if (!eventId) return false;
  if (seenEventIds.has(eventId)) return true;

  seenEventIds.add(eventId);
  if (seenEventIds.size > MAX_SEEN_REALTIME_EVENT_IDS) {
    const oldestEventId = seenEventIds.values().next().value;
    if (oldestEventId) seenEventIds.delete(oldestEventId);
  }

  return false;
}

function parsePositiveInteger(value, label) {
  const parsed = Number.parseInt(String(value ?? ""), 10);

  if (!Number.isFinite(parsed) || parsed < 1) {
    throw new Error(`${label} is required.`);
  }

  return parsed;
}

function normalizeMessageBody(value) {
  const normalized = String(value ?? "").trim();

  if (!normalized) {
    throw new Error("Message body is required.");
  }

  return normalized;
}

function getCallErrorMessage(error) {
  return (
    error?.payload?.detail?.message ||
    error?.payload?.detail?.error ||
    error?.message ||
    "Could not update the active call."
  );
}

const copy = {
  en: {
    directTitle: "New direct message",
    groupTitle: "New group message",
    callTitle: "Incoming call",
    fromLabel: "From",
    groupLabel: "Group",
    callFromLabel: "Call from",
    openMessage: "Open message",
    openCall: "Open call",
    joinCall: "Join",
    declineCall: "Decline",
    decliningCall: "Declining…",
    close: "Close notification",
    fallbackSender: "Team member",
    fallbackGroup: "Team group chat",
    fallbackCall: "Team call",
    directCallBody: "A direct video call has started.",
    groupCallBody: "A group video call has started.",
    directAudioCallBody: "A direct audio call has started.",
    groupAudioCallBody: "A group audio call has started.",
    recordingFailed: "Recording failed. Check the recording service and storage settings.",
    missedCallTitle: "Missed call",
    missedCallBody: "You missed an organization call.",
    attachmentBody: "Sent an attachment.",
    memberLeftTitle: "Team member left",
    ownershipTransferredTitle: "Ownership changed",
    memberLeftBody: "A team member left the subscription.",
    ownerChangedBody: "The organization owner has changed.",
    viewTeam: "View team",
  },
  fr: {
    directTitle: "Nouveau message direct",
    groupTitle: "Nouveau message de groupe",
    callTitle: "Appel entrant",
    fromLabel: "De",
    groupLabel: "Groupe",
    callFromLabel: "Appel de",
    openMessage: "Ouvrir le message",
    openCall: "Ouvrir l’appel",
    joinCall: "Rejoindre",
    declineCall: "Refuser",
    decliningCall: "Refus…",
    close: "Fermer la notification",
    fallbackSender: "Membre de l’équipe",
    fallbackGroup: "Groupe de l’équipe",
    fallbackCall: "Appel d’équipe",
    directCallBody: "Un appel vidéo direct a commencé.",
    groupCallBody: "Un appel vidéo de groupe a commencé.",
    directAudioCallBody: "Un appel audio direct a commencé.",
    groupAudioCallBody: "Un appel audio de groupe a commencé.",
    recordingFailed: "L’enregistrement a échoué. Vérifiez le service d’enregistrement et le stockage.",
    missedCallTitle: "Appel manqué",
    missedCallBody: "Vous avez manqué un appel de l’organisation.",
    attachmentBody: "A envoyé une pièce jointe.",
    memberLeftTitle: "Membre parti",
    ownershipTransferredTitle: "Propriété modifiée",
    memberLeftBody: "Un membre a quitté le forfait.",
    ownerChangedBody: "Le propriétaire de l’organisation a changé.",
    viewTeam: "Voir l’équipe",
  },
};

function truncateText(value = "", maxLength = 120) {
  const normalized = String(value || "")
    .replace(/\s+/g, " ")
    .trim();

  if (normalized.length <= maxLength) return normalized;

  return `${normalized.slice(0, maxLength - 1)}…`;
}

function dispatchTeamRealtimeEvent(event) {
  if (typeof window === "undefined") return;

  window.dispatchEvent(
    new CustomEvent("team-realtime-event", {
      detail: event,
    }),
  );
}

function dispatchTeamInvitationRealtimeEvent(event) {
  if (typeof window === "undefined") return;

  window.dispatchEvent(
    new CustomEvent("team-invitation-realtime-event", {
      detail: event,
    }),
  );
}

function clearRevokedOrganizationCache(userId, organizationId) {
  if (typeof window === "undefined" || !userId || !organizationId) return;

  clearRealtimeOrganizationState(userId,organizationId);
  try{
    for(const version of [1,2])window.sessionStorage.removeItem(`redocx:team-messages:v${version}:${userId}:${organizationId}`);
    window.sessionStorage.removeItem(`redocx:team-page:v1:${userId}`);
    window.localStorage.removeItem(missedCallCursorKey(userId,organizationId));
  }catch{}

}

function missedCallCursorKey(userId, organizationId) {
  return `redocx:team-missed-call-cursor:v1:${userId}:${organizationId}`;
}

function readMissedCallCursor(userId, organizationId) {
  if (typeof window === "undefined") return 0;
  const value = Number.parseInt(
    window.localStorage.getItem(missedCallCursorKey(userId, organizationId)) ||
      "0",
    10,
  );
  return Number.isSafeInteger(value) && value > 0 ? value : 0;
}

function advanceMissedCallCursor(userId, organizationId, callId) {
  if (typeof window === "undefined") return;
  const next = Number.parseInt(String(callId || "0"), 10);
  if (!Number.isSafeInteger(next) || next < 1) return;
  const current = readMissedCallCursor(userId, organizationId);
  if (next > current) {
    window.localStorage.setItem(
      missedCallCursorKey(userId, organizationId),
      String(next),
    );
  }
}

function shouldRefreshAccountFromRealtime(event) {
  const eventType = String(event?.type || "").toLowerCase();

  if (!eventType) return false;

  return (
    eventType === "account.updated" ||
    eventType === "account.refresh" ||
    eventType === "user.updated" ||
    eventType === "user.profile.updated" ||
    eventType === "user.entitlement.updated" ||
    eventType === "subscription.updated" ||
    eventType.startsWith("account.") ||
    eventType.startsWith("user.") ||
    eventType.startsWith("subscription.") ||
    eventType === "organization.updated" ||
    eventType === "organization.access.revoked" ||
    eventType.startsWith("organization.invitation.") ||
    eventType.startsWith("organization.member.")
  );
}

function getEventSenderId(event) {
  return (
    event?.message?.sender_user_id ||
    event?.call?.created_by_user_id ||
    event?.sender?.id ||
    event?.sender?.user_id ||
    event?.user?.id ||
    event?.user?.user_id ||
    ""
  );
}

function getConversationUrl({ conversationId, messageId, callSessionId }) {
  const params = new URLSearchParams();

  if (conversationId) params.set("conversationId", String(conversationId));
  if (messageId) params.set("messageId", String(messageId));
  if (callSessionId) params.set("callSessionId", String(callSessionId));

  const query = params.toString();
  return query ? `/team?${query}` : "/team";
}

function buildNotificationFromEvent(event, currentUserId, t) {
  if (!event || event.organization_id == null) return null;

  const senderId = getEventSenderId(event);
  if (senderId && senderId === currentUserId) return null;

  if (
    event.type === "message.created" &&
    ["text", "attachment"].includes(event.message?.message_type)
  ) {
    const message = event.message;
    const conversation = event.conversation || {};
    const attachments = Array.isArray(message.metadata?.attachments)
      ? message.metadata.attachments
      : [];
    const firstAttachment = attachments[0];
    const attachmentName =
      firstAttachment?.original_filename || firstAttachment?.filename || "";

    return {
      id: `message:${message.id}:${Date.now()}`,
      kind: "message",
      conversationId: message.conversation_id,
      messageId: message.id,
      clientMessageId:
        event.client_message_id ||
        message.client_message_id ||
        message.metadata?.client_message_id ||
        "",
      conversationType: conversation.type || "dm",
      conversationName: conversation.name || "",
      senderName: event.sender?.name || event.sender?.email || "",
      body:
        message.message_type === "attachment"
          ? message.body || attachmentName || t.attachmentBody
          : message.body || "",
      targetUrl: getConversationUrl({
        conversationId: message.conversation_id,
        messageId: message.id,
      }),
    };
  }

  if (["call.missed", "call.cancelled"].includes(event.type)) {
    const currentParticipant = Array.isArray(event.participants)
      ? event.participants.find(
          (participant) =>
            String(participant?.user_id || "") === String(currentUserId),
        )
      : null;
    if (currentParticipant && currentParticipant.status !== "missed") {
      return null;
    }
    return {
      id: `missed-call:${event.call?.id || Date.now()}`,
      kind: "call",
      title: t.missedCallTitle,
      senderName: event.sender?.name || event.sender?.email || t.fallbackSender,
      body: t.missedCallBody,
      targetUrl: getConversationUrl({
        conversationId:
          event.conversation?.id || event.call?.conversation_id || null,
        callSessionId: event.call?.id || null,
      }),
    };
  }

  if (event.type === "organization.member.left") {
    const member = event.member || {};
    const actor = event.actor || {};
    const memberName =
      member.name ||
      member.email ||
      actor.name ||
      actor.email ||
      t.fallbackSender;

    return {
      id: `member-left:${event.organization_id}:${member.user_id || memberName}:${Date.now()}`,
      kind: "team",
      title: t.memberLeftTitle,
      senderName: memberName,
      body: `${memberName} ${t.memberLeftBody}`,
      targetUrl: "/team",
    };
  }

  if (event.type === "organization.ownership.transferred") {
    const newOwner = event.new_owner || {};
    const ownerName =
      newOwner.name ||
      newOwner.email ||
      event.new_owner_user_id ||
      t.fallbackSender;

    return {
      id: `ownership:${event.organization_id}:${event.new_owner_user_id}:${Date.now()}`,
      kind: "team",
      title: t.ownershipTransferredTitle,
      senderName: ownerName,
      body: `${t.ownerChangedBody} ${ownerName}`,
      targetUrl: "/team",
    };
  }


  return null;
}

function reconcileMessageNotification(event, setActiveNotification) {
  if (event?.type !== "message.persisted" || !event?.client_message_id) {
    return;
  }

  const persistedMessage = event.message;
  if (!persistedMessage?.conversation_id || !persistedMessage?.id) {
    return;
  }

  setActiveNotification((current) => {
    if (!current || current.kind !== "message") {
      return current;
    }

    if (current.clientMessageId !== event.client_message_id) {
      return current;
    }

    return {
      ...current,
      messageId: persistedMessage.id,
      targetUrl: getConversationUrl({
        conversationId: persistedMessage.conversation_id,
        messageId: persistedMessage.id,
      }),
    };
  });
}

export default function TeamRealtimeProvider({ children }) {
  const router = useRouter();
  const { language } = useLanguage();
  const { user, entitlement, authChecked, loading, reloadAccount } =
    useAccount();
  const t = copy[language] || copy.en;

  const [notifications,setNotifications]=useState([]);
  const activeNotification=notifications[0]||null;
  const enqueueNotification = useCallback(item => {
    setNotifications(current => current.some(n => n.id === item.id) ? current : [...current, item]);
  }, []);
  function setActiveNotification(value){setNotifications(current=>typeof value==="function"?(current.length?[value(current[0]),...current.slice(1)].filter(Boolean):current):value?[value]:[]);}
  function dismissNotification(){setNotifications(current=>current.slice(1));}
  const [incomingCall, setIncomingCall] = useState(null);
  const [incomingCallBusy, setIncomingCallBusy] = useState(false);
  const [activeCall, setActiveCall] = useState(null);
  const [callMinimized, setCallMinimized] = useState(false);
  const [callError, setCallError] = useState("");
  const [connectionState, setConnectionState] = useState("idle");
  const activeCallRef = useRef(null);
  const leaveCallPromiseRef = useRef(null);
  const endCallPromiseRef = useRef(null);
  const socketRef = useRef(null);
  const reconnectTimerRef = useRef(null);
  const notificationTimerRef = useRef(null);
  const pingTimerRef = useRef(null);
  const reconnectAttemptRef = useRef(0);
  const organizationAuthFailedRef = useRef(false);
  const accountSocketRef = useRef(null);
  const accountReconnectTimerRef = useRef(null);
  const accountPingTimerRef = useRef(null);
  const accountReconnectAttemptRef = useRef(0);
  const accountAuthFailedRef = useRef(false);
  const seenRealtimeEventIdsRef = useRef(new Set());
  const pendingMessageAckTimersRef = useRef(new Map());
  const outboxFlushPromiseRef = useRef(null);
  const replayRunningRef = useRef(false);
  const replayScopeRef = useRef("");
  const invitationVersionRef = useRef(0);
  const lastTeamFrameRef = useRef(-Infinity);
  const teamSocketHealthy = useCallback(() =>
    socketRef.current?.readyState === WebSocket.OPEN &&
    performance.now() - lastTeamFrameRef.current < PING_INTERVAL_MS * 2, []);
  const recordingVersionRef = useRef(0);
  const pendingCallTelemetryRef = useRef([]);

  const organizationId = entitlement?.organization_id || null;
  const currentUserId = user?.id;
  const canConnectRealtime =
    authChecked &&
    !loading &&
    user?.id &&
    entitlement?.source === "organization" &&
    entitlement?.is_paid === true &&
    ["business", "enterprise"].includes(entitlement?.plan) &&
    organizationId;

  const connectionKey = useMemo(() => {
    if (!canConnectRealtime) return "";
    return `${user.id}:${organizationId}:${entitlement.plan}`;
  }, [canConnectRealtime, entitlement?.plan, organizationId, user?.id]);

  const canConnectAccountRealtime =
    authChecked && !loading && Boolean(user?.id);

  const accountConnectionKey = useMemo(() => {
    if (!canConnectAccountRealtime) return "";
    return `${user.id}:account`;
  }, [canConnectAccountRealtime, user?.id]);

  const activeNotificationId = activeNotification?.id || "";
  const hasActiveNotification = Boolean(activeNotification);


  const removePendingMessage = useCallback(
    (clientMessageId) => {
      const normalizedId = String(clientMessageId || "").trim();
      if (!normalizedId || !currentUserId || !organizationId) return;

      const timer = pendingMessageAckTimersRef.current.get(normalizedId);
      if (timer) window.clearTimeout(timer);
      pendingMessageAckTimersRef.current.delete(normalizedId);

      const remaining = loadRealtimeOutbox(currentUserId, organizationId).filter(
        (item) => item.clientMessageId !== normalizedId,
      );
      saveRealtimeOutbox(currentUserId, organizationId, remaining);
    },
    [organizationId, currentUserId],
  );

  const sendPendingMessageOverRest = useCallback(
    async (item) => {
      if (!item || !user?.id || !organizationId) return null;
      try {
        const result = await sendConversationMessage(
          item.conversationId,
          item.body,
          { clientMessageId: item.clientMessageId },
        );
        const message = result?.message;
        if (!message?.id) throw new Error("Message commit was not confirmed.");
        if (message?.id) {
          removePendingMessage(item.clientMessageId);
          dispatchTeamRealtimeEvent(
            withRealtimeContract({
              type: "message.ack",
              organization_id: organizationId,
              client_message_id: item.clientMessageId,
              message,
              conversation: result?.conversation || null,
              delivery: "committed",
              transport: "http_fallback",
              duplicate: Boolean(result?.duplicate),
            }),
          );
        }
        return result;
      } catch (error) {
        dispatchTeamRealtimeEvent(withRealtimeContract({type:"message.failed",organization_id:organizationId,client_message_id:item.clientMessageId,conversation_id:item.conversationId,code:error?.code||"TEAM_REQUEST_FAILED",message:error?.message||"Could not send message."}));
        return null;
      }
    },
    [organizationId, removePendingMessage, user?.id],
  );

  const flushDurableOutbox = useCallback(async () => {
    if (!currentUserId || !organizationId) return;
    if (outboxFlushPromiseRef.current) return outboxFlushPromiseRef.current;

    const request = (async () => {
      const items = loadRealtimeOutbox(currentUserId, organizationId);
      for (const item of items) {
        await sendPendingMessageOverRest(item);
      }
    })().finally(() => {
      outboxFlushPromiseRef.current = null;
    });

    outboxFlushPromiseRef.current = request;
    return request;
  }, [organizationId, sendPendingMessageOverRest, currentUserId]);

  const replayMissedMessages = useCallback(async () => {
    if(!currentUserId||!organizationId||replayRunningRef.current)return;
    const scope=`${currentUserId}:${organizationId}`;
    replayRunningRef.current=true;
    try{
      let cursor=readRealtimeCursor(currentUserId,organizationId);
      for(let page=0;page<10;page++){
        if(replayScopeRef.current!==scope)return;
        const result=await replayOrganizationMessages(organizationId,{afterSequence:cursor,limit:200});
        if(replayScopeRef.current!==scope)return;
        const events=Array.isArray(result?.events)?result.events:[];
        if(!events.length)break;
        for(const event of events){
          const sequence=Number(event.replay_sequence);
          if(!validateRealtimeServerEvent(event)||!event.message?.id||!Number.isSafeInteger(sequence)||sequence<=cursor)throw new Error("Invalid replay sequence");
          if(!isDuplicateRealtimeEvent(event,seenRealtimeEventIdsRef.current)){
            dispatchTeamRealtimeEvent(event);
            const notification=buildNotificationFromEvent(event,currentUserId,t);
            if(notification)enqueueNotification(notification);
          }
          cursor=sequence;
          advanceRealtimeCursor(currentUserId,organizationId,cursor);
        }
        if(!result?.has_more)break;
      }
    }finally{replayRunningRef.current=false;}
  },[organizationId,t,currentUserId,enqueueNotification]);

  const replayMissedCalls = useCallback(async () => {
    if (!currentUserId || !organizationId) return;
    let cursor = readMissedCallCursor(currentUserId, organizationId);

    for (let page = 0; page < 10; page += 1) {
      const result = await replayOrganizationMissedCalls(organizationId, {
        afterCallId: cursor,
        limit: 100,
      });
      const events = Array.isArray(result?.events) ? result.events : [];
      if (!events.length) break;
      for (const event of events) {
        if (!validateRealtimeServerEvent(event) || !event.call?.id) continue;
        cursor = Math.max(cursor, Number(event.call.id));
        dispatchTeamRealtimeEvent(event);
        const notification = buildNotificationFromEvent(event, currentUserId, t);
        if (notification) enqueueNotification(notification);
      }
      advanceMissedCallCursor(currentUserId, organizationId, cursor);
      if (!result?.has_more) break;
    }
  }, [organizationId, t, currentUserId, enqueueNotification]);

  useEffect(() => {
    if (!canConnectRealtime) return;
    const controller = new AbortController();
    const storageKey = `redocx:call-notices:${user.id}:${organizationId}`;
    let seen = new Set();
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
      if (Array.isArray(saved)) seen = new Set(saved.slice(-300));
    } catch {}
    let running = false;
    let lastNoticeRead = -Infinity;
    const reload = async () => {
      if (running || document.visibilityState !== "visible" || navigator.onLine === false || controller.signal.aborted) return;
      running = true;
      const version = invitationVersionRef.current;
      try {
        const result = await getTeamCallNotifications(organizationId, { signal: controller.signal });
        lastNoticeRead = performance.now();
        if (controller.signal.aborted) return;
        if (version === invitationVersionRef.current) {
          const invites = (result.invitations || []).filter(item =>
            new Date(item.call.ringing_expires_at).getTime() > Date.now());
          setIncomingCall(current => {
            if (activeCallRef.current) return null;
            if (current && invites.some(item => item.id === current.id)) return current;
            return invites[0] || null;
          });
        }
        const notices = result.notices || [];
        const eligible = new Set(notices.map(item => String(item.id)));
        setNotifications(current => current.filter(n => n.kind !== "schedule" || eligible.has(n.noticeId)));
        for (const notice of notices.slice().reverse()) {
          const id = String(notice.id);
          if (seen.has(id)) continue;
          const headings = language === "fr"
            ? { "call_link.created": "Appel d’équipe planifié", "call_link.reminder": "Vous pouvez rejoindre l’appel", "call_link.cancelled": "Appel d’équipe annulé" }
            : { "call_link.created": "Team call scheduled", "call_link.reminder": "Team call is open", "call_link.cancelled": "Team call cancelled" };
          if (!headings[notice.type]) continue;
          seen.add(id);
          enqueueNotification({
            id: `schedule:${id}`, kind: "schedule", noticeId: id, title: headings[notice.type],
            senderName: notice.title, body: new Date(notice.scheduled_start_at).toLocaleString(language),
            targetUrl: notice.type === "call_link.cancelled" ? "/team" :
              `/team?organizationId=${organizationId}&callLink=${encodeURIComponent(notice.public_id)}`,
          });
          window.dispatchEvent(new CustomEvent("redocx:schedule-changed", {detail: {organizationId}}));
        }
        seen = new Set([...seen].slice(-300));
        try { localStorage.setItem(storageKey, JSON.stringify([...seen])); } catch {}
      } catch {
        lastNoticeRead = -Infinity;
        // The next focus, socket reconnect or interval recovers the current invitations.
      } finally {
        running = false;
      }
    };
    void reload();
    // Keep the existing fallback cadence when no recent authenticated frame
    // has arrived. Focus, reconnect and explicit refreshes bypass this timer.
    const interval = window.setInterval(() => {
      if (teamSocketHealthy() && performance.now() - lastNoticeRead < 18000) return;
      void reload();
    }, 10000);
    window.addEventListener("focus", reload);
    window.addEventListener("online", reload);
    window.addEventListener("redocx:refresh-call-notices", reload);
    document.addEventListener("visibilitychange", reload);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", reload);
      window.removeEventListener("focus", reload);
      window.removeEventListener("online", reload);
      window.removeEventListener("redocx:refresh-call-notices", reload);
      setIncomingCall(null);
      setNotifications(current => current.filter(n => n.kind !== "schedule"));
    };
  }, [canConnectRealtime, enqueueNotification, language, organizationId, user?.id, teamSocketHealthy]);

  useEffect(()=>{
    clearOtherRealtimeOutboxes(user?.id);
    const warn=(event)=>{if(hasPendingRealtimeMessages()){event.preventDefault();event.returnValue="";}};
    window.addEventListener("beforeunload",warn);
    return()=>window.removeEventListener("beforeunload",warn);
  },[user?.id]);
  useEffect(()=>{
    if(!canConnectRealtime)return;
    replayScopeRef.current=`${user.id}:${organizationId}`;
    let lastReplay = -Infinity;
    const retry = (force = false) => {
      if (document.visibilityState !== "visible" || navigator.onLine === false) return;
      // Outgoing messages retain the old retry cadence, even on a healthy socket.
      void flushDurableOutbox();
      const now = performance.now();
      if (!force && teamSocketHealthy() && now - lastReplay < 55000) return;
      lastReplay = now;
      void replayMissedMessages().catch(() => { lastReplay = -Infinity; });
    };
    const resume = () => retry(true);
    const interval = window.setInterval(() => retry(),15000);
    window.addEventListener("focus",resume);
    window.addEventListener("online",resume);
    return () => {
      replayScopeRef.current="";
      window.clearInterval(interval);
      window.removeEventListener("focus",resume);
      window.removeEventListener("online",resume);
    };
  },[canConnectRealtime,organizationId,user?.id,replayMissedMessages,flushDurableOutbox,teamSocketHealthy]);

  useEffect(() => {
    if (!callError) return undefined;

    const timeoutId = window.setTimeout(() => {
      setCallError("");
    }, 8_000);

    return () => window.clearTimeout(timeoutId);
  }, [callError]);

  useEffect(() => {
    if (!incomingCall?.call?.ringing_expires_at) return undefined;
    const expiresAt = new Date(incomingCall.call.ringing_expires_at).getTime();
    const delay = expiresAt - Date.now();
    if (!Number.isFinite(delay) || delay <= 0) {
      queueMicrotask(() => setIncomingCall(null));
      return undefined;
    }
    const timeoutId = window.setTimeout(() => setIncomingCall(null), delay);
    return () => window.clearTimeout(timeoutId);
  }, [incomingCall?.call?.ringing_expires_at]);

  useEffect(() => {
    if (!incomingCall?.call?.id || typeof window === "undefined") {
      return undefined;
    }

    const AudioContextClass =
      window.AudioContext || window.webkitAudioContext;
    let audioContext = null;
    let ringTimer = null;
    let stopped = false;

    const ringOnce = () => {
      if (stopped || !AudioContextClass) return;
      try {
        audioContext ||= new AudioContextClass();
        const now = audioContext.currentTime;
        const oscillator = audioContext.createOscillator();
        const gain = audioContext.createGain();
        oscillator.type = "sine";
        oscillator.frequency.setValueAtTime(620, now);
        oscillator.frequency.setValueAtTime(780, now + 0.34);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.09, now + 0.025);
        gain.gain.setValueAtTime(0.09, now + 0.62);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.82);
        oscillator.connect(gain);
        gain.connect(audioContext.destination);
        oscillator.start(now);
        oscillator.stop(now + 0.85);
      } catch {
        // Browser autoplay policy may defer sound until the next user gesture.
      }
    };

    const unlockAudio = () => {
      if (audioContext?.state === "suspended") {
        void audioContext.resume().then(ringOnce).catch(() => {});
      } else {
        ringOnce();
      }
    };

    ringOnce();
    ringTimer = window.setInterval(ringOnce, 1_650);
    document.addEventListener("pointerdown", unlockAudio, { once: true });
    if (navigator.vibrate) navigator.vibrate([320, 180, 320, 900]);

    return () => {
      stopped = true;
      document.removeEventListener("pointerdown", unlockAudio);
      if (ringTimer) window.clearInterval(ringTimer);
      if (navigator.vibrate) navigator.vibrate(0);
      if (audioContext) void audioContext.close().catch(() => {});
    };
  }, [incomingCall?.call?.id]);

  useEffect(() => {
    if (!hasActiveNotification) return undefined;

    if (notificationTimerRef.current) {
      window.clearTimeout(notificationTimerRef.current);
    }

    notificationTimerRef.current = window.setTimeout(() => {
      dismissNotification();
    }, NOTIFICATION_VISIBLE_MS);

    return () => {
      if (notificationTimerRef.current) {
        window.clearTimeout(notificationTimerRef.current);
        notificationTimerRef.current = null;
      }
    };
  }, [activeNotificationId, hasActiveNotification]);

  useEffect(() => {
    if (!canConnectAccountRealtime || !accountConnectionKey) {
      return undefined;
    }

    let accountClosed = false;
    accountAuthFailedRef.current = false;

    function clearAccountTimers() {
      if (accountReconnectTimerRef.current) {
        window.clearTimeout(accountReconnectTimerRef.current);
        accountReconnectTimerRef.current = null;
      }

      if (accountPingTimerRef.current) {
        window.clearInterval(accountPingTimerRef.current);
        accountPingTimerRef.current = null;
      }
    }

    function scheduleAccountReconnect() {
      if (accountClosed) return;

      const attempt = accountReconnectAttemptRef.current + 1;
      accountReconnectAttemptRef.current = attempt;
      const delay = reconnectDelayWithJitter(
        attempt,
        RECONNECT_BASE_MS,
        RECONNECT_MAX_MS,
      );

      accountReconnectTimerRef.current = window.setTimeout(() => {
        void connectAccountRealtime();
      }, delay);
    }

    async function connectAccountRealtime() {
      clearAccountTimers();

      try {
        const socketUrl = getAccountRealtimeWebSocketUrl();
        const token = await getAccountRealtimeWebSocketAuthToken();

        if (accountClosed) return;

        const socket = new WebSocket(socketUrl);
        accountSocketRef.current = socket;

        socket.onopen = () => {
          if (accountClosed || accountSocketRef.current !== socket) return;
          socket.send(JSON.stringify(withRealtimeContract({ type: "auth", token })));

          accountPingTimerRef.current = window.setInterval(() => {
            if (socket.readyState === WebSocket.OPEN) {
              socket.send(JSON.stringify(withRealtimeContract({ type: "ping" })));
            }
          }, PING_INTERVAL_MS);
        };

        socket.onmessage = (messageEvent) => {
          let event = null;

          try {
            event = JSON.parse(messageEvent.data);
          } catch {
            return;
          }

          if (!event || typeof event !== "object") return;
          if (!validateRealtimeServerEvent(event)) return;

          if (accountSocketRef.current !== socket) return;
          if (event.type === "reauth.required") {
            void getAccountRealtimeWebSocketAuthToken({ forceRefresh: true })
              .then((refreshedToken) => {
                if (socket.readyState === WebSocket.OPEN) {
                  socket.send(
                    JSON.stringify(
                      withRealtimeContract({
                        type: "auth.refresh",
                        token: refreshedToken,
                      }),
                    ),
                  );
                }
              })
              .catch(() => socket.close(1008, "Account token refresh failed"));
            return;
          }

          if (event.type === "auth_failed") {
            accountAuthFailedRef.current = true;
            socket.close(1008, "Account realtime authentication failed");
            return;
          }

          if (
            ["account.realtime.connected", "account.realtime.ready"].includes(
              event.type,
            )
          ) {
            accountReconnectAttemptRef.current = 0;
            dispatchTeamInvitationRealtimeEvent({type:"account.realtime.connected"});
            return;
          }

          if (
            isDuplicateRealtimeEvent(event, seenRealtimeEventIdsRef.current)
          ) {
            return;
          }

          if(event.type === "organization.access.revoked" && event.organization_id)clearRevokedOrganizationCache(user.id,event.organization_id);
          dispatchTeamRealtimeEvent(event);

          if (String(event.type || "").startsWith("organization.invitation.")) {
            dispatchTeamInvitationRealtimeEvent(event);
          }

          if (shouldRefreshAccountFromRealtime(event)) {
            void reloadAccount?.({
              background: true,
              forceRefresh: true,
              allowCurrentAccountFallback: true,
            });
          }
        };

        socket.onerror = () => {
          // onclose handles reconnect. Keep this quiet so account realtime
          // failures do not interrupt the app UI.
        };

        socket.onclose = (event) => {
          if (accountSocketRef.current !== socket) return;
          accountSocketRef.current = null;
          dispatchTeamInvitationRealtimeEvent({type:"account.realtime.disconnected"});

          if (accountPingTimerRef.current) {
            window.clearInterval(accountPingTimerRef.current);
            accountPingTimerRef.current = null;
          }

          if (event.code === 1008 || accountAuthFailedRef.current) {
            accountAuthFailedRef.current = true;
            return;
          }

          scheduleAccountReconnect();
        };
      } catch {
        scheduleAccountReconnect();
      }
    }

    accountReconnectTimerRef.current = window.setTimeout(() => {
      void connectAccountRealtime();
    }, REALTIME_CONNECT_DELAY_MS);

    return () => {
      accountClosed = true;
      clearAccountTimers();

      if (accountSocketRef.current) {
        dispatchTeamInvitationRealtimeEvent({type:"account.realtime.disconnected"});
        accountSocketRef.current.close(
          1000,
          "Account realtime provider unmounted",
        );
        accountSocketRef.current = null;
      }
    };
  }, [
    canConnectAccountRealtime,
    accountConnectionKey,
    reloadAccount,
    user?.id,
  ]);

  useEffect(() => {
    if (!canConnectRealtime || !connectionKey) {
      queueMicrotask(() => {
        setActiveNotification(null);
        setConnectionState("idle");
      });
      return undefined;
    }

    const ackTimers = pendingMessageAckTimersRef.current;
    let teamClosed = false;
    organizationAuthFailedRef.current = false;

    function clearTimers() {
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }

      if (pingTimerRef.current) {
        window.clearInterval(pingTimerRef.current);
        pingTimerRef.current = null;
      }
    }

    function scheduleReconnect() {
      if (teamClosed) return;

      const attempt = reconnectAttemptRef.current + 1;
      reconnectAttemptRef.current = attempt;
      const delay = reconnectDelayWithJitter(
        attempt,
        RECONNECT_BASE_MS,
        RECONNECT_MAX_MS,
      );

      reconnectTimerRef.current = window.setTimeout(() => {
        void connect();
      }, delay);
    }

    async function connect() {
      clearTimers();
      setConnectionState("connecting");

      try {
        const socketUrl = getOrganizationRealtimeWebSocketUrl(organizationId);
        const token = await getOrganizationRealtimeWebSocketAuthToken();

        if (teamClosed) return;

        const socket = new WebSocket(socketUrl);
        socketRef.current = socket;
        lastTeamFrameRef.current = -Infinity;

        socket.onopen = () => {
          if (teamClosed || socketRef.current !== socket) return;
          socket.send(JSON.stringify(withRealtimeContract({ type: "auth", token })));

          pingTimerRef.current = window.setInterval(() => {
            if (socket.readyState === WebSocket.OPEN) {
              socket.send(JSON.stringify(withRealtimeContract({ type: "ping" })));
            }
          }, PING_INTERVAL_MS);
        };

        socket.onmessage = (messageEvent) => {
          let event = null;

          try {
            event = JSON.parse(messageEvent.data);
          } catch {
            return;
          }

          if (!event || typeof event !== "object") return;
          if (!validateRealtimeServerEvent(event)) return;

          if (socketRef.current !== socket) return;
          lastTeamFrameRef.current = performance.now();
          if (event.type === "reauth.required") {
            void getOrganizationRealtimeWebSocketAuthToken({ forceRefresh: true })
              .then((refreshedToken) => {
                if (socket.readyState === WebSocket.OPEN) {
                  socket.send(
                    JSON.stringify(
                      withRealtimeContract({
                        type: "auth.refresh",
                        token: refreshedToken,
                      }),
                    ),
                  );
                }
              })
              .catch(() => socket.close(1008, "Organization token refresh failed"));
            return;
          }

          if (event.type === "auth_failed") {
            organizationAuthFailedRef.current = true;
            setConnectionState("closed");
            socket.close(1008, "Organization realtime authentication failed");
            return;
          }

          if (event.type === "realtime.connected") {
            reconnectAttemptRef.current = 0;
            setConnectionState("open");
            void replayMissedMessages().catch(() => {});
            void replayMissedCalls().catch(() => {});
            window.dispatchEvent(new Event("redocx:refresh-call-notices"));
            void flushDurableOutbox();
            return;
          }

          if (
            event.type === "organization.access.revoked" &&
            String(event.organization_id || "") === String(organizationId) &&
            (!event.user_id || String(event.user_id) === String(user.id))
          ) {
            organizationAuthFailedRef.current = true;
            replayScopeRef.current="";
            clearRevokedOrganizationCache(user.id, organizationId);
            activeCallRef.current = null;
            setActiveCall(null);
            setIncomingCall(null);
            setCallMinimized(false);
            setCallError("");
            setActiveNotification(null);
            setConnectionState("closed");
            dispatchTeamRealtimeEvent(event);

            void reloadAccount?.({
              background: true,
              forceRefresh: true,
              allowCurrentAccountFallback: false,
            });

            socket.close(1008, "Organization access revoked");
            return;
          }

          const eventClientMessageId = String(
            event.client_message_id ||
              event.message?.client_message_id ||
              event.message?.metadata?.client_message_id ||
              "",
          ).trim();
          if (
            ["message.ack", "message.persisted", "message.created"].includes(
              event.type,
            ) && eventClientMessageId && (event.type === "message.ack" || String(event.message?.sender_user_id || "") === String(user.id))
          ) {
            removePendingMessage(eventClientMessageId);
          }
          if (event.type === "message.failed" && eventClientMessageId) {
            // Keep the message until a confirmed commit or an explicit user discard.
            window.dispatchEvent(
              new CustomEvent("team-message-send-failed", { detail: event }),
            );
          }

          if (
            isDuplicateRealtimeEvent(event, seenRealtimeEventIdsRef.current)
          ) {
            return;
          }

          dispatchTeamRealtimeEvent(event);
          reconcileMessageNotification(event, setActiveNotification);
          if (String(event.type).startsWith("call.")) invitationVersionRef.current += 1;

          if (
            event.type === "call.started" &&
            event.call?.id && !activeCallRef.current &&
            new Date(event.call.ringing_expires_at).getTime() > Date.now() &&
            String(getEventSenderId(event) || "") !== String(user.id)
          ) {
            const createdAt = new Date(event.call.created_at || 0).getTime();
            void reportCallTelemetry(event.call.id, {
              eventType: "prejoin.opened",
              clientEventId: `incoming-realtime:${event.event_id || event.call.id}`,
              occurredAt: new Date().toISOString(),
              metrics: {
                source: "realtime_notification",
                notification_delay_ms:
                  Number.isFinite(createdAt) && createdAt > 0
                    ? Math.max(0, Date.now() - createdAt)
                    : null,
              },
            }).catch(() => {});
            setIncomingCall({
              id: Number(event.call.id),
              call: event.call,
              participants: Array.isArray(event.participants)
                ? event.participants
                : [],
              conversation: event.conversation || null,
              sender: event.sender || null,
              receivedAt: Date.now(),
            });
          }

          if (
            event.type === "call.declined" &&
            String(event.participant?.user_id || "") === String(user.id)
          ) {
            setIncomingCall((current) =>
              String(current?.call?.id || current?.id || "") ===
              String(event.call?.id || "")
                ? null
                : current,
            );
          }

          if (String(event.type || "").startsWith("call.recording.")) {
            recordingVersionRef.current += 1;
            const current = activeCallRef.current;
            if (
              current?.call?.id &&
              String(current.call.id) === String(event.call?.id || "")
            ) {
              if (event.type === "call.recording.failed") {
                setCallError(t.recordingFailed);
              }
              const terminalRecordingEvent = [
                "call.recording.started",
                "call.recording.completed",
                "call.recording.failed",
                "call.recording.cancelled",
              ].includes(event.type);
              const consentHandledByCurrentUser =
                event.type === "call.recording.consent_updated" &&
                String(event.user_id || "") === String(user.id);
              const shouldPromptForConsent =
                event.type === "call.recording.consent_required" &&
                String(event.requested_by?.id || "") !== String(user.id);
              const next = {
                ...current,
                recording: event.recording || current.recording || null,
                recordingConsentRequest: shouldPromptForConsent
                  ? event.recording
                  : terminalRecordingEvent || consentHandledByCurrentUser
                    ? null
                    : current.recordingConsentRequest || null,
              };
              activeCallRef.current = next;
              setActiveCall(next);
            }
          }

          if (["call.ended", "call.cancelled", "call.missed"].includes(event.type)) {
            const terminalCallId = String(event.call?.id || "");
            const currentParticipant = Array.isArray(event.participants)
              ? event.participants.find(
                  (participant) =>
                    String(participant?.user_id || "") === String(user.id),
                )
              : null;
            if (
              event.call?.id &&
              currentParticipant?.status === "missed"
            ) {
              advanceMissedCallCursor(user.id, organizationId, event.call.id);
            }
            if (
              String(activeCallRef.current?.call?.id || "") === terminalCallId
            ) {
              activeCallRef.current = null;
              pendingCallTelemetryRef.current = [];
              setActiveCall(null);
              setCallMinimized(false);
            }
            setIncomingCall((current) =>
              String(current?.call?.id || current?.id || "") === terminalCallId
                ? null
                : current,
            );
          }

          if (shouldRefreshAccountFromRealtime(event)) {
            void reloadAccount?.({
              background: true,
              forceRefresh: true,
              allowCurrentAccountFallback: true,
            });
          }

          const nextNotification = buildNotificationFromEvent(
            event,
            user.id,
            t,
          );
          if (nextNotification) {
            enqueueNotification(nextNotification);
          }
        };

        socket.onerror = () => {
          // onclose handles reconnect. Keep this quiet so realtime failures do
          // not interrupt the rest of the app UI.
        };

        socket.onclose = (event) => {
          if (socketRef.current !== socket) return;
          socketRef.current = null;

          if (pingTimerRef.current) {
            window.clearInterval(pingTimerRef.current);
            pingTimerRef.current = null;
          }

          if (event.code === 1008 || organizationAuthFailedRef.current) {
            organizationAuthFailedRef.current = true;
            setConnectionState("closed");
            return;
          }

          setConnectionState(
            teamClosed ? "closed" : "reconnecting",
          );
          scheduleReconnect();
        };
      } catch {
        if (teamClosed) return;
        setConnectionState("reconnecting");
        scheduleReconnect();
      }
    }

    reconnectTimerRef.current = window.setTimeout(() => {
      void connect();
    }, REALTIME_CONNECT_DELAY_MS);

    return () => {
      teamClosed = true;
      clearTimers();

      if (socketRef.current) {
        socketRef.current.close(1000, "Provider unmounted");
        socketRef.current = null;
      }
      for (const timer of ackTimers.values()) {
        window.clearTimeout(timer);
      }
      ackTimers.clear();

      setConnectionState("closed");
    };
  }, [
    canConnectRealtime,
    connectionKey,
    enqueueNotification,
    flushDurableOutbox,
    organizationId,
    reloadAccount,
    removePendingMessage,
    replayMissedCalls,
    replayMissedMessages,
    t,
    user?.id,
  ]);

  const sendRealtimeEvent = useCallback((payload) => {
    const socket = socketRef.current;

    if (!socket || socket.readyState !== WebSocket.OPEN) {
      throw new Error(
        "Realtime connection is not ready. Please wait a moment and try again.",
      );
    }

    socket.send(JSON.stringify(withRealtimeContract(payload)));
  }, []);

  const sendRealtimeMessage = useCallback(
    ({ conversationId, body, clientMessageId } = {}) => {
      const resolvedConversationId = parsePositiveInteger(
        conversationId,
        "conversationId",
      );
      const resolvedBody = normalizeMessageBody(body);
      const resolvedClientMessageId = String(
        clientMessageId || createClientMessageId(),
      );
      const item = {
        conversationId: resolvedConversationId,
        body: resolvedBody,
        clientMessageId: resolvedClientMessageId,
        queuedAt: Date.now(),
      };

      if (currentUserId && organizationId) {
        const existing = loadRealtimeOutbox(currentUserId, organizationId).filter(
          (queued) => queued.clientMessageId !== resolvedClientMessageId,
        );
        saveRealtimeOutbox(currentUserId, organizationId, [...existing, item]);
      }

      const socket = socketRef.current;
      if (socket && socket.readyState === WebSocket.OPEN) {
        socket.send(
          JSON.stringify(
            withRealtimeContract({
              type: "message.send",
              client_message_id: resolvedClientMessageId,
              conversation_id: resolvedConversationId,
              body: resolvedBody,
            }),
          ),
        );
        const existingTimer = pendingMessageAckTimersRef.current.get(
          resolvedClientMessageId,
        );
        if (existingTimer) window.clearTimeout(existingTimer);
        const timer = window.setTimeout(() => {
          pendingMessageAckTimersRef.current.delete(resolvedClientMessageId);
          void sendPendingMessageOverRest(item);
        }, TEAM_REALTIME_ACK_TIMEOUT_MS);
        pendingMessageAckTimersRef.current.set(resolvedClientMessageId, timer);
      } else {
        void sendPendingMessageOverRest(item);
      }

      return resolvedClientMessageId;
    },
    [organizationId, sendPendingMessageOverRest, currentUserId],
  );

  const commitActiveCall = useCallback((callPayload) => {
    activeCallRef.current = callPayload;
    setActiveCall(callPayload);
    setCallMinimized(false);
    setCallError("");
  }, []);

  const activateCall = useCallback(
    (callPayload) => {
      if (!callPayload?.call) {
        throw new Error("The call response is missing call details.");
      }
      commitActiveCall(callPayload);
    },
    [commitActiveCall],
  );

  const prepareOutgoingCall = useCallback(
    ({ conversationId, mediaType = "video", conversation = null } = {}) => {
      pendingCallTelemetryRef.current = [];
      const resolvedConversationId = parsePositiveInteger(
        conversationId,
        "conversationId",
      );
      const normalizedMediaType = mediaType === "audio" ? "audio" : "video";
      const prepared = {
        intent: {
          kind: "start",
          conversationId: resolvedConversationId,
          mediaType: normalizedMediaType,
          preparedAt: Date.now(),
        },
        call: {
          id: null,
          conversation_id: resolvedConversationId,
          media_type: normalizedMediaType,
          created_by_user_id: user?.id || "",
          status: "prejoin",
        },
        conversation,
        participants: Array.isArray(conversation?.members)
          ? conversation.members
          : [],
        livekit: null,
      };
      commitActiveCall(prepared);
      return prepared;
    },
    [commitActiveCall, user?.id],
  );

  const prepareIncomingCall = useCallback(
    (callPayload = {}) => {
      const source = callPayload?.call ? callPayload : { call: callPayload };
      const callId = parsePositiveInteger(
        source.call?.id || source.callSessionId,
        "callSessionId",
      );
      const prepared = {
        ...source,
        intent: {
          kind: "join",
          callSessionId: callId,
          preparedAt: Date.now(),
        },
        call: {
          ...(source.call || {}),
          id: callId,
          media_type: source.call?.media_type || source.mediaType || "video",
        },
        livekit: null,
      };
      setIncomingCall(null);
      commitActiveCall(prepared);
      return prepared;
    },
    [commitActiveCall],
  );

  const prepareScheduledCall = useCallback(
    ({ organizationId: targetOrganizationId, publicId, callLink } = {}) => {
      const resolvedOrganizationId = parsePositiveInteger(
        targetOrganizationId,
        "organizationId",
      );
      const resolvedPublicId = String(publicId || callLink?.public_id || "").trim();
      if (!resolvedPublicId) throw new Error("Scheduled call link is required.");
      const prepared = {
        intent: {
          kind: "scheduled-link",
          organizationId: resolvedOrganizationId,
          publicId: resolvedPublicId,
          preparedAt: Date.now(),
        },
        call: {
          id: callLink?.active_call_session_id || null,
          organization_id: resolvedOrganizationId,
          conversation_id: null,
          media_type: callLink?.media_type || "video",
          created_by_user_id: callLink?.created_by_user_id || "",
          participant_limit: callLink?.max_participants || null,
          scheduled_end_at: callLink?.scheduled_end_at || null,
          status: "prejoin",
        },
        callLink,
        conversation: {
          id: null,
          type: "group",
          name: callLink?.title || t.fallbackCall,
        },
        participants: [],
        livekit: null,
      };
      commitActiveCall(prepared);
      return prepared;
    },
    [commitActiveCall, t.fallbackCall],
  );

  const flushPendingCallTelemetry = useCallback(async (callId) => {
    const pending = pendingCallTelemetryRef.current.splice(0, 30);
    for (const item of pending) {
      await reportCallTelemetry(callId, item).catch(() => {});
    }
  }, []);

  const reportActiveCallTelemetry = useCallback(
    (item) => {
      const callId = activeCallRef.current?.call?.id;
      if (!callId) {
        pendingCallTelemetryRef.current = [
          ...pendingCallTelemetryRef.current.slice(-29),
          item,
        ];
        return;
      }
      void reportCallTelemetry(callId, item).catch(() => {});
    },
    [],
  );

  const prepareActiveCallConnection = useCallback(
    async (preferences) => {
      const current = activeCallRef.current;
      if (!current?.intent) {
        throw new Error("Call preparation is not available.");
      }

      let response;
      if (current.intent.kind === "start") {
        response = await startConversationCall(current.intent.conversationId, {
          mediaType: current.intent.mediaType,
        });
      } else if (current.intent.kind === "scheduled-link") {
        response = await joinOrganizationCallLink(
          current.intent.organizationId,
          current.intent.publicId,
          { recordingConsent: Boolean(preferences?.recordingConsent) },
        );
      } else {
        response = await joinCall(
          current.intent.callSessionId || current.call?.id,
          { recordingConsent: Boolean(preferences?.recordingConsent) },
        );
      }

      const prepared = {
        ...current,
        ...response,
        conversation: response?.conversation || current.conversation || null,
        participants: response?.participants || current.participants || [],
        intent: {
          ...current.intent,
          kind: "connected",
          originalKind: current.intent.kind,
          connectedRequestAt: Date.now(),
        },
        joinPreferences: preferences,
      };
      commitActiveCall(prepared);
      setIncomingCall(null);
      if (response?.call?.id) {
        void flushPendingCallTelemetry(response.call.id);
      }
      return prepared;
    },
    [commitActiveCall, flushPendingCallTelemetry],
  );

  const recoverActiveCall = useCallback(
    async () => {
      const current = activeCallRef.current;
      const callId = current?.call?.id;
      if (!callId) throw new Error("Call recovery requires a call ID.");
      const options = { recordingConsent: Boolean(current.joinPreferences?.recordingConsent) };
      const response = current.intent?.originalKind === "scheduled-link"
        ? await joinOrganizationCallLink(current.intent.organizationId, current.intent.publicId, options)
        : await joinCall(callId, options);
      if (activeCallRef.current?.call?.id !== callId) throw new Error("This call has ended.");
      const recovered = {
        ...current,
        ...response,
        conversation: response?.conversation || current.conversation || null,
        participants: response?.participants || current.participants || [],
        recoveredAt: Date.now(),
      };
      activeCallRef.current = recovered;
      setActiveCall(recovered);
      setCallError("");
      return recovered;
    },
    [],
  );

  const declineIncomingCall = useCallback(async () => {
    const callId = incomingCall?.call?.id || incomingCall?.id;
    if (!callId || incomingCallBusy) return;
    setIncomingCallBusy(true);
    try {
      await declineCall(callId);
      setIncomingCall(null);
    } catch (error) {
      setCallError(getCallErrorMessage(error));
    } finally {
      setIncomingCallBusy(false);
    }
  }, [incomingCall, incomingCallBusy]);

  const cancelActiveCallPrejoin = useCallback(async () => {
    const current = activeCallRef.current;
    const callId = current?.call?.id;
    const shouldDecline =
      Boolean(callId) &&
      ["join", "connected"].includes(
        current?.intent?.originalKind || current?.intent?.kind,
      );

    activeCallRef.current = null;
    pendingCallTelemetryRef.current = [];
    setActiveCall(null);
    setCallMinimized(false);
    if (shouldDecline) {
      await declineCall(callId).catch((error) => {
        setCallError(getCallErrorMessage(error));
      });
    }
  }, []);

  const minimizeCall = useCallback(() => {
    if (activeCallRef.current) setCallMinimized(true);
  }, []);

  const restoreCall = useCallback(() => {
    if (activeCallRef.current) setCallMinimized(false);
  }, []);

  const leaveActiveCall = useCallback(async () => {
    const callId = activeCallRef.current?.call?.id;

    if (!callId) {
      activeCallRef.current = null;
      setActiveCall(null);
      setCallMinimized(false);
      return;
    }

    if (leaveCallPromiseRef.current) return leaveCallPromiseRef.current;

    activeCallRef.current = null;
    pendingCallTelemetryRef.current = [];
    setActiveCall(null);
    setCallMinimized(false);

    const request = leaveCall(callId)
      .catch((error) => setCallError(getCallErrorMessage(error)))
      .finally(() => {
        leaveCallPromiseRef.current = null;
      });

    leaveCallPromiseRef.current = request;
    return request;
  }, []);

  const endActiveCall = useCallback(async () => {
    const callId = activeCallRef.current?.call?.id;
    if (!callId) return;
    if (endCallPromiseRef.current) return endCallPromiseRef.current;

    activeCallRef.current = null;
    pendingCallTelemetryRef.current = [];
    setActiveCall(null);
    setCallMinimized(false);

    const request = endCall(callId)
      .catch((error) => setCallError(getCallErrorMessage(error)))
      .finally(() => {
        endCallPromiseRef.current = null;
      });

    endCallPromiseRef.current = request;
    return request;
  }, []);

  const syncRecordingState = useCallback(async (callId, signal) => {
    const version = recordingVersionRef.current;
    const state = await getCallRecordingState(callId, { signal });
    const current = activeCallRef.current;
    if (signal.aborted || current?.call?.id !== callId || recordingVersionRef.current !== version) return null;
    const recording = state.recording || null;
    const prompt = state.consent_required ? recording : null;
    if (current.recording?.id !== recording?.id || current.recording?.status !== recording?.status ||
        current.recordingConsentRequest?.id !== prompt?.id) {
      const next = { ...current, recording, recordingConsentRequest: prompt };
      activeCallRef.current = next;
      setActiveCall(next);
    }
    return state;
  }, []);

  const requestActiveCallRecording = useCallback(async () => {
    const current = activeCallRef.current;
    const callId = current?.call?.id;
    if (!callId) throw new Error("Connect to the call before recording.");
    const result = await requestCallRecording(callId);
    recordingVersionRef.current += 1;
    if (activeCallRef.current?.call?.id !== callId) return result;
    const next = {
      ...activeCallRef.current,
      recording: result?.recording || activeCallRef.current.recording || null,
    };
    activeCallRef.current = next;
    setActiveCall(next);
    return result;
  }, []);

  const respondToActiveCallRecording = useCallback(async (consent) => {
    const current = activeCallRef.current;
    const callId = current?.call?.id;
    const recordingId =
      current?.recordingConsentRequest?.id || current?.recording?.id;
    if (!callId || !recordingId) {
      throw new Error("The recording consent request is no longer available.");
    }
    const result = await setCallRecordingConsent(
      callId,
      recordingId,
      Boolean(consent),
    );
    recordingVersionRef.current += 1;
    if (activeCallRef.current?.call?.id !== callId) return result;
    const next = { ...activeCallRef.current, recording: result?.recording || activeCallRef.current.recording, recordingConsentRequest: null };
    activeCallRef.current = next;
    setActiveCall(next);
    return result;
  }, []);

  const stopActiveCallRecording = useCallback(async () => {
    const current = activeCallRef.current;
    const callId = current?.call?.id;
    const recordingId = current?.recording?.id;
    if (!callId || !recordingId) {
      throw new Error("No active recording is available.");
    }
    return stopCallRecording(callId, recordingId);
  }, []);

  const realtimeValue = useMemo(
    () => ({
      activeCall,
      incomingCall,
      callMinimized,
      connectionState,
      realtimeReady: canConnectRealtime && connectionState === "open",
      activateCall,
      prepareOutgoingCall,
      prepareIncomingCall,
      prepareScheduledCall,
      requestActiveCallRecording,
      respondToActiveCallRecording,
      stopActiveCallRecording,
      declineIncomingCall,
      endActiveCall,
      leaveActiveCall,
      minimizeCall,
      restoreCall,
      sendRealtimeEvent,
      sendRealtimeMessage,
    }),
    [
      activeCall,
      incomingCall,
      activateCall,
      canConnectRealtime,
      callMinimized,
      connectionState,
      declineIncomingCall,
      endActiveCall,
      leaveActiveCall,
      minimizeCall,
      prepareIncomingCall,
      prepareOutgoingCall,
      prepareScheduledCall,
      requestActiveCallRecording,
      respondToActiveCallRecording,
      restoreCall,
      sendRealtimeEvent,
      sendRealtimeMessage,
      stopActiveCallRecording,
    ],
  );

  function openNotification() {
    if (!activeNotification) return;

    const targetUrl = activeNotification.targetUrl || "/team";
    dismissNotification();
    router.push(targetUrl);
  }

  const isTeamNotification = activeNotification?.kind === "team";
  const isCallNotification = activeNotification?.kind === "call";
  const isGroupMessage = activeNotification?.conversationType === "group";
  const notificationTitle =
    activeNotification?.title ||
    (isGroupMessage ? t.groupTitle : t.directTitle);
  const senderLabel = activeNotification?.senderName || t.fallbackSender;
  const conversationLabel =
    activeNotification?.conversationName || t.fallbackGroup;
  const actionLabel = isTeamNotification || activeNotification?.kind === "schedule"
    ? t.viewTeam
    : isCallNotification
      ? t.openCall
      : t.openMessage;

  return (
    <TeamRealtimeContext.Provider value={realtimeValue}>
      {children}

      {activeCall ? (
        <TeamCallRoom
          serverUrl={activeCall.livekit?.server_url}
          token={activeCall.livekit?.token}
          roomName={
            activeCall.livekit?.room_name ||
            activeCall.conversation?.name ||
            t.fallbackCall
          }
          mediaType={activeCall.call?.media_type || "video"}
          participantCount={
            activeCall.participants?.length ||
            activeCall.conversation?.member_user_ids?.length ||
            2
          }
          callCreatedAt={activeCall.call?.created_at}
          intentPreparedAt={activeCall.intent?.preparedAt}
          intentKind={
            activeCall.intent?.originalKind || activeCall.intent?.kind || "join"
          }
          language={language}
          minimized={callMinimized}
          isHost={
            !activeCall.call?.id ||
            String(activeCall.call?.created_by_user_id || "") ===
              String(user?.id || "")
          }
          canEndForEveryone={
            Boolean(activeCall.call?.id) &&
            (String(activeCall.call?.created_by_user_id || "") ===
              String(user?.id || "") ||
              ["owner", "admin"].includes(entitlement?.organization_role))
          }
          callSessionId={activeCall.call?.id}
          recording={activeCall.recording || null}
          recordingConsentRequest={
            activeCall.recordingConsentRequest || null
          }
          onPrepareConnection={prepareActiveCallConnection}
          onRecover={recoverActiveCall}
          onCancelPrejoin={cancelActiveCallPrejoin}
          onTelemetry={reportActiveCallTelemetry}
          onMinimize={minimizeCall}
          onRestore={restoreCall}
          onEnd={endActiveCall}
          onLeave={leaveActiveCall}
          onSyncRecordingState={syncRecordingState}
          onRequestRecording={requestActiveCallRecording}
          onRecordingConsent={respondToActiveCallRecording}
          onStopRecording={stopActiveCallRecording}
        />
      ) : null}

      {incomingCall ? (
        <section
          role="alertdialog"
          aria-live="assertive"
          className="fixed bottom-5 right-5 z-[135] w-[calc(100vw-2.5rem)] max-w-sm rounded-3xl border border-emerald-400/30 app-surface-strong p-5 shadow-2xl backdrop-blur md:bottom-7 md:right-7"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-emerald-400/30 bg-emerald-400/10">
              <PhoneCall className="h-5 w-5 app-text" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] app-text-soft">
                {t.callTitle}
              </p>
              <h2 className="mt-1 truncate text-base font-semibold app-text">
                {t.callFromLabel}: {incomingCall.sender?.name || incomingCall.sender?.email || t.fallbackSender}
              </h2>
              <p className="mt-2 text-sm app-text-muted">
                {incomingCall.call?.media_type === "audio"
                  ? incomingCall.conversation?.type === "group"
                    ? t.groupAudioCallBody
                    : t.directAudioCallBody
                  : incomingCall.conversation?.type === "group"
                    ? t.groupCallBody
                    : t.directCallBody}
              </p>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void declineIncomingCall()}
              disabled={incomingCallBusy}
              className="inline-flex items-center justify-center gap-2 rounded-2xl border border-red-400/30 px-4 py-3 text-sm font-semibold text-red-600 transition hover:bg-red-500/10 disabled:opacity-60 dark:text-red-200"
            >
              <PhoneOff className="h-4 w-4" />
              {incomingCallBusy ? t.decliningCall : t.declineCall}
            </button>
            <button
              type="button"
              onClick={() => prepareIncomingCall(incomingCall)}
              disabled={incomingCallBusy || Boolean(activeCall)}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-60"
            >
              <PhoneCall className="h-4 w-4" />
              {t.joinCall}
            </button>
          </div>
        </section>
      ) : null}

      {callError ? (
        <div
          role="alert"
          className="fixed left-1/2 top-5 z-[160] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 rounded-2xl border border-red-400/30 bg-red-950/95 px-4 py-3 text-sm text-red-100 shadow-2xl"
        >
          {callError}
        </div>
      ) : null}

      {activeNotification ? (
        <section
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-[120] w-[calc(100vw-2.5rem)] max-w-sm rounded-3xl border app-surface-strong p-4 shadow-2xl backdrop-blur md:bottom-7 md:right-7"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border app-surface">
              {isCallNotification ? (
                <PhoneOff className="h-5 w-5 app-text-muted" />
              ) : (
                <MessageCircle className="h-5 w-5 app-text-muted" />
              )}
            </div>

            <button
              type="button"
              onClick={openNotification}
              className="min-w-0 flex-1 text-left"
            >
              <p className="text-xs font-semibold uppercase tracking-[0.12em] app-text-soft">
                {notificationTitle}
              </p>
              <h2 className="mt-1 truncate text-base font-semibold app-text">
                {isTeamNotification || activeNotification.kind === "schedule"
                  ? senderLabel
                  : isGroupMessage
                    ? `${t.groupLabel}: ${conversationLabel}`
                    : `${t.fromLabel}: ${senderLabel}`}
              </h2>
              <p className="mt-2 line-clamp-2 text-sm app-text-muted">
                {truncateText(activeNotification.body)}
              </p>
              <p className="mt-3 text-xs font-semibold app-text-soft">
                {actionLabel}
              </p>
            </button>

            <button
              type="button"
              onClick={dismissNotification}
              aria-label={t.close}
              className="rounded-xl border app-surface p-2 app-text-soft transition hover:text-[var(--app-text)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </section>
      ) : null}
    </TeamRealtimeContext.Provider>
  );
}

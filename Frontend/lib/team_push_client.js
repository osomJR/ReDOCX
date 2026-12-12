import {
  getTeamPushPublicKey,
  registerTeamPushSubscription,
  revokeTeamPushSubscription,
} from "@/lib/api_client";

function base64UrlToUint8Array(value) {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replaceAll("-", "+").replaceAll("_", "/");
  const raw = window.atob(base64);
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

export async function enableTeamPushNotifications({
  vapidPublicKey,
  locale = "en",
} = {}) {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    throw new Error("Push notifications are not supported in this browser.");
  }
  if (!("PushManager" in window) || !("Notification" in window) || !window.isSecureContext) {
    throw new Error("Push notifications are not supported in this browser.");
  }

  const configuredKey = String(vapidPublicKey || "").trim();
  const publicKeyRequest = getTeamPushPublicKey()
    .then(data => String(data?.public_key || data?.publicKey || "").trim())
    .catch(error => {
      if (configuredKey && [404, 405].includes(error?.status)) return configuredKey;
      throw error;
    });
  // Invoke the browser permission request synchronously from the click handler.
  // Waiting for the configuration request first would consume the transient
  // user activation required by several browsers.
  const permissionRequest =
    Notification.permission === "granted"
      ? Promise.resolve("granted")
      : Notification.requestPermission();
  const [normalizedKey, permission] = await Promise.all([
    publicKeyRequest,
    permissionRequest,
  ]);

  if (permission !== "granted") {
    throw new Error("Notification permission was not granted.");
  }
  if (!normalizedKey) {
    throw new Error("Web-push is not configured on the server.");
  }

  await navigator.serviceWorker.register("/team-push-sw.js", {
    scope: "/",
    updateViaCache: "none",
  });
  const registration = await navigator.serviceWorker.ready;
  const publicBytes = base64UrlToUint8Array(normalizedKey);
  let existing = await registration.pushManager.getSubscription();
  const boundKey = existing?.options?.applicationServerKey;
  if (boundKey) {
    const previous = new Uint8Array(boundKey);
    if (previous.length !== publicBytes.length || previous.some((byte, index) => byte !== publicBytes[index])) {
      const oldEndpoint = existing.endpoint;
      if (!(await existing.unsubscribe())) throw new Error("Could not renew this push subscription.");
      await revokeTeamPushSubscription(oldEndpoint).catch(() => {});
      existing = null;
    }
  }
  const subscription =
    existing ||
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: publicBytes,
    }));

  const serialized = subscription.toJSON();
  await registerTeamPushSubscription({
    endpoint: serialized.endpoint,
    p256dh: serialized.keys?.p256dh,
    auth: serialized.keys?.auth,
    user_agent: navigator.userAgent,
    locale: locale === "fr" ? "fr" : "en",
  });
  return subscription;
}

export async function disableTeamPushNotifications() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return { disabled: true, hadSubscription: false, serverRevoked: false };
  }

  const registration = await navigator.serviceWorker.getRegistration("/");
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) {
    return { disabled: true, hadSubscription: false, serverRevoked: false };
  }

  // Always remove the browser subscription even if the API is temporarily
  // unavailable. Otherwise a failed server request leaves the control looking
  // enabled and gives the user no way to turn notifications off. A stale
  // server endpoint is harmless after the browser invalidates it and is later
  // retired by the push-delivery job.
  const [serverResult, browserResult] = await Promise.allSettled([
    revokeTeamPushSubscription(subscription.endpoint),
    subscription.unsubscribe(),
  ]);

  if (browserResult.status === "rejected" || browserResult.value !== true) {
    const remainingSubscription =
      await registration?.pushManager.getSubscription();
    if (remainingSubscription) {
      throw browserResult.status === "rejected"
        ? browserResult.reason
        : new Error("Could not disable push notifications in this browser.");
    }
  }

  return {
    disabled: true,
    hadSubscription: true,
    serverRevoked: serverResult.status === "fulfilled",
  };
}

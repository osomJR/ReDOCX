/* ReDOCX team message and call push service worker. */

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data?.json?.() || {};
  } catch {
    payload = { title: "ReDOCX", body: event.data?.text?.() || "" };
  }

  const data = payload.data || {};
  if (isExpired(data)) return;
  event.waitUntil(
    self.registration.showNotification(payload.title || "ReDOCX", {
      body: payload.body || "",
      icon: payload.icon || "/icons/icon-192.png",
      badge: payload.badge || "/icons/badge-72.png",
      tag: payload.tag,
      renotify: Boolean(payload.renotify),
      requireInteraction: Boolean(payload.requireInteraction),
      actions: Array.isArray(payload.actions) ? payload.actions : [],
      data: payload.data || {},
    }),
  );
});

function isExpired(data) {
  const expiry = data.ringing_expires_at || data.expires_at;
  if (!expiry) return false;
  const end = Date.parse(expiry);
  return !Number.isFinite(end) || end <= Date.now();
}

function teamDestination(value) {
  const fallback = new URL("/team", self.location.origin);
  try {
    const target = new URL(value || "/team", self.location.origin);
    return target.origin === fallback.origin && target.pathname === "/team" ? target : fallback;
  } catch {
    return fallback;
  }
}

async function focusOrOpen(url) {
  const target = teamDestination(url);
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  // Navigating an unrelated tab would tear down any LiveKit room running in it.
  const open = windows.find(client => client.url === target.href);
  if (open) {
    try { return await open.focus(); } catch {}
  }
  return self.clients.openWindow(target.href);
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const destination = teamDestination(data.url || data.join_url);
  if (isExpired(data)) {
    event.waitUntil(focusOrOpen("/team"));
    return;
  }

  if (event.action === "decline") {
    const callId = String(data.call_session_id || "");
    if (!/^[1-9][0-9]*$/.test(callId)) return;
    destination.searchParams.delete("callAction");
    destination.searchParams.delete("callSessionId");
    event.waitUntil((async () => {
      try {
        const response = await fetch(`/api/calls/${callId}/decline`, {
          method: "POST", credentials: "same-origin", redirect: "error", cache: "no-store",
          headers: { Accept: "application/json" },
        });
        if (response.ok || response.status === 410) return;
      } catch {}
      await focusOrOpen(destination.href);
    })());
    return;
  }
  event.waitUntil(focusOrOpen(event.action === "join" ? data.join_url || destination.href : destination.href));
});

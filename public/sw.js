// Push-only service worker for Semesterly.
// Intentionally has NO fetch handler and does NO caching: the app manages its own
// update flow (see src/lib/updateCheck.ts) and a cache here would serve stale builds.
// It only handles Web Push delivery and notification clicks.

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      let payload = {};
      if (event.data) {
        try {
          payload = event.data.json();
        } catch {
          try {
            payload = { title: event.data.text() };
          } catch {
            payload = {};
          }
        }
      }
      if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
        payload = payload == null ? {} : { title: String(payload) };
      }

      const title = typeof payload.title === "string" && payload.title ? payload.title : "Semesterly";
      const body = typeof payload.body === "string" ? payload.body : undefined;
      const url = typeof payload.url === "string" && payload.url ? payload.url : "/";
      const tag = typeof payload.tag === "string" && payload.tag ? payload.tag : undefined;

      await self.registration.showNotification(title, {
        body,
        tag,
        icon: "/icons/icon-192.png",
        badge: "/icons/icon-192.png",
        data: { url },
        renotify: Boolean(tag),
      });
    })()
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const rawUrl = typeof data.url === "string" && data.url ? data.url : "/";

  event.waitUntil(
    (async () => {
      let url;
      try {
        url = new URL(rawUrl, self.location.origin).href;
      } catch {
        url = new URL("/", self.location.origin).href;
      }

      const windowClients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });

      if (windowClients.length > 0) {
        const client = windowClients[0];
        const focused = await client.focus();
        const target = focused || client;
        if ("navigate" in target) {
          try {
            await target.navigate(url);
          } catch {
            // If navigation is rejected (e.g. cross-origin or closed client), ignore.
          }
        }
        return;
      }

      await self.clients.openWindow(url);
    })()
  );
});

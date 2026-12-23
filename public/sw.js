/* IHSPM Service Worker: handles Web Push notifications and notification clicks. */
self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { title: "IHSPM notification", body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "IHSPM notification";
  const options = {
    body: data.body || "",
    icon: "/logo.webp",
    badge: "/logo.webp",
    tag: data.tag || "ihspm-notification",
    renotify: true,
    requireInteraction: data.priority === "Urgent",
    data: { url: data.url || "/notifications", priority: data.priority || "Normal", sender: data.sender || "IHSPM" },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || "/notifications";
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of all) {
      try {
        const u = new URL(client.url);
        if (u.origin === self.location.origin) {
          await client.focus();
          if ("navigate" in client) { try { await client.navigate(target); } catch (e) { /* ignore */ } }
          return;
        }
      } catch (e) { /* ignore */ }
    }
    await self.clients.openWindow(target);
  })());
});

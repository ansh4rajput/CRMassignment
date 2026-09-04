self.addEventListener("push", (event) => {
  let payload = {
    title: "Assignment CRM",
    body: "You have a new notification.",
    url: "/",
    tag: "assignment-crm",
  };

  try {
    if (event.data) payload = { ...payload, ...event.data.json() };
  } catch {
    // Keep the safe fallback notification when a provider sends malformed data.
  }

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(payload.title, {
        body: payload.body,
        icon: "/images/logo.jpeg",
        badge: "/images/logo.jpeg",
        tag: payload.tag,
        renotify: true,
        silent: false,
        data: { url: payload.url },
      }),
      self.clients
        .matchAll({ type: "window", includeUncontrolled: true })
        .then((clients) =>
          Promise.all(
            clients.map((client) => client.postMessage({ type: "CRM_PUSH_RECEIVED", payload })),
          ),
        ),
    ]),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = new URL(event.notification.data?.url || "/", self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          await client.navigate(targetUrl);
          return client.focus();
        }
      }
      return self.clients.openWindow(targetUrl);
    }),
  );
});

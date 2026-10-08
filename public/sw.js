const CACHE = "jalo-business-workflow-v1";
self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) =>
        c.addAll([
          "./",
          "./index.html",
          "./styles.css",
          "./app.js",
          "./platform.js",
          "./platform.css",
          "./release.css",
          "./client.css",
          "./client.js",
          "./cloud.js",
          "./logo-jalo.png",
          "./icon.svg",
          "./icon-192.png",
          "./icon-512.png",
          "./manifest.webmanifest",
          "./business-workflow.js",
        ]),
      ),
  );
  self.skipWaiting();
});
self.addEventListener("activate", (e) =>
  e.waitUntil(
    Promise.all([
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)),
          ),
        ),
      self.clients.claim(),
    ]),
  ),
);
self.addEventListener("fetch", (e) => {
  if (new URL(e.request.url).pathname.startsWith("/api/")) return;
  if (
    e.request.method !== "GET" ||
    new URL(e.request.url).origin !== location.origin
  )
    return;
  e.respondWith(
    fetch(e.request).catch(() =>
      caches.match(e.request).then((r) => r || caches.match("./index.html")),
    ),
  );
});

self.addEventListener("push", (event) => {
  let p = { title: "JALO", body: "Tienes una novedad en JALO", url: "/" };
  try {
    p = { ...p, ...event.data.json() };
  } catch {}
  event.waitUntil(
    self.registration.showNotification(p.title, {
      body: p.body,
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      data: { url: p.url },
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(
    event.notification.data?.url || "/",
    self.location.origin,
  );
  if (url.origin !== self.location.origin) return;
  event.waitUntil(clients.openWindow(url.href));
});

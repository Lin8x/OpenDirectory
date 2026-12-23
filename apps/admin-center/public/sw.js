// OpenDirectory web console service worker.
//
// Keeps the console's code (not your directory data) available so it opens
// instantly and still loads when the connection drops. API calls always go
// to the server and are never cached. When a new version of the console is
// deployed (the Management Server was updated), the new worker waits and the
// page shows "Update ready, reload"; reloading switches to it.
const CACHE = "od-shell-v2";
const SHELL = ["/", "/index.html", "/theme-boot.js", "/manifest.webmanifest", "/logo.svg", "/app-icons/default-small.svg", "/icon-192.png", "/icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (e) => {
  if (e.data === "skip-waiting") self.skipWaiting();
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  // Never cache the API, health probes or metrics.
  if (/^\/(api|healthz|readyz|metrics)(\/|$)/.test(url.pathname)) return;
  // Hashed build assets never change: cache first.
  if (url.pathname.startsWith("/assets/")) {
    e.respondWith(
      caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => {
        if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
        return r;
      })),
    );
    return;
  }
  // Pages: network first, so a server update shows up right away; the
  // cached copy is the fallback when offline.
  if (e.request.mode === "navigate") {
    e.respondWith(
      fetch(e.request).then((r) => {
        const copy = r.clone();
        caches.open(CACHE).then((c) => c.put("/index.html", copy));
        return r;
      }).catch(() => caches.match("/index.html")),
    );
  }
});

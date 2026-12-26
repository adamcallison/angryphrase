// angryphrase chrome-app service worker (the src/chrome-app/ concept's
// launch half). Handles navigation requests only, network-first with a
// cache fallback — the document is the app's only same-origin runtime
// resource, so this is the whole offline story (§1); every other request
// stays on the browser's ordinary network stack, bytes never cached.
// Plain browser JS on purpose: no imports, no build transforms.

const CACHE = 'angryphrase-launch';

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.add('./'))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.mode !== 'navigate' || url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        // Refresh the cache in passing — only good responses, and a failed
        // refresh must never break the launch.
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});

const CACHE_NAME = "finfuture-static-v1";
const STATIC_EXTENSIONS = /\.(?:js|css|woff2?|ttf|otf|png|jpg|jpeg|svg|webp|ico)$/i;

self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith("finfuture-static-") && key !== CACHE_NAME).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !STATIC_EXTENSIONS.test(url.pathname) || url.pathname.startsWith("/api/")) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    const network = fetch(request).then((response) => {
      if (response.ok && (response.type === "basic" || response.type === "default")) {
        cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    }).catch(() => null);
    if (cached) {
      event.waitUntil(network.then(() => undefined));
      return cached;
    }
    const response = await network;
    return response || Response.error();
  })());
});

const cacheName = "tideway-v1-" + self.registration.scope;
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    !url.href.startsWith(self.registration.scope) ||
    !/\/assets\/[^/]+\.(js|css)$/.test(url.pathname)
  )
    return;
  event.respondWith(
    caches.open(cacheName).then(async (cache) => {
      const hit = await cache.match(event.request);
      if (hit) return hit;
      const res = await fetch(event.request);
      if (res.ok) await cache.put(event.request, res.clone());
      return res;
    }),
  );
});

// Works without internet: always asks the network first and uses the saved copy only when that fails.
const name = "course " + registration.scope;
self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(name).then(async (cache) => {
      const page = await fetch("./", { cache: "no-cache" });
      const html = await page.clone().text();
      await cache.put("./", page);
      const files = [...html.matchAll(/(?:src|href)="([^":#]+)"/g)].map((m) => m[1]);
      await cache.addAll([...new Set([...files, "art.svg"])].filter((x) => x !== "./"));
    }),
  );
});
self.addEventListener("activate", (e) => e.waitUntil(clients.claim()));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  const ours = url.href.startsWith(registration.scope) || /^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (e.request.method !== "GET" || !ours) return;
  e.respondWith(
    (async () => {
      const cache = await caches.open(name);
      try {
        const fresh = await fetch(e.request);
        if (fresh.ok) {
          // Drop older versions of the same file, such as app.js?v=4.
          for (const old of await cache.keys())
            if (old.url !== url.href && old.url.split("?")[0] === url.href.split("?")[0] && ours && url.origin === location.origin)
              await cache.delete(old);
          await cache.put(e.request, fresh.clone());
        }
        return fresh;
      } catch (error) {
        const saved = await cache.match(e.request, { ignoreVary: true });
        if (saved) return saved;
        if (e.request.mode === "navigate") return (await cache.match("./")) || Promise.reject(error);
        throw error;
      }
    })(),
  );
});

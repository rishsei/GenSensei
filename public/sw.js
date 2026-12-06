const CACHE_NAME = "gensensei-shell-v3";
const SHELL_URLS = ["/", "/manifest.webmanifest", "/images/celestia-emblem.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_URLS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname === "/version.json" || url.pathname === "/sw.js") return;

  // Always fetch fresh HTML and JSON data over the network
  const isNav = request.mode === "navigate";
  const isDataJson = url.pathname.startsWith("/data/") && url.pathname.endsWith(".json");
  if (isDataJson) return;

  event.respondWith(
    fetch(isNav ? new Request(request, { cache: "no-store" }) : request)
      .then((response) => {
        const contentLength = Number(response.headers.get("content-length") || 0);
        const isHeavyImage =
          /_splash\./i.test(url.pathname) ||
          url.pathname.startsWith("/images/infographics/") ||
          contentLength > 300000;
        if (
          response &&
          response.ok &&
          !isHeavyImage &&
          (isNav || /\.(js|css|png|jpg|jpeg|webp|svg|webmanifest)$/i.test(url.pathname))
        ) {
          const clone = response.clone();
          caches
            .open(CACHE_NAME)
            .then((cache) => cache.put(request, clone))
            .catch(() => {});
        }
        return response;
      })
      .catch(() =>
        caches
          .match(request)
          .then(
            (cached) =>
              cached ||
              (isNav ? caches.match("/") : Response.error())
          )
      )
  );
});

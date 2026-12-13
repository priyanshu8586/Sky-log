"use strict";
const CACHE = "skylog-v11";
const SHELL = ["./", "index.html", "style.css?v=11", "script.js?v=11", "map.js?v=11", "vendor/leaflet/leaflet.css", "vendor/leaflet/leaflet.js", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith("skylog-") && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// App files and fonts: network first so updates arrive, cache when offline.
// Weather requests are left alone, so readings are never silently stale.
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  const ours = url.origin === self.location.origin || url.hostname.startsWith("fonts.g");
  if (event.request.method !== "GET" || !ours) return;
  // "no-cache" asks the server again instead of trusting the 10 minute browser cache
  const options = url.origin === self.location.origin ? { cache: "no-cache" } : undefined;
  event.respondWith(fetch(event.request, options).then((response) => {
    if (response.ok) {
      const copy = response.clone();
      caches.open(CACHE).then((c) => c.put(event.request, copy));
    }
    return response;
  }).catch(() => caches.match(event.request, { ignoreSearch: event.request.mode === "navigate" }).then((hit) => hit || Response.error())));
});

importScripts("config.js"); // APP_ID: one id, so a copied gift can't reuse another gift's cache name
const CACHE_VERSION = 17; // bump on every update; changing this file's bytes is what triggers the update
const CACHE = APP_ID + "-v" + CACHE_VERSION;
const FILES = ["./", "index.html", "splash.css", "splash.js", "config.js", "theme.js", "shell.js", "art.js", "catalog.js", "sushi.js", "stamps.js", "gemini.js", "ai.js", "places.js", "extras.js", "app.js", "style.css",
  "map.js", "map.css", "vendor/maplibre-gl-csp.js", "vendor/maplibre-gl-csp-worker.js", "vendor/maplibre-gl.css", "restaurants.json", "manifest.json",
  "icon-180.png", "icon-192.png", "icon-512.png",
  "fonts/besley.woff2", "fonts/sofia.woff2", "fonts/zen.woff2",
  "art/seal.svg", "art/stamper.svg", "art/wear.png", "art/paper-stamps-light.svg", "art/paper-stamps-dark.svg", "art/paper-form-light.svg",
  "art/paper-form-dark.svg", "art/paper-kind-light.svg", "art/paper-kind-dark.svg"];
const PREFIX = APP_ID + "-v";

// No skipWaiting: a new version takes over on the next open, never mid-use.
addEventListener("install", (e) => {
  // cache: "reload" so a stale HTTP cache can't be frozen into the new version
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))));
});

addEventListener("activate", (e) => {
  // Only this app's own old caches; the origin is shared with other gifts.
  e.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)))));
});

addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  // Open our cache by name: caches.match() would also search other gifts' caches.
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true }))
    .then((hit) => hit || fetch(e.request)));
});

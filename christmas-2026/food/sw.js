importScripts("config.js"); // APP_ID: one id, so a copied gift can't reuse another gift's cache name
const CACHE_VERSION = 10; // bump on every update; changing this file's bytes is what triggers the update
const CACHE = APP_ID + "-v" + CACHE_VERSION;
const FILES = ["./", "index.html", "splash.css", "splash.js", "config.js", "theme.js", "shell.js", "food.js", "art.js", "gemini.js", "best.js", "decide.js", "order.js", "year.js", "foodmap.js", "map.js", "app.js", "map.css", "fonts/fonts.css",
  "vendor/maplibre-gl.css", "vendor/maplibre-gl-csp.js", "vendor/maplibre-gl-csp-worker.js", "style.css", "manifest.json",
  "icon-180.png", "icon-192.png", "icon-512.png",
  "fonts/sansita-extrabold.woff2", "fonts/sansita-black.woff2", "fonts/asap.woff2", "fonts/OFL.txt"];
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

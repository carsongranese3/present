importScripts("config.js"); // APP_ID: one id, so a copied gift can't reuse another gift's cache name
const CACHE_VERSION = 25; // bump on every update; changing this file's bytes is what triggers the update
const CACHE = APP_ID + "-v" + CACHE_VERSION;
const FILES = ["./", "index.html", "splash.css", "splash.js", "config.js", "shell.js", "cards.js", "ai.js", "app.js", "theme.js", "style.css", "manifest.json",
  "icon-180.png", "icon-192.png", "icon-512.png",
  "fonts/archivo.woff2", "fonts/bowlby-one.woff2", "art/back.svg", "art/burst.svg", "art/card-baseball.svg", "art/card-basketball.svg",
  "art/card-football.svg", "art/card-hockey.svg", "art/card-other.svg", "art/card-pokemon.svg", "art/card-soccer.svg", "art/case.svg",
  "art/cover-baseball.svg", "art/cover-basketball.svg", "art/cover-football.svg", "art/cover-hockey.svg", "art/cover-other.svg",
  "art/cover-pokemon.svg", "art/cover-soccer.svg", "art/film.svg", "art/grid.svg", "art/head-baseball.svg", "art/head-basketball.svg",
  "art/head-football.svg", "art/head-hockey.svg", "art/head-other.svg", "art/head-pokemon.svg", "art/head-soccer.svg", "art/holder.svg",
  "art/inside.svg", "art/pack-baseball.svg", "art/pack-basketball.svg", "art/pack-football.svg", "art/pack-hockey.svg",
  "art/pack-other.svg", "art/pack-pokemon.svg", "art/pack-soccer.svg", "art/ring.svg", "art/stand.svg", "art/star-off.svg",
  "art/star-on.svg", "art/star.svg", "art/sticker.svg", "art/strip-baseball.svg", "art/strip-basketball.svg", "art/strip-football.svg",
  "art/strip-hockey.svg", "art/strip-other.svg", "art/strip-pokemon.svg", "art/strip-soccer.svg", "art/wall.svg"];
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

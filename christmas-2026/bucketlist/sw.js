importScripts("config.js"); // APP_ID: one id, so a copied gift can't reuse another gift's cache name
const CACHE_VERSION = 1; // bump on every update; changing this file's bytes is what triggers the update
const CACHE = APP_ID + "-v" + CACHE_VERSION;
const FILES = ["./", "index.html", "splash.css", "splash.js", "config.js", "theme.js", "shell.js", "gemini.js", "bucket.js", "ai.js", "ui.js", "map.js", "add.js", "trips.js", "app.js", "catalog.json", "photos.json", "art.js",
  "fonts/fonts.css", "fonts/bowlby-one.woff2", "fonts/cabin.woff2", "fonts/kalam.woff2", "fonts/OFL.txt",
  "art/adventures.svg", "art/beaches.svg", "art/big-events.svg", "art/books.svg", "art/camden-yards.svg", "art/capitols.svg", "art/card.svg", "art/castles.svg", "art/christmas-places.svg", "art/college-football.svg", "art/coors-field.svg", "art/countries.svg", "art/dates.svg", "art/drives.svg", "art/fenway-park.svg", "art/fitness.svg", "art/food-markets.svg", "art/food.svg", "art/game-nights.svg", "art/giving.svg", "art/golf-courses.svg", "art/halls-of-fame.svg", "art/hikes.svg", "art/holiday-traditions.svg", "art/islands.svg", "art/just-once.svg", "art/lakes.svg", "art/learn.svg", "art/lighthouses.svg", "art/make.svg", "art/mlb.svg", "art/mls.svg", "art/movies.svg", "art/music-venues.svg", "art/national-parks.svg", "art/natural-wonders.svg", "art/nba.svg", "art/nfl.svg", "art/nhl.svg", "art/oracle-park.svg", "art/pnc-park.svg", "art/restaurants.svg", "art/roadside.svg", "art/ski.svg", "art/sky-events.svg", "art/small-towns.svg", "art/states.svg", "art/strange-places.svg", "art/sweets.svg", "art/theaters.svg", "art/theme-parks.svg", "art/together.svg", "art/trains.svg", "art/us-art.svg", "art/us-cities.svg", "art/us-festivals.svg", "art/us-history.svg", "art/us-landmarks.svg", "art/us-more-museums.svg", "art/us-science.svg", "art/water-parks.svg", "art/wildlife-places.svg", "art/world-cities.svg", "art/world-landmarks.svg", "art/world-museums.svg", "art/wrigley-field.svg", "art/yours.svg", "art/zoos.svg",
  "map.css", "vendor/maplibre-gl.css", "vendor/maplibre-gl-csp.js", "vendor/maplibre-gl-csp-worker.js", "style.css", "manifest.json",
  "icon-180.png", "icon-192.png", "icon-512.png"];
const PREFIX = APP_ID + "-v";
const PHOTOS = APP_ID + "-photos-v" + 1; // saved as they are seen, and kept through updates; bump only when photos/ itself changes

// No skipWaiting: a new version takes over on the next open, never mid-use.
addEventListener("install", (e) => {
  // cache: "reload" so a stale HTTP cache can't be frozen into the new version
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))));
});

addEventListener("activate", (e) => {
  // Only this app's own old caches; the origin is shared with other gifts.
  e.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((k) => (k.startsWith(PREFIX) && k !== CACHE) || (k.startsWith(APP_ID + "-photos-v") && k !== PHOTOS)).map((k) => caches.delete(k)))));
});

addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  if (new URL(e.request.url).pathname.startsWith(new URL("photos/", registration.scope).pathname)) {
    e.respondWith(caches.open(PHOTOS).then(async (c) => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) e.waitUntil(c.put(e.request, res.clone()).catch(() => {})); // a full phone still shows it
      return res;
    }));
    return;
  }
  // Open our cache by name: caches.match() would also search other gifts' caches.
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true }))
    .then((hit) => hit || fetch(e.request)));
});

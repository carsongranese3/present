// Map core: MapLibre + OpenFreeMap with pins from a list of points. Nothing gift-specific, so another gift can copy it
// with map.css and vendor/. Needs vendor/maplibre-gl-csp.js loaded first.
// CSP: connect-src https://tiles.openfreemap.org (and https://nominatim.openstreetmap.org for lookupAddress); worker-src 'self'.
const MapCore = (() => {
  const TILES = "https://tiles.openfreemap.org/planet";
  const GLYPHS = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";
  const NOMINATIM = "https://nominatim.openstreetmap.org/search";
  const COLORS = {
    light: { land: "#F4F3EF", water: "#B9D9EA", road: "#FFFFFF", major: "#FBE3A6", edge: "#D3CFC4", text: "#3D4250", halo: "#FFFFFF", cluster: "#FFFFFF", clusterText: "#15171F", done: "#2C3A8C", ring: "#4C5366" },
    dark: { land: "#14303F", water: "#081C27", road: "#3A6072", major: "#6E7F62", edge: "#0F2C3A", text: "#E3DCCB", halo: "#0F2C3A", cluster: "#F3E9D4", clusterText: "#0F2C3A", done: "#2F9C86", ring: "#0F2C3A" }
  };
  const PIN = 36;   // CSS px; pin pictures are drawn at twice this

  const coord = (p) => p != null && Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;
  const geojson = (points) => ({ type: "FeatureCollection", features: points.filter(coord).map((p) => (
    { type: "Feature", geometry: { type: "Point", coordinates: [p.lng, p.lat] }, properties: { key: String(p.id), done: p.done ? 1 : 0 } })) });

  function style(c, points) {
    const line = (id, classes, color, widths, extra = {}) => ({ id, type: "line", source: "base", "source-layer": "transportation",
      filter: ["match", ["get", "class"], classes, true, false], layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": color, "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], ...widths] }, ...extra });
    const name = ["coalesce", ["get", "name:en"], ["get", "name:latin"], ["get", "name"]];
    const towns = (id, cls, minzoom, size) => ({ id, type: "symbol", source: "base", "source-layer": "place", minzoom,
      filter: ["==", ["get", "class"], cls], layout: { "text-field": name, "text-font": ["Noto Sans Regular"], "text-size": size },
      paint: { "text-color": c.text, "text-halo-color": c.halo, "text-halo-width": 1.5 } });
    return {
      version: 8, glyphs: GLYPHS,
      sources: {
        base: { type: "vector", url: TILES },
        pins: { type: "geojson", data: geojson(points), cluster: true, clusterRadius: 44, clusterMaxZoom: 13,
          clusterProperties: { done: ["+", ["get", "done"]] } }
      },
      layers: [
        { id: "land", type: "background", paint: { "background-color": c.land } },
        { id: "water", type: "fill", source: "base", "source-layer": "water", paint: { "fill-color": c.water } },
        { id: "waterway", type: "line", source: "base", "source-layer": "waterway", paint: { "line-color": c.water, "line-width": 1.2 } },
        line("road-small", ["minor", "service"], c.road, [12, 0.5, 14, 2.5, 18, 14], { minzoom: 12 }),
        line("road-mid", ["primary", "secondary", "tertiary", "trunk"], c.road, [6, 0.4, 12, 2.5, 18, 22], { minzoom: 6 }),
        line("road-major", ["motorway"], c.major, [4, 0.5, 12, 3.5, 18, 26], { minzoom: 4 }),
        towns("village", "village", 11, 12), towns("town", "town", 8, 13), towns("city", "city", 3, 15),
        // Pictures are made on the phone (see "styleimagemissing"), so groups and counts also work offline.
        { id: "clusters", type: "symbol", source: "pins", filter: ["has", "point_count"],
          layout: { "icon-allow-overlap": true, "icon-ignore-placement": true,
            "icon-image": ["concat", "group:", ["to-string", ["get", "point_count_abbreviated"]], ":",
              ["to-string", ["ceil", ["*", 8, ["/", ["get", "done"], ["get", "point_count"]]]]]] } },
        { id: "points", type: "symbol", source: "pins", filter: ["!", ["has", "point_count"]],
          layout: { "icon-allow-overlap": true, "icon-ignore-placement": true, "icon-image": ["case", ["==", ["get", "done"], 1], "pin-done", "pin-todo"] } }
      ]
    };
  }

  // A count in a circle, filled like a pie with the share that's done.
  function groupImage(text, eighths, c) {
    const s = 88, canvas = document.createElement("canvas"), g = canvas.getContext("2d");
    canvas.width = canvas.height = s;
    const disc = (r, color, from = 0, to = 2 * Math.PI) => { g.beginPath(); g.moveTo(s / 2, s / 2); g.arc(s / 2, s / 2, r, from, to); g.fillStyle = color; g.fill(); };
    disc(42, c.ring);
    disc(39, c.cluster);
    if (eighths > 0) disc(39, c.done, -Math.PI / 2, -Math.PI / 2 + (eighths / 8) * 2 * Math.PI);
    disc(27, c.cluster);
    g.fillStyle = c.clusterText;
    g.font = `700 ${text.length > 3 ? 22 : 28}px -apple-system, system-ui, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, s / 2, s / 2 + 2);
    return g.getImageData(0, 0, s, s);
  }

  // Default pin pictures: a ring, or a filled dot with a check. A gift passes its own pinImage(done).
  function dotImage(done, c) {
    const s = PIN * 2, canvas = document.createElement("canvas"), g = canvas.getContext("2d");
    canvas.width = canvas.height = s;
    g.beginPath(); g.arc(s / 2, s / 2, 24, 0, 2 * Math.PI);
    g.fillStyle = done ? c.done : c.cluster; g.fill();
    g.lineWidth = 6; g.strokeStyle = c.ring; g.stroke();
    if (done) { g.beginPath(); g.moveTo(24, 38); g.lineTo(33, 47); g.lineTo(50, 27); g.strokeStyle = "#fff"; g.lineWidth = 7; g.stroke(); }
    return canvas;
  }

  function lastView(key) {
    try {
      const v = JSON.parse(localStorage.getItem(key));
      return coord(v) && v.zoom >= 0 && v.zoom <= 22 ? v : null;
    } catch { return null; }
  }

  // { lat, lng } from the phone; rejects when refused (code 1) or not found.
  const locate = (highAccuracy = false) => new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("no location"));
    navigator.geolocation.getCurrentPosition((g) => resolve({ lat: g.coords.latitude, lng: g.coords.longitude }), reject, { enableHighAccuracy: highAccuracy, timeout: 15000, maximumAge: 60000 });
  });

  // Sends the address only. Call it only from a tap (Nominatim's rules: no search-as-you-type).
  // Resolves { lat, lng, label: the name it found } or null when nothing matches; rejects when offline or refused. The same address asked again
  // while waiting shares the request; a different one cancels the older lookup (it rejects), so its answer can't be
  // taken for the new one. The caller still checks its form is on screen with that address before using the point.
  let pending = null, nextLookup = 0;
  function lookupAddress(address) {
    const q = String(address ?? "").trim().slice(0, 300);
    if (!q) return Promise.resolve(null);
    if (pending?.q === q) return pending.promise;
    pending?.stop.abort();
    const stop = new AbortController(), mine = { q, stop };
    pending = mine;
    mine.promise = (async () => {
      const wait = Math.max(0, nextLookup - Date.now());   // at most one a second
      if (wait) await new Promise((r) => setTimeout(r, wait));
      stop.signal.throwIfAborted();
      nextLookup = Date.now() + 1100;
      const slow = setTimeout(() => stop.abort(), 15000);
      try {
        const res = await fetch(`${NOMINATIM}?format=jsonv2&limit=1&q=${encodeURIComponent(q)}`, { signal: stop.signal, credentials: "omit" });
        if (!res.ok) throw new Error("lookup " + res.status);
        const hit = (await res.json())?.[0];
        stop.signal.throwIfAborted();
        const at = { lat: Number(hit?.lat), lng: Number(hit?.lon) };
        return hit && coord(at) ? { ...at, label: String(hit.display_name ?? "") } : null;
      } finally { clearTimeout(slow); }
    })().finally(() => { if (pending === mine) pending = null; });
    return mine.promise;
  }

  // options: points [{ id, lat, lng, done }], viewKey (localStorage), dark, pinImage(done) → canvas 72×72,
  //          colors (override COLORS), onPick([ids]: every pin under the tap), onMove(), label (for VoiceOver), view { lat, lng, zoom } to open on.
  // Throws where the phone can't draw maps (no WebGL): keep a list beside it.
  function create(container, options = {}) {
    const c = { ...COLORS[options.dark ? "dark" : "light"], ...options.colors };
    const view = options.view ?? (options.viewKey && lastView(options.viewKey)) ?? { lat: 38.5, lng: -96, zoom: 3 };
    maplibregl.setWorkerUrl("vendor/maplibre-gl-csp-worker.js");
    const map = new maplibregl.Map({
      container, style: style(c, options.points ?? []), center: [view.lng, view.lat], zoom: view.zoom,
      minZoom: 1.5, maxZoom: 18, attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false, fadeDuration: 0
    });
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    map.getCanvas().setAttribute("aria-label", options.label ?? "Map. Arrow keys move it, plus and minus zoom.");

    map.on("styleimagemissing", (e) => {
      const id = e.id;
      if (map.hasImage(id)) return;
      if (id.startsWith("group:")) {
        const [, text, eighths] = id.split(":");
        map.addImage(id, groupImage(text, Number(eighths), c), { pixelRatio: 2 });
      } else {
        const canvas = (options.pinImage ?? ((done) => dotImage(done, c)))(id === "pin-done");
        map.addImage(id, canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height), { pixelRatio: 2 });
      }
    });

    // Offline the background stays plain; streets return with the internet.
    let failed = false;
    map.on("error", (e) => { if (e.sourceId === "base" || /openfreemap|fetch|NetworkError|Load failed/i.test(e.error?.message ?? "")) failed = true; else console.warn(e.error); });
    const online = () => { if (failed) { failed = false; map.getSource("base")?.setUrl(TILES); } };
    addEventListener("online", online);

    let dropped = null, you = null;
    map.on("click", "points", (e) => { if (!dropped) options.onPick?.([...new Set(e.features.map((f) => f.properties.key))]); });
    map.on("click", "clusters", async (e) => {
      if (dropped) return;
      const f = e.features[0];
      const zoom = await map.getSource("pins").getClusterExpansionZoom(f.properties.cluster_id);
      map.easeTo({ center: f.geometry.coordinates, zoom: zoom + 0.5 });   // MapLibre skips the motion under Reduce Motion
    });
    map.on("click", (e) => dropped?.move(e.lngLat));
    for (const layer of ["points", "clusters"]) {
      map.on("mouseenter", layer, () => { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", layer, () => { map.getCanvas().style.cursor = ""; });
    }
    map.on("moveend", () => {
      const at = map.getCenter().wrap();
      if (options.viewKey) try { localStorage.setItem(options.viewKey, JSON.stringify({ lat: at.lat, lng: at.lng, zoom: map.getZoom() })); } catch { /* not remembered */ }
      options.onMove?.();
    });

    const flyTo = (at, zoom = 14) => map.jumpTo({ center: [at.lng, at.lat], zoom: Math.max(zoom, map.getZoom()) });

    function removePin() { dropped?.marker.remove(); dropped = null; }

    // One pin the user places: drag it, tap the map, or focus it and use the arrow keys.
    function dropPin(at, onChange = () => {}, label = "Your pin. Arrow keys move it.") {
      removePin();
      const el = document.createElement("button");
      el.type = "button";
      el.className = "map-drop";
      el.setAttribute("aria-label", label);
      const start = coord(at) ? at : map.getCenter();
      const marker = new maplibregl.Marker({ element: el, draggable: true, anchor: "bottom" }).setLngLat([start.lng, start.lat]).addTo(map);
      const report = () => { const p = marker.getLngLat().wrap(); onChange({ lat: +p.lat.toFixed(6), lng: +p.lng.toFixed(6) }); };
      marker.on("dragend", report);
      el.addEventListener("keydown", (e) => {
        const step = { ArrowUp: [0, -10], ArrowDown: [0, 10], ArrowLeft: [-10, 0], ArrowRight: [10, 0] }[e.key];
        if (!step) return;
        e.preventDefault();
        e.stopPropagation();
        const px = map.project(marker.getLngLat());
        marker.setLngLat(map.unproject([px.x + step[0], px.y + step[1]]));
        report();
      });
      el.addEventListener("click", (e) => e.stopPropagation());
      dropped = { marker, move: (lngLat) => { marker.setLngLat(lngLat); report(); } };
      report();
      return el;
    }

    // Centers on the phone and marks it. Rejects when location is refused or not found.
    async function nearMe() {
      const at = await locate();
      if (!you) { const el = document.createElement("div"); el.className = "map-you"; you = new maplibregl.Marker({ element: el }); }
      you.setLngLat([at.lng, at.lat]).addTo(map);
      flyTo(at, 13);
      return at;
    }

    // The points inside what's on screen.
    function inView(points) {
      const b = map.getBounds();
      return points.filter((p) => coord(p) && b.contains([p.lng, p.lat]));
    }

    // A straight line through the points in order (a trip). Each step goes the short way round.
    function setLine(points) {
      const at = [];
      for (const q of points) at.push([at.length ? q.lng + 360 * Math.round((at.at(-1)[0] - q.lng) / 360) : q.lng, q.lat]);
      const data = { type: "Feature", geometry: { type: "LineString", coordinates: at }, properties: {} };
      const draw = () => {
        if (at.length < 2) return;
        map.addSource("trip", { type: "geojson", data });
        map.addLayer({ id: "trip", type: "line", source: "trip", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": c.trip ?? c.done, "line-width": 4, "line-dasharray": [1, 2] } }, "clusters");
      };
      map.isStyleLoaded() ? draw() : map.once("style.load", draw);
      if (!at.length) return;
      const b = at.reduce((box, q) => box.extend(q), new maplibregl.LngLatBounds(at[0], at[0]));
      map.fitBounds(b, { padding: 48, maxZoom: 9, animate: false });
    }

    return {
      map, setLine, flyTo, nearMe, inView, dropPin, removePin,
      setPoints: (points) => map.getSource("pins")?.setData(geojson(points)),
      destroy() { removeEventListener("online", online); removePin(); map.remove(); }
    };
  }

  return { create, lookupAddress, locate };
})();

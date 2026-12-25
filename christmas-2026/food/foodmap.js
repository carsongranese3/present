// Food map (F9). The map itself is map.js (the core shared with the sushi gift); pins here, and the same places as a list.

let maps = [];   // destroyed whenever the screen changes
const dropMaps = () => { maps.forEach((m) => m.destroy()); maps = []; };
const mapViewKey = () => LS_PREFIX + "mapView";
const isDark = () => (document.documentElement.dataset.theme ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark";

// The map in box, or null (with a line saying so) where the phone can't draw one.
const MAP_COLORS = { light: { land: "#F3F1FA", water: "#A9B8EE", road: "#FFFFFF", major: "#FFCB2E", edge: "#CFCBE6", text: "#25217A", halo: "#FFFFFF" },
  dark: { land: "#1D1A63", water: "#0E0C36", road: "#3A36A0", major: "#8C6F1C", edge: "#13104A", text: "#ECEBF7", halo: "#13104A" } };
function makeMap(box, options) {
  try {
    const dark = isDark(), m = MapCore.create(box, { dark, colors: MAP_COLORS[dark ? "dark" : "light"], ...options });
    maps.push(m);
    return m;
  } catch {
    box.classList.remove("mapbox");
    fill(box, p("The map can't be drawn on this phone."));
    return null;
  }
}

// Been: filled with a check. Want to try: an outline with a star. Shape, not only color.
function foodPin(done) {
  const c = document.createElement("canvas"), g = c.getContext("2d"), dark = isDark();
  c.width = c.height = 72;
  const ink = dark ? "#13104A" : "#25217A", paper = "#fff";
  g.beginPath();
  if (done) g.arc(36, 36, 28, 0, 2 * Math.PI);
  else { for (let i = 0; i < 20; i++) { const r = i % 2 ? 26 : 32, a = i * Math.PI / 10; g[i ? "lineTo" : "moveTo"](36 + r * Math.cos(a), 36 + r * Math.sin(a)); } g.closePath(); }
  g.fillStyle = done ? ink : paper; g.fill();
  g.lineWidth = 5; g.strokeStyle = done ? paper : ink; g.stroke();
  g.beginPath();
  if (done) {
    g.moveTo(23, 37); g.lineTo(32, 46); g.lineTo(50, 27);
    g.strokeStyle = paper; g.lineWidth = 8; g.lineCap = g.lineJoin = "round"; g.stroke();
  } else {
    for (let i = 0; i < 10; i++) { const r = i % 2 ? 8 : 19, a = -Math.PI / 2 + i * Math.PI / 5; g[i ? "lineTo" : "moveTo"](36 + r * Math.cos(a), 37 + r * Math.sin(a)); }
    g.closePath(); g.fillStyle = ink; g.fill();
  }
  return c;
}

// toWellFormed: a name from a file can hold half a character, which encodeURIComponent refuses.
const mapsLink = (place) => `https://maps.apple.com/?ll=${place.lat},${place.lng}&q=${encodeURIComponent(place.name.toWellFormed?.() ?? place.name)}`;
const pinState = (s) => [s.visits ? "Been" : isWant(s) ? "Want to try" : "No meals yet", s.place.closed ? "Closed" : ""].filter(Boolean).join(", ");

async function showMap() {
  await refreshStats();
  const all = [...stats.values()], labels = labelsFor(all.map((s) => s.place)), byName = (a, b) => labels.get(a.place.id).localeCompare(labels.get(b.place.id));
  const on = all.filter((s) => s.place.lat != null).sort(byName), off = all.filter((s) => s.place.lat == null).sort(byName);
  const card = el("div"), box = el("div", { className: "mapbox" });
  let map = null;
  const open = (id, move) => {
    const s = stats.get(id);
    if (!s || s.place.lat == null) return;
    const name = labels.get(id);
    fill(card, el("article", { className: `map-card ${boxColor(id)}` }, el("h2", { textContent: name, tabIndex: -1 }), p(pinState(s)),
      btn("\u2715", () => { fill(card); $("app").querySelector("h1").focus(); }, "close", { "aria-label": "Close" }),
      row(btn("Log a meal", go(startMeal, s.place), "primary"), btn("Details", go(showPlace, id), "quiet"),
        el("a", { className: "button", href: mapsLink(s.place), target: "_blank", rel: "noopener noreferrer", textContent: "Open in Maps" }))));
    say(`${name}, ${pinState(s)}`);
    if (move) map?.flyTo(s.place);
    card.scrollIntoView({ block: "nearest" });
    card.querySelector("h2").focus({ preventScroll: true });
  };
  const listOf = (title, rows, onclick, label) => rows.length ? [h2(title), el("ul", { className: "list boxes" }, ...rows.map((s) => el("li", {},
    placeBox(s, labels.get(s.place.id), pinState(s), () => onclick(s), label ? { "aria-label": label(s) } : {}))))] : null;
  show(showMap, topBar("Map", null, "map"),
    on.length ? [box, card] : all.length ? empty("No places on the map yet", "drink") : empty("No places yet", "drink", btn("Add a place to try", go(showPlaceForm), "primary")),
    listOf("Not on the map", off, (s) => guard(() => showPlaceForm(s.place.id, true)), (s) => `${labels.get(s.place.id)}, ${pinState(s)}. Add to the map`),
    listOf("On the map", on, (s) => open(s.place.id, true)),
    tabbar("map"));
  if (!on.length) return;
  let saved = false;
  try { saved = !!localStorage.getItem(mapViewKey()); } catch { /* storage blocked */ }
  map = makeMap(box, { points: on.map((s) => ({ id: s.place.id, lat: s.place.lat, lng: s.place.lng, done: s.visits > 0 })), viewKey: mapViewKey(),
    view: saved ? undefined : { lat: on[0].place.lat, lng: on[0].place.lng, zoom: 11 }, pinImage: foodPin, onPick: (id) => open(id, false), label: "Food map. Arrow keys move it, plus and minus zoom. The places are listed below." });
}

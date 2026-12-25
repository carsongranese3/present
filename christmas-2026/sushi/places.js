// Sushi Map screens: the map, the list, one place, adding or correcting a place. Data rules are in sushi.js, the map in map.js.

const mapUi = { sort: lsGet("sort") || "nearest", filter: "all", q: "", max: 50 };
const openMaps = [];   // destroyed whenever the screen changes (app.js show)
function closeMaps() { while (openMaps.length) openMaps.pop().destroy(); }
const isDark = () => (document.documentElement.dataset.theme ? document.documentElement.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches);
const MAP_VIEW = () => LS_PREFIX + "mapView";

// A sushi piece. Not visited: a plain outline. Visited: full color and a check, so color isn't the only sign.
function pinImage(done, dark = isDark()) {
  const c = document.createElement("canvas"), g = c.getContext("2d");
  c.width = c.height = 88;   // 44 px on the map
  g.scale(2, 2);
  g.lineJoin = g.lineCap = "round";
  const shape = (d, fill, line, width = 1.7) => { const p = new Path2D(d); if (fill) { g.fillStyle = fill; g.fill(p); } g.strokeStyle = line; g.lineWidth = width; g.stroke(p); };
  const off = dark ? ["#2e3358", "#c4c4da", "#c4c4da"] : ["#f4f1f6", "#625f73", "#625f73"];
  const on = dark ? ["#f7eedb", "#f5794f", "#171c3a", "#ffffff", "#8be0b2", "#12291f"] : ["#ffffff", "#e2603c", "#22305c", "#ffffff", "#1a6343", "#ffffff"];
  const [rice, fish, line] = done ? on : [off[0], off[0], off[1]];
  shape("M8 24q-1 9 4 9h20q5 0 4-9z", rice, line);
  shape("M6 25Q8 14 22 13T38 25q-3 2-6 1-10-3-20 0-3 1-6-1z", fish, line);
  shape("M14.500 16.500q2 3 0 7M21.500 15q2 3.500 0 7.500M28.500 16q2 3 .5 7", null, done ? on[3] : off[2], done ? 1.8 : 1.3);
  if (done) {
    shape("M35 6a7 7 0 1 0 .1 0z", on[4], on[3], 1.4);
    shape("M31.800 13.200l2.300 2.300 4-4.500", null, on[5], 2);
  }
  return c;
}

// The map in chart colors: MapCore draws them, this app picks them.
const CHART = {
  light: { land: "#e7dfe8", water: "#cfe1e1", park: "#cfe0cd", road: "#f8f4f9", major: "#f8f4f9", edge: "#9189ab", coast: "#22305c", text: "#1d2746", halo: "#e7dfe8",
    cluster: "#f8f3f7", clusterText: "#1d2746", done: "#e2603c", ring: "#22305c" },
  dark: { land: "#2e3358", water: "#133b48", park: "#22513f", road: "#565d8a", major: "#7078a6", edge: "#1f2344", coast: "#d8c9a4", text: "#f0e4c9", halo: "#2e3358",
    cluster: "#1d2446", clusterText: "#f0e4c9", done: "#f5794f", ring: "#e3d3ab" }
};

function newMap(box, options) {
  try {
    const dark = isDark(), colors = { ...CHART[dark ? "dark" : "light"], font: STAMP_FONT };
    const m = MapCore.create(box, { dark, colors, viewKey: MAP_VIEW(), pinImage, ...options });
    openMaps.push(m);
    return m;
  } catch {
    box.append(p("This phone can't draw the map. The list still works."));
    return null;
  }
}

async function loadPlaces() {
  await loadAll();
  const [list, settings] = await Promise.all([loadList(), get("settings", "settings")]);
  S.list = list;
  S.hidden = settings?.hidden ?? [];
  return mapPlaces(S.places, S.visits, list, S.hidden);
}

const rating = (r) => stars(Math.round(r * 10) / 10);
const locationError = (e) => (e?.code === 1 ? "Location is off for this app." : "Couldn't find you. Try again.");

// ---- the map ----
// A tapped pin gets a card over the chart; Details opens everything about the place.
function pinCard(x, close) {
  const head = h2(x.name);
  head.tabIndex = -1;
  return el("div", { className: "pin-card", role: "group", "aria-label": x.name },
    el("div", { className: "pin-head" }, head, iconBtn("close", "Close", close)),
    el("p", { className: "sub", textContent: fullAddress(x) }),
    el("p", {}, x.done ? (x.stats?.avg != null ? rating(x.stats.avg) : "Been") : "Not visited yet"),
    row(btn("Log a visit", go(() => startVisit({ placeId: x.placeId, osmId: x.osmId, placeName: x.name, city: x.city ?? "", address: x.address, lat: x.lat, lng: x.lng }, showMap)), "primary"),
      el("a", { className: "button", href: mapsLink(x), target: "_blank", rel: "noopener noreferrer", textContent: "Open in Maps" }),
      btn("Details", go(() => showPlace(x.id, showMap)))));
}

async function showMap() {
  const places = await loadPlaces();
  const status = p("", { role: "status", className: "sub" }), count = p("", { role: "status", className: "map-count" });
  const box = el("div", { className: "map-box" }), slot = el("div");
  let m = null;
  const recount = () => {
    const seen = m.inView(places), text = `${seen.filter((x) => x.done).length} of ${seen.length}`;
    if (count.dataset.text !== text) { count.dataset.text = text; fill(count, text, el("span", { className: "sr", textContent: " places on screen visited" })); }
  };
  const near = btn("Near me", async () => {
    const release = hold(near);
    status.textContent = "Finding you...";
    try { here = await (m ? m.nearMe() : MapCore.locate()); status.textContent = "Centered on you."; }
    catch (e) { status.textContent = locationError(e); }
    release();
  });
  near.prepend(svg("0 0 24 24", ICONS.near));
  const list = btn("List", go(() => showList())), add = btn("Add a place", go(() => showPlaceForm(null, showMap)));
  list.prepend(svg("0 0 24 24", ICONS.list));
  add.prepend(svg("0 0 24 24", ICONS.plus));
  const pick = (key) => {
    const x = places.find((y) => String(y.id) === key);
    if (!x) return;
    const card = pinCard(x, () => { fill(slot); m.map.getCanvas().focus(); });
    fill(slot, card);
    card.querySelector("h2").focus({ preventScroll: true });
  };
  show("mapscreen", el("header", { className: "cloth" }, el("div", { className: "head" }, h1("Sushi Map"), count, iconBtn("gear", "Settings", openSettings)),
    el("div", { className: "row chart-tools" }, near, list, add), status), box, tabbar("map"));
  m = newMap(box, { points: places, onPick: pick, onMove: () => recount() });
  box.append(slot);
  if (!m) return;
  m.map.once("idle", recount);
  recount();
}

// ---- the list ----
async function showList() {
  const places = await loadPlaces();
  let from = here;
  if (!from) try { const v = JSON.parse(localStorage.getItem(MAP_VIEW())); if (Number.isFinite(v?.lat) && Number.isFinite(v?.lng)) from = v; } catch { /* by name */ }
  const SORTS = [...(from ? [["nearest", "Nearest"]] : []), ["rating", "Rating"], ["recent", "Recent"], ["name", "Name"]], FILTERS = [["all", "All"], ["been", "Been"], ["notyet", "Not yet"]];
  if (!SORTS.some(([v]) => v === mapUi.sort)) mapUi.sort = from ? "nearest" : "name";   // nearest needs somewhere to measure from
  const ul = el("ul", { className: "visits", role: "list" }), count = p("", { role: "status", className: "sub" }), more = row();
  const pins = [false, true].map((done) => pinImage(done).toDataURL());
  const entry = (x) => el("li", {}, el("button", { type: "button", className: "with-pin", onclick: go(() => showPlace(x.id, showList)) },
    el("img", { src: pins[x.done ? 1 : 0], alt: "", width: 40, height: 40 }), el("strong", { textContent: x.name }),
    el("span", { className: "sub", textContent: whereabouts(x, S.list, here) }),
    el("span", { className: "been" }, x.done ? "Been" : "Not yet", x.stats?.avg != null ? " " : null, x.stats?.avg != null ? rating(x.stats.avg) : null)));
  const draw = (focusFrom = null) => {
    const found = listPlaces(places, { q: mapUi.q, filter: mapUi.filter, sort: mapUi.sort, from: here ?? from });
    fill(ul, ...found.slice(0, mapUi.max).map(entry));
    count.textContent = plural(found.length, "place");
    fill(more, found.length > mapUi.max ? btn("Show more", () => { const n = mapUi.max; mapUi.max += 50; draw(n); }) : null);
    if (focusFrom != null) ul.children[focusFrom]?.querySelector("button").focus();
  };
  const search = el("input", { type: "text", id: "find", value: mapUi.q, autocomplete: "off", enterKeyHint: "search", placeholder: "Name or city" });
  let wait;
  search.oninput = () => { mapUi.q = search.value; mapUi.max = 50; clearTimeout(wait); wait = setTimeout(draw, 150); };
  const chooser = (title, options, key, label) => {
    const b = btn(label(), () => {
      const d = el("dialog", { className: "sheet", "aria-label": title }, el("h2", { textContent: title }),
        ...options.map(([v, t]) => btn(t, () => {
          mapUi[key] = v; mapUi.max = 50;
          if (key === "sort") lsSet("sort", v);
          d.close(); b.textContent = label(); draw();
        }, "look", { "aria-pressed": String(mapUi[key] === v) })), btn("Close", () => d.close()));
      d.addEventListener("close", () => { d.remove(); b.focus(); });
      document.body.append(d);
      d.showModal();
    });
    return b;
  };
  const name = (options, v) => options.find(([x]) => x === v)[1];
  show("plain places", el("header", { className: "cloth" }, el("div", { className: "head" }, h1("Places"), iconBtn("map", "Back to the map", go(showMap))),
    el("label", { className: "sr", htmlFor: "find", textContent: "Name or city" }), search),
    el("div", { className: "list-bar" }, chooser("Sort", SORTS, "sort", () => `Sort: ${name(SORTS, mapUi.sort)}`), chooser("Filter", FILTERS, "filter", () => `Filter: ${name(FILTERS, mapUi.filter)}`), count),
    ul, more, tabbar("map"));
  draw();
  onHere(ul, () => { if (!ul.contains(document.activeElement)) draw(); });
  if (here) freshHere();
}

// ---- one place ----
const forUrl = (t) => encodeURIComponent(t.toWellFormed?.() ?? t);   // a name from a file can hold half a character, which encodeURIComponent refuses
const mapsLink = (x) => `https://maps.apple.com/?q=${forUrl(x.name)}` +
  (x.lat != null ? `&ll=${x.lat},${x.lng}` : `&address=${forUrl(fullAddress(x))}`);

async function showPlace(key, back = showMap) {
  const places = await loadPlaces();
  const x = places.find((y) => y.id === key) ?? places.find((y) => y.osmId === key);   // a listed place gets its own id once saved
  if (!x) return back();
  const saved = S.places.find((y) => y.id === x.placeId);
  const visits = x.stats?.visits ?? [], photos = (await Promise.all(visits.map((v) => photosOf(v.id)))).flat();
  const again = () => showPlace(key, back);
  const hide = async () => {
    try {
      await writeSettings((cur) => ({ ...cur, hidden: [...new Set([...(cur.hidden ?? []), x.osmId])], updatedAt: new Date().toISOString() }));
      markChanged();
    } catch { return; }
    await back();
  };
  const remove = async () => {
    if (!(await confirmBox(`Remove ${x.name}?`, "Remove", "Keep"))) return;
    try { await del("places", x.placeId); markChanged(); } catch { return; }
    await back();
  };
  show("plain", topBar(back), h1(x.name),
    x.address || x.city ? p(fullAddress(x)) : null,
    x.done ? null : p("Not visited yet", { className: "sub" }),
    x.lat == null ? p("Not on the map", { className: "sub" }) : null,
    row(btn("Log a visit", go(() => startVisit({ placeId: x.placeId, osmId: x.osmId, placeName: x.name, city: x.city ?? "", address: x.address, lat: x.lat, lng: x.lng }, again)), "primary"),
      el("a", { className: "button", href: mapsLink(x), target: "_blank", rel: "noopener noreferrer", textContent: "Open in Maps" })),
    x.stats?.avg != null ? el("p", { className: "best" }, "Average ", rating(x.stats.avg)) : null,
    x.stats?.best ? el("p", { className: "best" }, `Best: ${label(x.stats.best.kindId)} `, stars(x.stats.best.rating)) : null,
    visits.length ? h2(plural(visits.length, "visit")) : null,
    visits.length ? visitList(visits, again) : null,
    photoStrip(photos),
    row(saved ? btn("Correct details", go(() => showPlaceForm(saved, again))) : null,
      !x.done && x.osmId ? btn("Hide this place", go(hide), "danger") : null,
      !x.done && !x.osmId && saved ? btn("Remove this place", go(remove), "danger") : null),
    tabbar("map"));
}

// ---- where a new or corrected place is ----
// spot: { lat, lng } (nulls when none), changed in place. address: () → text, for the address lookup.
function locationPicker(spot, onChange, address = null) {
  const note = p("", { role: "status", className: "sub" }), buttons = row(), mapBox = el("div", { className: "pin-box", hidden: true });
  let m = null;
  const set = (at, text) => {
    spot.lat = at?.lat ?? null; spot.lng = at?.lng ?? null;
    note.textContent = text;
    onChange();
    draw();
  };
  const closeMap = () => {
    if (m) { m.destroy(); openMaps.splice(openMaps.indexOf(m), 1); m = null; }
    mapBox.replaceChildren();
    mapBox.hidden = true;
  };
  const openPin = () => {
    mapBox.hidden = false;
    if (!m) m = newMap(mapBox, { points: [], viewKey: null, label: "Map for the pin. Tap to place it.",
      view: spot.lat != null ? { ...spot, zoom: 16 } : here ? { ...here, zoom: 15 } : undefined, onPick: null });
    if (!m) return;
    if (spot.lat != null) m.flyTo(spot, 16);
    let ready = false;   // the pin starts at the map's center, which isn't a place the user chose
    m.dropPin(spot.lat != null ? spot : null, (at) => { if (!ready) return; spot.lat = at.lat; spot.lng = at.lng; note.textContent = "Pin placed. Drag it, tap the map, or use the arrow keys."; onChange(); draw(); });
    ready = true;
    mapBox.scrollIntoView({ block: "nearest" });
  };
  // Call at the tap; the result says whether a late answer is no longer wanted: the form is gone, or another spot or place was picked since.
  const watch = () => { const { lat, lng } = spot; return () => !note.isConnected || !!note.closest("[hidden]") || spot.lat !== lat || spot.lng !== lng; };
  const near = btn("Use my location", async () => {
    const release = hold(near), late = watch();
    note.textContent = "Finding you...";
    try { here = await MapCore.locate(true); if (!late()) { closeMap(); set(here, "Location added."); } else if (note.textContent === "Finding you...") note.textContent = ""; }
    catch (e) { if (!late()) note.textContent = locationError(e) + " You can still save."; }
    release();
  });
  const pin = btn("Drop a pin", () => { openPin(); if (spot.lat == null) note.textContent = "Tap the map to place the pin."; mapBox.querySelector(".map-drop")?.focus({ preventScroll: true }); });
  let looked = null;   // the spot the last lookup gave
  const look = address ? btn("Look up address", async () => {
    const q = address().trim();
    if (!q) { note.textContent = "Type the address first."; return; }
    const release = hold(look), late = watch(), looking = "Looking it up with OpenStreetMap...";
    note.textContent = looking;
    // A late answer is dropped if this form is gone or its address has changed since the tap.
    const stale = () => late() || address().trim() !== q;
    try {
      const at = await MapCore.lookupAddress(q);
      if (stale()) { if (note.textContent === looking) note.textContent = ""; }
      else if (at) { looked = at; set(at, "Found. Drag the pin if it's off."); openPin(); }
      else {
        if (looked && spot.lat === looked.lat && spot.lng === looked.lng) { closeMap(); set(null, ""); }   // that was another address's spot
        openPin(); note.textContent = "Address not found. Tap the map to place the pin.";
      }
    } catch { if (!stale()) note.textContent = "Couldn't look it up. Check the internet, or place the pin by hand."; }
    release();
  }) : null;
  const gone = btn("Remove location", () => { closeMap(); set(null, "Location removed."); pin.focus(); });
  const draw = () => { gone.hidden = spot.lat == null; };
  fill(buttons, near, pin, look, gone);
  draw();
  return Object.assign(el("div", { className: "where-picker" }, buttons, note, mapBox), { refresh: draw });
}

// ---- add a place the list is missing, or correct a saved one ----
const ADD_KEY = () => LS_PREFIX + "addPlace";
function readAddDraft() {
  const blankPlace = { name: "", city: "", address: "", lat: null, lng: null };
  try {
    const d = JSON.parse(localStorage.getItem(ADD_KEY()));
    for (const k of ["name", "city", "address"]) if (typeof d[k] === "string") blankPlace[k] = d[k].slice(0, 200);
    if (Number.isFinite(d.lat) && Number.isFinite(d.lng) && Math.abs(d.lat) <= 90 && Math.abs(d.lng) <= 180) Object.assign(blankPlace, { lat: d.lat, lng: d.lng });
  } catch { /* none, or damaged: start empty */ }
  return blankPlace;
}

async function showPlaceForm(saved, back = showMap) {
  const places = await loadPlaces();
  const d = saved ? { name: saved.name, city: saved.city ?? "", address: saved.address ?? "", lat: saved.lat ?? null, lng: saved.lng ?? null } : readAddDraft();
  const keep = () => { if (!saved) try { localStorage.setItem(ADD_KEY(), JSON.stringify(d)); } catch { /* not kept */ } };
  const drop = () => { try { localStorage.removeItem(ADD_KEY()); } catch { /* nothing kept */ } };
  const inputs = {}, err = p("", { className: "error", role: "alert" });
  const field = (key, labelText, max) => {
    const input = inputs[key] = el("input", { type: "text", id: "place-" + key, value: d[key], maxLength: max, autocomplete: "off" });
    input.oninput = () => { d[key] = input.value; err.textContent = ""; input.removeAttribute("aria-invalid"); keep(); };
    return [el("label", { htmlFor: input.id, textContent: labelText }), input];
  };
  const fields = [...field("name", "Name", LIMITS.name), ...field("city", "City (optional)", LIMITS.city), ...field("address", "Address (optional)", 200)];
  const picker = locationPicker(d, keep, () => fullAddress(d));
  const ai = !saved && hasAI() ? aiPlaceBox((found) => {
    for (const k of ["name", "address", "city"]) if (found[k]) { d[k] = inputs[k].value = found[k]; }
    keep();
  }) : null;
  const save = btn("Save", async () => {
    if (save.disabled) return;
    const name = d.name.trim(), city = blank(d.city);
    if (!name) { err.textContent = "Type the place's name."; inputs.name.setAttribute("aria-invalid", "true"); inputs.name.focus(); return; }
    // Only a changed name or city is checked, so two places from an old file stay editable.
    const changed = !saved || norm(name) !== norm(saved.name) || norm(city) !== norm(saved.city);
    if (changed && S.places.some((x) => x.id !== saved?.id && norm(x.name) === norm(name) && norm(x.city) === norm(city))) {
      err.textContent = "A place with that name is already saved."; inputs.name.setAttribute("aria-invalid", "true"); inputs.name.focus(); return;
    }
    save.disabled = true;
    if (!saved) {   // already on the list: by where it is, or by its name and city
      const near = d.lat != null ? nearbyPlace(d, places) : null;
      const same = near ?? places.find((x) => !x.placeId && city && norm(x.name) === norm(name) && norm(x.city) === norm(city));
      if (same && (await confirmBox(`${same.name} is ${near ? "listed within 100 m" : "already listed in that city"}. Use that one?`, "Use it", "Add mine"))) { drop(); return guard(() => showPlace(same.id, back)); }
      if (same && !$("confirm").returnValue) { save.disabled = false; save.focus(); return; }   // closed with Escape: neither
    }
    const now = new Date().toISOString();
    const rec = { ...(saved ?? { id: crypto.randomUUID(), osmId: null, note: null, createdAt: now }), name, city, address: blank(d.address), lat: d.lat, lng: d.lng, updatedAt: now };
    try {
      if (!validateRecord("places", rec)) throw new Error("bad place");
      await put("places", rec);
    } catch { save.disabled = false; err.textContent = "Couldn't save. What you typed is kept."; return; }
    markChanged();
    drop();
    await guard(() => (saved ? back() : showPlace(rec.id, back)));
  }, "primary");
  const cancel = btn("Cancel", go(async () => {
    if (!saved && (d.name.trim() || d.address.trim()) && !(await confirmBox("Discard this place?", "Discard", "Keep editing"))) return;
    drop();
    await back();
  }));
  show("form", el("div", { className: "top" }, h1(saved ? "Correct details" : "Add a place")), ai, ...fields, picker, err, el("div", { className: "bar" }, cancel, save));
}

// ---- Settings: hidden places ----
async function drawHidden() {
  const box = $("hidden-list");
  const [settings, list] = await Promise.all([get("settings", "settings"), loadList()]);
  const hidden = settings?.hidden ?? [], byId = new Map(list.map((r) => [r.osmId, r]));
  fill(box, ...hidden.map((id) => {
    const r = byId.get(id), name = r ? [r.name, r.city].filter(Boolean).join(", ") : "A place no longer listed";
    return el("li", {}, p(name), btn("Show again", async () => {
      try { await writeSettings((cur) => ({ ...cur, hidden: (cur.hidden ?? []).filter((h) => h !== id), updatedAt: new Date().toISOString() })); markChanged(); } catch { return; }
      await drawHidden();
      ($("hidden-list").querySelector("button") ?? $("set-hidden")).focus();
      $("hidden-status").textContent = `${name} is shown again.`;
    }, "", { "aria-label": `Show ${name} again` }));
  }));
  $("hidden-none").hidden = hidden.length > 0;
}

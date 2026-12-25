// The Map tab and trips. The map itself is map.js (the core shared with the sushi and food gifts).
const mapViewKey = () => LS_PREFIX + "mapView";

// Pins on the same spot: ask which.
function whichOne(ids, fn) {
  if (ids.length === 1) return fn(ids[0]);
  const d = sheet("Which one?", el("div", { className: "stack" }, ...ids.map((id) => btn(ix.items.get(id).name, () => { d.close(); fn(id); }))));
}
async function showMap() {
  await refresh();
  const me = screen("map", showMap), box = el("div", { className: "mapbox" }), card = el("div", { className: "map-card" }), status = p("", "small", { role: "status" });
  current = me;
  if (!allPeople(ix).includes(ui.mapPerson)) ui.mapPerson = null;   // the name was taken off since
  const NONE = { id: "none", name: "On their own" }, listsOf = (i) => { const ls = listsWith(ix, i.id); return ls.length ? ls : [NONE]; };
  const shown = (i) => (!ui.mapLists || listsOf(i).some((l) => ui.mapLists.has(l.id))) && (!ui.mapPerson || isWith(ix, i.id, ui.mapPerson));
  const all = [...ix.items.values()].filter((i) => hasPlace(i) && (isPicked(ix, i.id) || isDone(ix, i.id))), on = all.filter(shown).sort(byName);
  const open = (id, move) => {
    const i = ix.items.get(id);
    fill(card, el("article", { className: "offer" }, h2(i.name), p([i.city, isDone(ix, id) ? "Done" : "To do"].filter(Boolean).join(", ")),
      row(isDone(ix, id) ? null : btn("Check off", () => checkOff(id), "primary"), btn("Details", go(showItem, id, me)), el("a", { className: "button", href: mapsLink(i), target: "_blank", rel: "noopener noreferrer", textContent: "Open in Maps" }), btn("Close", () => fill(card)))));
    say(i.name);
    if (move) { map?.flyTo(i, i.area ? 4 : 12); box.scrollIntoView({ block: "nearest" }); }
  };
  const pick = (ids) => whichOne(ids, (id) => open(id, false));
  const lists = [...new Set(all.flatMap(listsOf))].sort(byName), names = allPeople(ix), filters = !!ui.mapLists + !!ui.mapPerson;
  const filter = btn(filters ? `Filter (${filters})` : "Filter", () => {
    const on = new Set(ui.mapLists ?? lists.map((l) => l.id));
    const d = sheet("Filter", names.length ? field("map-who", "Who with", select([[null, "Anyone"], ...names.map((n) => [n, n])], ui.mapPerson, (v) => { ui.mapPerson = v; })) : null,
      el("fieldset", {}, el("legend", { textContent: "Lists" }), ...lists.map((l) => el("label", { className: "tick" }, el("input", { type: "checkbox", checked: on.has(l.id), onchange: (e) => { e.target.checked ? on.add(l.id) : on.delete(l.id); } }), l.name))));
    d.addEventListener("close", () => { ui.mapLists = lists.every((l) => on.has(l.id)) ? null : on; again(); });
  });
  const near = btn("Near me", async () => { status.textContent = "Finding where you are..."; try { await map.nearMe(); status.textContent = ""; } catch (e) { status.textContent = e?.code === 1 ? "Location is off." : "Couldn't find where you are."; } });
  show(me, topBar("Map"), row(btn("Trips", go(showTrips), "primary"), all.length ? [filter, near] : null), status,
    all.length ? [box, card, p(`${on.filter((i) => isDone(ix, i.id)).length} of ${on.length} done`, "strong"), el("details", { className: "more" }, el("summary", { textContent: "List" }), el("ul", { className: "plain" }, ...on.map((i) => el("li", {}, btn(i.name, () => open(i.id, true), "link"), el("small", { textContent: isDone(ix, i.id) ? "Done" : "To do" })))))]
      : empty("No places on your list yet", btn("Explore", go(showExplore), "primary")), tabbar("map"));
  const map = all.length ? makeMap(box, { points: on.map((i) => ({ id: i.id, lat: i.lat, lng: i.lng, done: isDone(ix, i.id) })), viewKey: mapViewKey(), onPick: pick, label: "Map of your list. Arrow keys move it, plus and minus zoom. The same places are in List below." }) : null;
}

// ---------- Trips ----------
const tripDates = (t) => (t.start ? dayText(t.start) + (t.end && t.end !== t.start ? ` to ${dayText(t.end)}` : "") : t.end ? `Until ${dayText(t.end)}` : "");
async function showTrips() {
  await refresh();
  const me = screen("trips", showTrips);
  current = me;
  const trips = [...ix.trips].sort((a, b) => (b.start ?? "9").localeCompare(a.start ?? "9") || b.createdAt.localeCompare(a.createdAt));
  show(me, topBar("Trips", () => showMap()), trips.length ? [row(btn("New trip", go(showTripForm, null, me), "primary")), el("ul", { className: "cards" }, ...trips.map((t) => {
    const things = t.itemIds.filter((id) => ix.items.has(id)), done = things.filter((id) => isDone(ix, id)).length;
    return el("li", {}, el("button", { type: "button", className: "card", onclick: go(showTrip, t.id, me) }, el("strong", { textContent: tripName(t) }),
      el("small", { textContent: [tripDates(t), plural(t.stops.length, "city", "cities"), things.length ? `${done} of ${things.length} done` : ""].filter(Boolean).join(", ") })));
  }))] : empty("No trips yet", btn("New trip", go(showTripForm, null, me), "primary")), tabbar("map"));
}

// Towns the app knows without the internet: the catalog's cities, then the town of anything in it.
function knownTowns() {
  const out = new Map(), items = [...ix.items.values()].filter((i) => hasPlace(i) && i.city && !i.area && / to | and /.test(i.city) === false);
  for (const i of items.filter((x) => x.isCity).concat(items)) if (!out.has(fold(i.city))) out.set(fold(i.city), { name: i.city, lat: i.lat, lng: i.lng });
  return [...out.values()].sort(byName);
}
async function showTripForm(id, back) {
  await refresh();
  const old = id ? ix.trips.find((t) => t.id === id) : null, towns = knownTowns(), err = p("", "error", { role: "alert" }), status = p("", "small", { role: "status" });
  if (id && !old) return back();
  let stops = [...(old?.stops ?? [])];
  const list = el("ol", { className: "stops" }), found = el("div", { className: "stack" });
  const name = textBox(old?.name, LIMITS.trip, () => {}), start = el("input", { type: "date", value: old?.start ?? "" }), end = el("input", { type: "date", value: old?.end ?? "" });
  const put = (s) => {
    if (stops.length >= LIMITS.stops) { status.textContent = `${LIMITS.stops} cities is the most.`; return; }
    stops.push({ name: s.name, lat: s.lat, lng: s.lng });
    city.value = ""; status.textContent = err.textContent = ""; fill(found); draw(); say(`${s.name} added`); city.focus();
  };
  const move = (n, by) => { [stops[n], stops[n + by]] = [stops[n + by], stops[n]]; draw(); list.children[n + by].querySelector(by < 0 ? ".up" : ".dn").focus(); };
  function draw() {
    const label = where?.querySelector("label");
    if (label) label.textContent = stops.length ? "Add a city" : "Where to?";
    fill(list, ...stops.map((s, n) => {
      const li = el("li", {}, el("span", { className: "grip", "aria-hidden": "true" }, "\u2807"), el("strong", { textContent: s.name }),
        n ? iconBtn("up", `Move ${s.name} up`, () => move(n, -1), "up") : null, n < stops.length - 1 ? iconBtn("down", `Move ${s.name} down`, () => move(n, 1), "dn") : null,
        iconBtn("remove", `Remove ${s.name}`, () => { stops.splice(n, 1); draw(); city.focus(); }));
      li.stop = s;
      return li;
    }));
  }
  // Drag by the grip: the row trades places as it passes the middle of another. The buttons do the same.
  list.onpointerdown = (e) => {
    if (!e.target.closest(".grip")) return;
    const li = e.target.closest("li");
    e.preventDefault();
    li.classList.add("held");
    const moveTo = (ev) => {
      const over = [...list.children].find((x) => { const r = x.getBoundingClientRect(); return x !== li && ev.clientY > r.top && ev.clientY < r.bottom; });
      if (!over) return;
      const r = over.getBoundingClientRect(), after = ev.clientY > r.top + r.height / 2;
      if (after !== (over.nextSibling === li) || !after) list.insertBefore(li, after ? over.nextSibling : over);
    };
    const drop = () => { removeEventListener("pointermove", moveTo); removeEventListener("pointerup", drop); removeEventListener("pointercancel", drop); stops = [...list.children].map((x) => x.stop); draw(); };
    addEventListener("pointermove", moveTo); addEventListener("pointerup", drop); addEventListener("pointercancel", drop);
  };
  const city = onEnter(textBox("", LIMITS.city, () => {
    const q = fold(city.value), hits = q.length < 2 ? [] : towns.filter((t) => fold(t.name).startsWith(q)).concat(towns.filter((t) => !fold(t.name).startsWith(q) && fold(t.name).includes(" " + q))).slice(0, 5);
    fill(found, ...hits.map((t) => btn(t.name, () => put(t))), q.length > 2 && !hits.some((t) => fold(t.name) === q) ? btn(`Look up "${clean(city.value)}"`, look) : null);
  }), () => { const first = found.querySelector("button"); first?.click(); });
  let looking = false;
  async function look() {
    if (looking) return;
    looking = true;
    try { await lookUp(); } finally { looking = false; }
  }
  async function lookUp() {
    const typed = clean(city.value), mine = token;
    status.textContent = "Looking it up...";
    let hit = null;
    try { hit = await MapCore.lookupAddress(typed); } catch { if (token === mine) status.textContent = "Couldn't look it up. Check the internet."; return; }
    if (token !== mine || clean(city.value) !== typed) return;
    status.textContent = hit ? "" : `Couldn't find "${typed}".`;
    if (hit && await confirmBox(`Use ${hit.label}?`, "Use it", "No")) put({ name: typed, lat: hit.lat, lng: hit.lng });
  }
  const where = field("t-city", "Where to?", city);
  const save = btn("Save", async () => {
    save.disabled = true;
    try { const saved = await saveTrip(id, { name: name.value, stops, start: start.value || null, end: end.value || null }); guard(() => showTrip(saved, () => showTrips())); }
    catch (e) { err.textContent = friendly(e); save.disabled = false; }
  }, "primary");
  show(() => showTripForm(id, back), topBar(old ? "Edit trip" : "New trip", leaveForm(back, () => [stops, name.value, start.value, end.value, clean(city.value)])), list, where, found, status,
    field("t-name", "Name", name), field("t-start", "From", start), field("t-end", "To", end), err, el("div", { className: "bar" }, save));
  draw();
}

const FEW = 6;   // suggestions shown before "Show all"
async function showTrip(id, back = () => showTrips(), opened = new Set()) {
  await refresh();
  const t = ix.trips.find((x) => x.id === id);
  if (!t) return back();
  const me = screen("trip" + id, () => showTrip(id, back, opened)), plan = tripPlan(ix, t), things = t.itemIds.map((x) => ix.items.get(x)).filter(Boolean), done = things.filter((i) => isDone(ix, i.id)).length;
  current = me;
  const off = (i) => { const b = iconBtn("minus", `Take ${i.name} off the trip`, () => change(() => takeOffTrip(id, i.id)), "pick on"); b.dataset.key = "t" + i.id; return b; };
  const add = (i) => { const b = iconBtn("plus", `Add ${i.name} to the trip`, () => change(() => addToTrip(id, i.id)), "pick"); b.dataset.key = "t" + i.id; return b; };
  const line = (x) => milesText(x.miles) + (x.leg === undefined ? "" : " off the line");
  const part = (key, title, xs) => {
    if (!xs.length) return null;
    const few = xs.length > FEW + 2 && !opened.has(key) ? xs.slice(0, FEW) : xs;
    return [el("h3", { textContent: title }), el("ul", { className: "items" }, ...few.map((x) => itemRow(x.item, { line: line(x), more: add(x.item) }))), few !== xs ? row(btn(`Show all ${xs.length}`, () => { opened.add(key); again(); })) : null];
  };
  const place = (key, title, x) => (x.on.length || x.picked.length || x.nearby.length ? [h2(title), x.on.length ? el("ul", { className: "items" }, ...x.on.map((o) => itemRow(o.item, { line: line(o), more: off(o.item) }))) : null, part(key + "p", "On My List", x.picked), part(key + "n", "Also nearby", x.nearby)] : key[0] === "s" ? [h2(title), p(`Nothing within ${t.miles} miles.`, "small")] : null);
  const box = el("div", { className: "mapbox" });
  show(me, topBar(tripName(t), back), tripDates(t) ? p(tripDates(t)) : null, things.length ? p(`${done} of ${things.length} done`, "strong") : null, box,
    row(btn("Edit trip", go(showTripForm, id, me)), btn("Add something else", () => tripSearch(t))),
    segment("How far", MILES.map((m) => [m, `${m} mi`]), t.miles, (miles) => change(() => saveTrip(id, { miles }))),
    ...plan.stops.flatMap((s, n) => [place("s" + n, s.stop.name, s), plan.legs[n] ? place("l" + n, `On the way to ${t.stops[n + 1].name}`, plan.legs[n]) : null]),
    plan.other.length ? [h2("Other stops"), el("ul", { className: "items" }, ...plan.other.map((i) => itemRow(i, { more: off(i) })))] : null,
    row(btn("Delete trip", async () => {
      if (!(await confirmBox(`Delete ${tripName(t)}? Everything on it stays on your list.`, "Delete", "Keep"))) return;
      try { await deleteTrip(id); notice = "Trip deleted."; } catch { return again(); }
      guard(() => showTrips());
    }, "danger")), tabbar("map"));
  const map = makeMap(box, { points: things.filter(hasPlace).map((i) => ({ id: i.id, lat: i.lat, lng: i.lng, done: isDone(ix, i.id) })), label: "Map of the trip. Everything on it is listed below.", onPick: (ids) => whichOne(ids, (id) => guard(() => showItem(id, me))) });
  map?.setLine(t.stops);
}
function tripSearch(t) {
  const out = el("ul", { className: "items" }), box = el("input", { type: "search", autocomplete: "off", oninput: () => fill(out, ...search(ix, box.value, 20).items.filter((i) => !t.itemIds.includes(i.id)).map((i) => el("li", { className: "item" }, el("button", { type: "button", className: "what", onclick: () => { d.close(); change(() => addToTrip(t.id, i.id)); } }, el("span", {}, el("strong", { textContent: i.name }), el("small", { textContent: i.city ?? "" }))))) ) });
  const d = sheet("Add something else", field("trip-search", "Search", box), out);
}

// Food app screens. Rules and storage are in food.js, the drawings in art.js.

function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith("aria-") || k === "role" || k === "list" ? e.setAttribute(k, v) : (e[k] = v);
  e.append(...real(kids));
  return e;
}
const real = (kids) => kids.flat().filter((k) => k !== null && k !== undefined && k !== false && k !== "");
const btn = (text, onclick, className = "", props = {}) => el("button", { type: "button", textContent: text, onclick, className, ...props });
const row = (...kids) => el("div", { className: "row" }, ...kids);
const p = (text, className = "", props = {}) => el("p", { textContent: text, className, ...props });
const h2 = (text) => el("h2", { textContent: text });
const fill = (box, ...kids) => box.replaceChildren(...real(kids));
const friendly = (e) => (e?.constructor === Error ? e.message : "Couldn't save. What you entered is still here.");

const ICONS = {
  up: "M12 19V5M6 11l6-6 6 6", down: "M12 5v14M6 13l6 6 6-6", again: "M20 11a8 8 0 1 0-2.3 6.3M20 4v7h-7", remove: "M6 6l12 12M18 6 6 18",
  decide: "M5.07 5.69L15.16 3.17A2.6 2.6 0 0 1 18.31 5.07L20.83 15.16A2.6 2.6 0 0 1 18.93 18.31L8.84 20.83A2.6 2.6 0 0 1 5.69 18.93L3.17 8.84A2.6 2.6 0 0 1 5.07 5.69zM7.51 9.31h.01M14.69 7.51h.01M12 12h.01M9.31 16.49h.01M16.49 14.69h.01",   // a tilted die
  places: "M5 3h14v18H5zM5 8.5h14M9 8.5v3h6v-3",
  plus: "M12 5v14M5 12h14",
  map: "M9 4L3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14",
  best: "M7 3.5h10v5H7zM5 9.5h14v5H5zM3 15.5h18v5H3z",
  back: "M15 5l-7 7 7 7", next: "M9 5l7 7-7 7",
  // Feather "settings" icon (MIT)
  gear: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
};
function icon(name) {
  const NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg"), path = document.createElementNS(NS, "path");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true");
  path.setAttribute("d", ICONS[name]);
  s.append(path);
  return s;
}

// ---------- State ----------
let stats = new Map();   // placeStats() of everything saved
const NO_CHOICES = { mood: null, budget: null, miles: null, way: null };
const ui = { choices: { ...NO_CHOICES }, picking: false, seen: new Set(), here: null, query: "", sort: "recent", filter: { show: "all", way: null, cuisine: null } };
const refreshStats = async () => { stats = placeStats(await loadData()); };

const wayName = (key) => WAYS.find(([k]) => k === key)?.[1] ?? "";
const money = (n) => "$" + (Number.isInteger(n) ? n : n.toFixed(2));
const dayText = (day) => new Date(day + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
const milesText = (n) => (n < 0.1 ? "Right here" : `${n < 10 ? n.toFixed(1) : Math.round(n)} mi away`);
const placeNamed = (name) => [...stats.values()].find((s) => sameName(s.place.name, name)) ?? null;

// ---------- Moving between screens ----------
let urls = [], current = () => showDecide(), notice = "";
// One region that stays in the page: text put into a freshly drawn one is often not read out.
const say = (text) => { $("say").textContent = ""; setTimeout(() => { $("say").textContent = text; }, 50); };
const blobUrl = (b) => { const u = URL.createObjectURL(b); urls.push(u); return u; };
function show(again, ...kids) {
  current = again;
  dropMaps();
  urls.forEach(URL.revokeObjectURL);
  urls = [];
  fill($("app"), notice ? p(notice, "notice") : null, ...kids);
  if (notice) say(notice);
  notice = "";
  if ($("backup").hidden) scrollTo({ top: 0, behavior: "instant" });   // Settings is on top after Bring in or Go back
  $("app").querySelector("h1")?.focus({ preventScroll: true });
  paintBar();
}
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
// A copy of something just tapped, playing its way out over the next screen. It takes no taps.
function fly(node, className) {
  if (!node || still()) return;
  const box = node.getBoundingClientRect(), copy = node.cloneNode(true);
  copy.classList.remove("come");
  copy.classList.add("flyer", className);
  copy.inert = true;
  copy.setAttribute("aria-hidden", "true");
  Object.assign(copy.style, { left: box.left + "px", top: box.top + "px", width: box.width + "px", height: box.height + "px" });
  document.body.append(copy);
  setTimeout(() => copy.remove(), 600);
}
// Nothing here yet: a window with a drawing and what to do; it goes away with the first entry.
const empty = (text, art = "box", ...buttons) => el("section", { className: "empty" }, el("div", { className: "empty-art" }, foodArt(art)), el("strong", { textContent: text }), buttons.length ? row(...buttons) : null);
async function guard(fn) {
  try { await fn(); } catch {
    show(current, el("h1", { textContent: "Something went wrong", tabIndex: -1 }), p("Nothing was changed.", "", { role: "alert" }), row(btn("Try again", () => guard(showDecide), "primary")));
  }
}
// After a redraw removed the control that had focus: moves it to the first match in box, unless it is already somewhere.
const refocus = (box, ...selectors) => { if (!document.activeElement || document.activeElement === document.body) selectors.map((s) => box.querySelector(s)).find(Boolean)?.focus(); };
// Errors sit in the page, not in the sticky bar: at large text they would grow it over the field that needs fixing.
// field: what to fix; it goes to the top of the screen with the message right under it, or above it for a stack of buttons.
const showError = (err, message, field) => {
  const above = field?.matches(".seg");
  above ? field.before(err) : field?.after(err);
  err.textContent = message;
  (above ? err : field ?? err).scrollIntoView({ block: field ? "start" : "nearest" });
};
const go = (fn, ...args) => () => guard(() => fn(...args));

// look: which ground the screen stands on (style.css).
function topBar(title, back = null, look = "plain", ...more) {
  const top = el("header", { className: "top" },
    back ? el("button", { type: "button", className: "back", onclick: back }, icon("back"), "Back") : null, el("h1", { textContent: title, tabIndex: -1 }),
    back || look === "form" ? null : el("button", { type: "button", className: "icon-btn", "aria-label": "Settings", onclick: openSettings }, icon("gear")), ...more);
  top.dataset.look = look;
  return top;
}

function tabbar(active, place = null) {
  const tab = (key, label, fn) => el("button", { type: "button", className: "tab", onclick: go(fn), ...(active === key ? { "aria-current": "page" } : {}) }, icon(key), el("span", { textContent: label }));
  return el("nav", { className: "tabbar", "aria-label": "Main" }, tab("decide", "Decide", showDecide),
    tab("places", "Places", showPlaces),
    el("button", { type: "button", className: "tab-add", "aria-label": "Log a meal", onclick: go(startMeal, place) }, icon("plus")), tab("best", "Best of", showBest), tab("map", "Map", showMap));
}

// A native picker dressed as a sauce packet: the name, and what's chosen when something is.
function packet(id, label, list, value, onPick, short) {
  const chosen = el("b"), picker = select(list, value, (v) => { draw(v); onPick(v); });
  const draw = (v) => { chosen.textContent = v === null ? "" : short?.(v) ?? list.find(([k]) => k === v)?.[1] ?? ""; };
  picker.id = id;
  draw(value);
  const box = el("div", { className: "packet" }, el("div", { className: "packet-face" }, el("label", { htmlFor: id, textContent: label }), chosen), picker);
  box.clear = () => { picker.value = ""; draw(null); };
  return box;
}
// One of a few choices as buttons; tapping the chosen one again clears it when `clearable`.
function segment(label, options, value, onPick, clearable = true, extra = "") {
  const box = el("div", { className: `seg ${extra}`.trim(), role: "group", "aria-label": label });
  const draw = () => [...box.children].forEach((b, i) => b.setAttribute("aria-pressed", String(options[i][0] === value)));
  box.append(...options.map(([v, text]) => btn(text, () => { value = clearable && value === v ? null : v; draw(); onPick(value); })));
  draw();
  box.set = (v) => { value = v; draw(); };
  return box;
}
// Any number of choices as buttons.
function toggles(label, options, values, onChange) {
  return el("div", { className: "seg", role: "group", "aria-label": label }, ...options.map(([v, text]) => {
    const b = btn(text, () => {
      values = values.includes(v) ? values.filter((x) => x !== v) : [...values, v];
      b.setAttribute("aria-pressed", String(values.includes(v)));
      onChange(values);
    }, "", { "aria-pressed": String(values.includes(v)) });
    return b;
  }));
}
const field = (id, label, input) => el("div", { className: "field" }, el("label", { htmlFor: id, textContent: label }), Object.assign(input, { id }));
const textBox = (value, maxLength, oninput, props = {}) => el("input", { type: "text", autocomplete: "off", value: value ?? "", maxLength, oninput, ...props });
const textArea = (value, maxLength, oninput) => el("textarea", { rows: 3, value: value ?? "", maxLength, oninput });
const options = (id, names) => el("datalist", { id }, ...names.map((n) => el("option", { value: n })));
const select = (list, value, onPick) => {
  const s = el("select", {}, ...list.map(([v, text]) => el("option", { value: v ?? "", textContent: text })));
  s.value = value ?? "";
  s.onchange = () => onPick(list[s.selectedIndex][0]);
  return s;
};
const onEnter = (input, fn) => { input.enterKeyHint = "done"; input.onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); fn(); } }; return input; };

function sheet(title, ...kids) {
  const d = el("dialog", { className: "sheet", "aria-label": title }, h2(title), ...kids, el("form", { method: "dialog" }, el("button", { textContent: "Done", className: "primary" })));
  document.body.append(d);
  d.addEventListener("close", () => d.remove());
  d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
  d.showModal();
  return d;
}

// ---------- Location (asked for only when it's needed) ----------
// { lat, lng } or { problem: text }
function locate(fresh = false) {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve({ problem: "Location isn't available" });
    const giveUp = setTimeout(() => resolve({ problem: "Couldn't find where you are" }), 30000);   // iPhone may never answer
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { clearTimeout(giveUp); resolve({ lat: coords.latitude, lng: coords.longitude }); },
      (e) => { clearTimeout(giveUp); resolve({ problem: e.code === 1 ? "Location is off" : "Couldn't find where you are" }); },
      { enableHighAccuracy: fresh, timeout: 15000, maximumAge: fresh ? 0 : 300000 });
  });
}
const hereIsFresh = () => !!ui.here && Date.now() - ui.here.at < 600000;
async function findHere() {
  if (hereIsFresh()) return null;
  const r = await locate();
  ui.here = r.problem ? null : { ...r, at: Date.now() };
  return r.problem ?? null;
}

// ---------- Decide: Pick for me ----------
async function showDecide() {
  const [, draft] = await Promise.all([refreshStats(), openDraft()]);
  const cards = el("section", { className: "picks", "aria-label": "Picks" }), status = p("", "status", { role: "status" });
  const again = el("div"), stage = el("div", { className: "stage" });
  const draw = () => { drawPicks(cards, again); stage.classList.toggle("open", ui.picking); };
  const changed = () => { ui.seen.clear(); stage.classList.remove("play"); draw(); };
  const choose = (key) => (v) => { ui.choices[key] = v; changed(); };
  const far = packet("c-miles", "Distance", [[null, "Any"], [1, "Within 1 mile"], [5, "Within 5 miles"], [10, "Within 10 miles"], [25, "Within 25 miles"]], ui.choices.miles, (v) => pickMiles(v),
    (v) => (v === 1 ? "1 mile" : `${v} miles`));
  async function pickMiles(v) {
    ui.choices.miles = v;
    status.textContent = "";
    if (v !== null) {
      const waiting = !ui.here;
      if (waiting) status.textContent = "Finding where you are...";
      const problem = await findHere();
      if (ui.choices.miles !== v) return;   // changed again while waiting
      status.textContent = problem ? `${problem}, so distance isn't used.` : "";
      if (problem) { ui.choices.miles = null; far.clear(); }
    }
    changed();
  }
  const pick = btn("Pick for me", async () => {
    ui.picking = true;
    ui.seen.clear();
    pick.hidden = true;
    if (ui.choices.miles !== null) await pickMiles(ui.choices.miles);
    stage.classList.add("play");
    draw();
    cards.querySelector("[tabindex]")?.focus({ preventScroll: true });
  }, "primary");
  pick.hidden = ui.picking;
  // A tap while it plays finishes it.
  stage.addEventListener("pointerdown", () => { if (stage.classList.contains("play")) for (const a of stage.getAnimations?.({ subtree: true }) ?? []) a.finish(); });
  stage.append(cards, el("div", { className: "bag" }, el("div", { className: "seal" }, pick, again), bagPrint()), spread());
  const any = [null, "Any"];
  show(showDecide, topBar("Pick for me", null, "decide"), draft ? draftOffer(draft) : null,
    stats.size === 0 ? [empty("No places yet", "box", btn("Log a meal", go(startMeal), "primary"), btn("Add a place to try", go(showPlaceForm), "quiet"))] : [
      el("div", { className: "choices" },
        packet("c-mood", "Mood", [any, ...MOODS.map((m) => [m, m])], ui.choices.mood, choose("mood")),
        packet("c-budget", "Budget", [any, [1, "$"], [2, "Up to $$"], [3, "Up to $$$"]], ui.choices.budget, choose("budget")),
        far,
        packet("c-way", "Way", [any, ...WAYS], ui.choices.way, choose("way"))),
      status, stage, el("div", { className: "quiet-pair" }, btn("This or that", go(startDuel)), btn("Group pick", go(startGroup)))],
    tabbar("decide"));
  if (stats.size) draw();
  if (ui.picking && ui.choices.miles !== null && !hereIsFresh()) pickMiles(ui.choices.miles);
}

// The bag shakes again for every new set.
const replay = (stage) => { stage.classList.remove("play"); void stage.offsetWidth; stage.classList.add("play"); };
function drawPicks(box, slot) {
  fill(slot);
  if (!ui.picking) return fill(box);
  const day = today(), pool = pickPool(stats, ui.choices, { day, here: ui.here });
  const cards = pickThree(pool, { day, seen: ui.seen });
  const left = pool.filter((x) => !ui.seen.has(x.s.place.id)).length - cards.length;
  const redraw = () => { replay(box.parentNode); drawPicks(box, slot); box.querySelector("[tabindex]")?.focus({ preventScroll: true }); };
  if (!cards.length && pool.length) { ui.seen.clear(); return drawPicks(box, slot); }   // all of them were shown before a visit changed the list
  if (!cards.length) {
    const chosen = Object.values(ui.choices).some((v) => v !== null);
    return fill(box, p(chosen ? "No saved place fits." : "Nowhere to pick right now.", "", { tabIndex: -1 }),
      chosen ? row(btn("Clear choices", go(() => { ui.choices = { ...NO_CHOICES }; ui.seen.clear(); return showDecide(); }))) : null);
  }
  const labels = labelsFor([...stats.values()].map((s) => s.place)), shownAt = Date.now();
  // The button lands where the last tap was: a double tap must not skip three picks.
  const once = (fn) => (e) => { if (!e.detail || Date.now() - shownAt >= 350) fn(); };
  fill(box, ...cards.map((c) => el("article", { className: "pick" }, cookieHalf("l"),
    el("div", { className: "slip" },
      p(c.title, "why"),
      el("h2", { textContent: labels.get(c.s.place.id), tabIndex: -1 }),
      p(c.reason),
      p([c.s.place.price ? "$".repeat(c.s.place.price) : "", c.miles != null ? milesText(c.miles) : "", c.s.place.cuisines.join(", ")].filter(Boolean).join(", "), "small"),
      c.unknown.length ? p(`Not saved for this place: ${c.unknown.join(", ")}`, "small") : null,
      btn("Going here", once(go(showPlace, c.s.place.id)), "", { "aria-label": `Going here: ${c.s.place.name}` })),
    cookieHalf("r"))));
  fill(slot, left > 0 ? row(btn("Again", once(() => { cards.forEach((c) => ui.seen.add(c.s.place.id)); redraw(); })))
    : ui.seen.size ? row(btn("Start over", once(() => { ui.seen.clear(); redraw(); }))) : null);
}

// ---------- Places ----------
async function showPlaces() {
  const data = await loadData();
  stats = placeStats(data);
  const list = el("ul", { className: "list boxes" }), count = p("", "small strong", { role: "status" }), labels = labelsFor(data.places);
  const SORTS = [["recent", "Recent"], ["rating", "Rating"], ["name", "Name"], ["nearest", "Nearest"]];
  const draw = () => {
    const found = findPlaces(stats, ui);
    count.textContent = found.length ? plural(found.length, "place") : "No places found.";
    fill(list, ...found.map(({ s, miles, dish }) => el("li", {}, placeBox(s, labels.get(s.place.id), placeLine(s, miles), go(showPlace, s.place.id), {},
      dish ? `Dish: ${dish.name}` : ""))));
    const n = (ui.filter.show !== "all") + !!ui.filter.way + !!ui.filter.cuisine;
    sortBtn.textContent = `Sort: ${SORTS.find(([k]) => k === ui.sort)[1]}`;
    filterBtn.textContent = n ? `Filter (${n})` : "Filter";
  };
  const sortBtn = btn("", () => {
    const note = p("", "small", { role: "status" });
    const choice = segment("Sort", SORTS, ui.sort, async (v) => {
      if (v === "nearest") {
        note.textContent = "Finding where you are...";
        const problem = await findHere();
        if (problem) { note.textContent = `${problem}, so places can't be sorted by distance.`; choice.set(ui.sort); return; }
      }
      ui.sort = v;
      try { if (v !== "nearest") lsSet("sort", v); } catch { /* storage blocked: kept while open */ }
      draw(); d.close();
    }, false);
    const d = sheet("Sort", choice, note);
  });
  const filterBtn = btn("", () => {
    const cuisines = allCuisines();
    const set = (key) => (v) => { ui.filter[key] = v; draw(); };
    const d = sheet("Filter",
      segment("Show", [["all", "All"], ["been", "Been"], ["want", "Want to try"]], ui.filter.show, set("show"), false),
      field("f-way", "Way", select([[null, "Any"], ...WAYS], ui.filter.way, set("way"))),
      field("f-cuisine", "Cuisine", select([[null, "Any"], ...cuisines.map((c) => [c, c])], ui.filter.cuisine, set("cuisine"))),
      btn("Clear filters", () => { ui.filter = { show: "all", way: null, cuisine: null }; draw(); d.close(); }, "quiet"));
  });
  const search = el("input", { type: "search", id: "search", value: ui.query, autocomplete: "off", placeholder: "Search places and dishes", "aria-label": "Search places and dishes", oninput: () => { ui.query = search.value; draw(); } });
  const links = row(btn("Add a place to try", go(showPlaceForm), "quiet"), yearsWithEnough(data.meals).length ? btn("Year in Food", go(showYear), "quiet") : null);
  links.classList.add("links");
  show(showPlaces, topBar("Places", null, "places"),
    stats.size ? [search, row(sortBtn, filterBtn), links, count, list] : [empty("No places yet", "noodles", btn("Add a place to try", go(showPlaceForm), "primary"))], tabbar("places"));
  if (stats.size) draw();
}
const allCuisines = () => {
  const m = new Map();
  for (const s of stats.values()) for (const c of s.place.cuisines) if (!m.has(fold(c))) m.set(fold(c), c);
  return [...m.values()].sort((a, b) => a.localeCompare(b));
};
const placeLine = (s, miles) => [
  s.place.closed ? "Closed" : isWant(s) ? "Want to try" : s.visits ? dayText(s.lastDate) : "No meals yet",
  s.avg != null ? `${ratingText(s.avg)} out of 5` : "", s.place.price ? "$".repeat(s.place.price) : "", s.place.cuisines.join(", "),
  miles != null ? milesText(miles) : ""].filter(Boolean).join(", ");

// A place as a closed carton: its color, its icon, its name. Want to try is only an outline.
const placeBox = (s, name, line, onclick, props = {}, extra = "") => el("button", { type: "button", className: `item box ${boxColor(s.place.id)}${isWant(s) ? " want" : ""}`, onclick, ...props },
  foodArt(placeKind(s)), el("span", { className: "what" }, el("strong", { textContent: name }), el("span", { className: "small", textContent: line }),
    extra ? el("span", { className: "small", textContent: extra }) : null));

// ---------- A place ----------
async function showPlace(id, offer = []) {
  await refreshStats();
  const s = stats.get(id);
  if (!s) return showPlaces();
  const pl = s.place, dishById = new Map(s.dishes.map((d) => [d.id, d]));
  const dishBtn = (d, extra = "", mark = null) => el("li", {}, el("button", { type: "button", className: `item${d.verdict === "never" ? " never" : ""}`, onclick: () => dishSheet(d, s) },
    mark, el("strong", { textContent: d.name }), extra ? el("span", { className: "small", textContent: extra }) : null));
  const verdict = (title, v) => {
    const ds = s.dishes.filter((d) => d.verdict === v).sort((a, b) => a.name.localeCompare(b.name));
    return ds.length ? [el("h2", { textContent: title, className: v === "never" ? "nv" : "" }),
      el("ul", { className: "list" }, ...ds.map((d) => dishBtn(d, "", el("span", { className: `bub in${v === "never" ? " no" : ""}`, "aria-hidden": "true" }))))] : null;
  };
  const marks = [verdict("Order again", "again"), verdict("Never again", "never")].filter(Boolean);
  const usual = pl.usual.filter((u) => dishById.has(u.dishId));
  const facts = [[pl.address, pl.city].filter(Boolean).join(", "), pl.ways.map(wayName).join(", "), pl.moods.join(", "),
    pl.wantFrom ? `Recommended by ${pl.wantFrom}` : "", pl.wantWhy, pl.note];
  const top = topBar(pl.name, go(showPlaces), "place", foodArt(placeKind(s)), p(placeLine(s, distanceTo(s, ui.here))));
  top.classList.add("lid", boxColor(pl.id));
  show(go(showPlace, id, offer), top,
    offer.some((o) => dishById.has(o.id)) ? rankOffer(offer.filter((o) => dishById.has(o.id)), id) : null,
    ...facts.map((t) => (t ? p(t, "small pre") : null)),
    row(s.visits || hasAI() ? btn("What should I order?", go(showOrder, id)) : null, btn("Edit details", go(showPlaceForm, id), "quiet")),
    el("section", { className: "tray" },
      usual.length ? foodArt(foodKind(usual.map((u) => dishById.get(u.dishId).name), pl.cuisines)) : null,
      el("div", { className: "usual" }, h2("My usual"),
        usual.length ? el("ul", { className: "list" }, ...usual.map((u) => dishBtn(dishById.get(u.dishId), u.changes))) : null,
        row(usual.length ? btn("Log my usual", go(startMeal, pl, usual.map((u) => ({ name: dishById.get(u.dishId).name, note: u.changes ?? "" })), s.meals[0]?.way), "primary") : null,
          btn(usual.length ? "Change my usual" : "Set my usual", go(showUsualForm, id), usual.length ? "quiet" : "")))),
    marks.length ? el("div", { className: "cup" }, ...marks) : null,
    h2("Meals"),
    s.meals.length ? el("ul", { className: "list meals" }, ...s.meals.map((m) => mealItem(m, dishById, s))) : p("No meals yet."),
    tabbar("places", pl));
}

// After a meal: its Order again dishes that are on no list yet. Skip, or ranking them, takes the offer away.
function rankOffer(dishes, placeId) {
  return el("section", { className: "offer", "aria-label": "Rank it" },
    ...dishes.map((d) => row(el("strong", { className: "wide", textContent: d.name }),
      btn("Rank it", go(rankIt, d.id, () => showPlace(placeId, dishes.filter((x) => x.id !== d.id))), "primary", { "aria-label": `Rank it: ${d.name}` }))),
    row(btn("Skip", go(showPlace, placeId))));
}

function mealItem(m, dishById, s) {
  // shortcut: every meal's photos load with the page; load them as they scroll into view if one place gathers hundreds.
  const pics = el("div", { className: "thumbs" });
  photosOf(m.id).then((photos) => fill(pics, ...photos.map((ph, i) => {
    const what = dishById.get(ph.dishId)?.name ?? "Meal";
    return el("button", { type: "button", className: "thumb", "aria-label": `${what} photo ${i + 1}`, onclick: () => viewPhoto(ph, what, m.date) }, el("img", { src: blobUrl(ph.thumb ?? ph.blob), alt: "" }));
  }))).catch(() => fill(pics, p("Couldn't load the photos.", "small")));
  const day = dayText(m.date);
  return el("li", { className: "meal" },
    el("h3", { textContent: day }),
    p([wayName(m.way), m.rating != null ? `${ratingText(m.rating)} out of 5` : "", m.price != null ? money(m.price) : ""].filter(Boolean).join(", "), "small"),
    ...m.items.filter((i) => dishById.has(i.dishId)).map((i) => {
      const d = dishById.get(i.dishId);
      return el("div", { className: "dish-line" }, btn(d.name, () => dishSheet(d, s), "link"), i.note ? el("span", { className: "small", textContent: i.note }) : null);
    }),
    m.note ? p(m.note, "pre") : null, pics,
    row(btn("Edit", go(editMeal, m.id), "quiet", { "aria-label": `Edit the meal on ${day}` }),
      btn("Delete", async () => {
        if (!(await confirmBox(`Delete the meal on ${day}?`, "Delete", "Keep"))) return;
        try { await deleteMeal(m.id); } catch { return; }   // the save-error banner is showing
        notice = "Meal deleted.";
        guard(() => showPlace(s.place.id));
      }, "quiet danger", { "aria-label": `Delete the meal on ${day}` })));
}

function viewPhoto(ph, what, date) {
  const url = URL.createObjectURL(ph.blob);
  const d = sheet(what, el("img", { src: url, alt: `${what}, ${dayText(date)}`, className: "full" }), btn("Save to Photos", () => saveToPhotos(ph.blob, `food-${date}.jpg`)));
  d.addEventListener("close", () => URL.revokeObjectURL(url));
}

function dishSheet(dish, s) {
  const err = p("", "error", { role: "alert" }), times = s.meals.filter((m) => m.items.some((i) => i.dishId === dish.id)).length;
  let changed = false;
  let saving = Promise.resolve();
  const save = (fields) => { saving = saving.then(() => saveDish(dish.id, fields)).then(() => { changed = true; err.textContent = ""; }, (e) => { err.textContent = friendly(e); }); };
  const name = textBox(dish.name, MAX.name, () => { err.textContent = ""; });
  name.onchange = () => save({ name: name.value });
  const d = sheet(dish.name, p(times ? `Had it ${timesText(times)}` : "Not had yet", "small"), field("dish-name", "Name", name), err,
    segment("Order it again?", [["again", "Order again"], ["never", "Never again"]], dish.verdict ?? null, (verdict) => save({ verdict }), true, "verdict"),
    btn("Rank it", () => { d.close(); guard(async () => { await saving; await rankIt(dish.id, () => showPlace(s.place.id)); }); }, ""),
    btn("Delete dish", async () => {
      if (!(await confirmBox(`Delete ${dish.name}? It comes off ${plural(times, "meal")} too.`, "Delete", "Keep"))) return;
      try { await deleteDish(dish.id); } catch { return; }
      changed = true;
      d.close();
    }, "quiet danger"));
  d.addEventListener("close", async () => {
    await saving;   // Done can close the sheet while the name is still saving
    if (changed) await pruneDish(dish.id).catch(() => {});
    if (err.textContent) notice = err.textContent;
    if (changed || notice) guard(() => showPlace(s.place.id));
  });
}

// ---------- Place details (also how a Want to try place is added) ----------
async function showPlaceForm(id = null, fromMap = false) {
  await refreshStats();
  const s = id ? stats.get(id) : null;
  if (id && !s) return showPlaces();
  const start = s?.place ?? { ...newPlace("", stamp()), want: true };
  const f = { name: start.name, address: start.address, city: start.city, lat: start.lat, lng: start.lng, cuisines: [...start.cuisines], price: start.price,
    ways: [...start.ways], moods: [...start.moods], want: start.want, wantFrom: start.wantFrom, wantWhy: start.wantWhy, closed: start.closed, note: start.note };
  const before = JSON.stringify(f), back = go(...(fromMap ? [showMap] : id ? [showPlace, id] : [showPlaces]));
  const err = p("", "error", { role: "alert", id: "place-err" });
  const box = (key, max) => textBox(f[key], max, (e) => { f[key] = textOrNull(e.target.value); err.textContent = ""; });
  const name = textBox(f.name, MAX.name, () => { f.name = name.value; err.textContent = ""; name.removeAttribute("aria-invalid"); }, { "aria-describedby": "place-err" });

  const pills = el("div", { className: "row" }), cuisine = onEnter(textBox("", MAX.cuisine, null, { list: "cuisine-list" }), () => addCuisine());
  const addCuisine = () => {
    const v = clean(cuisine.value);
    if (v && f.cuisines.length < 20 && !f.cuisines.some((c) => sameName(c, v))) f.cuisines.push(allCuisines().find((c) => sameName(c, v)) ?? v);
    cuisine.value = "";
    drawPills();
  };
  const drawPills = () => fill(pills, ...f.cuisines.map((c) => btn(`${c} ×`, () => { f.cuisines = f.cuisines.filter((x) => x !== c); drawPills(); cuisine.focus(); }, "quiet pill", { "aria-label": `Remove ${c}` })));

  const spot = el("div"), spotNote = p("", "small", { role: "status" });
  const pinBox = el("div");
  let pinMap = null;
  const closePin = () => { if (pinMap) { pinMap.destroy(); maps = maps.filter((m) => m !== pinMap); pinMap = null; } pinBox.className = ""; fill(pinBox); };
  // A slow answer never replaces a point chosen since the tap.
  const spotMoved = () => { const { lat, lng } = f; return () => f.lat !== lat || f.lng !== lng; };
  let looked = null;   // the point the last address lookup gave
  // Only takeout or delivery: they are likely somewhere else, so where the phone is would be the wrong spot.
  const neverIn = () => { const used = [...f.ways, ...(s?.meals ?? []).map((m) => m.way)]; return used.length > 0 && !used.includes("in"); };
  const drawSpot = () => { fill(spot, p(f.lat != null ? "On the map" : "Not on the map", "small"),
    row(btn("Use my location", async (e) => {
      e.target.disabled = true;
      spotNote.textContent = "Finding where you are...";
      const moved = spotMoved(), r = await locate(true);
      if (moved()) { drawSpot(); return refocus(spot, "button:not([hidden])"); }
      spotNote.textContent = r.problem ? `${r.problem}.` : "";
      if (!r.problem) { f.lat = r.lat; f.lng = r.lng; closePin(); }
      drawSpot();
      refocus(spot, "button:not([hidden])");
    }), btn("Drop a pin", () => { openPin(); }),
    btn("Find the address", async (e) => {
      const address = () => [f.address, f.city].filter(Boolean).join(", "), query = address();
      if (!query) { spotNote.textContent = "Add an address first."; return; }
      e.target.disabled = true;
      spotNote.textContent = "Looking up the address...";
      const moved = spotMoved();
      try {
        const at = await MapCore.lookupAddress(query);
        if (!spot.isConnected) return;
        if (moved()) { drawSpot(); return refocus(spot, "button:nth-of-type(3)"); }
        if (address() !== query) { spotNote.textContent = "The address changed. Find it again."; drawSpot(); return refocus(spot, "button:nth-of-type(3)"); }
        spotNote.textContent = at ? "Found the address." : "No match for that address. Drop a pin instead.";
        if (at) { looked = at; f.lat = at.lat; f.lng = at.lng; closePin(); }
        else if (looked && f.lat === looked.lat && f.lng === looked.lng) f.lat = f.lng = null;   // that was another address's point
      } catch { spotNote.textContent = "Couldn't look up the address. Check the internet, or drop a pin."; }
      drawSpot();
      refocus(spot, "button:nth-of-type(3)");
    }), f.lat != null ? btn("Remove", () => { f.lat = f.lng = null; closePin(); spotNote.textContent = ""; drawSpot(); refocus(spot, "button:not([hidden])"); }, "quiet", { "aria-label": "Remove from the map" }) : null),
    p("Finding sends the address to OpenStreetMap.", "small")); spot.querySelector("button").hidden = neverIn(); };
  // A point only once the pin is moved: where it first appears is just the middle of the map.
  function openPin() {
    closePin();
    pinBox.className = "mapbox";
    const near = f.lat != null ? f : [...stats.values()].map((x) => x.place).find((x) => x.lat != null);
    pinMap = makeMap(pinBox, { view: near ? { lat: near.lat, lng: near.lng, zoom: f.lat != null ? 16 : 12 } : undefined, label: "Map for the pin. Tap to place it." });
    if (!pinMap) return;
    let ready = false;
    const pin = pinMap.dropPin(f.lat != null ? f : null, (at) => {
      if (!ready) return;
      const first = f.lat == null;
      f.lat = at.lat; f.lng = at.lng;
      spotNote.textContent = "Pin placed.";
      if (first) drawSpot();
    });
    ready = true;
    spotNote.textContent = "Tap the map to place the pin.";
    pinBox.scrollIntoView({ block: "nearest" });
    pin.focus({ preventScroll: true });
  }
  const check = (key, label) => el("label", { className: "check" }, el("input", { type: "checkbox", checked: f[key], onchange: (e) => { f[key] = e.target.checked; } }), label);

  const save = btn("Save", async () => {
    addCuisine();
    save.disabled = true;
    try {
      const place = await savePlace(id, f);
      notice = "Saved.";
      guard(() => (fromMap ? showMap() : showPlace(place.id)));
    } catch (e) {
      save.disabled = false;
      err.textContent = friendly(e);
      if (e?.constructor === Error) { name.setAttribute("aria-invalid", "true"); name.focus(); }
    }
  }, "primary");
  const cancel = async () => {
    if ((JSON.stringify(f) !== before || cuisine.value.trim()) && !(await confirmBox("Discard your changes?", "Discard", "Keep editing"))) return;
    back();
  };
  drawPills(); drawSpot();
  show(go(showPlaceForm, id, fromMap), topBar(id ? "Edit details" : "Add a place to try", null, "form"),
    field("p-name", "Name", name), err,
    f.want || !s?.visits ? [field("p-from", "Who recommended it", box("wantFrom", MAX.wantFrom)), field("p-why", "Why", box("wantWhy", MAX.wantWhy))] : null,
    field("p-address", "Address", box("address", MAX.address)), field("p-city", "City", box("city", MAX.city)),
    field("p-cuisine", "Cuisines", cuisine), row(btn("Add cuisine", () => { addCuisine(); cuisine.focus(); })), pills, options("cuisine-list", allCuisines()),
    h2("Price"), segment("Price", [[1, "$"], [2, "$$"], [3, "$$$"], [4, "$$$$"]], f.price, (v) => { f.price = v; }),
    h2("Ways it offers"), toggles("Ways it offers", WAYS, f.ways, (v) => { f.ways = v; spot.querySelector("button").hidden = neverIn(); }),
    h2("Moods"), toggles("Moods", MOODS.map((m) => [m, m]), f.moods, (v) => { f.moods = v; }),
    el("h2", { textContent: "Map", id: "map-head", tabIndex: -1 }), spot, spotNote, pinBox,
    field("p-note", "Note", textArea(f.note, MAX.note, (e) => { f.note = textOrNull(e.target.value); })),
    id && !s.visits ? check("want", "Want to try") : null, id ? check("closed", "Closed for good") : null,
    id ? row(btn("Delete place", () => removePlace(s.place), "danger")) : null,
    el("div", { className: "bar" }, save, btn("Cancel", cancel)));
  if (fromMap) { $("map-head").scrollIntoView(); $("map-head").focus({ preventScroll: true }); }
}

async function removePlace(place) {
  const { dishIds, mealIds, photoIds } = await placeContents(place.id);
  if (!(await confirmBox(`Delete ${place.name}? This also deletes ${plural(dishIds.length, "dish", "dishes")}, ${plural(mealIds.length, "meal")} and ${plural(photoIds.length, "photo")}.`, "Delete", "Keep"))) return;
  try { await deletePlace(place.id); } catch { return; }
  notice = `${place.name} deleted.`;
  guard(showPlaces);
}

// ---------- My usual ----------
async function showUsualForm(id) {
  await refreshStats();
  const s = stats.get(id);
  if (!s) return showPlaces();
  const nameOf = new Map(s.dishes.map((d) => [d.id, d.name]));
  let rows = s.place.usual.filter((u) => nameOf.has(u.dishId)).map((u) => ({ key: crypto.randomUUID(), name: nameOf.get(u.dishId), changes: u.changes ?? "" }));
  const key = () => JSON.stringify(rows.map((r) => [r.name, r.changes])), before = key();
  const list = el("ul", { className: "list" }), err = p("", "error", { role: "alert" });
  const draw = () => fill(list, ...rows.map((r) => el("li", { className: "entry" }, el("strong", { textContent: r.name }),
    field("u-" + r.key, "Changes", textBox(r.changes, MAX.changes, (e) => { r.changes = e.target.value; }, { placeholder: "No onions" })),
    btn("Remove", () => { rows = rows.filter((x) => x !== r); draw(); dish.focus(); }, "quiet danger", { "aria-label": `Remove ${r.name}` }))));
  const add = () => {
    const name = clean(dish.value);
    if (name && !rows.some((r) => sameName(r.name, name))) rows.push({ key: crypto.randomUUID(), name: s.dishes.find((d) => sameName(d.name, name))?.name ?? name, changes: "" });
    dish.value = "";
    draw();
  };
  const dish = onEnter(textBox("", MAX.name, null, { list: "dish-list" }), add);
  const save = btn("Save", async () => {
    add();
    save.disabled = true;
    try { await saveUsual(id, rows); notice = "Saved."; guard(() => showPlace(id)); }
    catch (e) { save.disabled = false; showError(err, friendly(e)); }
  }, "primary");
  draw();
  show(go(showUsualForm, id), topBar("My usual", null, "form"), p(s.place.name, "strong"),
    list, field("u-dish", "Dish", dish), row(btn("Add dish", () => { add(); dish.focus(); })), options("dish-list", s.dishes.map((d) => d.name)),
    err, el("div", { className: "bar" }, save, btn("Cancel", async () => {
      if ((key() !== before || dish.value.trim()) && !(await confirmBox("Discard your changes?", "Discard", "Keep editing"))) return;
      guard(() => showPlace(id));
    })));
}

// ---------- Log a meal ----------
const emptyDraft = () => ({ editingId: null, placeId: null, placeName: "", date: today(), way: null, items: [], dishText: "", rating: null, priceText: "", note: "", photos: [] });
const draftKey = (d) => JSON.stringify([clean(d.placeName), d.way, d.date, d.items.map((i) => [i.name, i.note, i.verdict === undefined ? 0 : i.verdict]), d.dishText.trim(), d.rating, d.priceText.trim(), d.note.trim(), d.photos.map((x) => [x.key, x.itemKey ?? null])]);
const hasContent = (d) => !!(d.editingId || d.placeName.trim() || d.way || d.items.length || d.dishText.trim() || d.rating || d.priceText.trim() || d.note.trim() || d.photos.length);
const openDraft = async () => { const d = await loadDraft(); return d && hasContent(d) ? d : null; };
const draftTitle = (d) => (d.editingId ? "Unsaved changes to a meal" : "Unfinished meal") + (d.placeName.trim() ? ` at ${clean(d.placeName)}` : "");
const parsePrice = (text) => { const t = text.replace(/[$,\s]/g, ""); return !t ? null : /^\d{0,6}(\.\d{0,2})?$/.test(t) && /\d/.test(t) ? Number(t) : NaN; };

const draftOffer = (draft) => el("section", { className: "offer", "aria-label": "Unfinished meal" }, p(draftTitle(draft)),
  row(btn("Continue", go(showMealForm, draft), "primary"), btn("Discard", async () => {
    if (!(await confirmBox(`Discard the ${draft.editingId ? "changes" : "unfinished meal"}?`, "Discard", "Keep"))) return;
    await clearDraft();
    guard(showDecide);
  })));

// The plain + picks up an unfinished meal; anything else that would replace one asks first.
async function freeDraft(question) {
  const old = await openDraft();
  if (old && !(await confirmBox(`${draftTitle(old)}. Discard it and ${question}?`, "Discard it", "Keep it"))) return false;
  await clearDraft();
  return true;
}
async function startMeal(place = null, usual = null, way = null) {
  if (usual) { if (!(await freeDraft("log your usual"))) return; }
  else {
    const old = await openDraft(), other = place && old?.placeName.trim() && !sameName(old.placeName, place.name);
    if (old && !other) return showMealForm(old);
    if (!(await freeDraft("log a meal here"))) return;
  }
  const d = { ...emptyDraft(), placeId: place?.id ?? null, placeName: place?.name ?? "", way, items: (usual ?? []).map((u) => ({ key: crypto.randomUUID(), name: u.name, note: u.note })) };
  if (usual) await saveDraft(d);
  await showMealForm(d);
}
async function editMeal(id) {
  if (!(await freeDraft("edit this meal"))) return;
  const m = await get("meals", id), s = stats.get(m?.placeId);
  if (!s) return showPlaces();
  const nameOf = new Map(s.dishes.map((x) => [x.id, x.name])), keyOf = new Map();
  const items = m.items.filter((i) => nameOf.has(i.dishId)).map((i) => { const key = crypto.randomUUID(); keyOf.set(i.dishId, key); return { key, name: nameOf.get(i.dishId), note: i.note ?? "" }; });
  const photos = (await photosOf(id)).map((ph) => ({ key: ph.id, photoId: ph.id, itemKey: keyOf.get(ph.dishId) ?? null, blob: ph.blob, thumb: ph.thumb }));
  await showMealForm({ ...emptyDraft(), editingId: id, placeId: m.placeId, placeName: s.place.name, date: m.date, way: m.way, items, rating: m.rating ?? null,
    priceText: m.price != null ? String(m.price) : "", note: m.note ?? "", photos });
}

async function showMealForm(d) {
  await refreshStats();
  const saved = stats.get(d.placeId);
  if (saved) d.placeName = saved.place.name;   // renamed since the draft was kept
  d.date = draftDay(d);
  let open = true, busy = 0, startedAs = draftKey(d);
  const here = () => { const s = stats.get(d.placeId); return s && sameName(s.place.name, d.placeName) ? s : placeNamed(d.placeName); };
  const keep = () => { if (open) saveDraft(d); };
  const leave = async (next) => { open = false; await clearDraft(); guard(next); };
  const err = p("", "error", { role: "alert", id: "meal-err" });
  const clearErr = () => { err.textContent = ""; for (const x of $("app").querySelectorAll("[aria-invalid]")) x.removeAttribute("aria-invalid"); };

  // Place
  const place = textBox(d.placeName, MAX.name, () => { d.placeName = place.value; d.placeId = here()?.place.id ?? null; clearErr(); drawNames(); keep(); }, { list: "place-list", "aria-describedby": "meal-err" });
  place.onchange = () => drawItems();   // the dishes' own Order again marks belong to the place

  // Dishes
  const names = options("dish-list", []), items = el("ul", { className: "list" });
  const drawNames = () => fill(names, ...(here()?.dishes ?? []).map((x) => el("option", { value: x.name })));
  const drawItems = () => fill(items, ...d.items.map((it) => {
    const own = here()?.dishes.find((x) => sameName(x.name, it.name))?.verdict ?? null;
    return el("li", { className: "entry" }, el("strong", { textContent: it.name }),
      segment(`${it.name}: order it again?`, [["again", "Order again"], ["never", "Never again"]], it.verdict === undefined ? own : it.verdict, (v) => { it.verdict = v; keep(); }, true, "verdict"),
      field("i-" + it.key, "Dish note", textBox(it.note, MAX.itemNote, (e) => { it.note = e.target.value; keep(); })),
      btn("Remove", () => {
        d.items = d.items.filter((x) => x !== it);
        for (const ph of d.photos) if (ph.itemKey === it.key) ph.itemKey = null;
        keep(); drawItems(); drawPhotos(); dish.focus();
      }, "quiet danger", { "aria-label": `Remove ${it.name}` }));
  }));
  const addDish = () => {
    const name = clean(dish.value);
    if (name && !d.items.some((x) => sameName(x.name, name))) d.items.push({ key: crypto.randomUUID(), name: here()?.dishes.find((x) => sameName(x.name, name))?.name ?? name, note: "" });
    dish.value = d.dishText = "";
    keep(); drawItems(); drawPhotos();
  };
  const dish = onEnter(textBox(d.dishText, MAX.name, () => { d.dishText = dish.value; clearErr(); keep(); }, { list: "dish-list" }), addDish);

  // Photos
  const photos = el("div"), photoNote = p("", "small", { role: "status" });
  const drawPhotos = () => {
    const picks = el("div", { className: "row" });
    if (d.photos.length < MAX.photos) photoButtons(picks, addPhoto);
    fill(photos, el("ul", { className: "list" }, ...d.photos.map((ph, i) => el("li", { className: "photo-entry" },
      el("img", { src: blobUrl(ph.thumb ?? ph.blob), alt: `Photo ${i + 1}` }),
      el("div", {},
        d.items.length ? field("ph-" + ph.key, `Photo ${i + 1} shows`, select([[null, "The meal"], ...d.items.map((it) => [it.key, it.name])], ph.itemKey ?? null, (v) => { ph.itemKey = v; keep(); })) : null,
        btn("Remove", () => { d.photos = d.photos.filter((x) => x !== ph); dropDraftPhoto(ph.key); keep(); drawPhotos(); refocus(photos, "button"); }, "quiet danger", { "aria-label": `Remove photo ${i + 1}` }))))),
    d.photos.length >= MAX.photos ? p(`${MAX.photos} photos is the most for one meal.`, "small") : picks);
  };
  const addPhoto = async (file) => {
    busy++; save.disabled = true; clearErr();
    photoNote.textContent = "Processing photo...";
    try {
      const { blob, thumb } = await processPhoto(file, 1024, 0.8);
      if (open && d.photos.length < MAX.photos) {
        const ph = { key: crypto.randomUUID(), itemKey: null, blob, thumb };
        d.photos.push(ph);
        await saveDraftPhoto(ph);
        keep();
      }
      photoNote.textContent = "";
    } catch { photoNote.textContent = "Couldn't read that photo. Try another."; }
    busy--;
    if (!open) return;
    save.disabled = busy > 0;
    drawPhotos();
    refocus(photos, "li:last-child select", "li:last-child button", "button");
  };

  // More
  const steps = Array.from({ length: 9 }, (_, i) => 1 + i / 2);
  const price = textBox(d.priceText, 12, () => { d.priceText = price.value; clearErr(); keep(); }, { inputMode: "decimal", "aria-describedby": "meal-err" });
  // The form can stay open past midnight.
  const newDay = () => {
    date.max = today();
    if (d.date !== draftDay(d)) { date.value = d.date = draftDay(d); keep(); }
  };
  const date = el("input", { type: "date", value: d.date, max: today(), "aria-describedby": "meal-err", onfocus: newDay, onchange: () => { d.date = date.value; d.dated = true; clearErr(); keep(); } });
  const onReturn = () => { if (!date.isConnected) document.removeEventListener("visibilitychange", onReturn); else if (!document.hidden) newDay(); };
  document.addEventListener("visibilitychange", onReturn);
  const more = el("details", { ontoggle: newDay, open: !!(d.rating || d.priceText || d.note || d.date !== today()) }, el("summary", { textContent: "More" }),
    field("m-rating", "Rating this time", select([[null, "No rating"], ...steps.map((n) => [n, `${n} out of 5`])], d.rating, (v) => { d.rating = v; keep(); })),
    field("m-date", "Date", date), field("m-price", "Price", price),
    field("m-note", "Note", textArea(d.note, MAX.note, (e) => { d.note = e.target.value; keep(); })));

  const fail = (message, input) => { if (more.contains(input)) more.open = true; if (input.tagName === "INPUT") input.setAttribute("aria-invalid", "true"); input.focus(); showError(err, message, input.parentElement); };
  const save = btn("Save", async () => {
    if (save.disabled) return;
    newDay();
    if (dish.value.trim()) addDish();   // typed but not added yet
    const cost = parsePrice(d.priceText);
    if (!clean(d.placeName)) return fail("Add the place.", place);
    if (!d.way) return fail("Choose Eat in, Takeout or Delivery.", ways.firstChild);
    if (!isDay(d.date) || d.date > today()) return fail("Choose a date up to today.", date);
    if (Number.isNaN(cost)) return fail("Enter the price as a number, like 24.50.", price);
    save.disabled = true;
    try {
      const meal = await saveMeal({ id: d.editingId, placeId: d.placeId, placeName: d.placeName, date: d.date, way: d.way, items: d.items, rating: d.rating, price: cost, note: d.note, photos: d.photos });
      notice = "Meal saved.";
      const { dishes, lists } = await loadData(), ranked = new Set(lists.flatMap((l) => l.dishIds)), had = new Set(meal.items.map((i) => i.dishId));
      await leave(() => showPlace(meal.placeId, dishes.filter((x) => had.has(x.id) && x.verdict === "again" && !ranked.has(x.id))));
    } catch (e) { save.disabled = false; more.after(err); showError(err, friendly(e)); }
  }, "primary");
  const cancel = async () => {
    const dirty = d.editingId ? draftKey(d) !== startedAs || d.restored : hasContent(d);
    if (dirty && !(await confirmBox(d.editingId ? "Discard your changes?" : "Discard this meal?", "Discard", "Keep editing"))) return;
    const back = d.editingId ? stats.get(d.placeId)?.place.id : null;
    leave(back ? () => showPlace(back) : showDecide);
  };
  const ways = segment("Way", WAYS, d.way, (v) => { d.way = v; clearErr(); keep(); }, false);

  show(() => guard(() => showMealForm(d)), topBar(d.editingId ? "Edit meal" : "Log a meal", null, "form"),
    field("m-place", "Place", place), options("place-list", [...stats.values()].map((s) => s.place.name).sort((a, b) => a.localeCompare(b))),
    ways,
    h2("What you had"), items, field("m-dish", "Dish", dish), names, row(btn("Add dish", () => { addDish(); dish.focus(); })),
    h2("Photos"), photos, photoNote, more, err,
    el("div", { className: "bar" }, save, btn("Cancel", cancel)));
  drawNames(); drawItems(); drawPhotos();
}

// ---------- Settings ----------
function drawTheme() {
  let now = "light";
  try { now = lsGet("theme") ?? "light"; } catch { /* storage blocked: Light */ }
  fill($("theme-box"), segment("Look", [["light", "Light"], ["auto", "Auto"], ["dark", "Dark"]], now, (v) => {
    try { lsSet("theme", v); } catch { /* still applies for this visit */ }
    applyTheme(v);
    paintBar();
  }, false));
}
async function drawSize() {
  const warn = $("size-warning");
  try {
    const { bytes, photos } = await backupSize();
    $("photo-size").textContent = `${plural(photos, "photo")}, ${bytes < 1e6 ? "less than 1 MB" : `about ${Math.round(bytes / 1e6)} MB`} to save for a new phone`;
    const limit = MAX_IMPORT_BYTES;
    warn.hidden = bytes < 160e6;
    warn.textContent = bytes >= limit ? "This is too big to bring in on a new phone. The most is 200 MB. Delete some photos first." : "Photos are getting close to the most a new phone can bring in, 200 MB.";
  } catch { $("photo-size").textContent = ""; warn.hidden = true; }
}
function openSettings() {
  drawTheme();
  openBackup();
  drawSize();
  $("backup").querySelector(".tabbar")?.remove();
  const bar = tabbar(null);   // the tabs are the way out of Settings
  bar.addEventListener("click", (e) => { if (e.target.closest("button")) closeBackup(); }, true);
  $("backup").append(bar);
  paintBar();
}

// First-open tour (shell's showTour); Settings can show it again.
function tourCards() {
  // The map's required credit, shown once at the start so the map itself stays clear; Settings, About has it for good.
  const credit = el("p", { className: "set-hint" }, "Map: OpenFreeMap © OpenMapTiles, data from ",
    el("a", { href: "https://www.openstreetmap.org/copyright", target: "_blank", rel: "noopener noreferrer", textContent: "OpenStreetMap" }));
  return [
    { title: "Log a meal", text: "Tap + and add the place and how you ate. Dishes, photos and a rating are up to you.", body: credit, art: ["M100 25a50 50 0 1 0 0.1 0", "M100 45a30 30 0 1 0 0.1 0", "!M35 25v100M165 25c-12 15-12 40 0 50v50"] },
    { title: "Your places", text: "Each place keeps your usual, what to order again and what to skip. Save places you want to try there too.", art: ["M100 15c-27 0-45 20-45 43 0 32 45 77 45 77s45-45 45-77c0-23-18-43-45-43z", "!M100 45a13 13 0 1 0 0.1 0"] },
    { title: "Pick for me", text: "Can't decide? Get an old favorite, one it's been a while for, and something new.", art: ["M20 40h45v70H20zM77 40h45v70H77z", "!M135 40h45v70h-45z"] },
    keyTourCard()
  ].filter(Boolean);
}

// ---------- Start ----------
(async () => {
  if (!(await initShell())) return;
  const sort = lsGet("sort");
  if (["recent", "rating", "name"].includes(sort)) ui.sort = sort;
  $("cleared-btn").onclick = () => { openSettings(); $("import-input").click(); };
  window.addEventListener("shell-data-changed", async () => {
    await oneListEach().catch(() => {});
    ui.seen.clear();
    await Promise.all([drawSize(), guard(current)]);
    $("backup-status").scrollIntoView({ block: "center", behavior: "instant" });
  });
  guard(showDecide);
})();

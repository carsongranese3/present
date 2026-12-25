// Fishing UI, V5 look: fish prints (design/fishing-prints.dc.html; docs/design.md). The art is in fish-art.js, prints/ and brush/.
// Calls only the fishing.js contract and the shell; the draft store is the one store it writes itself.
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith("aria-") || k === "role" || k === "for" ? e.setAttribute(k, v) : (e[k] = v);
  e.append(...kids.filter((k) => k !== null && k !== undefined && k !== false && k !== ""));
  return e;
}
const btn = (text, onclick, className = "", props = {}) => el("button", { type: "button", textContent: text, onclick, className, ...props });
const bar = (...kids) => el("div", { className: "bar" }, ...kids);
const row = (...kids) => el("div", { className: "row" }, ...kids);
const p = (text, props = {}) => el("p", { textContent: text, ...props });
// Nothing here yet: a sheet with a drawing and one button; it goes away with the first entry.
const startWindow = (drawing, title, label = null, fn = null) => el("section", { className: "start" }, el("span", { className: "rod k" }), el("span", { className: "start-art" }, drawing),
  h2(title), label ? btn(label, fn, "primary") : null);
const h1 = (text) => el("h1", { textContent: text, tabIndex: -1 });
const h2 = (text) => el("h2", { textContent: text });
const fill = (box, ...kids) => box.replaceChildren(...kids.filter((k) => k !== null && k !== undefined && k !== false && k !== ""));
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
// Inline SVG: shapes = [[tag, attrs, text?], ...]; decorative unless a label is given.
function svg(viewBox, shapes, label = null) {
  const NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg");
  s.setAttribute("viewBox", viewBox);
  if (label) { s.setAttribute("role", "img"); s.setAttribute("aria-label", label); } else s.setAttribute("aria-hidden", "true");
  for (const [tag, attrs, text] of shapes) {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (text) e.textContent = text;
    s.append(e);
  }
  return s;
}
const line2 = { fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round" };
// Constant drawings only (fish-art.js), never typed text.
const art = (markup) => { const t = el("template"); t.innerHTML = markup; return t.content.firstElementChild; };
const ICONS = {
  gear: [["path", { transform: "scale(.857)", d: "M22.3 11.7L26 11.9V16.1L22.3 16.3 21.5 18.2 24 21 21 24 18.2 21.5 16.3 22.3 16.1 26H11.9L11.7 22.3 9.8 21.5 7 24 4 21 6.500 18.200 5.700 16.300 2 16.100V11.900L5.700 11.700 6.500 9.800 4 7 7 4 9.800 6.500 11.700 5.700 11.900 2H16.100L16.300 5.700 18.200 6.500 21 4 24 7 21.500 9.800z", ...line2, "stroke-width": "2.4" }], ["circle", { cx: 12, cy: 12, r: 3.4, ...line2, "stroke-width": "2" }]],
  filter: [["path", { d: "M3 6h18M6.500 12h11M10 18h4", ...line2, "stroke-width": "2.6" }]],
  back: [["path", { d: "M15 4l-8 8 8 8", ...line2, "stroke-width": "2.8" }]],
  next: [["path", { d: "M9 4l8 8-8 8", ...line2, "stroke-width": "2.8" }]],
  close: [["path", { d: "M6 6l12 12M18 6L6 18", ...line2, "stroke-width": "2.6" }]],
  photo: [["rect", { x: 3, y: 5, width: 18, height: 14, ...line2 }], ["circle", { cx: 9, cy: 10, r: 1.5, ...line2 }], ["path", { d: "M21 16l-5-5-9 8", ...line2 }]],
  kept: [["path", { d: "M2 3l19-1 1 20H2z", fill: "currentColor" }], ["path", { class: "cut", d: "M6.500 12.500l4 4 7-8.500", fill: "none", "stroke-width": 3 }]],
  released: [["path", { d: "M15.500 3.500A9.300 9.300 0 1 0 21 14M11 13L21.500 2.500M14.500 2.500h7v7", ...line2, "stroke-width": "3" }]],
};
const icon = (name) => svg("0 0 24 24", ICONS[name]);
const iconBtn = (name, label, onclick, props = {}) => el("button", { type: "button", className: "ib", "aria-label": label, onclick, ...props }, icon(name));
// Kept = filled box with a check, released = arrow leaving a ring: shape and word, never color alone.
const keptMark = (kept) => (kept == null ? null : el("span", { className: "mark" }, icon(kept ? "kept" : "released"), kept ? "Kept" : "Released"));

// ---- fish art: every species prints in its own ink; a name the user typed uses "other" ----
const fishKey = (species) => { const k = species.trim().toLowerCase().replace(/\s+/g, "-"); return Object.hasOwn(FISH_INK, k) ? k : "other"; };
const INK_NAMES = { "#D8371B": "red", "#00796B": "teal", "#A15C00": "ochre", "#22338F": "blue", "#14161B": "black" };
const inkOf = (species) => INK_NAMES[FISH_INK[fishKey(species)]];
const print = (species, className = "") => el("img", { src: `prints/${fishKey(species)}.svg`, alt: "", className: "print " + className });
const outline = (species) => art(FISH_OUTLINE[fishKey(species)]);
// The inked band every page starts with.
const band = (ink, ...kids) => el("header", { className: "band " + ink }, ...kids);
const backBtn = (label, fn) => el("button", { type: "button", className: "back", onclick: go(fn) }, icon("back"), label);
// Pick one of a few words; the picked one sits on a dab of paint.
const dabs = (label, items, now, pick) => el("div", { className: "dabs", role: "group", "aria-label": label },
  ...items.map(([key, text]) => btn(text, () => pick(key), "dab", { id: "w-" + key, "aria-pressed": String(now === key) })));
// Redraws the page and keeps the focus on the word that was tapped.
const redraw = (fn, id) => guard(async () => { const y = scrollY; await fn(); $(id)?.focus({ preventScroll: true }); scrollTo({ top: y, behavior: "instant" }); });
const pct = (n, total) => (total ? ` (${Math.round((n / total) * 100)}%)` : "");

// ---- state ----
const S = { catches: [], trips: [], tides: null, limits: null, unsaved: [] };
async function loadAll() {
  [S.catches, S.trips] = await Promise.all([listCatches(), listTrips()]);
  S.unsaved = await unsavedPhotos(S.catches);
  unsavedPhotoCount = S.unsaved.length;
  refreshBanners();
}
const tripById = (id) => S.trips.find((t) => t.id === id) ?? null;

// ---- formatting ----
const pad = (n) => String(n).padStart(2, "0");
const timeOnly = (iso) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).toLowerCase();
const mon = (d) => d.toLocaleDateString("en-US", { month: "short" });
const fmtDateTime = (iso) => { const d = new Date(iso); return `${d.toLocaleDateString("en-US", { weekday: "short" })} ${shortDate(iso)}, ${timeOnly(iso)}`; };
const shortDate = (iso) => { const d = new Date(iso); return `${mon(d)} ${d.getDate()}` + (d.getFullYear() !== new Date().getFullYear() ? `, ${d.getFullYear()}` : ""); };
const localDay = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const toLocalInput = (iso) => { const d = new Date(iso); return `${localDay(iso)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fromLocalInput = (v) => { const d = new Date(v); return v && !isNaN(d) ? d.toISOString() : null; };
const fmtLen = (n) => `${n} in`;
function fmtWeight(lb) {
  const oz = Math.round(lb * 16);
  const whole = Math.floor(oz / 16), rest = oz % 16;
  return whole === 0 ? `${rest} oz` : rest ? `${whole} lb ${rest} oz` : `${whole} lb`;
}
const sizeText = (c) => (c.lengthIn != null ? fmtLen(c.lengthIn) : c.weightLb != null ? fmtWeight(c.weightLb) : "");
const fmtDuration = (min) => (min == null ? "Running" : min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${pad(min % 60)} min`);
const tideWord = { rising: "Rising", falling: "Falling", high: "High", low: "Low" };
function tideLine(c) {
  if (!S.tides) return null;
  const t = tideAt(S.tides, c.caughtAt, catchPosition(c));
  if (!t.state) return t.reason === "too_far" ? "Tide: No tide station nearby" : "Tide: No tide data for this date";
  return `Tide: ${tideWord[t.state]}, about ${t.heightFt.toFixed(1)} ft, ${t.stationName}${t.isDefault ? " (default station)" : ""}`;
}
const moonLine = (iso) => { const m = moonAt(iso); return `Moon: ${m.name}, ${m.illumination}%`; };
const bestText = (b) => (b.kind === "first" ? `First ${b.species}` : b.kind === "longest" ? `Longest ${b.species}` : `Heaviest ${b.species}`);
const gainedText = (b) => (b.kind === "first" ? `First ${b.species}!` : b.kind === "longest" ? `New longest ${b.species}: ${fmtLen(b.value)}` : `New heaviest ${b.species}: ${b.value} lb`);

// ---- screen switching ----
let urls = [], ticker = null, toast = null;
function blobUrl(b) { const u = URL.createObjectURL(b); urls.push(u); return u; }
function show(...kids) {
  stopWatch();
  clearInterval(ticker);
  ticker = null;
  onVisible = null;
  urls.forEach(URL.revokeObjectURL);
  urls = [];
  $("app").replaceChildren(...kids.filter((k) => k !== null && k !== undefined && k !== false && k !== ""));
  window.scrollTo(0, 0);
  $("app").querySelector("h1")?.focus();
}
let onVisible = null;
document.addEventListener("visibilitychange", () => { if (!document.hidden) onVisible?.(); else stopWatch(); });

async function guard(fn) {
  try { await fn(); } catch (e) {
    show(h1("Something went wrong"), p(String(e?.message ?? e), { role: "alert" }), bar(btn("Home", () => guard(showHome), "primary")));
  }
}
const go = (fn) => () => guard(fn);

// ---- photos ----
function photoImg(id, { full = false, alt = "" } = {}) {
  const box = el("span", { className: full ? "photo-full" : "thumb" });
  getPhoto(id).then((ph) => {
    if (!ph) { box.append(el("span", { className: "missing", textContent: "Photo missing" })); return; }
    box.append(el("img", { src: blobUrl(full && ph.blob ? ph.blob : ph.thumb), alt }));
  }).catch(() => {});
  return box;
}

// Take photo / From library; onFile(file, fromLibrary). F12: a library pick under 2 minutes old counts as a camera photo.
function addPhotoButtons(onFile, onlyLibrary = false) {
  const out = [];
  for (const [label, capture] of onlyLibrary ? [["Add from Photos", false]] : [["Take photo", true], ["From library", false]]) {
    const input = el("input", { type: "file", accept: "image/*", hidden: true });
    if (capture) input.capture = "environment";
    input.onchange = () => {
      const f = input.files[0];
      input.value = "";
      if (f) onFile(f, !capture && Date.now() - f.lastModified > 120000);
    };
    out.push(btn(label, () => input.click()), input);
  }
  return out;
}

const photoName = (c, n) => `fishing-${localDay(c.caughtAt)}-${n}.jpg`;

// Shares the photos in one sheet; "shared" marks them saved (F12). Returns the shell share result or "denied".
async function sharePhotos(items) {   // items: [{ photoId, catch }]
  const files = [];
  for (const [i, it] of items.entries()) {
    const ph = await getPhoto(it.photoId);
    if (ph?.blob) files.push([it.photoId, new File([ph.blob], photoName(it.catch, i + 1), { type: "image/jpeg" })]);
  }
  if (!files.length) return "cancelled";
  let r;
  try { r = await shareFile(files.map((f) => f[1])); }
  catch (e) { return e.name === "NotAllowedError" ? "denied" : "failed"; }
  if (r === "shared") { await markPhotosSaved(files.map((f) => f[0])); await loadAll(); }
  if (r === "unsupported") saveToPhotos(files[0][1], files[0][1].name);   // shell's press-and-hold view, one photo
  return r;
}

// Full-screen photo with actions; list = [{ photoId, catchId }], index = start.
function photoViewer(list, index, { onOpenCatch = null } = {}) {
  const d = el("dialog", { className: "photo-view", "aria-label": "Photo" });
  const local = [];
  const render = async () => {
    local.forEach(URL.revokeObjectURL);
    local.length = 0;
    const it = list[index];
    const c = S.catches.find((x) => x.id === it.catchId);
    const ph = await getPhoto(it.photoId);
    const kids = [];
    if (!ph) kids.push(p("Photo missing"));
    else {
      const u = URL.createObjectURL(ph.blob ?? ph.thumb);
      local.push(u);
      kids.push(el("img", { src: u, alt: c ? `${c.species}, ${shortDate(c.caughtAt)}` : "Photo" }));
    }
    if (c) kids.push(p(`${c.species}, ${fmtDateTime(c.caughtAt)}`));
    const status = p("", { role: "status" });
    const actions = el("div", { className: "row" });
    if (list.length > 1) actions.append(
      btn("Previous", () => { index--; render(); }, "", { disabled: index === 0 }),
      btn("Next", () => { index++; render(); }, "", { disabled: index === list.length - 1 }));
    if (ph?.blob && c) {
      actions.append(btn("Save to Photos", async (e) => {
        e.target.disabled = true;
        const r = await sharePhotos([{ photoId: it.photoId, catch: c }]);
        status.textContent = r === "shared" ? "Saved to Photos." : r === "failed" || r === "denied" ? "Couldn't share. Try again." : "";
        e.target.disabled = false;
      }));
      if (ph.savedAt) kids.push(p("Saved to Photos"));
    } else if (ph && !ph.blob && c) {
      kids.push(p("Full photo not in this backup — Add from Photos"));
      actions.append(...addPhotoButtons((f, lib) => replaceThumbOnly(c, it.photoId, f, lib, status, () => { d.close(); }), true));
    }
    if (onOpenCatch && c) actions.append(btn("Open catch", () => { d.close(); onOpenCatch(c.id); }));
    actions.append(btn("Close", () => d.close()));
    fill(d, ...kids, status, actions);
  };
  d.addEventListener("close", () => { local.forEach(URL.revokeObjectURL); d.remove(); });
  document.body.append(d);
  render().then(() => d.showModal());
}

// F11 Add from Photos on a thumbnail-only photo.
async function replaceThumbOnly(c, photoId, file, fromLibrary, status, done) {
  status.textContent = "Processing photo...";
  let processed;
  try { processed = await processPhoto(file, 2048, 0.85); }
  catch { status.textContent = "Couldn't read that photo. Try another."; return; }
  try {
    await replacePhoto(c.id, photoId, { ...processed, fromLibrary });
    await loadAll();
    done?.();
    guard(() => showCatch(c.id));
  } catch { status.textContent = "Couldn't save the photo. Nothing was changed."; }
}

// ---- location ----
let watchId = null, watchTimer = null;
function stopWatch() {
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
  clearTimeout(watchTimer);
}
// onUpdate({ coords } | { denied } | { timeout })
function startWatch(onUpdate) {
  stopWatch();
  if (!("geolocation" in navigator) || !isSecureContext) { onUpdate({ denied: true }); return; }
  watchTimer = setTimeout(() => onUpdate({ timeout: true }), 30000);
  watchId = navigator.geolocation.watchPosition((pos) => {
    onUpdate({ coords: pos.coords });
  }, (err) => { if (err.code === 1) { stopWatch(); onUpdate({ denied: true }); } }, { enableHighAccuracy: true, maximumAge: 0 });
}
function freshFix() {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator) || !isSecureContext) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracyM: Math.round(pos.coords.accuracy) }),
      () => resolve(null), { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
  });
}
const mapsUrl = (lat, lng, label) => `https://maps.apple.com/?ll=${lat},${lng}&q=${label}`;

// ---- draft (AC21) ----
const DRAFT_ID = "current";
const getDraft = () => get("draft", DRAFT_ID).catch(() => undefined);
async function saveDraft(d) {
  try { await run("draft", "readwrite", (t) => { t.objectStore("draft").put({ ...d, id: DRAFT_ID }); }); }
  catch { reportSaveError(); }
}
const clearDraft = () => run("draft", "readwrite", (t) => { t.objectStore("draft").delete(DRAFT_ID); }).catch(() => {});

function newDraft() {
  const running = runningTrip(S.trips);
  return { editingId: null, species: "", caughtAt: new Date().toISOString(), lat: null, lng: null, accuracyM: null,
    locationStatus: "unavailable", noLocation: false, locMode: "keep", note: "", photos: [], lengthText: "", lbText: "", ozText: "",
    kept: null, bait: null, tripId: running ? running.id : null, tripTouched: false, locAt: Date.now() };
}
function draftFromCatch(c) {
  const lb = c.weightLb != null ? Math.floor(Math.round(c.weightLb * 16) / 16) : null;
  return { ...newDraft(), editingId: c.id, species: c.species, caughtAt: c.caughtAt, lat: c.lat, lng: c.lng, accuracyM: c.accuracyM,
    locationStatus: c.locationStatus, note: c.note, photos: [...(c.photoIds ?? [])], lengthText: c.lengthIn != null ? String(c.lengthIn) : "",
    lbText: lb != null && lb > 0 ? String(lb) : "", ozText: c.weightLb != null ? String(Math.round(c.weightLb * 16) % 16 || "") : "",
    kept: c.kept ?? null, bait: c.bait ?? null, tripId: c.tripId ?? null, tripTouched: true };
}

const formKey = (x) => JSON.stringify([x.species.trim(), x.photos.map((ph) => (typeof ph === "string" ? ph : "new")), x.note.trim(),
  x.lengthText.trim(), x.lbText.trim(), x.ozText.trim(), x.kept, x.bait, x.tripId, x.caughtAt, x.locMode]);
function draftDirty(d) {   // needs loadAll()
  if (!d.editingId) return draftEntered(d);
  const c = S.catches.find((x) => x.id === d.editingId);
  return !!c && formKey(d) !== formKey(draftFromCatch(c));
}
// Every way to a new form: a draft with something in it is only replaced after asking.
async function startForm(d) {
  await loadAll();
  const old = await getDraft();
  const keep = old && draftDirty(old) && !(await confirmBox("Discard the catch you were logging?", "Discard", "Keep it"));
  return openForm(keep ? old : d);
}

// "" | error text; value null = blank.
function parseLength(text) {
  const t = text.trim().replace(",", ".");
  if (!t) return { value: null, error: "" };
  if (!/^\d+(\.\d+)?$/.test(t)) return { value: null, error: "Use a number of inches" };
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return { value: null, error: "Use at most 2 decimals" };
  const v = Number(t);
  return v < 1 || v > 150 ? { value: null, error: "Use 1 to 150 inches" } : { value: v, error: "" };
}
function parseWeight(lbText, ozText) {
  const lb = lbText.trim(), oz = ozText.trim();
  if (!lb && !oz) return { value: null, error: "" };
  if ((lb && !/^\d+$/.test(lb)) || (oz && !/^\d+$/.test(oz))) return { value: null, error: "Use whole pounds and ounces" };
  const L = Number(lb || 0), O = Number(oz || 0);
  if (L > 1000 || O > 15) return { value: null, error: "Pounds 0 to 1000, ounces 0 to 15" };
  const v = Math.round((L + O / 16) * 100) / 100;
  return v < 0.01 || v > 1000 ? { value: null, error: "Enter a weight above 0" } : { value: v, error: "" };
}

// ---- Catches: List / Photos / Stats ----
let speciesFilter = null, tripBannerDismissed = false, catchView = "list", allCatches = false;
const HOME_ROWS = 3;   // under the big one; the rest open with "All N catches"
let catchBack = null;   // where Back on a catch goes: [label, fn]; null = Catches
const homeBack = () => { const y = scrollY; return ["Catches", () => showHome(y)]; };   // back to the same place in the list
const openCatch = (id, back = homeBack()) => { catchBack = back; return guard(() => showCatch(id)); };
const logCatch = go(() => startForm(newDraft()));
const setFilter = (key) => { speciesFilter = key; return guard(showHome); };

async function showHome(y = 0) {
  await loadAll();
  const running = runningTrip(S.trips);
  const bySpecies = new Map();   // most recently caught first
  for (const c of S.catches) { const k = c.species.toLowerCase(), e = bySpecies.get(k) ?? { name: c.species, n: 0 }; e.n++; bySpecies.set(k, e); }
  if (speciesFilter && !bySpecies.has(speciesFilter)) speciesFilter = null;
  const list = speciesFilter ? S.catches.filter((c) => c.species.toLowerCase() === speciesFilter) : S.catches;

  const top = band("red", el("div", { className: "top" }, h1("Catches"),
    bySpecies.size > 1 ? iconBtn("filter", "Filter", () => filterDialog(bySpecies)) : null,
    iconBtn("gear", "Settings", openFishingBackup)),
    dabs("Show", [["list", "List"], ["photos", "Photos"], ["stats", "Stats"]], catchView, (v) => { catchView = v; redraw(showHome, "w-" + v); }));
  if (speciesFilter) top.append(el("button", { type: "button", className: "filtered", "aria-label": `Showing ${bySpecies.get(speciesFilter).name}. Show all`, onclick: () => setFilter(null) },
    `${bySpecies.get(speciesFilter).name} only`, icon("close")));
  const kids = [top];
  if (running) {
    const n = S.catches.filter((c) => c.tripId === running.id).length;
    top.append(btn(`Trip running since ${timeOnly(running.startAt)}, ${plural(n, "catch", "catches")}`, go(() => showTrip(running.id)), "running"));
    if (!tripBannerDismissed && Date.now() - Date.parse(running.startAt) > 12 * 36e5) {
      const last = S.catches.filter((c) => c.tripId === running.id).sort((a, b) => (a.caughtAt < b.caughtAt ? 1 : -1))[0];
      kids.push(el("div", { className: "banner", role: "status" },
        p(`A trip is still running (started ${fmtDateTime(running.startAt)}).`),
        btn("End trip", () => showEndTrip(running, last?.caughtAt ?? running.startAt, showHome)),
        btn("Dismiss", () => { tripBannerDismissed = true; guard(showHome); })));
    }
  }
  if (catchView === "photos") kids.push(photoGrid(list));
  else if (catchView === "stats") kids.push(...statsBlocks(list));
  else if (!list.length) kids.push(startWindow(outline("Redfish"), "No catches yet", "Log a catch", logCatch));
  else {
    const [c, ...rest] = list;
    top.append(el("button", { type: "button", className: "hero", onclick: () => openCatch(c.id) }, print(c.species, "white"),
      el("span", { className: "hero-top" }, el("b", { textContent: c.species }), sizeText(c) ? el("b", { textContent: sizeText(c) }) : null),
      el("span", { className: "hero-sub" }, keptMark(c.kept) ?? el("span"), el("span", { textContent: fmtDateTime(c.caughtAt) }))));
    const some = !allCatches && !speciesFilter && rest.length > HOME_ROWS;
    if (rest.length) kids.push(el("ul", { className: "rows" }, ...(some ? rest.slice(0, HOME_ROWS) : rest).map((x) => el("li", {}, catchRow(x)))));
    if (some) kids.push(el("div", { className: "row" }, btn(`All ${list.length} catches`, go(async () => {
      allCatches = true;
      const y = scrollY;
      await showHome();
      scrollTo({ top: y, behavior: "instant" });
      $("app").querySelectorAll(".row-btn")[HOME_ROWS]?.focus({ preventScroll: true });
    }))));
  }
  kids.push(toastBox(), tabbar("catches"));
  show(...kids);
  scrollTo({ top: y, behavior: "instant" });
}

const catchRow = (c, back) => el("button", { type: "button", className: "row-btn", onclick: () => openCatch(c.id, back) }, print(c.species),
  el("span", { className: "row-text" }, el("b", { textContent: c.species }),
    sizeText(c) || c.kept != null ? el("span", { className: "row-size" }, sizeText(c) ? el("strong", { textContent: sizeText(c) }) : null, keptMark(c.kept)) : null,
    el("span", { textContent: fmtDateTime(c.caughtAt) })));

function filterDialog(bySpecies) {
  const d = el("dialog", { className: "pick", "aria-label": "Filter by fish" });
  const item = (key, name, n) => btn(`${name}, ${n}`, () => { d.close(); setFilter(key); }, "", { "aria-pressed": String(speciesFilter === key) });
  d.append(h2("Show"), item(null, "All fish", S.catches.length), ...[...bySpecies].map(([k, e]) => item(k, e.name, e.n)), btn("Cancel", () => d.close(), "quiet"));
  d.addEventListener("close", () => d.remove());
  document.body.append(d);
  d.showModal();
}

// The bottom bar: carved printing blocks; the picked one is inked and stands up. The baren in the middle is Log catch.
function tabbar(active) {
  const tab = (key, label, fn) => el("button", { type: "button", className: "tab", onclick: go(fn),
    ...(active === key ? { "aria-current": "page" } : {}) }, el("span", { className: "blk" }, art(BAR_ART[key])), el("span", { className: "tab-name", textContent: label }));
  return el("nav", { className: "tabbar", "aria-label": "Main" },
    tab("catches", "Catches", () => { allCatches = false; return showHome(); }), tab("fish", "Fish", () => { fishView = "types"; return showFish(); }),
    el("button", { type: "button", className: "tab-add", "aria-label": "Log catch", onclick: logCatch }, art(BAR_ART.add)),
    tab("today", "Today", showToday), tab("trips", "Trips", showTrips));
}
let backupBack = showHome;   // where closing Settings returns to

// ---- Fish: a wood block per type; each opens that type's kinds, caught or not ----
let fishView = "types", fishPlace = { type: null, find: "", y: 0 }, typesY = 0;   // where Back returns to
const bestSize = (b) => (b.longest ? [fmtLen(b.longest.lengthIn), b.longest] : b.heaviest ? [fmtWeight(b.heaviest.weightLb), b.heaviest] : ["", b.first]);

// Every type with its kinds; species the user typed come last.
function fishTypes() {
  const bests = new Map(personalBests(S.catches).map((b) => [b.species.toLowerCase(), b]));
  const own = [...bests.values()].filter((b) => !SPECIES_PRESETS.some((s) => s.toLowerCase() === b.species.toLowerCase())).map((b) => b.species);
  return { types: own.length ? [...SPECIES_GROUPS, ["Other", own, "other"]] : SPECIES_GROUPS, got: (n) => bests.get(n.toLowerCase()) };
}
// from: where Back from the fish's page returns to
function fishCell(n, b, from) {
  const [size, on] = b ? bestSize(b) : [];
  return el("button", { type: "button", className: b ? "cell got" : "cell", onclick: () => { fishPlace = { ...from(), y: scrollY }; guard(() => showSpecies(n)); } },
    ...(b ? [el("span", { className: "rod" }), print(n), el("b", { textContent: b.species }), el("span", { className: "best", textContent: [size, shortDate(on.caughtAt)].filter(Boolean).join(", ") })]
      : [outline(n), el("b", { textContent: n }), el("span", { className: "vh", textContent: "Not caught yet" })]));
}
const fishGrid = (cells) => el("ul", { className: "fish-grid" }, ...cells.map((c) => el("li", {}, c)));
const caughtCount = (n, total) => el("p", { className: "count" }, el("strong", { textContent: n }), ` of ${total} caught`);
const backToFish = () => (fishPlace.type ? showType(fishPlace.type, null, fishPlace.y) : showFish(fishPlace));

// Also found by its other names ("red drum") and with the spaces left out ("mahimahi").
const fishWords = (text) => text.toLowerCase().split(/[\s-]+/).filter(Boolean);
function fishMatch(n, words) {
  const all = [n, n.replace(/[\s-]/g, ""), ...(S.limits?.entries.find((e) => e.species === n)?.aliases ?? [])].join(" ").toLowerCase();
  return words.every((w) => all.includes(w));
}
function fishSearch(id, value) {
  const s = el("input", { type: "search", id, className: "fish-find", placeholder: "Find a fish", autocomplete: "off", value });
  s.setAttribute("aria-label", "Find a fish"); s.setAttribute("autocorrect", "off"); s.spellcheck = false;
  return s;
}

async function showFish({ find = "", y = 0 } = {}) {
  await loadAll();
  const { types, got } = fishTypes(), names = types.flatMap(([, list]) => list);
  const search = fishSearch("fish-find", find);
  const list = el("div");
  const draw = () => {
    const words = fishWords(search.value);
    if (!words.length && fishView === "types") {
      return fill(list, el("ul", { className: "fish-types" }, ...types.map(([title, kinds, face]) => {
        const n = kinds.filter(got).length;
        return el("li", {}, el("button", { type: "button", className: "type-block", "aria-label": `${title}, ${n} of ${kinds.length} caught`, onclick: () => { typesY = scrollY; guard(() => showType(title)); } },
          print(face), el("b", { textContent: title }), el("span", { textContent: `${n} of ${kinds.length}` })));
      })));
    }
    const shown = names.filter((n) => (fishView === "types" || got(n)) && fishMatch(n, words));
    fill(list, shown.length ? fishGrid(shown.map((n) => fishCell(n, got(n), () => ({ type: null, find: search.value }))))
      : p(words.length ? "No fish found." : "None yet.", { className: "none", role: "status" }));
  };
  search.oninput = draw;
  draw();
  show(el("div", { className: "wall" },
    band("blue", el("div", { className: "top" }, h1("Fish"), caughtCount(names.filter(got).length, names.length)),
      dabs("Show", [["types", "Types"], ["got", "Caught"]], fishView, (v) => { fishView = v; guard(async () => { await showFish({ find: search.value }); $("w-" + v)?.focus({ preventScroll: true }); }); }),
      search), list),
    toastBox(), tabbar("fish"));
  scrollTo({ top: y, behavior: "instant" });
}

// One type. fresh = a species just caught for the first time: its print is made in front of you.
async function showType(title, fresh = null, y = 0) {
  await loadAll();
  const { types, got } = fishTypes(), type = types.find(([t]) => t === title);
  if (!type) return showFish();   // the last typed-in species was deleted
  const kinds = type[1], cells = kinds.map((n) => fishCell(n, got(n), () => ({ type: title }))), count = caughtCount(kinds.filter(got).length, kinds.length);
  show(el("div", { className: "wall" },
    band("blue", backBtn("Fish", () => showFish({ y: typesY })), h1(title), count), fishGrid(cells)),
    toastBox(), tabbar("fish"));
  scrollTo({ top: y, behavior: "instant" });
  if (fresh) pressPrint(cells[kinds.findIndex((n) => n.toLowerCase() === fresh.toLowerCase())], fresh, count.firstChild);
}
const showFresh = async (species) => {
  await loadAll();
  typesY = 0;
  return showType(fishTypes().types.find(([, kinds]) => kinds.some((n) => n.toLowerCase() === species.toLowerCase()))[0], species);
};

// The print moment (1.6 s): outline -> wood block -> inked -> paper -> peeled off -> shrinks into the list. A tap skips it.
function pressPrint(cell, species, num) {
  cell.scrollIntoView({ block: "center", behavior: "instant" });
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const W = 350, H = 278, r = cell.getBoundingClientRect(), k = Math.min(1, (innerWidth - 24) / W);
  const cx = innerWidth / 2, cy = innerHeight * 0.42, dx = r.left + r.width / 2 - cx, dy = r.top + r.height / 2 - cy;
  const div = (className, ...kids) => el("div", { className }, ...kids), P = "perspective(1100px) ";
  const lifted = div("p-face p-outline", outline(species)), wet = div("p-wet", print(species, "flip"));
  const wood = div("p-face p-wood", div("p-carved", outline(species)), wet), block = div("p-block", lifted, wood);
  const roller = art(PRESS_ART.roller), pad = art(PRESS_ART.pad), ghost = div("p-ghost", print(species, "flip")), paper = div("p-paper", ghost);
  roller.classList.add("p-roller", "ink-" + inkOf(species)); pad.classList.add("p-pad");
  const N = 7, SW = W / N, strips = [], peel = div("p-peel");
  for (let i = 0; i < N; i++) {
    const front = div("p-strip", print(species, "flip")), back = div("p-strip back", print(species));
    front.firstChild.style.left = 16 - i * SW + "px"; back.firstChild.style.left = 16 - (N - 1 - i) * SW + "px";
    peel.append(front, back); strips.push([front, back]);
  }
  const stage = div("p-stage", block, roller, paper, pad, peel), scrim = div("p-scrim"), form = div("p-form", h2("Log catch"));
  const mo = el("div", { className: "press", "aria-hidden": "true" }, scrim, stage, form);
  stage.style.left = cx - W / 2 + "px"; stage.style.top = cy - H / 2 + "px"; stage.style.scale = k;
  const runs = [], S1 = r.width / (W * k);
  const run = (node, frames, delay, duration, easing = "linear", fill = "both") => runs.push(node.animate(frames, { delay, duration, easing, fill }));
  const on = (node, at, ms) => run(node, [{ visibility: "visible" }, { visibility: "visible" }], at, ms, "linear", "none");
  document.body.append(mo);
  run(form, [{ transform: "none" }, { transform: "translateY(110%)" }], 0, 220, "cubic-bezier(.5,0,.9,.6)");
  run(scrim, [{ opacity: 0 }, { opacity: 0.82, offset: 0.12 }, { opacity: 0.82, offset: 0.84 }, { opacity: 0 }], 0, 1500);
  on(block, 0, 1310);
  run(block, [{ transform: P + `translate(${dx / k}px, ${dy / k}px) scale(${S1}) rotateY(0deg)` }, { transform: P + "translate(0px, 0px) scale(1) rotateY(180deg)" }], 0, 240, "cubic-bezier(.3,0,.3,1)");
  run(wet, [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 -20% 0 0)" }], 230, 260);
  on(roller, 230, 260);
  run(roller, [{ transform: "translateX(-30px)" }, { transform: "translateX(390px)" }], 230, 260);
  on(paper, 500, 400);
  run(paper, [{ transform: P + "translateY(-520px) rotateX(-60deg)" }, { transform: P + "translateY(0px) rotateX(0deg)" }], 500, 160, "cubic-bezier(.5,0,.9,.6)");
  on(pad, 650, 240);
  run(pad, [[-50, 30], [40, 120], [100, 10], [190, 120], [290, 40]].map(([x, y]) => ({ transform: `translate(${x}px, ${y}px)` })), 650, 240);
  run(ghost, [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0)" }], 670, 200);
  on(peel, 900, 420);
  const ease = (t) => t * t * (3 - 2 * t), frames = strips.map(() => [[], []]);
  for (let step = 0; step <= 16; step++) {
    let x = 0, z = 0, sum = 0;
    const at = strips.map((_, i) => {
      const t = Math.min(1, Math.max(0, (step / 16) * 1.55 - 0.55 * (1 - i / (N - 1)))), a = Math.PI * ease(t), here = [x, z, a];
      sum += x + (SW / 2) * Math.cos(a); x += SW * Math.cos(a); z += SW * Math.sin(a);
      return here;
    }), shift = W / 2 - sum / N;
    at.forEach(([sx, sz, a], i) => {
      const t = `translate3d(${sx + shift}px, 0px, ${sz}px) rotateY(${-a}rad)`;
      frames[i][0].push({ transform: t }); frames[i][1].push({ transform: t + ` translateX(${SW}px) rotateY(${Math.PI}rad)` });
    });
  }
  strips.forEach((pair, i) => pair.forEach((node, j) => run(node, frames[i][j], 900, 420)));
  cell.classList.add("landing");
  run(cell, [{ visibility: "hidden" }, { visibility: "hidden" }], 0, 1310, "linear", "backwards");
  run(cell, [{ transform: `translate(${-dx}px, ${-dy}px) scale(${1 / S1})` }, { transform: "none" }], 1310, 260, "cubic-bezier(.45,0,.35,1.25)", "none");
  for (const node of cell.querySelectorAll("b, .best")) run(node, [{ opacity: 0 }, { opacity: 1 }], 1330, 120);
  run(cell.querySelector(".rod"), [{ opacity: 0 }, { opacity: 1 }], 1440, 100);
  run(num, [{ transform: "scale(1.7)" }, { transform: "none" }], 1440, 150, "cubic-bezier(.3,1.6,.5,1)", "none");
  const end = () => { clearTimeout(timer); runs.forEach((a) => a.cancel()); mo.remove(); cell.classList.remove("landing"); };
  const timer = setTimeout(end, 1620);
  mo.onclick = end;
}

// One kind of fish: its bests, every catch, and the rules.
async function showSpecies(name, { photoId = null, from = null } = {}) {
  await loadAll();
  const mine = S.catches.filter((c) => c.species.toLowerCase() === name.toLowerCase());
  const back = from ? backBtn(...from) : backBtn(fishPlace.type ?? "Fish", backToFish);
  const log = btn("Log catch", go(() => startForm({ ...newDraft(), species: name })), "primary");
  if (!mine.length) {
    return show(band("blue", back, el("div", { className: "big-outline" }, outline(name)), h1(name), p("Not caught yet")), limitsBlock(name, true), row(log), tabbar("fish"));
  }
  const b = personalBests(mine)[0], photos = galleryItems(mine), here = [b.species, () => showSpecies(name, { photoId, from })];
  const fact = (label, value, c) => (value == null ? null : el("div", {}, el("dt", { textContent: label }),
    el("dd", {}, el("strong", { textContent: value }), c ? el("span", { textContent: shortDate(c.caughtAt) }) : null)));
  show(band(inkOf(name), back, el("div", { className: "one" },
    el("div", { className: "hang" }, el("span", { className: "rod k" }), el("span", { className: "hang-paper" }, print(name)), el("span", { className: "dowel" })),
    el("div", { className: "one-facts" }, h1(b.species), el("dl", {}, fact("Times caught", String(mine.length)),
      b.longest && fact("Longest", fmtLen(b.longest.lengthIn), b.longest), b.heaviest && fact("Heaviest", fmtWeight(b.heaviest.weightLb), b.heaviest),
      fact("First catch", sizeText(b.first) || shortDate(b.first.caughtAt), sizeText(b.first) ? b.first : null))))),
  photos.length ? photoPile(photos, photoId, (id) => openCatch(id, here), (id) => { photoId = id; }) : null,
  el("ul", { className: "log" }, ...mine.map((c) => el("li", {}, el("button", { type: "button", onclick: () => openCatch(c.id, here) },
    el("span", { textContent: shortDate(c.caughtAt) }), el("b", { textContent: sizeText(c) }), keptMark(c.kept) ?? el("span"))))),
  limitsBlock(name, true), row(log), tabbar(from ? "catches" : "fish"));
  if (photoId) document.querySelector(".pile-wall")?.scrollIntoView({ block: "center" });
}

const FRESH_RULES = "https://myfwc.com/fishing/freshwater/regulations/general/";
const FRESH_TYPES = ["Bass and sunfish", "Catfish", "Trout and salmon", "Pikes and gars", "More freshwater"], SEA_CATFISH = ["Gafftopsail catfish", "Hardhead catfish"];
const isFresh = (species) => SPECIES_GROUPS.some(([title, kinds]) => FRESH_TYPES.includes(title) && kinds.some((n) => n.toLowerCase() === species.toLowerCase() && !SEA_CATFISH.includes(n)));
// F10: reference only; never compares, warns or blocks.
function limitsBlock(species, inSummary) {
  if (!S.limits || !species) return el("div");
  const e = limitFor(S.limits, species);
  const link = el("a", { href: e?.url ?? (isFresh(species) ? FRESH_RULES : S.limits.fwcUrl), target: "_blank", rel: "noopener noreferrer", textContent: "FWC rules" });
  if (!e) return inSummary ? el("div", { className: "limits" }, p("No limit info in the app. Check FWC before keeping one."), el("p", {}, link)) : el("div");
  const asOf = new Date(S.limits.asOf + "T12:00:00");
  const old = Date.now() - asOf.getTime() > 365 * 864e5;
  return el("div", { className: "limits" },
    e.zone ? p(e.zone) : null,
    ...e.lines.map((l) => p(l)),
    e.seasonYear != null ? p("Season set yearly — check FWC") : null,
    p(`As of ${mon(asOf)} ${asOf.getDate()}, ${asOf.getFullYear()} — check FWC before keeping a fish.${old ? " (may be out of date)" : ""}`),
    el("p", {}, link));
}

// After a save: floats above the bottom bar until it is closed or the page changes.
function toastBox() {
  const t = toast;
  toast = null;
  if (!t) return null;
  const box = el("div", { className: "toast float", role: "status" });
  box.append(iconBtn("close", "Close", () => box.remove()));
  for (const g of t.gained) box.append(p(gainedText(g), { className: "big" }));
  box.append(p("Saved."));
  const status = p("");
  const actions = row(btn("Same again", () => sameAgain(t.catch)));
  if (t.photoIds.length) {
    const n = t.photoIds.length;
    box.append(p(`Save ${plural(n, "photo")} to Photos?`));
    actions.append(btn(`Save to Photos`, async (e) => {
      e.target.disabled = true;
      const r = await sharePhotos(t.photoIds.map((photoId) => ({ photoId, catch: t.catch })));
      status.textContent = r === "shared" ? "Saved to Photos." : r === "denied" ? "Tap Save to Photos again." : r === "failed" ? "Couldn't share. Try again." : "";
      e.target.disabled = r === "shared";
    }));
  }
  box.append(actions, status);
  return box;
}

function sameAgain(c) {
  guard(() => startForm({ ...newDraft(), ...sameAgainDraft(c, S.trips, Date.now()), photos: [], lengthText: "", lbText: "", ozText: "", tripTouched: true }));
}

// Big number keys: the first tap on a number already there replaces it.
function keypad(get, put, dot) {
  let fresh = true;
  const press = (k) => () => {
    const v = get();
    if (k === "del") put(v.slice(0, -1));
    else if (k === ".") { if (!v.includes(".")) put((v || "0") + "."); }
    else put(((fresh ? "" : v) + k).replace(/^0+(?=\d)/, "").slice(0, 6));
    fresh = false;
  };
  const key = (k, label = null) => el("button", { type: "button", onclick: press(k), ...(label && { "aria-label": label }) }, k === "del" ? "⌫" : k);
  return el("div", { className: "keys", role: "group", "aria-label": "Numbers" }, ..."123456789".split("").map((k) => key(k)),
    dot ? key(".", "Point") : el("span"), key("0"), key("del", "Delete"));
}

// ---- Log / edit catch ----
// Forms are a white sheet hung over the blue wall.
const sheetTop = (title) => [el("div", { className: "wall-strip" }), el("span", { className: "rod k sheet-rod" }), h1(title)];
async function openForm(d) {
  await loadAll();
  await saveDraft(d);
  const editing = d.editingId ? S.catches.find((c) => c.id === d.editingId) : null;
  if (d.editingId && !editing) { await clearDraft(); return showHome(); }
  let locNote = d.lat != null ? "fix" : "waiting", saving = false, processing = 0, closed = false;
  const persist = () => (closed ? null : saveDraft(d));   // a photo still processing must not bring a closed form's draft back

  // The photo with its tag: a line of the tag opens its panel in the tray below.
  const lines = {
    fish: ["Fish", () => d.species.trim() || "Choose"],
    len: ["Length", () => (d.lengthText.trim() ? `${d.lengthText} in` : "Add")],
    kept: ["Fish was", () => (d.kept == null ? "Choose" : d.kept ? "Kept" : "Released")],
    bait: ["Bait", () => d.bait?.trim() || "Add"],
    weight: ["Weight", () => [d.lbText && `${d.lbText} lb`, d.ozText && `${d.ozText} oz`].filter(Boolean).join(" ") || "Add"],
    when: ["When", () => fmtDateTime(d.caughtAt)],
    place: ["Place", () => placeText()],
    trip: ["Trip", () => { const t = tripById(d.tripId); return t ? shortDate(t.startAt) : "No trip"; }],
    note: ["Note", () => d.note.trim() || "Add"],
  };
  const SIDES = [["fish", "len", "kept", "bait"], ["weight", "when", "place", "trip", "note"]];
  const old = !editing && draftOld(d);   // reopened later: starts on its time
  let panel = old ? "when" : d.species.trim() ? "len" : "fish", side = old ? 1 : 0, weightKey = "lbText";
  const tagBox = el("div", { className: "tag" }), tray = el("div", { className: "tray", id: "tray" });
  const lineBtns = Object.fromEntries(Object.entries(lines).map(([k, [label]]) => [k,
    el("button", { type: "button", className: "tag-line", "aria-controls": "tray", onclick: () => openPanel(k) }, el("span", { textContent: label }), el("b"))]));
  const sync = () => {
    for (const [k, b] of Object.entries(lineBtns)) { b.lastChild.textContent = lines[k][1](); b.setAttribute("aria-expanded", String(k === panel)); }
    refreshSave();
  };
  const changed = () => { persist(); sync(); };
  const panels = {
    photos: () => [photoBox],
    fish: () => fishPanel(),
    len: () => [lenErr, keypad(() => d.lengthText, (v) => { d.lengthText = v; changed(); }, true), limitsBlock(d.species.trim(), false)],
    weight: () => [el("div", { className: "two", role: "group", "aria-label": "Weight" }, ...[["lbText", "lb"], ["ozText", "oz"]].map(([k, unit]) =>
      btn(unit, () => { weightKey = k; drawTray(); tray.querySelector('[aria-pressed="true"]').focus(); }, "chip", { "aria-pressed": String(weightKey === k) }))),
      wErr, keypad(() => d[weightKey], (v) => { d[weightKey] = v; changed(); }, false)],
    kept: () => [el("div", { className: "two big-two", role: "group", "aria-label": "Kept or released" }, ...[true, false].map((v) =>
      el("button", { type: "button", className: "chip", "aria-pressed": String(d.kept === v), onclick: () => {
        d.kept = d.kept === v ? null : v; changed();
        if (d.kept == null || editing) { drawTray(); tray.querySelectorAll(".chip")[v ? 0 : 1].focus(); } else openPanel("bait");
      } }, keptMark(v)))), limitsBlock(d.species.trim(), false)],
    bait: () => [baitBox, el("label", { htmlFor: "other-bait", textContent: "Other bait" }), otherBait,
      el("datalist", { id: "bait-list" }, ...knownNames(S.catches, "bait", BAIT_PRESETS).map((n) => el("option", { value: n })))],
    when: () => [el("label", { htmlFor: "when", textContent: "When" }), when],
    place: () => [locBox],
    trip: () => [tripBox],
    note: () => [el("label", { htmlFor: "note", textContent: "Note" }), note],
  };
  const drawTray = () => { tray.classList.remove("finding"); fill(tray, ...panels[panel]()); };
  function openPanel(k) {
    panel = k;
    drawTray(); sync();
    (k === "photos" ? tray.querySelector("button") : lineBtns[k])?.focus({ preventScroll: true });
    tray.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }
  const moreBtn = btn("More", () => { side = 1 - side; drawTag(); openPanel(SIDES[side][0]); });
  const drawTag = () => { fill(tagBox, ...SIDES[side].map((k) => lineBtns[k])); moreBtn.textContent = side ? "Back" : "More"; };

  // fish: the ones used most, or any kind by typing
  const fishNames = knownNames(S.catches, "species", SPECIES_PRESETS), topFish = speciesChips(S.catches, SPECIES_PRESETS).slice(0, 6);
  function fishPanel() {
    const search = fishSearch("fish-pick", ""), found = el("div", { className: "fish-pick", role: "group", "aria-label": "Fish" });
    const pick = (n) => { d.species = n; changed(); drawShot(); openPanel("len"); };
    const shown = () => { const words = fishWords(search.value); return words.length ? fishNames.filter((n) => fishMatch(n, words)) : topFish; };
    const draw = () => {
      const typed = search.value.trim().replace(/\s+/g, " "), list = shown();
      fill(found, ...list.map((n) => {
        const pic = print(n);
        pic.loading = "lazy";
        return el("button", { type: "button", className: "chip", "aria-pressed": String(n.toLowerCase() === d.species.trim().toLowerCase()), onclick: () => pick(n) }, pic, n);
      }), typed && !list.some((n) => n.toLowerCase() === typed.toLowerCase()) ? btn(`Use “${typed}”`, () => pick(typed), "use-typed") : null);
    };
    search.maxLength = 60;
    search.oninput = draw;
    search.onkeydown = (e) => { const list = shown(); const typed = search.value.trim().replace(/\s+/g, " ");
      if (e.key === "Enter" && typed && list.length < 2) { e.preventDefault(); pick(list[0] ?? typed); } };
    // Room for the phone's keyboard: the results sit right under the box.
    search.onfocus = () => { tray.classList.add("finding"); requestAnimationFrame(() => tray.scrollIntoView({ block: "start" })); };
    draw();
    return [search, found];
  }

  // photos
  const photoBox = el("div"), shot = el("div", { className: "shot" });
  const drawShot = () => {
    const ph = d.photos[0];
    shot.classList.toggle("empty", !ph);
    fill(shot, ph ? (typeof ph === "string" ? photoImg(ph, { full: true }) : el("img", { src: blobUrl(ph.blob ?? ph.thumb), alt: "" }))
      : d.species.trim() ? print(d.species, "white") : outline("Redfish"),
      el("div", { className: "shot-top" }, title, ph ? iconBtn("photo", `Photos, ${d.photos.length}`, () => openPanel("photos")) : null, iconBtn("close", "Cancel", cancel)),
      ph ? null : row(...addPhotoButtons(onPhoto)), photoStatus);
  };
  const title = h1(editing ? "Edit catch" : "Log catch");
  const renderPhotos = () => {
    const items = d.photos.map((ph, i) => {
      const img = typeof ph === "string" ? photoImg(ph) : el("span", { className: "thumb" }, el("img", { src: blobUrl(ph.thumb), alt: "" }));
      return el("li", {}, img, i === 0 ? el("strong", { textContent: "Cover" }) : null,
        row(i > 0 ? btn("Make cover", () => { d.photos.unshift(d.photos.splice(i, 1)[0]); persist(); renderPhotos(); }) : null,
          btn("Remove", () => { d.photos.splice(i, 1); persist(); renderPhotos(); if (!d.photos.length && panel === "photos") openPanel(SIDES[side][0]); }, "danger")));
    });
    fill(photoBox, el("ul", { className: "photo-strip" }, ...items),
      d.photos.length >= 10 ? p("10 photos max") : row(...addPhotoButtons(onPhoto)));
    drawShot();
  };
  const photoStatus = p("", { role: "status" });
  const onPhoto = async (file, fromLibrary) => {
    photoStatus.textContent = "Processing photo...";
    processing++; refreshSave();
    try {
      const pr = await processPhoto(file, 2048, 0.85);
      if (d.photos.length < 10) d.photos.push({ ...pr, fromLibrary });
      photoStatus.textContent = "";
      await persist();
    } catch { photoStatus.textContent = "Couldn't read that photo. Try another."; }
    processing--;
    if (closed) return;
    if (processing && !photoStatus.textContent) photoStatus.textContent = "Processing photo...";
    renderPhotos(); refreshSave();
  };

  // bait chips
  const baitBox = el("div");
  const otherBait = el("input", { type: "text", id: "other-bait", autocomplete: "off", value: "" });
  otherBait.setAttribute("list", "bait-list");
  const baitChipsNow = baitChips(S.catches, BAIT_PRESETS);
  if (d.bait && !baitChipsNow.some((c) => c.toLowerCase() === d.bait.toLowerCase())) otherBait.value = d.bait;
  const renderBait = () => fill(baitBox, el("div", { className: "chips grid2", role: "group", "aria-label": "Bait" }, ...baitChipsNow.map((c, i) =>
    el("button", { type: "button", className: "chip", "aria-pressed": String(d.bait?.toLowerCase() === c.toLowerCase()), onclick: () => {
      d.bait = d.bait?.toLowerCase() === c.toLowerCase() ? null : c; otherBait.value = ""; changed(); renderBait(); baitBox.querySelectorAll(".chip")[i].focus();
    } }, c))));
  otherBait.oninput = () => { d.bait = otherBait.value.trim() ? otherBait.value : null; changed(); renderBait(); };

  // when
  const when = el("input", { type: "datetime-local", id: "when", value: toLocalInput(d.caughtAt) });
  when.onchange = () => {
    const iso = fromLocalInput(when.value);
    if (!iso) return;
    d.caughtAt = iso;
    const running = runningTrip(S.trips);
    if (!d.tripTouched) d.tripId = running && iso >= running.startAt ? running.id : null;
    renderTrip(); changed();
  };

  // location
  const locBox = el("div"), locStatus = p("", { role: "status" });
  const noLoc = el("input", { type: "checkbox", id: "no-loc", checked: d.noLocation });
  noLoc.onchange = () => { d.noLocation = noLoc.checked; persist(); renderLoc(); noLoc.focus(); };
  const placeText = () => {
    if (editing && d.locMode === "keep") return editing.lat != null ? "Saved" : "None";
    if (d.noLocation || d.locMode === "remove") return "None";
    if (d.lat != null) return d.accuracyM > 100 ? "Rough" : "Located";
    return locNote === "denied" ? "Location is off" : locNote === "timeout" ? "No GPS fix yet" : "Getting location...";
  };
  const locText = () => {
    let msg;
    if (editing && d.locMode === "keep") msg = editing.lat != null ? `Keeping the saved location (+/-${editing.accuracyM} m).` : "No location saved.";
    else if (editing && d.locMode === "remove") msg = "The location will be removed.";
    else if (d.noLocation) msg = "No location will be saved.";
    else if (locNote === "denied") msg = "Location is off. You can still save. To turn it on: Settings > Privacy & Security > Location Services.";
    else if (d.lat != null) msg = d.accuracyM > 100 ? `Rough location, +/-${Math.round(d.accuracyM)} m` : `Located, +/-${Math.round(d.accuracyM)} m`;
    else msg = locNote === "timeout" ? "No GPS fix yet" : "Getting location...";
    locStatus.textContent = msg;
    sync();
  };
  const renderLoc = () => {
    locText();
    const kids = [locStatus];
    if (editing) {
      kids.push(el("div", { className: "chips", role: "group", "aria-label": "Location" },
        ...[["keep", "Keep"], ["current", "Use current location"], ["remove", "Remove"]].map(([k, label]) =>
          btn(label, () => { setTimeout(() => locBox.querySelectorAll(".chip")[["keep", "current", "remove"].indexOf(k)]?.focus()); d.locMode = k; if (k === "current") { d.lat = d.lng = d.accuracyM = null; d.locAt = Date.now(); watch(); } else stopWatch(); persist(); renderLoc(); },
            "chip", { "aria-pressed": String(d.locMode === k) }))));
    } else kids.push(el("label", { className: "check" }, noLoc, " No location"));
    fill(locBox, ...kids);
  };
  const watch = () => {
    if (saving || (editing && d.locMode !== "current")) return;
    if (draftOld(d)) { if (d.lat == null) locNote = "timeout"; locText(); return; }   // where the phone is now isn't where the fish was
    locNote = d.lat != null ? "fix" : "waiting";
    locText();
    startWatch(onFix);
  };
  const onFix = (u) => {
    if (u.denied) locNote = "denied";
    else if (u.timeout) { if (d.lat == null) locNote = "timeout"; }
    else if (u.coords && (d.lat == null || u.coords.accuracy < d.accuracyM)) {   // keep the most accurate reading
      d.lat = u.coords.latitude; d.lng = u.coords.longitude; d.accuracyM = u.coords.accuracy; locNote = "fix";
      persist();
    }
    locText();   // text only: keeps the focus
  };

  // trip (F8)
  const tripBox = el("div");
  const renderTrip = () => {
    const sel = el("select", { id: "trip" }, el("option", { value: "", textContent: "No trip" }),
      ...S.trips.map((t) => el("option", { value: t.id, textContent: `${shortDate(t.startAt)}, started ${timeOnly(t.startAt)}${t.endAt ? "" : " (running)"}` })));
    sel.value = tripById(d.tripId) ? d.tripId : "";
    sel.onchange = () => { d.tripId = sel.value || null; d.tripTouched = true; changed(); };
    fill(tripBox, el("label", { htmlFor: "trip", textContent: "Trip" }), sel);
  };

  // size, kept (F1)
  const lenErr = p("", { className: "error", "aria-live": "polite" }), wErr = p("", { className: "error", "aria-live": "polite" });

  const note = el("textarea", { id: "note", rows: 3, maxLength: 1000, value: d.note });
  note.oninput = () => { d.note = note.value; changed(); };

  const save = btn(editing ? "Save" : "Save catch", () => doSave(), "primary");
  const formStatus = p("", { role: "alert" });
  function refreshSave() {
    const L = parseLength(d.lengthText), W = parseWeight(d.lbText, d.ozText);
    lenErr.textContent = L.error; wErr.textContent = W.error;
    lineBtns.len.classList.toggle("bad", !!L.error); lineBtns.weight.classList.toggle("bad", !!W.error);
    save.disabled = saving || processing > 0 || !d.species.trim() || !!L.error || !!W.error;
  }

  async function doSave() {
    if (save.disabled) return;
    saving = true; refreshSave();
    let loc;
    const was = editing && draftFromCatch(editing), sameWeight = was && was.lbText === d.lbText && was.ozText === d.ozText;   // whole ounces would round it
    if (editing && d.locMode === "keep") loc = { lat: editing.lat, lng: editing.lng, accuracyM: editing.accuracyM, locationStatus: editing.locationStatus };
    else if (editing && d.locMode === "remove") loc = { lat: null, lng: null, accuracyM: null, locationStatus: "none" };
    else if (editing && d.locMode === "current" && d.lat == null) loc = { lat: editing.lat, lng: editing.lng, accuracyM: editing.accuracyM, locationStatus: editing.locationStatus };
    else if (!editing && d.noLocation) loc = { lat: null, lng: null, accuracyM: null, locationStatus: "none" };
    else if (d.lat != null) loc = { lat: d.lat, lng: d.lng, accuracyM: d.accuracyM, locationStatus: "fix" };
    else loc = { lat: null, lng: null, accuracyM: null, locationStatus: "unavailable" };
    stopWatch();
    try {
      const { catch: c, gained } = await saveCatch({ id: d.editingId ?? undefined, species: d.species, caughtAt: d.caughtAt, ...loc, note: d.note,
        lengthIn: parseLength(d.lengthText).value, weightLb: sameWeight ? editing.weightLb : parseWeight(d.lbText, d.ozText).value, kept: d.kept, bait: d.bait,
        tripId: d.tripId, photos: d.photos });
      closed = true;
      await clearDraft();
      await loadAll();
      const unsaved = new Set(S.unsaved.map((u) => u.photoId));
      const added = c.photoIds.filter((id) => !(editing?.photoIds ?? []).includes(id) && unsaved.has(id));
      if (editing) { toast = null; guard(() => showCatch(c.id, gained)); }
      else {
        toast = { catch: c, gained, photoIds: added };
        catchView = "list"; speciesFilter = null;
        guard(gained.some((g) => g.kind === "first") ? () => showFresh(c.species) : showHome);
      }
    } catch (e) {
      saving = false; refreshSave();
      formStatus.textContent = e?.message && !/transaction|quota/i.test(e.message) ? e.message : "Couldn't save. Your entry is kept.";
      formStatus.scrollIntoView({ block: "center" });   // clear of the Save bar
      watch();
    }
  }

  async function cancel() {
    if (draftDirty(d) && !(await confirmBox(editing ? "Discard your changes?" : "Discard this catch?", "Discard", "Keep editing"))) return;
    stopWatch();
    closed = true;
    await clearDraft();
    guard(editing ? () => showCatch(editing.id) : showHome);
  }

  renderBait(); renderLoc(); renderTrip(); drawTag(); drawTray(); sync();
  show(shot, tagBox, tray, formStatus, bar(moreBtn, save));
  renderPhotos();   // after show(), which frees older photo links
  title.focus({ preventScroll: true });
  onVisible = watch;   // hiding the app stops it
  watch();   // "No location" discards the fix at save
}

// ---- Catch detail ----
async function showCatch(id, gained = []) {
  await loadAll();
  const c = S.catches.find((x) => x.id === id);
  if (!c) return showHome();
  const trip = tripById(c.tripId);
  const held = bestsHeld(personalBests(S.catches), c.id);
  const status = p("", { role: "status" });
  const [backLabel, goBack] = catchBack ?? ["Catches", showHome];
  const kids = [band(inkOf(c.species), backBtn(backLabel, goBack), print(c.species, "white big-print"),
    el("div", { className: "top" }, h1(c.species), sizeText(c) ? el("strong", { className: "size", textContent: sizeText(c) }) : null))];
  if (gained.length) kids.push(el("div", { className: "toast", role: "status" }, ...gained.map((g) => p(gainedText(g), { className: "big" }))));

  const photosList = (c.photoIds ?? []).map((photoId) => ({ photoId, catchId: c.id }));
  if (photosList.length) {
    kids.push(el("ul", { className: "photo-strip" }, ...photosList.map((it, i) => el("li", {},
      el("button", { type: "button", className: "photo-btn", "aria-label": `Open photo ${i + 1} full screen`, onclick: () => photoViewer(photosList, i) },
        photoImg(it.photoId, { full: true, alt: `${c.species} photo ${i + 1}` }))))));
    for (const it of photosList) {
      const ph = await getPhoto(it.photoId);
      if (ph && !ph.blob) {
        kids.push(p("Full photo not in this backup — Add from Photos"),
          row(...addPhotoButtons((f, lib) => replaceThumbOnly(c, it.photoId, f, lib, status), true)));
        break;
      }
    }
  }
  const link = (text, fn) => btn(text, go(fn), "inline-link");
  const strip = (text) => text?.replace(/^\w+: /, "");
  kids.push(el("dl", { className: "facts" }, ...[["Caught", fmtDateTime(c.caughtAt)],
    ["Weight", c.lengthIn != null && c.weightLb != null ? fmtWeight(c.weightLb) : null],   // the length is in the band
    ["Fish", keptMark(c.kept)], ["Bait", c.bait], ["Best", held.map(bestText).join(", ")],
    ["Trip", trip && link(shortDate(trip.startAt), () => showTrip(trip.id))],
    ["Tide", strip(tideLine(c))], ["Moon", strip(moonLine(c.caughtAt))]].filter(([, v]) => v).flatMap(([k, v]) => [el("dt", { textContent: k }), el("dd", {}, v)])));
  if (c.lat != null) {
    kids.push(p(`${c.lat.toFixed(5)}, ${c.lng.toFixed(5)}, +/-${c.accuracyM} m${c.accuracyM > 100 ? " (Rough)" : ""}`),
      row(el("a", { className: "button", href: mapsUrl(c.lat, c.lng, "Catch"), target: "_blank", rel: "noopener noreferrer", textContent: "Open in Maps" })));
  } else {
    kids.push(p("No location saved"), row(btn("Use current location", async (e) => {
      if (!(await confirmBox("Save where you are now as this catch's location?", "Use it", "Cancel"))) return;
      e.target.disabled = true;
      status.textContent = "Getting location...";
      const fix = await freshFix();
      if (!fix) { status.textContent = "No GPS fix. Try again outside."; e.target.disabled = false; return; }
      try {
        await saveCatch({ ...catchInput(c), ...fix, locationStatus: "fix" });
        guard(() => showCatch(c.id));
      } catch { status.textContent = "Couldn't save the location."; e.target.disabled = false; }
    })));
  }
  if (c.note) kids.push(p(c.note, { className: "message" }));

  // F5 share card
  const cover = c.photoIds?.length ? await getPhoto(c.photoIds[0]) : null;
  kids.push(h2("Share"),
    cover && !cover.blob ? p("Full photo not in this backup — the card will have no photo.") : null,
    row(btn("Share catch card", async (e) => {
      e.target.disabled = true;
      status.textContent = "";
      try {
        const blob = await catchCard(c, cover?.blob ?? null, held);
        await saveToPhotos(blob, `fishing-catch-${localDay(c.caughtAt)}.png`);
      } catch { status.textContent = "Couldn't make the image. Try again."; }
      e.target.disabled = false;
    }), btn("Same again", () => sameAgain(c))));
  kids.push(status, bar(btn("Edit", go(() => startForm(draftFromCatch(c))), "primary"),
    btn("Delete", async () => {
      const unsaved = S.unsaved.filter((u) => u.catchId === c.id).length;
      const msg = "Delete this catch? This can't be undone." + (unsaved ? ` Its ${plural(unsaved, "photo")} ${unsaved === 1 ? "isn't" : "aren't"} saved to Photos yet.` : "");
      if (!(await confirmBox(msg, "Delete", "Keep"))) return;
      try { await deleteCatch(c.id); guard(goBack); } catch { status.textContent = "Couldn't delete. Nothing was changed."; }
    }, "danger")));
  show(...kids);
}

const catchInput = (c) => ({ id: c.id, species: c.species, caughtAt: c.caughtAt, lat: c.lat, lng: c.lng, accuracyM: c.accuracyM,
  locationStatus: c.locationStatus, note: c.note, lengthIn: c.lengthIn, weightLb: c.weightLb, kept: c.kept, bait: c.bait,
  tripId: c.tripId, photos: [...(c.photoIds ?? [])] });

// F5: drawn on a canvas, text only (never HTML); no network, no EXIF in a PNG.
async function catchCard(c, photoBlob, held) {
  // Canvas text only draws a font that is already loaded; a failed load falls back to sans-serif.
  await Promise.all(["88px 'Dela Gothic One'", "600 48px Murecho", "700 48px Murecho"].map((f) => document.fonts.load(f).catch(() => {})));
  const W = 1080, cv = el("canvas", { width: W, height: photoBlob ? 1500 : 1180 });
  const g = cv.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height);
  let y = 0;
  if (photoBlob) {
    const bmp = await createImageBitmap(photoBlob);
    const H = 810, s = Math.max(W / bmp.width, H / bmp.height);
    g.drawImage(bmp, (bmp.width - W / s) / 2, (bmp.height - H / s) / 2, W / s, H / s, 0, 0, W, H);
    bmp.close();
    y = H;
  } else {   // no photo: the print, hung from its red rod
    const im = print(c.species);
    await im.decode();
    const w = Math.min(960, (420 * im.naturalWidth) / im.naturalHeight), h = (w * im.naturalHeight) / im.naturalWidth;
    g.fillStyle = "#D8371B"; g.fillRect(0, 0, W, 36);
    g.drawImage(im, (W - w) / 2, 36 + (440 - h) / 2, w, h);
    y = 440;
  }
  const fit = (text, font, maxW) => {
    g.font = font;
    if (g.measureText(text).width <= maxW) return text;
    let t = text;
    while (t.length > 1 && g.measureText(t + "…").width > maxW) t = t.slice(0, -1);
    return t + "…";
  };
  const line = (text, font, gap) => { y += gap; g.fillStyle = "#14161B"; g.fillText(fit(text, font, W - 120), 60, y); };
  line(c.species, "88px 'Dela Gothic One', sans-serif", 140);
  const size = [c.lengthIn != null ? fmtLen(c.lengthIn) : "", c.weightLb != null ? fmtWeight(c.weightLb) : ""].filter(Boolean).join(", ");
  if (size) line(size, "700 56px Murecho, sans-serif", 90);
  const d = new Date(c.caughtAt);
  line(`${mon(d)} ${d.getDate()}, ${d.getFullYear()}`, "600 48px Murecho, sans-serif", 80);
  if (held.length) line(held.map(bestText).join(", "), "700 48px Murecho, sans-serif", 80);
  line("Catch Log", "40px 'Dela Gothic One', sans-serif", 90);
  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("encode"))), "image/png"));
}

// ---- Photos (F4) ----
function photoGrid(list) {
  const items = galleryItems(list);
  if (!items.length) return startWindow(icon("photo"), "No photos yet", "Log a catch", logCatch);
  return el("ul", { className: "grid" }, ...items.map((it) => {
    const c = S.catches.find((x) => x.id === it.catchId);
    return el("li", {}, el("button", { type: "button", className: "photo-btn", "aria-label": `${c.species}, ${shortDate(c.caughtAt)}`,
      onclick: go(() => showSpecies(c.species, { photoId: it.photoId, from: homeBack() })) }, photoImg(it.photoId)));
  }));
}

// One fish's photos as a pile of prints: swipe or use the arrows; a tap opens the photo. onTurn(photoId) keeps the place.
function photoPile(items, start, onOpenCatch, onTurn) {
  const n = items.length, cards = new Map(), stack = el("div", { className: "pile" }), num = el("p", { className: "pile-num", role: "status" });
  let i = Math.max(0, items.findIndex((it) => it.photoId === start)), x0 = null, moved = false;
  const card = (k) => {
    if (cards.has(k)) return cards.get(k);
    const c = S.catches.find((x) => x.id === items[k].catchId), size = sizeText(c);
    const b = el("button", { type: "button", "aria-label": `Open photo, ${[size, shortDate(c.caughtAt)].filter(Boolean).join(", ")}`,
      onclick: () => { if (!moved) photoViewer([items[i]], 0, { onOpenCatch }); } }, photoImg(items[k].photoId, { full: true }),
      el("span", { className: "pile-text" }, el("b", { textContent: size }), el("span", { textContent: shortDate(c.caughtAt) })));
    b.onpointerdown = (e) => { x0 = e.clientX; moved = false; };
    b.onpointermove = (e) => {
      if (x0 === null || n < 2) return;
      const dx = e.clientX - x0;
      if (!moved && Math.abs(dx) > 8) { moved = true; b.setPointerCapture(e.pointerId); }
      if (moved) { b.style.transition = "none"; b.style.transform = `translateX(${dx}px) rotate(${dx / 18}deg)`; }
    };
    const drop = (e) => {
      if (x0 === null) return;
      const dx = e.clientX - x0;
      setTimeout(() => { moved = false; });   // after this swipe's own click
      x0 = null; b.style.transition = b.style.transform = "";
      if (moved && e.type === "pointerup" && Math.abs(dx) > 60) turn(dx < 0 ? 1 : -1);
    };
    b.onpointerup = b.onpointercancel = drop;
    cards.set(k, b);
    return b;
  };
  const draw = () => {
    const now = Array.from({ length: Math.min(4, n) }, (_, j) => (i + j) % n);
    for (const [k, b] of cards) if (!now.includes(k) && b.isConnected) {
      b.className = "pile-card gone"; b.inert = true;
      setTimeout(() => { if (b.classList.contains("gone")) b.remove(); }, 250);
    }
    now.forEach((k, j) => { const b = card(k); b.className = `pile-card at${j}`; b.inert = j > 0; if (!b.isConnected || b.parentNode !== stack) stack.append(b); });
    num.textContent = `${i + 1} of ${n}`;
  };
  function turn(by) { i = (i + by + n) % n; draw(); onTurn(items[i].photoId); }
  draw();
  return el("section", { className: "pile-wall", "aria-label": "Photos" }, stack, n > 1 ? el("div", { className: "pile-nav" },
    iconBtn("back", "Previous photo", () => turn(-1)), num, iconBtn("next", "Next photo", () => turn(1))) : null);
}
const miniPrints = (catches) => el("span", { className: "minis" }, ...[...new Set(catches.map((c) => c.species))].slice(0, 4).map((s) => print(s)));
// ---- Trips (F8) ----
async function doStartTrip() {
  await loadAll();
  try { await startTrip(); } catch { /* already running: Trips shows End trip */ }
  return showTrips();
}

function showEndTrip(trip, endIso, back = showTrips) {
  const end = el("input", { type: "datetime-local", id: "trip-end", value: toLocalInput(endIso) });
  const status = p("", { role: "alert" });
  const ok = btn("End trip", async () => {
    let iso = fromLocalInput(end.value);
    if (iso && iso < trip.startAt && Date.parse(trip.startAt) - Date.parse(iso) < 60000) iso = trip.startAt;   // the input drops seconds
    if (!iso || iso < trip.startAt) { status.textContent = "The end can't be before the start."; return; }
    ok.disabled = true;
    try {
      await endTrip(trip.id, iso);
      await snapshotNow("After trip");
      guard(() => showTrip(trip.id, true));
    } catch (e) { status.textContent = e.message || "Couldn't end the trip."; ok.disabled = false; }
  }, "primary");
  show(...sheetTop("End trip"), p(`Started ${fmtDateTime(trip.startAt)}`), el("label", { htmlFor: "trip-end", textContent: "Ended" }), end, status,
    bar(ok, btn("Cancel", go(back))));
}

async function showTrips() {
  await loadAll();
  const running = runningTrip(S.trips);
  const actions = row(running ? btn("End trip", () => showEndTrip(running, new Date().toISOString()), "primary") : S.trips.length ? btn("Start trip", go(doStartTrip), "primary") : null,
    btn("Add a past trip", go(() => showTripForm(null))));
  show(band("ochre", el("div", { className: "top" }, h1("Trips"))), S.trips.length ? actions : null,
    S.trips.length ? el("ul", { className: "rows" }, ...S.trips.map((t) => {
      const sum = tripSummary(t, S.catches);
      return el("li", {}, el("button", { type: "button", className: "row-btn plain", onclick: go(() => showTrip(t.id)) },
        el("span", { className: "row-text" }, el("b", { textContent: shortDate(t.startAt) }),
          el("span", { textContent: [t.endAt ? fmtDuration(sum.durationMin) : running?.id === t.id ? "Running" : "No end time",
            plural(sum.count, "catch", "catches")].filter(Boolean).join(", ") })), miniPrints(S.catches.filter((c) => c.tripId === t.id))));
    })) : startWindow(art(BAR_ART.trips), "No trips yet", "Start trip", go(doStartTrip)), S.trips.length ? null : el("div", { className: "under" }, actions),
    tabbar("trips"));
}

async function showTrip(id, justEnded = false) {
  await loadAll();
  const t = tripById(id);
  if (!t) return showTrips();
  const sum = tripSummary(t, S.catches), running = runningTrip(S.trips)?.id === t.id;
  const mine = S.catches.filter((c) => c.tripId === t.id);
  const status = p("", { role: "status" });
  const here = [`Trip ${shortDate(t.startAt)}`, () => showTrip(t.id)];
  const kids = [band("ochre", backBtn("Trips", showTrips), h1(`Trip ${shortDate(t.startAt)}`)),
    p(`${fmtDateTime(t.startAt)}${t.endAt ? ` to ${timeOnly(t.endAt)}` : ""}, ${t.endAt ? fmtDuration(sum.durationMin) : running ? "Running" : "No end time"}`),
    p(sum.count ? plural(sum.count, "catch", "catches") + ": " + sum.species.map((s) => `${s.count} ${s.species}`).join(", ") : "No catches"),
    sum.biggest ? p(`Biggest: ${sum.biggest.species} ${sizeText(sum.biggest)}`) : null,
    t.note ? p(t.note, { className: "message" }) : null];
  if (mine.length) kids.push(h2("Catches"), el("ul", { className: "rows" }, ...mine.map((c) => el("li", {}, catchRow(c, here)))));
  kids.push(status, bar(running ? btn("End trip", () => showEndTrip(t, new Date().toISOString(), () => showTrip(t.id)), "primary") : null,
    btn("Edit", go(() => showTripForm(t)), running ? "" : "primary"),
    btn("Delete", async () => {
      if (!(await confirmBox("Delete this trip? Its catches stay.", "Delete", "Keep"))) return;
      try { await deleteTrip(t.id); guard(showTrips); } catch { status.textContent = "Couldn't delete. Nothing was changed."; }
    }, "danger")));
  show(...kids);
}

function showTripForm(trip) {
  const start = el("input", { type: "datetime-local", id: "t-start", value: trip ? toLocalInput(trip.startAt) : "" });
  const end = el("input", { type: "datetime-local", id: "t-end", value: trip?.endAt ? toLocalInput(trip.endAt) : "" });
  const note = el("textarea", { id: "t-note", rows: 3, maxLength: 1000, value: trip?.note ?? "" });
  const status = p("", { role: "alert" });
  const save = btn("Save trip", async () => {
    const s = fromLocalInput(start.value), e = fromLocalInput(end.value);
    if (!s) { status.textContent = "Choose a start time."; return; }
    if (!trip && !e) { status.textContent = "Choose an end time."; return; }
    if (e && e < s) { status.textContent = "The end can't be before the start."; return; }
    save.disabled = true;
    try {
      const t = await saveTrip({ id: trip?.id, startAt: s, endAt: e, note: note.value });
      if (!trip) {
        await loadAll();
        const inRange = unassignedInRange(S.catches, t.startAt, t.endAt);
        if (inRange.length && (await confirmBox(`${plural(inRange.length, "catch", "catches")} during this time. Add them to the trip?`, "Add them", "No")))
          await setCatchesTrip(inRange.map((c) => c.id), t.id);
      }
      guard(() => showTrip(t.id));
    } catch (err) { status.textContent = err.message || "Couldn't save the trip."; save.disabled = false; }
  }, "primary");
  show(...sheetTop(trip ? "Edit trip" : "Add a past trip"),
    el("label", { htmlFor: "t-start", textContent: "Start" }), start,
    el("label", { htmlFor: "t-end", textContent: trip && !trip.endAt ? "End (leave empty while running)" : "End" }), end,
    el("label", { htmlFor: "t-note", textContent: "Note (optional)" }), note,
    status, bar(save, btn("Cancel", go(() => (trip ? showTrip(trip.id) : showTrips())))));
}

// ---- Stats (F9); personal bests (F3) are on the Fish pages ----
function statsBlocks(list) {
  if (!list.length) return [startWindow(outline("Redfish"), "No catches yet", "Log a catch", logCatch)];
  const st = catchStats(list, { tides: S.tides }), T = st.total;
  const fig = (title, rows) => {
    const top = Math.max(1, ...rows.map((x) => x[1]));
    return el("section", { className: "fig" }, h2(title), el("ul", {}, ...rows.map(([label, n]) => {
      const bar = el("span", { className: "fig-bar", "aria-hidden": "true" });
      bar.style.setProperty("--w", n / top);
      return el("li", {}, el("span", { textContent: label }), bar, el("b", { textContent: n }), el("span", { className: "vh", textContent: pct(n, T) }));
    })));
  };
  const half = (kept, n) => el("div", {}, keptMark(kept), el("strong", { textContent: n }), n && n <= 40 ? tally(kept, n) : null);
  return [el("section", { className: "stats" }, h2(plural(T, "catch", "catches")), monthChart(list),
    el("div", { className: "halves" }, half(true, st.kept.kept), half(false, st.kept.released)), st.kept.unknown ? p(`Not recorded: ${st.kept.unknown}`) : null),
  !speciesFilter ? fig("By species", st.bySpecies.map((x) => [x.species, x.count])) : null,
  fig("By month", st.byMonth.map((n, i) => [new Date(2000, i, 1).toLocaleDateString("en-US", { month: "short" }), n])),
  st.byTide ? fig("By tide", [["Rising", st.byTide.rising], ["Falling", st.byTide.falling], ["High", st.byTide.high], ["Low", st.byTide.low], ["No tide data", st.byTide.none]]) : null,
  fig("By moon phase", st.byMoon.map((n, i) => [MOON_NAMES[i], n])),
  fig("By bait", st.byBait.map((x) => [x.bait ?? "Not recorded", x.count]))].filter(Boolean);
}
const tally = (kept, n) => svg(`0 0 172 ${Math.ceil(n / 10) * 18}`, Array.from({ length: n }, (_, i) => (kept
  ? ["rect", { x: (i % 10) * 17, y: Math.floor(i / 10) * 18 + 2, width: 12, height: 12, fill: "currentColor" }]
  : ["circle", { cx: (i % 10) * 17 + 6, cy: Math.floor(i / 10) * 18 + 8, r: 4.6, fill: "none", stroke: "currentColor", "stroke-width": 3 }])));
// The last six months, one little fish per catch; in a busy month each fish stands for more (the number is the count).
function monthChart(list) {
  const now = new Date(), months = Array.from({ length: 6 }, (_, i) => new Date(now.getFullYear(), now.getMonth() - 5 + i, 1));
  const n = months.map((m) => list.filter((c) => { const d = new Date(c.caughtAt); return d.getFullYear() === m.getFullYear() && d.getMonth() === m.getMonth(); }).length);
  const per = Math.max(1, Math.ceil(Math.max(...n) / 6)), shapes = [["path", { d: "M0 190h354", stroke: "currentColor", "stroke-width": 3 }]];
  n.forEach((k, i) => {
    const up = Math.ceil(k / per), x = 9 + i * 59;
    for (let j = 0; j < up; j++) shapes.push(["path", { class: "chart-fish", transform: `translate(${x} ${164 - j * 24})`, d: "M1 10C6 2 20 1 30 8l9-6c-2 5-2 11 0 16l-9-6C20 19 6 18 1 10z" }]);
    if (k) shapes.push(["text", { class: "chart-n", x: x + 20, y: 182 - up * 24 }, String(k)]);
    shapes.push(["text", { class: "chart-m", x: x + 20, y: 213 }, mon(months[i])]);
  });
  return svg("0 0 354 222", shapes, "Catches by month: " + months.map((m, i) => `${mon(m)} ${n[i]}`).join(", "));
}

// ---- Today (F14) + good time to fish (F16) ----
async function showToday() {
  await loadAll();
  let pos = null, posState = "waiting";   // in memory only; never stored (Privacy)
  let dayIdx = 0, animate = true;         // the curve draws in on open and on a day switch, not on the minute refresh
  const box = el("div");
  const seg = dabs("Day", [[0, "Today"], [1, "Tomorrow"]], 0, (k) => { if (dayIdx === k) return; dayIdx = k; animate = true; render(); });
  const render = () => {
    const now = Date.now(), n = new Date(now);
    const dayStart = new Date(n.getFullYear(), n.getMonth(), n.getDate() + dayIdx);
    const kids = [];
    let sunPos = null, sunLabel = "";
    [...seg.children].forEach((b, k) => b.setAttribute("aria-pressed", String(dayIdx === k)));
    if (S.tides) {
      const td = tideDay(S.tides, pos, now);
      if (td.reason === "too_far") kids.push(p("No tide station within 50 km of you.", { className: "sub" }));
      else {
        const st = S.tides.stations.find((x) => x.id === td.stationId);
        sunPos = pos ?? st; sunLabel = pos ? "for your location" : `for ${st.name}`;
        kids.push(p(td.isDefault ? `Tides for ${td.stationName} (default station — ${posState === "off" ? "location off" : "no location yet"})`
          : `Tides for ${td.stationName} (nearest, ${Math.round(td.distanceKm)} km)`, { className: "sub" }));
        const day = td.days[dayIdx];
        if (!day.extremes) kids.push(p(day.late ? "Tide data out of date — the app needs an update." : "No tide data for this date"));
        else {
          kids.push(tideChart(dayStart, day.extremes, pos, dayIdx === 0 ? now : null, animate),
            el("div", { className: "axis", "aria-hidden": "true" }, ...["12 am", "6 am", "12 pm", "6 pm", "12 am"].map((t) => el("span", { textContent: t }))));
          if (dayIdx === 0 && td.now.state) {
            kids.push(p(`${tideWord[td.now.state]} now, about ${td.now.heightFt.toFixed(1)} ft, next ${td.now.next.type} ${timeOnly(td.now.next.at)}`, { className: "big" }));
          }
          kids.push(el("ul", { className: "extremes" }, ...day.extremes.map((x) => {
            const earlier = dayIdx === 0 && Date.parse(x.at) < now;
            return el("li", { className: earlier ? "earlier" : "" }, el("span", { className: "type", textContent: x.type === "high" ? "High" : "Low" }),
              el("span", { textContent: timeOnly(x.at) + (earlier ? " (earlier)" : "") }), el("span", { textContent: `${x.heightFt.toFixed(1)} ft` }));
          })));
        }
        kids.push(hintBlock(td, now));
      }
    } else {
      if (pos) { sunPos = pos; sunLabel = "for your location"; }
    }
    const m = moonAt(new Date(dayIdx ? dayStart.getTime() + 12 * 36e5 : now).toISOString());
    const facts = [["Moon", `${m.name}, ${m.illumination}% lit`]];
    if (sunPos) {
      const s = sunTimes(localDay(dayStart.toISOString()), sunPos.lat, sunPos.lng);
      facts.push(["Sun", (s.sunrise ? `Sunrise ${timeOnly(s.sunrise)}` : "No sunrise") + ", " + (s.sunset ? `sunset ${timeOnly(s.sunset)}` : "no sunset") + ` (${sunLabel})`]);
    }
    kids.push(el("dl", { className: "facts" }, ...facts.flatMap(([k, v]) => [el("dt", { textContent: k }), el("dd", { textContent: v })])));
    if (S.tides) kids.push(p("Tide predictions: NOAA CO-OPS. Not for navigation.", { className: "small" }));
    fill(box, ...kids);
    const line = box.querySelector(".tide.draw .tide-line");
    if (line) line.style.setProperty("--len", line.getTotalLength());
    animate = false;
  };
  show(band("teal", el("div", { className: "top" }, h1("Today")), seg), box, tabbar("today"));
  render();
  ticker = setInterval(render, 60000);
  onVisible = render;
  if ("geolocation" in navigator && isSecureContext) {
    navigator.geolocation.getCurrentPosition((g) => { pos = { lat: g.coords.latitude, lng: g.coords.longitude }; posState = "fix"; render(); },
      (err) => { posState = err.code === 1 ? "off" : "waiting"; render(); }, { enableHighAccuracy: false, maximumAge: 600000, timeout: 15000 });
  } else { posState = "off"; render(); }
}

// The day's tide as a curve, cosine between turning points (fishing.js's rule; tideAt's heights are rounded to 0.1 ft,
// which draws steps). Turning points come from tideDay for the days either side, so the curve reaches midnight.
function tideChart(dayStart, extremes, pos, now, animate) {
  const W = 350, H = 180, TOP = 26, BOTTOM = 28;
  const a = dayStart.getTime(), b = new Date(dayStart.getFullYear(), dayStart.getMonth(), dayStart.getDate() + 1).getTime();
  const ex = [];
  for (const k of [-1, 1]) {
    const r = tideDay(S.tides, pos, new Date(dayStart.getFullYear(), dayStart.getMonth(), dayStart.getDate() + k, 12).getTime());
    for (const day of r.days ?? []) for (const e of day.extremes ?? []) if (!ex.some((q) => q.at === e.at)) ex.push({ t: Date.parse(e.at), h: e.heightFt });
  }
  ex.sort((p1, p2) => p1.t - p2.t);
  const pts = [];
  for (let t = a, i = 0; t <= b; t += 10 * 60000) {
    while (i < ex.length - 2 && ex[i + 1].t <= t) i++;
    const e1 = ex[i], e2 = ex[i + 1];
    if (!e2 || t < e1.t || t > e2.t) continue;   // outside the bundled data
    pts.push([t, e1.h + (e2.h - e1.h) * (1 - Math.cos(Math.PI * (t - e1.t) / (e2.t - e1.t))) / 2]);
  }
  if (pts.length < 2) return null;
  const hs = [...pts.map((q) => q[1]), ...extremes.map((e) => e.heightFt)];
  const lo = Math.min(...hs), span = Math.max(...hs) - lo || 1;
  const x = (t) => ((t - a) / (b - a)) * W, y = (h) => TOP + (1 - (h - lo) / span) * (H - TOP - BOTTOM);
  const d = pts.map(([t, h], i) => `${i ? "L" : "M"}${x(t).toFixed(1)},${y(h).toFixed(1)}`).join(" ");
  const shapes = [["path", { class: "tide-fill", d: `${d} L${x(pts.at(-1)[0]).toFixed(1)},${H} L${x(pts[0][0]).toFixed(1)},${H} Z` }],
    ["path", { class: "tide-line", d }]];
  if (now != null && now >= a && now <= b) {
    const nearHigh = extremes.some((e) => e.type === "high" && Math.abs(x(Date.parse(e.at)) - x(now)) < 75);   // keep "Now" off a time label
    shapes.push(["line", { class: "tide-now", x1: x(now), x2: x(now), y1: 0, y2: H }],
      ["text", { class: "now", x: x(now) > W - 46 ? x(now) - 44 : x(now) + 6, y: nearHigh ? H - 8 : 15 }, "Now"]);
  }
  for (const e of extremes) {
    const t = Date.parse(e.at), cx = Math.max(0, Math.min(x(t) - 30, W - 70));
    shapes.push(["text", { x: cx, y: e.type === "high" ? y(e.heightFt) - 8 : y(e.heightFt) + 22 }, timeOnly(e.at)]);
  }
  const label = "Tide curve: " + extremes.map((e) => `${e.type === "high" ? "high" : "low"} ${timeOnly(e.at)}`).join(", ");
  return el("div", { className: "tide" + (animate ? " draw" : "") }, svg(`0 0 ${W} ${H}`, shapes, label));
}

function hintBlock(td, now) {
  const bc = bestConditions(S.catches, { tides: S.tides });
  const w = bc.tide && td.now?.state ? nextStateWindow(S.tides, td.stationId, bc.tide.state, now) : null;
  return el("section", { className: "hint" }, h2("Your catches"), ...hintText(bc, w, moonAt(new Date(now).toISOString()).name, now).map((l) => p(l)));
}

// ---- Backup screen extras (F11, F12) ----
let savingBatch = false, batchStarted = false;
// Light / Dark / Auto: this phone only (theme.js applies it).
function drawThemeChoice() {
  let now = "light";
  try { now = localStorage.getItem(APP_ID + ":theme") ?? "light"; } catch { /* storage blocked: Light */ }
  $("theme-box").replaceChildren(...[["light", "Light"], ["auto", "Auto"], ["dark", "Dark"]].map(([v, t]) =>
    btn(t, () => { try { localStorage.setItem(APP_ID + ":theme", v); } catch { /* still applies for this visit */ } applyTheme(v); drawThemeChoice(); $("theme-box").querySelector('[aria-pressed="true"]')?.focus(); }, "", { "aria-pressed": String(now === v) })));
}

// Settings keeps the bottom tab bar (user, 2026-12-16); a tab tap leaves Settings first.
function settingsTabs(bar) {
  $("backup").querySelector(":scope > .settings-tabs")?.remove();
  bar.classList.add("settings-tabs");
  bar.addEventListener("click", (e) => { if (e.target.closest("button")) closeBackup(); }, true);
  $("backup").append(bar);
}
function openFishingBackup() {
  batchStarted = false;
  drawThemeChoice();
  if ($("backup").hidden) {   // else: the photos banner, tapped in Settings
    const y = scrollY, onForm = $("app").querySelector(".tray, .sheet-rod");
    backupBack = onForm ? () => scrollTo({ top: y, behavior: "instant" }) : showHome;
    if (onForm) $("backup").querySelector(":scope > .settings-tabs")?.remove();   // Done goes back to the form as it was
    else settingsTabs(tabbar(null));
  }
  openBackup();
  renderFishingBackup();
}

async function renderFishingBackup(msg = "") {
  await loadAll();
  const box = $("fishing-backup");
  const n = S.unsaved.length;
  const kids = [p(plural(S.catches.length, "catch", "catches")),
    p("The file for a new phone has your catches' locations, your trips, and small previews of your photos. Not the full photos: save them to Photos to keep them.")];
  const photos = await getAll("photos");
  if (n) {
    kids.push(p(`${plural(n, "photo")} not saved to Photos yet`, { className: "big" }));
    const label = savingBatch === "denied" ? "Share photos" : !batchStarted ? "Save them" : n > 10 ? `Save next 10 (${n} left)` : `Save next ${n}`;
    kids.push(row(btn(label, saveBatch, "primary")));
  } else if (photos.length && photos.every((ph) => ph.blob || ph.savedAt)) kids.push(p("All photos are saved to Photos."));
  if (msg) kids.push(p(msg, { role: "status" }));
  fill(box, ...kids);
}

// F12 Save them: the next 10 unsaved photos in one share sheet.
async function saveBatch() {
  if (savingBatch === true) return;
  savingBatch = true;
  const batch = S.unsaved.slice(0, 10).map((u) => ({ photoId: u.photoId, catch: S.catches.find((c) => c.id === u.catchId) }));
  const r = await sharePhotos(batch);
  savingBatch = r === "denied" ? "denied" : false;
  if (r === "shared") batchStarted = true;
  renderFishingBackup(r === "shared" ? "Saved." : r === "failed" ? "Couldn't share. Try again." : r === "denied" ? "Tap Share photos to continue." : "");
}

// ---- start ----
(async () => {
  if (!(await initShell())) return;
  [S.tides, S.limits] = await Promise.all([loadTides(), loadLimits()]);
  $("reminder-photos-btn").onclick = () => { openFishingBackup(); saveBatch(); };
  $("cleared-btn").onclick = () => { openFishingBackup(); $("import-input").click(); };
  $("backup-close").onclick = () => { closeBackup(); guard(backupBack); };
  window.addEventListener("shell-data-changed", () => { if (!$("backup").hidden) renderFishingBackup(); });
  guard(async () => {
    await loadAll();
    const d = await getDraft();
    if (d && (draftDirty(d) || !draftOld(d))) return openForm(d);
    await clearDraft();
    return showHome();
  });
})();

// First-open tour (shell's showTour): three cards, then the Gemini key card (gemini.js) if no key is saved.
function tourCards() {
  return [
    { title: "Log a catch in seconds", text: "Tap + when you land one. The time, place and tide fill in; add the species, size and a photo.",
      art: ["M30 75c30-35 90-35 120 0-30 35-90 35-120 0z", "M150 75l25-20v40z", "!M60 72a4 4 0 1 0 0.1 0"] },
    { title: "Keep a day together", text: "Start a trip, and every catch you log goes with it.",
      art: ["M100 20c-25 0-40 18-40 38 0 28 40 70 40 70s40-42 40-70c0-20-15-38-40-38z", "!M100 58a10 10 0 1 0 0.1 0"] },
    { title: "Tides and what worked", text: "See the tides for the day, and the tide, moon and bait you catch the most on.",
      art: ["M20 90c25-30 45-30 60 0s35 30 60 0 35-30 40-10", "!M20 115c25-30 45-30 60 0s35 30 60 0 35-30 40-10"] },
    keyTourCard()
  ].filter(Boolean);
}

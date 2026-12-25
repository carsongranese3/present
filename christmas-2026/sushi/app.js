// Sushi Passport screens. Data and rules are in sushi.js; storage, photos, tour and Settings basics in shell.js.
const some = (k) => k !== null && k !== undefined && k !== false && k !== "";
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith("aria-") || k === "role" || k === "list" ? e.setAttribute(k, v) : (e[k] = v);
  e.append(...kids.filter(some));
  return e;
}
const btn = (text, onclick, className = "", props = {}) => el("button", { type: "button", textContent: text, onclick, className, ...props });
const p = (text, props = {}) => el("p", { textContent: text, ...props });
const h1 = (text) => el("h1", { textContent: text, tabIndex: -1 });
const h2 = (text) => el("h2", { textContent: text });
const row = (...kids) => el("div", { className: "row" }, ...kids);
const fill = (box, ...kids) => box.replaceChildren(...kids.filter(some));
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
function svg(viewBox, shapes) {
  const NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg");
  s.setAttribute("viewBox", viewBox);
  s.setAttribute("aria-hidden", "true");
  for (const [tag, attrs, text] of shapes) {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (text) e.textContent = text;
    s.append(e);
  }
  return s;
}
const stroke = (...ds) => ds.map((d) => ["path", { d, fill: "none", stroke: "currentColor", "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round" }]);
const classed = (name, d) => ["path", { d, class: name, fill: "none", stroke: "currentColor", "stroke-width": name === "ico" ? 1.6 : 1.4, "stroke-linecap": "round", "stroke-linejoin": "round" }];
const ICONS = {
  passport: [classed("ico", "M5 2.5h12a2.5 2.5 0 0 1 2.5 2.5v14a2.5 2.5 0 0 1-2.5 2.5H5z"), classed("cut", "M12.4 6.3a3.7 3.7 0 1 0 0.01 0zM9 17.5h7M8.7 10h7.4")],
  map: [classed("ico", "M2.5 5.5l6-2.5 7 2.5 6-2.5v15.500l-6 2.5-7-2.5-6 2.5z"), classed("cut", "M8.5 3v15.5M15.500 5.500v15.5")],
  plus: stroke("M12 5v14M5 12h14"),
  back: stroke("M15 5l-7 7 7 7"),
  prev: stroke("M14 6l-6 6 6 6"),
  next: stroke("M10 6l6 6-6 6"),
  close: stroke("M6 6l12 12M18 6L6 18"),
  near: stroke("M20 4L3 11l7.500 2.500L13 21z"),
  list: stroke("M4 6h16M4 12h16M4 18h16"),
  gear: stroke("M12 8.800a3.200 3.200 0 1 0 0.01 0z", "M19.4 10.2L22.3 10.3L22.3 13.7L19.4 13.8L18.5 15.9L20.4 18.1L18.1 20.4L15.9 18.5L13.8 19.4L13.7 22.3L10.3 22.3L10.2 19.4L8.1 18.5L5.9 20.4L3.6 18.1L5.5 15.9L4.6 13.8L1.7 13.7L1.7 10.3L4.6 10.2L5.5 8.1L3.6 5.9L5.9 3.6L8.1 5.5L10.2 4.6L10.3 1.7L13.7 1.7L13.8 4.6L15.9 5.5L18.1 3.6L20.4 5.9L18.5 8.1Z")
};
const iconBtn = (icon, label, onclick, className = "") => el("button", { type: "button", className: `icon ${className}`, "aria-label": label, onclick }, svg("0 0 24 24", ICONS[icon]));

// ---- state ----
const S = { places: [], visits: [], kinds: [], stamps: new Map(), draft: null, list: [], hidden: [] };
const ui = { page: "front", scroll: {}, year: null };   // where the Passport was left
let here = null;                           // { lat, lng, at: when it was read } this session, only when location is allowed

async function loadAll() {
  [S.places, S.visits, S.kinds, S.draft] = await Promise.all([getAll("places"), getAll("visits"), getAll("kinds"), loadDraft()]);
  if (S.places.some((x) => !x.city && x.lat != null)) S.list = await loadList();   // their city is worked out from it
  S.stamps = stampsOf(S.visits);
}
const kind = (id) => kindOf(id, S.kinds);
const label = (id) => kindLabel(kind(id));
const placeName = (id) => S.places.find((x) => x.id === id)?.name ?? "Unknown place";
const newestFirst = () => [...S.visits].sort((a, b) => visitOrder(b, a));
const fmtDate = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }); };
const stars = (r) => el("span", { className: "stars" }, el("span", { "aria-hidden": "true" }, el("span", { className: "star", textContent: "★" }), ` ${r}`), el("span", { className: "sr", textContent: `${r} out of 5` }));
// In a stamp: "Jan 9", with the year once it isn't this one.
const shortDate = (s) => (s.startsWith(localDay().slice(0, 4)) ? fmtDate(s).replace(/,.*/, "") : fmtDate(s));
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// Turns buttons off while something runs. release() turns them on again and gives focus back if turning them off lost it.
function hold(...buttons) {
  const had = document.activeElement;
  buttons.forEach((b) => { b.disabled = true; });
  return () => {
    buttons.forEach((b) => { b.disabled = false; });
    if (document.activeElement === document.body && had?.isConnected) had.focus({ preventScroll: true });
  };
}

// ---- screen switching ----
let urls = [];
const blobUrl = (b) => { const u = URL.createObjectURL(b); urls.push(u); return u; };
function show(name, ...kids) {
  closeMaps();
  $("app").className = name;
  fill($("app"), ...kids);
  const used = new Set([...$("app").querySelectorAll("img")].map((i) => i.src));   // the new screen's pictures are already made
  urls = urls.filter((u) => used.has(u) || URL.revokeObjectURL(u));
  scrollTo({ top: 0, behavior: "instant" });
  $("app").querySelector("h1")?.focus({ preventScroll: true });
}
async function guard(fn) {
  try { await fn(); } catch {
    show("plain", h1("Something went wrong"), p("Your saved visits weren't changed."), row(btn("Back to the passport", () => guard(showPassport), "primary")));
  }
}
const go = (fn) => () => guard(fn);

function tabbar(active) {
  return el("nav", { className: "tabbar", "aria-label": "Main" },
    el("button", { type: "button", className: "tab", onclick: go(() => showPassport("front")), ...(active === "passport" ? { "aria-current": "page" } : {}) },
      svg("0 0 24 24", ICONS.passport), el("span", { textContent: "Passport" })),
    el("button", { type: "button", className: "tab-add", "aria-label": "Log a visit", onclick: go(() => startVisit()) }, svg("0 0 24 24", ICONS.plus)),
    el("button", { type: "button", className: "tab", onclick: go(showMap), ...(active === "map" ? { "aria-current": "page" } : {}) },
      svg("0 0 24 24", ICONS.map), el("span", { textContent: "Sushi Map" })));
}
const topBar = (back) => el("div", { className: "cloth top" }, iconBtn("back", "Back", go(back)));

// ---- stamps ----
// n: which time it was had. The first is the passport's own stamp; later ones keep its ink but take another shape and angle.
const kindStamp = (id, s, visit = s.first, n = 0) => {
  const own = lookOf(id), look = n ? { ...own, shape: STAMP_SHAPES[(STAMP_SHAPES.indexOf(own.shape) + n * 3) % STAMP_SHAPES.length], tilt: stampAngle(id + n) * 2 } : own;
  const e = stampSvg(look, { art: kind(id).art, name: kind(id).name, date: shortDate(visit.date), place: placeName(visit.placeId) });
  e.style.rotate = `${look.tilt}deg`;
  return e;
};
// Every stamp of one visit together, as they landed that day.
const timesBy = (id, v) => S.stamps.get(id).visits.findIndex((x) => x.id === v.id);   // 0: this visit was the first
const visitStamp = (v) => (id) => kindStamp(id, S.stamps.get(id), v, timesBy(id, v));
const kindsIn = (v) => [...new Set(v.items.map((it) => it.kindId))];
function tripStamps(v) {
  const ids = kindsIn(v), n = ids.length;
  return el("span", { className: `trip across-${n < 2 ? 1 : n < 5 ? 2 : n < 10 ? 3 : 4}` }, ...ids.map((id) => el("span", {}, visitStamp(v)(id))));
}
// A dinner's photos laid out like prints: one big, the rest under it, the first stamps across the seams and any others below.
// live: a tap swaps a small one with the big one, and opens the big one.
function spread(v, photos, live = false) {
  const ids = kindsIn(v), shots = [...photos].sort((a, b) => ids.indexOf(a.kindId) - ids.indexOf(b.kindId) || byText(a.createdAt, b.createdAt)).slice(0, LIMITS.photos), n = shots.length;   // a photo of the whole visit leads
  const across = n === 1 || n === 4 ? 2 : 3, rest = ids.slice(across);
  const what = (ph) => (ph.kindId ? label(ph.kindId) : "Photo from this visit"), at = shots.map((_, i) => i);   // at[i]: where shot i lies, 0 is the big one
  const prints = shots.map((ph, i) => {
    const img = el("img", { src: blobUrl(ph.blob), alt: "" });
    return live ? el("button", { type: "button", onclick: () => {
      if (!at[i]) return viewPhoto(ph, what(ph));
      at[at.indexOf(0)] = at[i];
      at[i] = 0;
      place();
    } }, img) : el("span", {}, img);
  });
  const place = () => prints.forEach((e, i) => {
    e.className = `shot at-${at[i]}`;
    if (live) e.setAttribute("aria-label", `${at[i] ? "Show bigger" : "Open photo"}: ${what(shots[i])}`);
  });
  place();
  return el("span", { className: "dinner" },
    el("span", { className: `spread of-${n}` }, ...prints, ...ids.slice(0, across).map((id, i) => el("span", { className: `seam seam-${i}` }, visitStamp(v)(id)))),
    rest.length ? el("span", { className: `trip across-${rest.length < 4 ? 3 : 4}` }, ...rest.map((id) => el("span", {}, visitStamp(v)(id)))) : null);
}
// Tried: the inked stamp of the first time. Not tried: the empty printed box.
const emptyBox = (art, name, ...more) => el("span", { className: "empty" }, artSvg(art, "line"), el("span", { className: "name", textContent: name }), ...more);
function stampCell(id) {
  const s = S.stamps.get(id), k = kind(id);
  return el("li", {}, el("button", { type: "button", className: s ? "stamp" : "stamp untried", onclick: go(() => showKind(id)),
    "aria-label": `${kindLabel(k)}, ${s ? `first had ${fmtDate(s.first.date)} at ${placeName(s.first.placeId)}` : "not tried yet"}` },
    s ? kindStamp(id, s) : emptyBox(k.art, k.name)));
}

// The rubber stamp comes down on each new one in turn; a tap goes to the next. Reduce Motion: all at once, still, until Done.
// again: kinds had before, stamped after the new ones with this visit's date and place.
function playStamps(kindIds, newPlace = null, again = [], visit = null) {
  const ids = [...kindIds, ...again, ...(newPlace ? [newPlace] : [])];
  if (!ids.length) return Promise.resolve();
  const heading = !kindIds.length && !again.length ? "First visit" : kindIds.length + again.length === 1 ? "New stamp" : "New stamps";   // a first visit to a place isn't a stamp
  const box = el("dialog", { className: "stampshow", "aria-label": heading });
  // A new place gets a mark of its own: the doorway curtain, with its name.
  const print = (id) => (typeof id === "string" ? (again.includes(id) ? kindStamp(id, S.stamps.get(id), visit, timesBy(id, visit)) : kindStamp(id, S.stamps.get(id)))
    : stampSvg({ shape: "arch", ink: "rust" }, { art: DRAW.special["first-visit"], name: "First visit", place: id.name }));
  const words = (id) => el("p", { className: "sr", textContent: typeof id === "string" ? `New stamp: ${label(id)}, ${placeName((again.includes(id) ? visit : S.stamps.get(id).first).placeId)}` : `First visit: ${id.name}` });
  let timer = null, i = 0;
  const close = () => { clearTimeout(timer); box.close(); };
  const opened = performance.now(), ready = () => performance.now() - opened > 500;   // the second tap of a double tap on Save doesn't count
  const title = (text) => el("h2", { textContent: text, tabIndex: -1, autofocus: true });   // focus on the button would scroll past the stamps
  if (still()) {
    box.append(title(kindIds.length + again.length < 2 ? heading : `${kindIds.length + again.length} new stamps`),
      el("div", { className: "still" }, ...ids.map((id) => el("div", { className: "new-stamp" }, print(id), words(id)))),
      el("div", { className: "acts" }, btn("Done", () => { if (ready()) close(); }, "primary")));
  } else {
    const head = el("div", { className: "page-head" }), stage = el("div", { className: "stage", "aria-live": "polite" }), next = btn("", null, "primary");
    // The page the stamp lands on: its group and count.
    const pageOf = (id) => {
      if (typeof id !== "string") return [title(heading)];
      const k = kind(id), mine = isCustom(k);
      if (again.includes(id)) return [title(kindLabel(k)), el("p", { textContent: `Had ${S.stamps.get(id).visits.length} times` })];
      const group = mine ? S.kinds : CATALOG.filter((x) => x.group === k.group);
      return [title(mine ? "My finds" : GROUPS.find((g) => g.id === k.group)?.name ?? heading), el("p", { textContent: `${group.filter((x) => S.stamps.has(x.id)).length} of ${group.length}` })];
    };
    const step = () => {
      clearTimeout(timer);
      if (i >= ids.length) return close();
      const id = ids[i];
      fill(head, ...pageOf(id));
      fill(stage, words(id), el("div", { className: "sheet-in" },
        el("div", { className: "slot" }, el("div", { className: "print" }, print(id)),   // the stamper is inside the box, so it always lands on it
          el("div", { className: "shade" }), el("img", { className: "stamper", src: "art/stamper.svg", alt: "", width: 320, height: 450 }))));
      i++;
      next.textContent = i < ids.length ? "Next" : "Done";
      head.firstChild.focus({ preventScroll: true });
      timer = setTimeout(step, again.includes(id) ? 2200 : 3000);
    };
    box.append(head, stage, el("div", { className: "acts" }, next));
    box.onclick = () => { if (ready()) step(); };   // anywhere, the button included
    step();
  }
  document.body.append(box);
  box.showModal();
  return new Promise((resolve) => box.addEventListener("close", () => { clearTimeout(timer); box.remove(); resolve(); }, { once: true }));
}

// ---- Passport ----
// The front leads to Sushi types, and that to one page per type. Favorites, Special stamps and the year open from the front.
const PAPERS = { front: "cover", favorites: "kind", year: "kind" };
const typeList = () => [...GROUPS.map((g) => ({ ...g, kinds: CATALOG.filter((k) => k.group === g.id) })),
  ...(S.kinds.length ? [{ id: "finds", name: "My finds", kinds: [...S.kinds].sort((a, b) => byText(a.createdAt, b.createdAt)).map((k) => kind(k.id)) }] : [])];
const triedIn = (kinds) => kinds.filter((k) => S.stamps.has(k.id)).length;

// Going back, or staying on the same page, keeps its scroll; opening a page starts at its top.
async function showPassport(page = ui.page, back = false) {
  await loadAll();
  const types = typeList(), type = types.find((t) => t.id === page), latest = newestFirst()[0], photos = latest ? await photosOf(latest.id) : [];
  const x = type ? typePage(type) : { types: () => typesPage(types), favorites: favoritesPage, special: specialPage, year: yearPage }[page]?.()
    ?? { id: "front", name: "Sushi Passport", body: frontPage(photos) };
  const top = back || x.id === ui.page ? ui.scroll[x.id] ?? 0 : 0;
  ui.page = x.id;
  const sheet = el("section", { className: `page paper-${PAPERS[x.id] ?? "stamps"}`, "aria-label": x.name }, ...x.body);
  sheet.addEventListener("scroll", () => { if (sheet.isConnected) ui.scroll[x.id] = sheet.scrollTop; }, { passive: true });
  show("passport", x.id === "front" ? el("header", { className: "cloth head" }, h1(x.name), iconBtn("gear", "Settings", openSettings))
    : el("header", { className: "cloth top" }, iconBtn("back", "Back", go(() => showPassport(type ? "types" : "front", true))), h1(x.name), x.count ? p(x.count, { className: "count" }) : null),
  sheet, tabbar("passport"));
  sheet.scrollTop = top;
  x.open?.();
}

function typesPage(types) {
  return { id: "types", name: "Sushi types", body: [el("ul", { className: "types", role: "list" }, ...types.map((t, i) => {
    const tried = triedIn(t.kinds);
    return el("li", {}, el("button", { type: "button", className: `type ink-${INKS[i % INKS.length]}`, onclick: go(() => showPassport(t.id)), "aria-label": `${t.name}, ${tried} of ${t.kinds.length} tried` },
      artSvg(t.kinds[0].art), el("strong", { textContent: t.name }), el("span", { textContent: `${tried} of ${t.kinds.length}` })));
  }))] };
}

// A dashed fold after every six stamps.
function typePage(type) {
  const cells = [], end = type.kinds.length - 1;
  type.kinds.forEach((k, i) => {
    cells.push(stampCell(k.id));
    if (i % 6 === 5 && i < end) cells.push(el("li", { className: "fold", "aria-hidden": "true" }));
  });
  return { id: type.id, name: type.name, count: `${triedIn(type.kinds)} of ${type.kinds.length}`, body: [el("ul", { className: "stamps", role: "list" }, ...cells)] };
}

// The front: the gilt seal (one leaf per kind, filled when tried) and a window onto the latest visit's stamps.
function seal(tried) {
  const leaves = Array.from({ length: CATALOG.length }, (_, i) => sv("path", { d: "M0 -147C5.600 -139 5.600 -127 0 -117C-5.600 -127 -5.600 -139 0 -147Z",
    transform: `rotate(${((360 * i) / CATALOG.length).toFixed(2)}) scale(${(62 / CATALOG.length).toFixed(3)} 1)`, class: i < tried ? "leaf on" : "leaf" }));
  const count = sv("text", { x: 0, y: 33, "text-anchor": "middle", class: "count" });
  count.textContent = `${tried} of ${CATALOG.length}`;
  return sv("svg", { viewBox: "-155 -155 310 310", class: "seal", role: "img", "aria-label": `${tried} of ${CATALOG.length} kinds` },
    sv("image", { href: "art/seal.svg", x: -155, y: -155, width: 310, height: 310 }), ...leaves, count);
}
function frontPage(photos) {
  const tried = CATALOG.filter((k) => S.stamps.has(k.id)).length, visits = newestFirst(), latest = visits[0];
  return [
    S.draft ? draftCard() : null,
    seal(tried),
    row(btn("Sushi types", go(() => showPassport("types")), "pill")),
    latest ? el("button", { type: "button", className: "latest paper-stamps", onclick: go(() => showVisit(latest.id)),
      "aria-label": `Latest visit: ${placeName(latest.placeId)}, ${fmtDate(latest.date)}, ${nameList([...new Set(latest.items.map((it) => label(it.kindId)))])}` },
      ...(photos.length ? [spread(latest, photos), el("span", { className: "caption" }, el("strong", { textContent: placeName(latest.placeId) }), el("span", { textContent: shortDate(latest.date) }))] : [tripStamps(latest)])) : null,
    visits.length ? null : row(btn("Log your first visit", go(startVisit), "pill")),
    el("ul", { className: "visits contents", role: "list" }, ...[
      visits.length ? ["Visits", String(visits.length), showVisits] : null,
      ["Favorites", "", () => showPassport("favorites")],
      ["Special stamps", specialPage().count, () => showPassport("special")],
      ["Year in Sushi", "", () => showPassport("year")]
    ].filter(some).map(([name, sub, open]) => el("li", {}, el("button", { type: "button", onclick: go(open) }, el("strong", { textContent: name }), el("span", { className: "sub", textContent: sub }))))),
    hasAI() ? row(btn("What should I get?", go(showHelpers), "pill")) : null
  ].filter(some);
}
function draftCard() {
  const d = S.draft, where = d.placeName.trim();
  return el("div", { className: "draft-card" }, el("strong", { textContent: d.editingId ? "Unsaved changes" : "Unfinished visit" }),
    where ? el("span", { textContent: where }) : null,
    el("div", {}, btn("Continue", go(() => openForm(d)), "primary"),
      btn("Discard", async () => {
        if (!(await confirmBox(d.editingId ? "Discard these changes?" : "Discard this unfinished visit?", "Discard", "Keep"))) return;
        try { await clearDraft(); } catch { reportSaveError(); }
        guard(showPassport);
      })));
}

const visitList = (visits, back = showPassport, stamps = false) => el("ul", { className: "visits", role: "list" }, ...visits.map((v) => el("li", {},
  el("button", { type: "button", onclick: go(() => showVisit(v.id, back)) }, el("strong", { textContent: placeName(v.placeId) }),
    el("span", { className: "sub", textContent: fmtDate(v.date) }), el("span", { textContent: v.items.map((it) => label(it.kindId)).join(", ") }), stamps ? tripStamps(v) : null))));

function showVisits() {
  show("plain", topBar(showPassport), h1("Visits"), visitList(newestFirst(), showVisits, true), tabbar());
}

// ---- photos ----
function photoStrip(photos) {
  return photos.length ? el("div", { className: "strip" }, ...photos.map((ph) => {
    const what = ph.kindId ? label(ph.kindId) : "Photo from this visit";
    return el("button", { type: "button", "aria-label": `Open photo: ${what}`, onclick: () => viewPhoto(ph, what) }, el("img", { src: blobUrl(ph.thumb ?? ph.blob), alt: "", width: 96, height: 96 }));
  })) : null;
}
function viewPhoto(ph, what) {
  const url = URL.createObjectURL(ph.blob);
  const box = el("dialog", { className: "photo-view", "aria-label": what }, el("img", { src: url, alt: what }),
    el("div", { className: "row" }, btn("Save to Photos", () => saveToPhotos(ph.blob, `sushi-${ph.id}.jpg`)), btn("Close", () => box.close(), "primary")));
  box.addEventListener("close", () => { URL.revokeObjectURL(url); box.remove(); });
  document.body.append(box);
  box.showModal();
}

// ---- one kind ----
async function showKind(id, back = showPassport) {
  await loadAll();
  const k = kind(id), s = S.stamps.get(id), visits = s ? [...s.visits].reverse() : [];
  const photos = await Promise.all(visits.map((v) => photosOf(v.id)));
  const again = () => showKind(id, back);
  const visa = el("div", { className: `visa ink-${lookOf(id).ink}${s ? "" : " untried"}` }, artSvg(k.art, s ? "big" : "line"));
  show("plain kind", topBar(back),
    el("div", { className: "visa-box" }, visa, ...(s ? pictureStamps(s.visits).map((x) => el("div", { className: `visa-stamp spot-${x.spot}` }, kindStamp(id, s, x.visit, x.n))) : [])),
    h1(kindLabel(k)), k.japanese ? p(k.japanese, { className: "japanese", lang: "ja" }) : null, s ? null : p("Not tried yet", { className: "sr" }),
    k.about ? p(k.about, { className: "about-kind" }) : null,
    S.kinds.some((x) => x.id === id) ? renameBox(id, again) : null,
    s?.best != null ? el("p", { className: "best ruled" }, el("strong", { textContent: "Best rating" }), stars(s.best)) : null,
    visits.length ? h2(`Had ${visits.length === 1 ? "once" : `${visits.length} times`}`) : null,
    visits.length ? el("ul", { className: "visits", role: "list" }, ...visits.map((v, i) => {
      const its = v.items.filter((it) => it.kindId === id);
      return el("li", {}, el("button", { type: "button", onclick: go(() => showVisit(v.id, again)) }, el("strong", { textContent: placeName(v.placeId) }),
        el("span", { className: "sub", textContent: shortDate(v.date) }),
        ...its.flatMap((it) => [it.rating != null ? stars(it.rating) : null, it.note ? el("span", { textContent: it.note }) : null])),
        photoStrip(photos[i].filter((ph) => !ph.kindId || ph.kindId === id)));
    })) : null,
    tabbar());
}

// A kind's drawing in the ink of its stamp.
function inked(k) {
  const a = artSvg(k.art);
  a.classList.add(`ink-${lookOf(k.id).ink}`);
  return a;
}

function renameBox(id, done) {
  const old = S.kinds.find((x) => x.id === id), box = el("div");
  const closed = () => {
    const b = btn("Rename", open);
    fill(box, row(b));
    return b;
  };
  const open = () => {
    const input = el("input", { type: "text", id: "rename", value: old.name, maxLength: LIMITS.kind, autocomplete: "off" }), err = p("", { className: "error", role: "alert" });
    const save = btn("Save name", async () => {
      const name = input.value.trim();
      const taken = norm(name) !== norm(old.name) && [...CATALOG, ...S.kinds.filter((x) => x.id !== id)].some((x) => x.group === old.group && norm(x.name) === norm(name));
      if (!name || taken) { err.textContent = name ? "That name is already in this group." : "Type a name."; input.setAttribute("aria-invalid", "true"); input.focus(); return; }
      save.disabled = true;
      try { await put("kinds", { ...old, name, updatedAt: new Date().toISOString() }); } catch { save.disabled = false; return; }
      markChanged();
      await done();
    }, "primary");
    fill(box, el("label", { htmlFor: "rename", textContent: "Name" }), input, err, row(save, btn("Cancel", () => closed().focus())));
    input.focus();
  };
  closed();
  return box;
}

// ---- one visit ----
async function showVisit(id, back = showPassport) {
  await loadAll();
  const v = S.visits.find((x) => x.id === id);
  if (!v) return back();
  const photos = await photosOf(id), place = S.places.find((x) => x.id === v.placeId);
  const facts = [["City", place?.city], ["With", v.with], ["Price", v.price == null ? null : `$${v.price.toFixed(2)}`], ["Note", v.note]].filter(([, t]) => t);
  show("plain visit", el("header", { className: "cloth top" }, iconBtn("back", "Back", go(back)), h1(placeName(v.placeId)), p(shortDate(v.date), { className: "count" })),
    el("div", { className: photos.length ? "spread-page" : "trip-page" }, photos.length ? spread(v, photos, true) : tripStamps(v)),
    v.omakase ? p("Omakase", { className: "omakase" }) : null,
    el("ul", { className: "had", role: "list" }, ...v.items.map((it) => el("li", {},
      el("button", { type: "button", onclick: go(() => showKind(it.kindId, () => showVisit(id, back))) }, inked(kind(it.kindId)),
        el("span", {}, el("strong", { textContent: label(it.kindId) }), it.note ? el("span", { textContent: it.note }) : null), it.rating != null ? stars(it.rating) : null)))),
    facts.length ? el("dl", {}, ...facts.flatMap(([k, t]) => [el("dt", { textContent: k }), el("dd", { textContent: t })])) : null,
    row(btn("Edit", go(async () => {
      if (S.draft?.editingId === id) return openForm(S.draft, back);
      if (S.draft && !(await confirmBox(`Discard the unfinished visit${S.draft.placeName.trim() ? ` to ${S.draft.placeName.trim()}` : ""}?`, "Discard", "Keep"))) return;
      if (S.draft) await clearDraft();
      return openForm(draftFrom(v, place, photos), back);
    }), "primary"), btn("Delete", go(() => removeVisit(v, photos.length, back)), "danger"), place ? btn("Place", go(() => showPlace(place.id, () => showVisit(id, back)))) : null),
    tabbar());
}

const nameList = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
function deleteMessage(v, photoCount) {
  const lost = lostStamps(S.visits, v.id).map(label);
  return `Delete this visit to ${placeName(v.placeId)}?` +
    (lost.length ? ` You'll lose ${lost.length === 1 ? "the stamp" : "the stamps"} for ${nameList(lost)}.` : " You'll keep all your stamps.") +
    (photoCount ? ` ${photoCount === 1 ? "Its photo is" : `Its ${photoCount} photos are`} deleted for good.` : "");
}
async function removeVisit(v, photoCount, back) {
  if (!(await confirmBox(deleteMessage(v, photoCount), "Delete", "Keep"))) return;
  try { await deleteVisit(v.id); } catch { return reportSaveError(); }
  await loadAll();
  return back();
}

// ---- Log a visit ----
async function startVisit(at = null, back = showPassport) {
  await loadAll();
  if (S.draft?.editingId) {   // + is always a new visit
    if (!(await confirmBox(`Discard your unsaved changes to the visit to ${S.draft.placeName.trim() || "this place"}?`, "Discard", "Keep"))) return;
    await clearDraft();
    S.draft = null;
  }
  if (at && S.draft) {
    const d = S.draft, same = (at.placeId && d.placeId === at.placeId) || (at.osmId && d.osmId === at.osmId);   // branches of a chain share name and city
    if (!same && !d.placeId && !d.osmId && norm(d.placeName) === norm(at.placeName) && norm(d.city) === norm(at.city)) Object.assign(d, at);   // only typed so far: it's this one
    else if (!same) {
      if (!(await confirmBox(`Discard the unfinished visit${S.draft.placeName.trim() ? ` to ${S.draft.placeName.trim()}` : ""}?`, "Discard", "Keep"))) return;
      await clearDraft();
      S.draft = null;
    }
  }
  return openForm(S.draft ?? { ...newDraft(S.visits, S.places), ...at }, back);
}

// Reads the location when there is none yet or it's over 5 minutes old, never asking: only when it's already allowed.
async function freshHere() {
  if (here && Date.now() - here.at < 5 * 60e3) return;
  try {
    if ((await navigator.permissions.query({ name: "geolocation" })).state !== "granted") return;
    here = await MapCore.locate();
    document.dispatchEvent(new Event("here-changed"));
  } catch { /* the last one, or none, stays */ }
}
// Runs fn on each new location while node is on screen.
const onHere = (node, fn) => document.addEventListener("here-changed", function changed() {
  if (node.isConnected) fn(); else document.removeEventListener("here-changed", changed);
});

// A type-in box whose matches pop up under it. find(text) → [{ text, sub?, pick }]. enterPicks: return takes the first match, else it keeps the text.
function typeBox({ id, labelText, find, onType = () => {}, openEmpty = false, enterPicks = true, placeholder = "" }) {
  const input = el("input", { type: "text", id, autocomplete: "off", placeholder, enterKeyHint: "search", "aria-controls": id + "-matches" });
  input.setAttribute("autocorrect", "off");
  const list = el("ul", { id: id + "-matches", className: "matches", role: "list", hidden: true });
  const count = p("", { role: "status", className: "sr" });
  const close = () => { list.hidden = true; count.textContent = ""; };
  const open = () => {
    const found = openEmpty || input.value.trim() ? find(input.value) : [];
    fill(list, ...found.map((m) => el("li", {}, el("button", { type: "button", onclick: () => { close(); m.pick(); } }, el("span", { textContent: m.text }), m.sub ? el("span", { className: "sub", textContent: m.sub }) : null))));
    list.hidden = !found.length;
    const n = found.filter((m) => !m.adds).length;
    count.textContent = n ? plural(n, "match", "matches") : found.length ? "No matches" : "";
  };
  input.oninput = () => { onType(input.value); open(); };
  input.onfocus = () => { open(); box.scrollIntoView({ block: "start", behavior: "instant" }); };   // room for the matches above the keyboard
  input.onkeydown = (e) => {
    if (e.key === "Enter" && !list.hidden) { e.preventDefault(); enterPicks ? list.querySelector("button").click() : close(); }
    if (e.key === "Escape") close();
  };
  const box = el("div", { className: "typebox" }, el("label", { htmlFor: id, textContent: labelText }), input, list, count);
  document.addEventListener("focusin", function away(e) {   // closes when another field is used, not on a bare blur (iOS blurs before the tap lands)
    if (!box.isConnected) document.removeEventListener("focusin", away);
    else if (!box.contains(e.target)) close();
  });
  return { box, input, open, close };
}

async function openForm(d, back = showPassport) {
  await loadAll();
  S.list = await loadList();
  const editing = S.visits.find((v) => v.id === d.editingId) ?? null;
  if (!editing) d.editingId = null;   // the visit is gone: what was typed becomes a new one
  const stored = new Map((editing ? await photosOf(editing.id) : []).map((ph) => [ph.id, ph]));
  d.photos = d.photos.filter((ph) => !ph.stored || stored.has(ph.id));
  let touched = !!S.draft, busy = false, saving = false, closed = false;
  const customs = () => [...S.kinds, ...d.newKinds];
  const name = (id) => kindLabel(kindOf(id, customs()));

  const persist = async (photo = null) => {
    if (closed) return;
    touched = true;
    refreshSave();
    try { await (draftHasContent(d) ? saveDraft(d, photo) : clearDraft()); } catch { reportSaveError(); }
  };
  const field = (id, key, labelText, props = {}) => {
    const input = el(props.rows ? "textarea" : "input", { id, value: d[key], ...(props.rows ? {} : { type: "text" }), autocomplete: "off", ...props });
    input.oninput = () => { d[key] = input.value; persist(); };
    return [el("label", { htmlFor: id, textContent: labelText }), input];
  };

  // place
  const newPlace = el("div"), where = p("", { className: "sub" });
  const unlink = () => { d.placeId = d.osmId = d.address = d.lat = d.lng = null; };
  const place = typeBox({ id: "place", labelText: "Place", openEmpty: true, enterPicks: false,
    onType: (t) => { if (d.placeId || d.osmId) unlink(); d.placeName = t; persist(); drawPlace(); },
    find: (t) => (d.placeId || d.osmId ? [] : matchPlaces(t, S.places, S.visits, S.list, here).map((x) => ({ text: x.name, sub: whereabouts(x, S.list, here), pick: () => {
      unlink();
      if (x.id) d.placeId = x.id; else Object.assign(d, { osmId: x.osmId, address: x.address, lat: x.lat, lng: x.lng });
      d.placeName = place.input.value = x.name; d.city = city.value = x.city ?? ""; persist(); drawPlace();
    } }))) });
  place.input.value = d.placeName;
  place.input.maxLength = LIMITS.name;
  const [cityLabel, city] = field("city", "city", "City (optional)", { maxLength: LIMITS.city });
  let picker = null;
  newPlace.append(cityLabel, city);
  const drawPlace = () => {
    newPlace.hidden = !!d.placeId || !d.placeName.trim();
    where.textContent = !d.placeId && d.osmId ? d.address ?? "From the restaurant list" : "";
    const mine = !d.placeId && !d.osmId && !!d.placeName.trim();   // only a place of their own needs putting on the map
    if (mine && !picker) newPlace.append(picker = locationPicker(d, () => persist()));
    if (picker) { picker.hidden = !mine; picker.refresh(); }
  };

  // what they had
  const itemList = el("ul", { className: "items", role: "list" }), own = el("div", { className: "own", hidden: true });
  const addItem = (id) => {
    if (!d.items.some((it) => it.kindId === id)) d.items.push({ kindId: id, rating: null, note: "" });
    what.input.value = d.what = "";
    whatError("");
    own.hidden = true;
    persist(); drawItems(); drawPhotos();
    what.input.focus();
    what.close();
  };
  const what = typeBox({ id: "what", labelText: "What you had", onType: (t) => { d.what = t; own.hidden = true; whatError(""); persist(); }, find: (t) => {
    const hits = searchKinds(t, customs()), typed = t.trim();
    const out = hits.slice(0, 12).map((k) => ({ text: kindLabel(k), sub: k.japanese, pick: () => addItem(k.id) }));
    if (!hits.some((k) => norm(kindLabel(k)) === norm(typed))) out.push({ adds: true, text: `Add your own: ${typed}`, pick: () => askGroup(typed) });
    return out;
  } });
  what.input.maxLength = LIMITS.kind;
  what.input.value = d.what;
  const whatErr = p("", { className: "error", id: "what-err", role: "alert" });
  const whatError = (text) => { whatErr.textContent = text; what.input.setAttribute("aria-invalid", String(!!text)); };
  what.input.setAttribute("aria-describedby", "what-err");
  what.input.before(whatErr);   // above the box: the matches open under it
  const askGroup = (typed) => {
    const sel = el("select", { id: "own-group" }, ...GROUPS.map((g) => el("option", { value: g.id, textContent: g.name })));
    fill(own, el("label", { htmlFor: "own-group", textContent: `Group for ${typed}` }), sel, row(btn("Add", () => {
      const k = { id: `my-${crypto.randomUUID()}`, group: sel.value, name: typed };
      d.newKinds.push(k);
      addItem(k.id);
    }, "primary"), btn("Cancel", () => { own.hidden = true; what.input.focus(); })));
    own.hidden = false;
    sel.focus();
  };
  const drawItems = () => fill(itemList, ...d.items.map((it, i) => {
    const title = name(it.kindId);
    const rate = el("select", { "aria-label": `Rating for ${title}` }, el("option", { value: "", textContent: "No rating" }),
      ...[5, 4.5, 4, 3.5, 3, 2.5, 2, 1.5, 1].map((r) => el("option", { value: r, textContent: `★ ${r}` })));
    rate.value = it.rating ?? "";
    rate.onchange = () => { it.rating = rate.value ? Number(rate.value) : null; persist(); };
    const note = el("input", { type: "text", "aria-label": `Note for ${title}`, placeholder: "Note", autocomplete: "off", maxLength: LIMITS.itemNote, value: it.note ?? "" });
    note.oninput = () => { it.note = note.value; persist(); };
    return el("li", {}, inked(kindOf(it.kindId, customs())), el("strong", { textContent: title }),
      iconBtn("close", `Remove ${title}`, () => {
        d.items.splice(i, 1);
        if (!d.items.some((x) => x.kindId === it.kindId)) for (const ph of d.photos) if (ph.kindId === it.kindId) ph.kindId = null;
        persist(); drawItems(); drawPhotos(); what.input.focus(); what.close();
      }), el("div", {}, rate, note));
  }));

  // photos
  const photoList = el("ul", { className: "photo-rows", role: "list" }), photoNote = p("", { role: "status", className: "sub" }), picks = row();
  photoButtons(picks, async (file) => {
    busy = true;
    refreshSave();
    const release = hold(...picks.querySelectorAll("button"));
    photoNote.textContent = "Processing photo…";
    try {
      const { blob, thumb } = await processPhoto(file, 1024, 0.8);
      const ph = { id: crypto.randomUUID(), kindId: null, stored: false, blob, thumb };
      if (!closed) { d.photos.push(ph); await persist(ph); }
      photoNote.textContent = "";
    } catch { photoNote.textContent = "Couldn't read that photo. Try another."; }
    busy = false;
    release();
    if (closed) return;
    drawPhotos(); refreshSave();
  });
  const drawPhotos = () => {
    fill(photoList, ...d.photos.map((ph, i) => {
      const src = ph.stored ? stored.get(ph.id) : ph;
      const sel = el("select", { "aria-label": `What photo ${i + 1} shows` }, el("option", { value: "", textContent: "Whole visit" }),
        ...d.items.map((it) => el("option", { value: it.kindId, textContent: name(it.kindId) })));
      sel.value = ph.kindId ?? "";
      sel.onchange = () => { ph.kindId = sel.value || null; persist(); };
      return el("li", {}, el("img", { src: blobUrl(src.thumb ?? src.blob), alt: `Photo ${i + 1}`, width: 72, height: 72 }), sel,
        iconBtn("close", `Remove photo ${i + 1}`, () => { d.photos.splice(i, 1); persist(); drawPhotos(); }));
    }));
    picks.hidden = d.photos.length >= LIMITS.photos;
  };

  // more
  const date = el("input", { type: "date", id: "date", value: d.date, max: localDay() });
  date.oninput = () => { d.date = date.value; persist(); };
  const dateErr = p("", { className: "error", id: "date-err", role: "status" }), priceErr = p("", { className: "error", id: "price-err", role: "status" });
  date.setAttribute("aria-describedby", "date-err");
  const [priceLabel, price] = field("price", "price", "Price ($)", { inputMode: "decimal", "aria-describedby": "price-err", maxLength: 12 });
  const omakase = el("input", { type: "checkbox", id: "omakase", checked: d.omakase });
  omakase.onchange = () => { d.omakase = omakase.checked; persist(); };
  const more = el("details", { open: !!(d.with || d.price || d.note || d.omakase || d.date !== localDay()) }, el("summary", { textContent: "More" }),
    el("label", { htmlFor: "date", textContent: "Date" }), date, dateErr,
    ...field("with", "with", "Who with", { maxLength: LIMITS.with }), priceLabel, price, priceErr,
    ...field("note", "note", "Note", { rows: 3, maxLength: LIMITS.note }),
    el("label", { className: "check" }, omakase, "Omakase"));

  const formErr = p("", { className: "error", role: "alert" });
  const save = btn("Save", async () => {
    if (save.disabled) return;
    if (d.what.trim()) { whatError("Add this or clear it first."); what.input.focus(); return; }
    saving = true;
    refreshSave();
    formErr.textContent = "";
    let r;
    // A name and city typed exactly as one listed place mean that place.
    const hit = !d.placeId && !d.osmId && !resolvePlace(d.placeName, d.city, S.places) ? listedAs(d.placeName, d.city, S.list) : null;
    if (hit) Object.assign(d, { osmId: hit.osmId, address: hit.address, lat: hit.lat, lng: hit.lng });
    try { r = await saveVisit(d); }
    catch { saving = false; refreshSave(); formErr.textContent = "Couldn't save. What you typed is kept."; return; }
    closed = true;
    guard(async () => {
      if (editing) await showVisit(r.visit.id, back); else if (back === showPassport) await showPassport("front"); else await back();
      await playStamps(r.stamped, r.newPlace, r.again, r.visit);
    });
  }, "primary");
  function refreshSave() {
    const money = parsePrice(d.price);
    priceErr.textContent = money.error;
    price.setAttribute("aria-invalid", String(!!money.error));
    dateErr.textContent = !realDate(d.date) ? "Pick a date." : d.date > localDay() ? "That date is in the future." : "";
    date.setAttribute("aria-invalid", String(!!dateErr.textContent));
    save.disabled = saving || busy || !d.placeName.trim() || !d.items.length || !!money.error || !!dateErr.textContent;
  }
  const leave = async () => {
    if (touched && draftHasContent(d) && !(await confirmBox(editing ? "Discard your changes?" : "Discard this visit?", "Discard", "Keep editing"))) return;
    closed = true;
    try { await clearDraft(); } catch { reportSaveError(); }
    guard(editing ? () => showVisit(editing.id, back) : back);
  };

  // Gemini fills a draft; only what's tapped goes into the form.
  const ai = hasAI() ? aiVisitBox((found) => {
    if (found.place && !d.placeName.trim()) d.placeName = place.input.value = found.place;
    if (found.date) d.date = date.value = found.date;
    if (found.price != null && !d.price.trim()) d.price = price.value = String(found.price);
    for (const it of found.items) {
      const had = d.items.find((x) => x.kindId === it.kindId);
      if (!had) d.items.push({ kindId: it.kindId, rating: it.rating, note: it.note });
      else had.rating ??= it.rating;
    }
    if (found.date || found.price != null) more.open = true;
    persist(); drawPlace(); drawItems(); drawPhotos();
  }, name) : null;

  show("form", el("div", { className: "top" }, h1(editing ? "Edit visit" : "Log a visit")),
    ai, el("div", { className: "box" }, place.box, where, newPlace), el("div", { className: "box" }, what.box, own, itemList),
    el("div", { className: "box" }, h2("Photos"), photoList, picks, photoNote, more), formErr,
    el("div", { className: "bar" }, btn("Cancel", leave), save));
  drawPlace(); drawItems(); drawPhotos(); refreshSave();
  // Nearest places first, without asking: only when location is already allowed.
  onHere(place.box, () => { if (!place.box.querySelector(".matches").hidden) place.open(); });
  if (here || S.places.some((x) => x.lat != null)) freshHere();
}

// ---- Settings ----
function drawLook() {
  let now = "light";
  try { now = localStorage.getItem(APP_ID + ":theme") ?? "light"; } catch { /* storage blocked: Light */ }
  fill($("theme-box"), ...[["light", "Light"], ["auto", "Auto"], ["dark", "Dark"]].map(([v, t]) => btn(t, () => {
    try { localStorage.setItem(APP_ID + ":theme", v); } catch { /* still applies for this visit */ }
    applyTheme(v);
    drawLook();
    $("theme-box").querySelector('[aria-pressed="true"]')?.focus();
  }, "look", { "aria-pressed": String(now === v) })));
}

// Settings keeps the bottom tab bar (user, 2026-12-16); a tab tap leaves Settings first.
function openSettings() {
  drawLook();
  openBackup();
  $("backup").querySelector(":scope > .tabbar")?.remove();
  const bar = tabbar();
  bar.addEventListener("click", (e) => { if (e.target.closest("button")) closeBackup(); }, true);
  $("backup").append(bar);
  drawSettings();
}
async function drawSettings() {
  drawHidden().catch(() => {});
  loadList().then(() => { $("list-credit").textContent = `Restaurant list: © OpenStreetMap contributors, ODbL${LIST_DATE ? `, as of ${fmtDate(LIST_DATE)}` : ""}.`; });
  try {
    const photos = await getAll("photos"), bytes = fileSize(photos), warning = sizeWarning(bytes);
    $("backup-size").textContent = `${plural(photos.length, "photo")}, ${bytes < 1e6 ? "less than 1" : `about ${Math.round(bytes / 1e6)}`} MB in the file for a new phone`;
    $("backup-warning").textContent = warning;
    $("backup-warning").hidden = !warning;
  } catch { $("backup-size").textContent = ""; }
  try { $("about").textContent = `Sushi Passport, version ${/CACHE_VERSION = (\d+)/.exec(await (await fetch("sw.js")).text())[1]}`; }
  catch { $("about").textContent = "Sushi Passport"; }
}

// First-open tour (shell's showTour).
function baseCards() {
  // The map's required credit, shown once at the start so the map itself stays clear; Settings, About has it for good.
  const credit = el("p", { className: "set-hint" }, "Map: OpenFreeMap © OpenMapTiles, data from ",
    el("a", { href: "https://www.openstreetmap.org/copyright", target: "_blank", rel: "noopener noreferrer", textContent: "OpenStreetMap" }));
  return [
    { title: "Log a visit", text: "Tap + when you eat sushi. A place and one thing you had is enough.", body: credit,
      art: ["M40 95c0-14 14-20 60-20s60 6 60 20-14 22-60 22-60-8-60-22z", "!M30 84c4-28 34-44 72-44s62 18 66 42c-30-12-104-14-138 2z"] },
    { title: "Fill your passport", text: "Every kind you try for the first time gets a stamp. Sushi types has a page for each.",
      art: ["M55 15h90v120H55z", "!M100 40a26 26 0 1 0 0.1 0", "M78 115h44"] },
    { title: "Find sushi", text: "The Sushi Map shows sushi places. The ones you've been to are in color.",
      art: ["M20 30l50-15 60 15 50-15v105l-50 15-60-15-50 15z", "M70 15v105M130 30v105", "!M100 45a18 18 0 0 1 18 18c0 14-18 32-18 32s-18-18-18-32a18 18 0 0 1 18-18z"] },
    { title: "It stays on this phone", text: "Your visits and photos are kept here and work offline. Settings can move them to a new phone.",
      art: ["M70 10h60a8 8 0 0 1 8 8v114a8 8 0 0 1-8 8H70a8 8 0 0 1-8-8V18a8 8 0 0 1 8-8z", "!M82 78l13 13 25-28"] }
  ];
}
const tourCards = () => [...baseCards(), keyTourCard()].filter(Boolean);

// ---- start ----
(async () => {
  if (!(await initShell())) return;
  $("cleared-btn").onclick = () => { openSettings(); $("import-input").click(); };
  window.addEventListener("shell-data-changed", drawSettings);   // only happens in Settings; every way out reloads
  document.addEventListener("touchstart", () => {}, { passive: true });   // iOS shows :active (re-inking a stamp) only with a touch listener
  await Promise.allSettled(['600 17px "Sofia Sans Semi Condensed"', '500 17px "Besley"', '600 17px "Besley"'].map((f) => document.fonts.load(f)));
  document.addEventListener("visibilitychange", () => { if (!document.hidden && here) freshHere(); });   // back in the app, maybe somewhere else
  document.addEventListener("ai-key-changed", () => { if ($("app").className === "passport" && !$("app").hidden) guard(showPassport); });
  guard(showPassport);
})();

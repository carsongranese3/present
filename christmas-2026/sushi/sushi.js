// Data and rules, no screens: stamps worked out from the visits, search, the draft, save and delete.

const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const pad2 = (n) => String(n).padStart(2, "0");
const localDay = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
// For matching only: ignores case, accents (ō = o) and extra spaces.
const norm = (s) => (s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim().replace(/\s+/g, " ");
const blank = (s) => s?.trim() || null;

// ---------- Kinds ----------

const CATALOG_BY_ID = new Map(CATALOG.map((k) => [k.id, k]));
const isCustom = (kind) => kind.id.startsWith("my-");

function kindOf(id, customs = []) {
  const own = customs.find((k) => k.id === id);
  if (own) return { ...own, japanese: "", about: "", art: { ...DRAW.custom, letter: [...new Intl.Segmenter().segment(own.name)][0].segment.toUpperCase() } };
  return CATALOG_BY_ID.get(id) ?? { id, group: null, name: "Unknown sushi", japanese: "", about: "", art: { ...DRAW.custom, letter: "?" } };
}

// "Salmon" is in four groups, so outside its page a kind is named with its group: "Salmon hand roll".
function kindLabel(kind) {
  const one = GROUPS.find((g) => g.id === kind.group)?.one;
  return !one || isCustom(kind) || kind.name === "Futomaki" ? kind.name : `${kind.name} ${one}`;
}

// Every typed word must be in the English or Japanese name; names that start with the typed text come first.
function searchKinds(q, customs = []) {
  const words = norm(q).split(" ").filter(Boolean);
  if (!words.length) return [];
  return [...customs.map((k) => kindOf(k.id, customs)), ...CATALOG]
    .map((k) => ({ k, hay: norm(`${kindLabel(k)} ${k.japanese}`) }))
    .filter(({ hay }) => words.every((w) => hay.includes(w)))
    .map((x) => ({ ...x, rank: x.hay.startsWith(norm(q)) ? 0 : x.hay.includes(" " + words[0]) ? 1 : 2 }))
    .sort((a, b) => a.rank - b.rank)   // sort is stable: catalog order inside a rank
    .map(({ k }) => k);
}

// ---------- Stamps: never stored, always worked out from the visits ----------

const visitOrder = (a, b) => byText(a.date, b.date) || byText(a.createdAt, b.createdAt) || byText(a.id, b.id);

// Map kindId → { kindId, first: visit, best: rating | null, visits: [oldest first] }, in the order the stamps were earned.
function stampsOf(visits) {
  const out = new Map();
  for (const v of [...visits].sort(visitOrder)) {
    for (const it of v.items) {
      let s = out.get(it.kindId);
      if (!s) out.set(it.kindId, s = { kindId: it.kindId, first: v, best: null, visits: [] });
      if (s.visits[s.visits.length - 1] !== v) s.visits.push(v);
      if (it.rating != null) s.best = Math.max(s.best ?? 0, it.rating);
    }
  }
  return out;
}

// The stamps on a kind's picture: one for each visit, each in its own spot. Once every spot is taken, the newest goes where the oldest was.
const PICTURE_STAMPS = 6;
const pictureStamps = (visits) => visits.map((visit, n) => ({ visit, n, spot: n % PICTURE_STAMPS })).slice(-PICTURE_STAMPS);

// Stamps that go away if this visit is deleted.
function lostStamps(visits, visitId) {
  const left = stampsOf(visits.filter((v) => v.id !== visitId));
  return [...stampsOf(visits).keys()].filter((id) => !left.has(id));
}

// Always the same small angle for a kind: -7 to 7 degrees.
function stampAngle(id) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return (h % 15) - 7;
}

// ---------- Places ----------

// The saved place a typed name means, or null for a new one. Same name in another city is another place;
// when one side has no city, the name alone is enough if only one place has it.
function resolvePlace(name, city, places) {
  const same = places.filter((p) => norm(p.name) === norm(name));
  return same.find((p) => norm(p.city) === norm(city)) ?? (same.length === 1 && (!blank(city) || !blank(same[0].city)) ? same[0] : null);
}

function distanceKm(a, b) {
  const rad = Math.PI / 180, s = (x) => Math.sin((x * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(s(b.lat - a.lat) + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * s(b.lng - a.lng)));
}

// The city they typed or the list gave. A saved place without one takes the closest listed place's: within 5 km to be found
// by a search, within 1 km to count as a city. Never saved, and never shown as a place's address.
const NEAR_KM = { search: 5, count: 1 };
function cityOf(p, max = NEAR_KM.count) {
  if (blank(p.city) || p.lat == null) return blank(p.city);
  let city = null, km = max;
  for (const r of LIST ?? []) {
    if (!r.city || Math.abs(r.lat - p.lat) * 111 > km) continue;
    const d = distanceKm(r, p);
    if (d <= km) { city = r.city; km = d; }
  }
  return city;
}

// "5 Main St, CA 90000" and its city as one line: street, city, state ZIP.
function fullAddress({ address, city }) {
  const a = blank(address), c = blank(city);
  if (!a || !c) return a ?? c ?? "";
  const [, street, tail] = /^(?:(.*?),\s*)?((?!(?:[NS][EW])$)[A-Z]{2}(?:\s+\d{5}(?:-\d{4})?)?|\d{5}(?:-\d{4})?)$/.exec(a) ?? [null, a, ""];
  const has = `, ${norm(street)}`.endsWith(`, ${norm(c)}`);   // typed with its city already
  return [street, has ? "" : c, tail].filter(Boolean).join(", ");
}

// Places whose name or city has the typed text: nearest first when here is known, otherwise last visited first.
function searchPlaces(q, places, visits, here = null) {
  const t = norm(q), last = new Map();
  for (const v of visits) if (!(last.get(v.placeId) >= v.date)) last.set(v.placeId, v.date);
  const km = (p) => (here && p.lat != null ? distanceKm(here, p) : Infinity);
  return places.filter((p) => norm(`${p.name} ${cityOf(p, NEAR_KM.search) ?? ""}`).includes(t))
    .sort((a, b) => (km(a) === km(b) ? 0 : km(a) - km(b)) || byText(last.get(b.id) ?? "", last.get(a.id) ?? "") || byText(norm(a.name), norm(b.name)));
}

const lastCity = (visits, places) => {
  const v = [...visits].sort((a, b) => byText(b.createdAt, a.createdAt))[0];
  return (v && places.find((p) => p.id === v.placeId)?.city) ?? "";
};

// ---------- The restaurant list (restaurants.json, from OpenStreetMap; see tools/) ----------

let LIST = null, LIST_DATE = "";

// Rows are [osmId, name, lat, lng, address, city]; a bad one is left out.
function parseList(rows) {
  const ok = (r) => Array.isArray(r) && r.length === 6 && [0, 1, 4, 5].every((i) => typeof r[i] === "string") && r[0].length >= 1 && r[0].length <= 40 &&
    r[1].trim() && r[1].length <= LIMITS.name && r[4].length <= 200 && r[5].length <= LIMITS.city && Number.isFinite(r[2]) && Math.abs(r[2]) <= 90 && Number.isFinite(r[3]) && Math.abs(r[3]) <= 180;
  return (Array.isArray(rows) ? rows : []).filter(ok).map(([osmId, name, lat, lng, address, city]) =>
    ({ osmId, name, lat, lng, address: address || null, city: city || null, hay: norm(`${name} ${city}`) }));
}

// Without the file (first open offline) the app still works; the next call tries again.
async function loadList() {
  if (LIST) return LIST;
  try {
    const d = await (await fetch("restaurants.json")).json();
    LIST_DATE = /^\d{4}-\d\d-\d\d$/.test(d.date) ? d.date : "";
    return (LIST = parseList(d.rows));
  } catch { return []; }
}

// Map placeId → { visits: [newest first], avg: rating | null, best: { kindId, rating } | null, last: date }
function placeStats(visits) {
  const out = new Map();
  for (const v of [...visits].sort((a, b) => visitOrder(b, a))) {
    let s = out.get(v.placeId);
    if (!s) out.set(v.placeId, s = { visits: [], sum: 0, rated: 0, avg: null, best: null, last: v.date });
    s.visits.push(v);
    for (const it of v.items) {
      if (it.rating == null) continue;
      s.sum += it.rating; s.rated++;
      s.avg = s.sum / s.rated;
      if (!s.best || it.rating > s.best.rating) s.best = { kindId: it.kindId, rating: it.rating };
    }
  }
  return out;
}

// Everything on the map and in its list: saved places, then listed ones not saved yet. done = has a visit, worked out here.
// Hidden places stay away unless visited.
function mapPlaces(saved, visits, list, hidden = []) {
  const stats = placeStats(visits), off = new Set(hidden), have = new Set(saved.map((p) => p.osmId).filter(Boolean));
  const mine = saved.map((p) => ({ id: p.id, placeId: p.id, osmId: p.osmId ?? null, name: p.name, city: p.city ?? null, near: cityOf(p, NEAR_KM.search), address: p.address ?? null,
    lat: p.lat ?? null, lng: p.lng ?? null, done: stats.has(p.id), stats: stats.get(p.id) ?? null }))
    .filter((p) => p.done || !off.has(p.osmId));
  const rest = list.filter((r) => !have.has(r.osmId) && !off.has(r.osmId))
    .map((r) => ({ id: r.osmId, placeId: null, osmId: r.osmId, name: r.name, city: r.city, near: r.city, address: r.address, lat: r.lat, lng: r.lng, done: false, stats: null }));
  return mine.concat(rest);
}

// filter: all | been | notyet. sort: nearest (from `from`) | rating | recent | name. q matches name or city.
function listPlaces(places, { q = "", filter = "all", sort = "nearest", from = null } = {}) {
  const t = norm(q), byName = (a, b) => byText(a.key, b.key);
  const km = (p) => (from && p.lat != null ? distanceKm(from, p) : Infinity);
  const order = {
    nearest: (a, b) => (a.km === b.km ? byName(a, b) : a.km - b.km),
    rating: (a, b) => (b.p.stats?.avg ?? 0) - (a.p.stats?.avg ?? 0) || (b.p.stats?.visits.length ?? 0) - (a.p.stats?.visits.length ?? 0) || byName(a, b),
    recent: (a, b) => byText(b.p.stats?.last ?? "", a.p.stats?.last ?? "") || byName(a, b),
    name: byName
  }[sort];
  return places.filter((p) => (filter === "all" || (filter === "been") === p.done) && (!t || norm(`${p.name} ${p.near ?? ""}`).includes(t)))
    .map((p) => ({ p, key: p.name.toLowerCase(), km: km(p) })).sort(order).map((x) => x.p);
}

// What tells two places with one name apart: address and city, else what is near it, and the distance when here is known.
function whereabouts(x, list, here = null) {
  let text = fullAddress(x);
  if (!x.address && x.lat != null) {
    let street = null, city = null, a = 1, b = 40;   // km
    for (const r of list) {
      if (r.osmId === x.osmId || Math.abs(r.lat - x.lat) > 0.4) continue;
      const km = distanceKm(r, x);
      if (r.address && km < a) { street = r.address.split(",")[0]; a = km; }
      if (r.city && km < b) { city = r.city; b = km; }
    }
    const near = [street, x.city ?? city].filter(Boolean).join(", ");
    if (street || (!x.city && city)) text = `Near ${near}`;
  }
  return [text, here && x.lat != null ? `${(distanceKm(here, x) * 0.621371).toFixed(1)} mi` : ""].filter(Boolean).join(", ");
}

// Type-in matches for Log a visit: saved places, then the list's. Nearest first when here is known.
function matchPlaces(q, saved, visits, list, here = null, max = 6) {
  const t = norm(q);
  const mine = searchPlaces(q, saved, visits, here);
  if (!t) return mine.slice(0, max);
  const have = new Set(saved.map((p) => p.osmId)), own = saved.filter((p) => !p.osmId), key = (x) => `${norm(x.name)}|${norm(cityOf(x))}`;
  const km = (p) => (here && p.lat != null ? distanceKm(here, p) : Infinity);
  const hits = list.filter((r) => r.hay.includes(t)), alike = new Map();
  for (const r of hits) alike.set(key(r), (alike.get(key(r)) ?? 0) + 1);
  // A place they added themselves stands for the listed one with its name and city; among a chain's branches, only for the one at its spot.
  const mineToo = (r) => own.some((p) => key(p) === key(r) && (alike.get(key(r)) === 1 || (p.lat != null && distanceKm(p, r) <= 0.1)));
  const rest = hits.filter((r) => !have.has(r.osmId) && !mineToo(r))
    .map((r) => ({ r, km: km(r), rank: r.hay.startsWith(t) ? 0 : 1 }))
    .sort((a, b) => (a.km === b.km ? a.rank - b.rank || byText(a.r.hay, b.r.hay) : a.km - b.km)).slice(0, max).map((x) => x.r);
  const all = [...mine, ...rest];
  if (here) all.sort((a, b) => (km(a) === km(b) ? 0 : km(a) - km(b)));
  return all.slice(0, max);
}

// The one listed place a typed name and city mean, or null.
function listedAs(name, city, list) {
  if (!blank(city)) return null;
  const same = list.filter((r) => norm(r.name) === norm(name) && norm(r.city) === norm(city));
  return same.length === 1 ? same[0] : null;
}

// The closest listed or saved place within 100 m of a point.
function nearbyPlace(at, places, skipId = null) {
  let best = null, km = 0.1;
  for (const p of places) {
    if (p.lat == null || p.id === skipId || Math.abs(p.lat - at.lat) > 0.01) continue;
    const d = distanceKm(at, p);
    if (d <= km) { best = p; km = d; }
  }
  return best;
}

// ---------- Favorites, special stamps, Year in Sushi: all worked out from the visits ----------

// Best average first; ties go to the one had more often, then the most recent.
const topOrder = (a, b) => b.avg - a.avg || b.count - a.count || byText(b.last, a.last) || byText(a.id, b.id);

function topKinds(visits, max = 10) {
  return [...stampsOf(visits).values()].map((s) => {
    const ratings = s.visits.flatMap((v) => v.items.filter((it) => it.kindId === s.kindId && it.rating != null).map((it) => it.rating));
    return ratings.length ? { id: s.kindId, avg: ratings.reduce((a, b) => a + b) / ratings.length, count: s.visits.length, last: s.visits[s.visits.length - 1].date } : null;
  }).filter(Boolean).sort(topOrder).slice(0, max);
}

const topPlaces = (visits, max = 5) => [...placeStats(visits)].filter(([, s]) => s.avg != null)
  .map(([id, s]) => ({ id, avg: s.avg, count: s.visits.length, last: s.last })).sort(topOrder).slice(0, max);

// [{ id, name, need, have, date: day it was earned | null }]
function specials(visits, places) {
  const cities = new Map(places.map((p) => [p.id, norm(cityOf(p))]));
  const list = [], add = (id, name, need, count) => list.push({ id, name, need, count, have: 0, date: null });
  const seen = { places: new Map(), cities: new Set(), kinds: new Set() };
  let n = 0, omakase = 0, most = 0, plate = 0;
  add("first-visit", "First visit", 1, () => n);
  add("omakase", "First omakase", 1, () => omakase);
  for (const x of [5, 10, 25]) add(`places-${x}`, `${x} places`, x, () => seen.places.size);
  for (const x of [3, 10]) add(`cities-${x}`, `${x} cities`, x, () => seen.cities.size);
  for (const x of [10, 25, 50]) add(`kinds-${x}`, `${x} kinds`, x, () => seen.kinds.size);
  for (const g of GROUPS) {
    const ids = CATALOG.filter((k) => k.group === g.id).map((k) => k.id);
    add(`group-${g.id}`, `All ${g.name.toLowerCase()}`, ids.length, () => ids.filter((id) => seen.kinds.has(id)).length);
  }
  add("all", `All ${CATALOG.length}`, CATALOG.length, () => CATALOG.filter((k) => seen.kinds.has(k.id)).length);
  add("regular", "Same place 5 times", 5, () => most);
  add("feast", "6 kinds in one visit", 6, () => plate);
  for (const v of [...visits].sort(visitOrder)) {
    n++;
    if (v.omakase) omakase++;
    const times = (seen.places.get(v.placeId) ?? 0) + 1;
    seen.places.set(v.placeId, times);
    most = Math.max(most, times);
    if (cities.get(v.placeId)) seen.cities.add(cities.get(v.placeId));
    for (const it of v.items) seen.kinds.add(it.kindId);
    plate = Math.max(plate, new Set(v.items.map((it) => it.kindId)).size);
    for (const s of list) {
      s.have = Math.min(s.need, s.count());
      if (!s.date && s.have >= s.need) s.date = v.date;
    }
  }
  return list.map(({ count, ...s }) => s);
}

// Years with 3 or more visits, newest first.
function years(visits) {
  const n = new Map();
  for (const v of visits) n.set(v.date.slice(0, 4), (n.get(v.date.slice(0, 4)) ?? 0) + 1);
  return [...n].filter(([, c]) => c >= 3).map(([y]) => y).sort().reverse();
}

function yearStats(visits, places, year) {
  const mine = visits.filter((v) => v.date.startsWith(year + "-"));
  const count = (ids) => ids.reduce((m, id) => m.set(id, (m.get(id) ?? 0) + 1), new Map());
  const top = (m) => [...m].sort((a, b) => b[1] - a[1] || byText(a[0], b[0]))[0] ?? null;
  const kinds = count(mine.flatMap((v) => [...new Set(v.items.map((it) => it.kindId))]));
  return {
    year, visits: mine.length, kinds: kinds.size,
    newStamps: [...stampsOf(visits).values()].filter((s) => s.first.date.startsWith(year + "-")).map((s) => s.kindId),
    topKind: top(kinds), topPlace: top(count(mine.map((v) => v.placeId))),   // [id, times]
    cities: [...new Map(mine.map((v) => places.find((p) => p.id === v.placeId)).map((p) => p && cityOf(p)).filter(Boolean).map((c) => [norm(c), c])).values()]
  };
}

// Best-rated first: a photo tied to a kind takes that rating, else the visit's best.
function bestPhotos(photos, visits, max = 4) {
  const byId = new Map(visits.map((v) => [v.id, v]));
  const score = (ph) => Math.max(0, ...byId.get(ph.visitId).items.filter((it) => !ph.kindId || it.kindId === ph.kindId).map((it) => it.rating ?? 0));
  return photos.filter((ph) => byId.has(ph.visitId)).map((ph) => ({ ph, s: score(ph) }))
    .sort((a, b) => b.s - a.s || visitOrder(byId.get(b.ph.visitId), byId.get(a.ph.visitId))).slice(0, max).map((x) => x.ph);
}

// ---------- The half-finished visit ----------
// draft { editingId, placeId, placeName, city, lat, lng, date, with, price (as typed), omakase, note, what, items, newKinds, photos }
// what: text left in What you had, not picked yet.
// photos: { id, kindId, stored } — stored = already in the photos store; a new one also has blob and thumb.
// New photos are their own draft records, so typing doesn't rewrite them.

const newDraft = (visits, places) => ({ editingId: null, placeId: null, osmId: null, address: null, placeName: "", city: lastCity(visits, places), lat: null, lng: null,
  date: localDay(), with: "", price: "", omakase: false, note: "", what: "", items: [], newKinds: [], photos: [] });

const draftFrom = (v, place, photos) => ({ editingId: v.id, placeId: place?.id ?? null, osmId: null, address: null, placeName: place?.name ?? "", city: place?.city ?? "", lat: null, lng: null,
  date: v.date, with: v.with ?? "", price: v.price == null ? "" : String(v.price), omakase: v.omakase, note: v.note ?? "", what: "",
  items: v.items.map((it) => ({ kindId: it.kindId, rating: it.rating ?? null, note: it.note ?? "" })), newKinds: [],
  photos: photos.map((p) => ({ id: p.id, kindId: p.kindId ?? null, stored: true })) });

const draftHasContent = (d) => !!(d.editingId || blank(d.placeName) || d.items.length || d.photos.length || blank(d.with) || blank(d.price) || blank(d.note) || blank(d.what) || d.omakase || d.date !== localDay());

// newPhoto goes in the same transaction, so the draft never lists a photo it doesn't have.
const saveDraft = (d, newPhoto = null) => run("draft", "readwrite", (t) => {
  const os = t.objectStore("draft");
  if (newPhoto) os.put({ id: newPhoto.id, blob: newPhoto.blob, thumb: newPhoto.thumb });
  os.put({ ...d, id: "current", photos: d.photos.map(({ id, kindId, stored }) => ({ id, kindId, stored: !!stored })) });
});
const clearDraft = () => run("draft", "readwrite", (t) => { t.objectStore("draft").clear(); });

async function loadDraft() {
  const recs = new Map((await getAll("draft")).map((r) => [r.id, r]));
  const { id, ...d } = recs.get("current") ?? {};
  if (!id) return null;
  if (!Array.isArray(d.photos) || !Array.isArray(d.items) || !Array.isArray(d.newKinds) || typeof d.placeName !== "string") {   // damaged: it would break every screen
    await clearDraft();
    return null;
  }
  const ok = (x, ...keys) => x && typeof x === "object" && keys.every((k) => typeof x[k] === "string");
  d.photos = d.photos.filter((x) => ok(x, "id"));
  d.items = d.items.filter((x) => ok(x, "kindId"));
  d.newKinds = d.newKinds.filter((x) => ok(x, "id", "group", "name"));
  for (const k of ["city", "with", "price", "note", "what"]) if (typeof d[k] !== "string") d[k] = "";
  if (typeof d.date !== "string") d.date = localDay();
  for (const k of ["osmId", "address"]) if (typeof d[k] !== "string") d[k] = null;
  if (!Number.isFinite(d.lat) || !Number.isFinite(d.lng)) d.lat = d.lng = null;
  d.photos = d.photos.map((p) => (p.stored ? p : { ...p, blob: recs.get(p.id)?.blob, thumb: recs.get(p.id)?.thumb })).filter((p) => p.stored || p.blob);
  return d;
}

// ---------- Save and delete ----------

// { value, error }: value null = left empty.
function parsePrice(text) {
  const t = text.trim().replace(/^\$\s*/, "").replace(/,(?=\d{3}\b)/g, "");
  if (!t) return { value: null, error: "" };
  const ok = /^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(t) && Number(t) <= LIMITS.price;
  return ok ? { value: Number(t), error: "" } : { value: null, error: "Type a price like 24.50." };
}

const photosOf = (visitId) => run("photos", "readonly", (t) => t.objectStore("photos").index("visitId").getAll(visitId));

// Writes the visit, a new place, new kinds and photos, and drops the draft, all in one transaction.
// Resolves { visit, stamped: [kindIds stamped for the first time], again: [kindIds had before, new to this visit] }.
async function saveVisit(d) {
  const [places, visits] = await Promise.all([getAll("places"), getAll("visits")]);
  const old = visits.find((v) => v.id === d.editingId) ?? null;
  const oldPhotos = old ? await photosOf(old.id) : [];
  const now = new Date().toISOString(), writes = [];
  let place = places.find((p) => p.id === d.placeId) ?? (d.osmId ? places.find((p) => p.osmId === d.osmId) : resolvePlace(d.placeName, d.city, places));
  if (!place) {
    place = { id: crypto.randomUUID(), osmId: d.osmId, name: d.placeName.trim(), address: blank(d.address), city: blank(d.city), lat: d.lat, lng: d.lng, note: null, createdAt: now, updatedAt: now };
    writes.push(["places", place]);
  }
  const used = new Set(d.items.map((it) => it.kindId));
  for (const k of d.newKinds) if (used.has(k.id)) writes.push(["kinds", { ...k, createdAt: now, updatedAt: now }]);
  const visit = { id: old?.id ?? crypto.randomUUID(), placeId: place.id, date: d.date,
    items: d.items.map((it) => ({ kindId: it.kindId, rating: it.rating, note: blank(it.note) })),
    with: blank(d.with), price: parsePrice(d.price).value, omakase: d.omakase, note: blank(d.note), createdAt: old?.createdAt ?? now, updatedAt: now };
  writes.push(["visits", visit]);
  const kept = new Set();
  // shortcut: a photo has no updatedAt (spec), so re-tying one to another kind isn't carried by a file into a phone that already has the photo; add the field if two phones ever share data
  for (const p of d.photos) {
    const kindId = used.has(p.kindId) ? p.kindId : null, stored = oldPhotos.find((o) => o.id === p.id);
    kept.add(p.id);
    if (stored) { if ((stored.kindId ?? null) !== kindId) writes.push(["photos", { ...stored, kindId }]); }
    else if (p.blob) writes.push(["photos", { id: p.id, visitId: visit.id, kindId, blob: p.blob, thumb: p.thumb, createdAt: now }]);
  }
  for (const [store, rec] of writes) if (!validateRecord(store, rec)) throw new Error(`Bad ${store} record`);
  await run(["places", "visits", "kinds", "photos", "draft"], "readwrite", (t) => {
    for (const [store, rec] of writes) t.objectStore(store).put(rec);
    for (const o of oldPhotos) if (!kept.has(o.id)) t.objectStore("photos").delete(o.id);
    t.objectStore("draft").clear();
  });
  lsSet("hasData", "1");
  markChanged();
  const before = stampsOf(visits);
  const had = new Set(visits.find((v) => v.id === visit.id)?.items.map((it) => it.kindId));
  return { visit, stamped: [...used].filter((id) => !before.has(id)), again: [...used].filter((id) => before.has(id) && !had.has(id)), newPlace: visits.some((v) => v.placeId === place.id) ? null : place };
}

async function deleteVisit(id) {
  const [photos, d] = await Promise.all([photosOf(id), get("draft", "current")]);
  await run(["visits", "photos", "draft"], "readwrite", (t) => {
    t.objectStore("visits").delete(id);
    for (const p of photos) t.objectStore("photos").delete(p.id);
    if (d?.editingId === id) t.objectStore("draft").clear();
  });
  markChanged();
}

// About how big the file for a new phone will be: photos grow by a third as text. Thumbnails are left out.
const fileSize = (photos) => photos.reduce((sum, p) => sum + Math.ceil(p.blob.size / 3) * 4 + 200, 0);
const WARN_BYTES = 160e6;
function sizeWarning(bytes) {
  return bytes < WARN_BYTES ? "" : bytes >= MAX_IMPORT_BYTES ? "The file is too big to bring in on a new phone. The limit is 200 MB. Save photos to Photos, then remove some here."
    : "The file is getting big. Over 200 MB, it can't be brought in on a new phone.";
}

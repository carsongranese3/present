// Data and rules for the food app; no screens here. The top half is pure functions (no storage, no DOM), so
// Pick for me, This or that and Group pick share them. The bottom half writes to IndexedDB.

// ---------- Small helpers ----------
const fold = (s) => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").trim().replace(/\s+/g, " ").toLowerCase();
const sameName = (a, b) => fold(a) === fold(b);
const clean = (s) => String(s ?? "").trim().replace(/\s+/g, " ");
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const textOrNull = (s) => String(s ?? "").trim() || null;
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
// Whole calendar days between two YYYY-MM-DD days; UTC on both sides, so a clock change can't add or lose one.
const daysBetween = (from, to) => Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 864e5);

function milesBetween(a, b) {
  const rad = Math.PI / 180, dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const newestFirst = (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);
const groupBy = (list, key) => {
  const m = new Map();
  for (const x of list) { const k = x[key]; m.has(k) ? m.get(k).push(x) : m.set(k, [x]); }
  return m;
};

// ---------- What's worked out from the records ----------
// data: { places, dishes, meals, lists }. Returns a Map placeId -> stat:
// { place, dishes, meals (newest first), visits, avg, lastRating, lastDate, ways, best: { rank, list, dish } | null }
function placeStats({ places, dishes, meals, lists }) {
  const mealsOf = groupBy(meals, "placeId"), dishesOf = groupBy(dishes, "placeId");
  const ranks = new Map();
  for (const l of lists) l.dishIds.forEach((id, i) => { if (!ranks.has(id)) ranks.set(id, { rank: i + 1, list: l.name }); });
  return new Map(places.map((place) => {
    const ms = (mealsOf.get(place.id) ?? []).sort(newestFirst), ds = dishesOf.get(place.id) ?? [];
    const rated = ms.filter((m) => m.rating != null);
    let best = null;
    for (const dish of ds) {
      const r = ranks.get(dish.id);
      if (r && (!best || r.rank < best.rank)) best = { ...r, dish };
    }
    return [place.id, {
      place, dishes: ds, meals: ms, visits: ms.length, best,
      avg: rated.length ? rated.reduce((n, m) => n + m.rating, 0) / rated.length : null,
      lastRating: rated[0]?.rating ?? null, lastDate: ms[0]?.date ?? null,
      ways: [...new Set([...place.ways, ...ms.map((m) => m.way)])]
    }];
  }));
}

const isWant = (s) => s.place.want && s.visits === 0;   // the first logged meal takes it off the list by itself
const distanceTo = (s, here) => (here && s.place.lat != null ? milesBetween(here, s.place) : null);

// ---------- Picking ----------
const TOP_RANK = 3, OFTEN = 3, FAVORITE_RATING = 4, LIKED_RATING = 3.5, WHILE_DAYS = 45, RECENT_DAYS = 3, LOW_RATING = 2;

const nearTop = (s) => !!s.best && s.best.rank <= TOP_RANK;
const isFavorite = (s) => s.visits > 0 && ((s.avg ?? 0) >= FAVORITE_RATING || nearTop(s) || s.visits >= OFTEN);
const isLiked = (s) => isFavorite(s) || (s.avg ?? 0) >= LIKED_RATING || s.dishes.some((d) => d.verdict === "again");
const score = (s) => (s.avg ?? 3) + (nearTop(s) ? 1 : 0) + Math.min(s.visits, 10) / 10;

// Every place that may be picked, best match first: [{ s, unknown: [...], miles }].
// choices: { mood, budget (1-4, most to spend), miles, way }, each null when not chosen; here: { lat, lng } or null.
// A place that is known not to fit is left out; one with nothing saved for a choice stays, below the ones that fit.
function pickPool(stats, choices = {}, { day = today(), here = null } = {}) {
  const pool = [];
  for (const s of stats.values()) {
    const p = s.place;
    if (p.closed || (s.lastRating != null && s.lastRating <= LOW_RATING)) continue;
    if (s.lastDate && daysBetween(s.lastDate, day) <= RECENT_DAYS) continue;
    const unknown = [], miles = distanceTo(s, here);
    let fits = true;
    const check = (wanted, known, ok, word) => { if (wanted == null) return; if (!known) unknown.push(word); else if (!ok()) fits = false; };
    check(choices.mood, p.moods.length, () => p.moods.includes(choices.mood), "mood");
    check(choices.budget, p.price != null, () => p.price <= choices.budget, "price");
    check(here ? choices.miles : null, miles != null, () => miles <= choices.miles, "distance");
    // Ways they've used there count as offered; only ways saved in its details can rule a place out.
    check(choices.way, s.ways.includes(choices.way) || p.ways.length, () => s.ways.includes(choices.way), "way");
    if (fits) pool.push({ s, unknown, miles });
  }
  return pool.sort((a, b) => a.unknown.length - b.unknown.length || score(b.s) - score(a.s) || a.s.place.name.localeCompare(b.s.place.name));
}

const PICK_SLOTS = [
  { key: "favorite", title: "An old favorite", none: "No old favorite fits", ok: (x) => isFavorite(x.s), sort: () => 0 },
  { key: "while", title: "It's been a while", none: "No favorite from a while back fits",
    ok: (x, day) => x.s.visits > 0 && isLiked(x.s) && daysBetween(x.s.lastDate, day) >= WHILE_DAYS, sort: (a, b) => a.s.lastDate.localeCompare(b.s.lastDate) },
  { key: "new", title: "Something new", none: "Nothing on Want to try fits", ok: (x) => isWant(x.s), sort: (a, b) => b.s.place.createdAt.localeCompare(a.s.place.createdAt) }
];

const timesText = (n) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
function aboutPlace({ s }, day) {
  if (s.visits === 0) return isWant(s) ? "It's on your Want to try list" : "You haven't logged a meal here yet";
  if (s.avg != null) return `You give it ${ratingText(s.avg)} out of 5`;
  return `You've been ${timesText(s.visits)}, last ${agoText(daysBetween(s.lastDate, day))}`;
}
const ratingText = (n) => String(Math.round(n * 10) / 10);
const agoText = (days) => (days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`);

function pickReason(key, x, day) {
  const { s } = x, p = s.place;
  if (key === "new") return [p.wantFrom ? `Recommended by ${p.wantFrom}` : null, p.wantWhy].filter(Boolean).join(": ") || "It's on your Want to try list";
  if (key === "while") return `Last time was ${agoText(daysBetween(s.lastDate, day))}`;
  if ((s.avg ?? 0) >= FAVORITE_RATING) return `You give it ${ratingText(s.avg)} out of 5`;
  if (nearTop(s)) return `${s.best.dish.name} is #${s.best.rank} on your ${s.best.list} list`;
  return `You've been ${timesText(s.visits)}`;
}

// Up to three picks out of pickPool()'s list, skipping the place ids in `seen`.
// Returns [{ key, title, s, unknown, miles, reason, fallback }] in card order. A fallback says why only when nothing in the
// whole pool suits its card; when the ones that do are on another card or were already shown, it only says what the place is.
function pickThree(pool, { day = today(), seen = new Set() } = {}) {
  const left = pool.filter((x) => !seen.has(x.s.place.id));
  const slots = PICK_SLOTS.map((slot, order) => ({ ...slot, order, list: left.filter((x) => slot.ok(x, day))
    .sort((a, b) => a.unknown.length - b.unknown.length || slot.sort(a, b)) }));
  const used = new Set(), cards = [];
  const take = (slot, x, fallback) => {
    used.add(x);
    cards[slot.order] = { key: slot.key, title: fallback ? "Another idea" : slot.title, s: x.s, unknown: x.unknown, miles: x.miles, fallback,
      reason: fallback ? `${pool.some((o) => slot.ok(o, day)) ? "" : slot.none + ". "}${aboutPlace(x, day)}` : pickReason(slot.key, x, day) };
  };
  // The card with the fewest candidates chooses first, so one place that suits two cards doesn't leave the other empty.
  for (const slot of [...slots].sort((a, b) => a.list.length - b.list.length || a.order - b.order)) {
    const x = slot.list.find((c) => !used.has(c));
    if (x) take(slot, x, false);
  }
  for (const slot of slots) {
    if (cards[slot.order]) continue;
    const x = left.find((c) => !used.has(c));
    if (x) take(slot, x, true);
  }
  return cards.filter(Boolean);
}

// ---------- Names that tell twins apart ----------
// Two places (or lists) can share a name after Undo or a file: Map id -> the name, with what differs when it's shared.
function labelsFor(records) {
  const byName = groupBy(records.map((r) => ({ r, key: fold(r.name) })), "key"), out = new Map();
  for (const group of byName.values()) {
    if (group.length === 1) { out.set(group[0].r.id, group[0].r.name); continue; }
    const used = new Set();
    for (const { r } of [...group].sort((a, b) => a.r.createdAt.localeCompare(b.r.createdAt) || a.r.id.localeCompare(b.r.id))) {
      const base = `${r.name} (${r.city || r.address || "added " + new Date(r.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })})`;
      let label = base;
      for (let n = 2; used.has(label); n++) label = `${base} ${n}`;
      used.add(label);
      out.set(r.id, label);
    }
  }
  return out;
}

// ---------- Head to head ----------
// Where a dish goes in a ranked list: ids without the dish itself; the spot is somewhere in lo..hi.
const h2hStart = (dishIds, dishId) => { const ids = dishIds.filter((x) => x !== dishId); return { ids, lo: 0, hi: ids.length }; };
const h2hRival = (h) => (h.lo < h.hi ? h.ids[(h.lo + h.hi) >> 1] : null);
const h2hAnswer = (h, better) => { const mid = (h.lo + h.hi) >> 1; return better ? { ...h, hi: mid } : { ...h, lo: mid + 1 }; };

// ---------- This or that, Group pick ----------
// The pool in a random order, with the places that match every choice still ahead of the ones with something unsaved.
const mixPool = (pool, rand = Math.random) => pool.map((x) => ({ x, r: rand() })).sort((a, b) => a.x.unknown.length - b.x.unknown.length || a.r - b.r).map((o) => o.x);

const DUEL_SIZE = 6;
// { pair: [a, b], queue: [...], winner }. One place left, or one to begin with, is the winner; none left: pair empty and winner null.
function duelSettle(left, queue) {
  const pair = [...left];
  queue = [...queue];
  while (pair.length < 2 && queue.length) pair.push(queue.shift());
  return pair.length === 2 ? { pair, queue, winner: null } : { pair: [], queue, winner: pair[0] ?? null };
}
const duelStart = (items) => duelSettle([], items.slice(0, DUEL_SIZE));
// side 0 or 1 wins and stays where it is; null = Neither, which drops both.
function duelChoose({ pair, queue }, side) {
  if (side === null) return duelSettle([], queue);
  if (!queue.length) return { pair: [], queue, winner: pair[side] };
  const next = [...pair];
  next[1 - side] = queue[0];
  return { pair: next, queue: queue.slice(1), winner: null };
}

const GROUP_MIN = 4;
// How many places are shown and how many people veto one, or null with too few. Two places are always left to pick from.
function groupPlan(available, deciding) {
  if (available < GROUP_MIN) return null;
  const shown = Math.min(available, deciding + 2);
  return { shown, vetoers: Math.min(deciding, shown - 2) };
}
const groupWinner = (items, vetoed, rand = Math.random) => { const left = items.filter((x) => !vetoed.has(x.s.place.id)); return left[Math.floor(rand() * left.length)]; };

// ---------- Year in Food ----------
const YEAR_MIN = 5;
const yearsWithEnough = (meals) => [...groupBy(meals.map((m) => ({ y: m.date.slice(0, 4) })), "y")].filter(([, v]) => v.length >= YEAR_MIN).map(([y]) => y).sort().reverse();

// { year, meals, places, newPlaces, top: { place, visits } | null, bests: [{ list, dish, place }], ways: [[key, label, count]], mealRank: Map mealId -> score }
function yearSummary({ places, dishes, meals, lists }, year) {
  const mine = meals.filter((m) => m.date.startsWith(year + "-"));
  const placeById = new Map(places.map((p) => [p.id, p])), dishById = new Map(dishes.map((d) => [d.id, d]));
  const byPlace = groupBy(mine, "placeId");
  const before = new Set(meals.filter((m) => m.date < year + "-").map((m) => m.placeId));
  const avg = (ms) => { const r = ms.filter((m) => m.rating != null); return r.length ? r.reduce((n, m) => n + m.rating, 0) / r.length : 0; };
  const top = [...byPlace].filter(([id]) => placeById.has(id))
    .sort((a, b) => b[1].length - a[1].length || avg(b[1]) - avg(a[1]) || placeById.get(a[0]).name.localeCompare(placeById.get(b[0]).name))[0];
  const eaten = new Set(mine.flatMap((m) => m.items.map((i) => i.dishId)));
  // Lists keep no history: the highest-placed dish today among those eaten that year.
  const bests = [...lists].sort((a, b) => a.name.localeCompare(b.name)).map((list) => {
    const dish = dishById.get(list.dishIds.find((id) => eaten.has(id) && dishById.has(id)));
    return dish ? { list, dish, place: placeById.get(dish.placeId) } : null;
  }).filter(Boolean);
  return {
    year, meals: mine.length, places: byPlace.size, newPlaces: [...byPlace.keys()].filter((id) => !before.has(id)).length,
    top: top ? { place: placeById.get(top[0]), visits: top[1].length } : null, bests,
    ways: WAYS.map(([k, label]) => [k, label, mine.filter((m) => m.way === k).length]),
    mealRank: new Map(mine.map((m) => [m.id, (m.rating ?? 0) + (m.items.some((i) => dishById.get(i.dishId)?.verdict === "again") ? 0.25 : 0)]))
  };
}

// ---------- What should I order? (from what's saved) ----------
// s: a placeStats entry. A Never again dish only shows as a warning, even when it's still in My usual.
function orderHelp(s) {
  const byId = new Map(s.dishes.map((d) => [d.id, d])), byName = (a, b) => a.name.localeCompare(b.name);
  const usual = s.place.usual.filter((u) => byId.has(u.dishId) && byId.get(u.dishId).verdict !== "never").map((u) => ({ dish: byId.get(u.dishId), changes: u.changes }));
  const inUsual = new Set(usual.map((u) => u.dish.id));
  return { usual, again: s.dishes.filter((d) => d.verdict === "again" && !inUsual.has(d.id)).sort(byName), never: s.dishes.filter((d) => d.verdict === "never").sort(byName) };
}

// ---------- Places list ----------
// filter: { show: "all" | "been" | "want", way, cuisine }. Returns [{ s, miles, dish }]; dish = the dish that matched the search.
function findPlaces(stats, { query = "", sort = "recent", filter = {}, here = null } = {}) {
  const q = fold(query), out = [];
  for (const s of stats.values()) {
    const p = s.place;
    if (filter.show === "been" && !s.visits) continue;
    if (filter.show === "want" && !isWant(s)) continue;
    if (filter.way && !s.ways.includes(filter.way)) continue;
    if (filter.cuisine && !p.cuisines.some((c) => sameName(c, filter.cuisine))) continue;
    const dish = q ? s.dishes.find((d) => fold(d.name).includes(q)) ?? null : null;
    if (q && !dish && ![p.name, p.city, ...p.cuisines].some((t) => fold(t).includes(q))) continue;
    out.push({ s, miles: distanceTo(s, here), dish });
  }
  const byName = (a, b) => a.s.place.name.localeCompare(b.s.place.name);
  const recent = (x) => x.s.lastDate ?? x.s.place.createdAt.slice(0, 10);
  const orders = {
    recent: (a, b) => recent(b).localeCompare(recent(a)),
    rating: (a, b) => (b.s.avg ?? -1) - (a.s.avg ?? -1),
    name: () => 0,
    nearest: (a, b) => (a.miles ?? 1e9) - (b.miles ?? 1e9)
  };
  return out.sort((a, b) => orders[sort](a, b) || byName(a, b));
}

// ---------- Reading ----------
async function loadData() {
  const [places, dishes, meals, lists] = await Promise.all(["places", "dishes", "meals", "lists"].map(getAll));
  return { places, dishes, meals, lists };
}
const photosOf = (mealId) => run("photos", "readonly", (t) => t.objectStore("photos").index("mealId").getAll(mealId));

// How big the file for a new phone will be: photos grow by a third when written as text.
async function backupSize() {
  let bytes = 0, photos = 0;
  await run("photos", "readonly", (t) => {
    t.objectStore("photos").openCursor().onsuccess = (e) => {
      const c = e.target.result;
      if (!c) return;
      bytes += c.value.blob.size * 4 / 3 + 200; photos++;
      c.continue();
    };
  });
  const d = await loadData();
  return { bytes: bytes + JSON.stringify(d).length, photos };
}

// ---------- Writing ----------
// Every change is one transaction, so nothing is ever half saved.
async function write(stores, fn) {
  try { await run(stores, "readwrite", fn); } catch (e) { reportSaveError(); throw e; }
  lsSet("hasData", "1");
  markChanged();
}
const stamp = () => new Date().toISOString();
const newPlace = (name, now) => ({ id: crypto.randomUUID(), name, address: null, city: null, lat: null, lng: null, cuisines: [], price: null, ways: [], moods: [],
  usual: [], want: false, wantFrom: null, wantWhy: null, closed: false, note: null, createdAt: now, updatedAt: now });
const newDish = (placeId, name, now) => ({ id: crypto.randomUUID(), placeId, name, verdict: null, createdAt: now, updatedAt: now });

// Nothing left that mentions the dish: no meal, usual, list or verdict. (A photo's dish is always one of its meal's dishes.)
const isLoose = (dish, { places, meals, lists }) => !dish.verdict && !places.some((p) => p.usual.some((u) => u.dishId === dish.id)) &&
  !meals.some((m) => m.items.some((i) => i.dishId === dish.id)) && !lists.some((l) => l.dishIds.includes(dish.id));

// Adds or edits a meal. input: { id?, placeId?, placeName, date, way, items: [{ key, name, note, verdict? }], rating, price, note,
//   photos: [{ photoId } | { blob, thumb }, each with itemKey] }. verdict: "again" | "never" | null; left out = keep the dish's own.
// The place and dishes are matched by name; a new name makes a new one.
async function saveMeal(input) {
  const d = await loadData(), now = stamp();
  const name = clean(input.placeName);
  if (!name) throw new Error("Add the place.");
  if (!WAYS.some(([k]) => k === input.way)) throw new Error("Choose Eat in, Takeout or Delivery.");
  if (!isDay(input.date)) throw new Error("Choose a date.");
  const old = input.id ? d.meals.find((m) => m.id === input.id) : null;
  if (input.id && !old) throw new Error("That meal was deleted.");
  const place = d.places.find((p) => p.id === input.placeId && sameName(p.name, name)) ?? d.places.find((p) => sameName(p.name, name)) ?? newPlace(name, now);
  const mine = d.dishes.filter((x) => x.placeId === place.id), touched = new Map(), idOf = new Map(), items = [];
  for (const it of input.items) {
    const dishName = clean(it.name);
    if (!dishName) continue;
    let dish = mine.find((x) => sameName(x.name, dishName));
    if (!dish) { dish = newDish(place.id, dishName, now); mine.push(dish); touched.set(dish.id, dish); }
    if (it.verdict !== undefined && it.verdict !== dish.verdict) { Object.assign(dish, { verdict: it.verdict, updatedAt: now }); touched.set(dish.id, dish); }
    idOf.set(it.key, dish.id);
    if (!items.some((x) => x.dishId === dish.id)) items.push({ dishId: dish.id, note: textOrNull(it.note) });
  }
  const meal = { id: old?.id ?? crypto.randomUUID(), placeId: place.id, date: input.date, way: input.way, items,
    rating: input.rating ?? null, price: input.price ?? null, note: textOrNull(input.note), createdAt: old?.createdAt ?? now, updatedAt: now };
  if (!validateRecord("places", place) || !validateRecord("meals", meal) || ![...touched.values()].every((x) => validateRecord("dishes", x))) throw new Error("Something in this meal is too long.");
  const had = old ? await photosOf(old.id) : [];
  const keep = new Map(input.photos.filter((p) => p.photoId).map((p) => [p.photoId, idOf.get(p.itemKey) ?? null]));
  const added = input.photos.filter((p) => !p.photoId).map((p) => ({ id: crypto.randomUUID(), mealId: meal.id, dishId: idOf.get(p.itemKey) ?? null, blob: p.blob, thumb: p.thumb, createdAt: now }));
  const after = { ...d, meals: [...d.meals.filter((m) => m.id !== meal.id), meal] };
  const loose = old ? d.dishes.filter((x) => old.items.some((i) => i.dishId === x.id) && isLoose(x, after)) : [];
  await write(["places", "dishes", "meals", "photos", "draft"], (t) => {
    t.objectStore("draft").clear();   // in the same step, so a saved meal is never offered again as unfinished
    if (!d.places.includes(place)) t.objectStore("places").put(place);
    for (const x of touched.values()) t.objectStore("dishes").put(x);
    for (const x of loose) t.objectStore("dishes").delete(x.id);
    t.objectStore("meals").put(meal);
    const ph = t.objectStore("photos");
    for (const p of had) {
      if (!keep.has(p.id)) ph.delete(p.id);
      else if ((p.dishId ?? null) !== keep.get(p.id)) ph.put({ ...p, dishId: keep.get(p.id) });
    }
    for (const p of added) ph.put(p);
  });
  return meal;
}

async function deleteMeal(id) {
  const d = await loadData(), meal = d.meals.find((m) => m.id === id);
  if (!meal) return;
  const photoIds = (await photosOf(id)).map((p) => p.id), after = { ...d, meals: d.meals.filter((m) => m !== meal) };
  const loose = d.dishes.filter((x) => meal.items.some((i) => i.dishId === x.id) && isLoose(x, after));
  await write(["dishes", "meals", "photos"], (t) => {
    t.objectStore("meals").delete(id);
    for (const p of photoIds) t.objectStore("photos").delete(p);
    for (const x of loose) t.objectStore("dishes").delete(x.id);
  });
}

// fields: any of the place's own fields. Adds a place when id is missing. Refuses a name another place already has.
async function savePlace(id, fields) {
  const { places } = await loadData(), now = stamp();
  const old = id ? places.find((p) => p.id === id) : null;
  if (id && !old) throw new Error("That place was deleted.");
  const place = { ...(old ?? newPlace("", now)), ...fields, updatedAt: now };
  place.name = clean(place.name);
  if (!place.name) throw new Error("Add a name.");
  // Undo or a file can bring back a second place with the same name; only a changed name is checked, so both stay editable.
  const twin = old && sameName(old.name, place.name) ? null : places.find((p) => p.id !== place.id && sameName(p.name, place.name));
  if (twin) throw new Error(`${twin.name} is already in your places.`);
  if (!validateRecord("places", place)) throw new Error("Something here is too long.");
  await write("places", (t) => { t.objectStore("places").put(place); });
  return place;
}

// rows: [{ name, changes }] in order; a new name makes a new dish.
async function saveUsual(placeId, rows) {
  const d = await loadData(), now = stamp(), place = d.places.find((p) => p.id === placeId);
  if (!place) throw new Error("That place was deleted.");
  const mine = d.dishes.filter((x) => x.placeId === placeId), added = [], usual = [];
  for (const r of rows) {
    const name = clean(r.name);
    if (!name) continue;
    let dish = mine.find((x) => sameName(x.name, name));
    if (!dish) { dish = newDish(placeId, name, now); mine.push(dish); added.push(dish); }
    if (!usual.some((u) => u.dishId === dish.id)) usual.push({ dishId: dish.id, changes: textOrNull(r.changes) });
  }
  const next = { ...place, usual, updatedAt: now };
  if (!validateRecord("places", next) || !added.every((x) => validateRecord("dishes", x))) throw new Error("Something here is too long.");
  const after = { ...d, places: d.places.map((p) => (p === place ? next : p)) };
  const loose = d.dishes.filter((x) => place.usual.some((u) => u.dishId === x.id) && isLoose(x, after));
  await write(["places", "dishes"], (t) => {
    t.objectStore("places").put(next);
    for (const x of added) t.objectStore("dishes").put(x);
    for (const x of loose) t.objectStore("dishes").delete(x.id);
  });
}

async function saveDish(id, fields) {
  const { dishes } = await loadData(), old = dishes.find((x) => x.id === id);
  if (!old) throw new Error("That dish was deleted.");
  const dish = { ...old, ...fields, updatedAt: stamp() };
  dish.name = clean(dish.name);
  if (!dish.name) throw new Error("Add a name.");
  if (!sameName(old.name, dish.name) && dishes.some((x) => x.id !== id && x.placeId === dish.placeId && sameName(x.name, dish.name))) throw new Error(`${dish.name} is already a dish here.`);
  if (!validateRecord("dishes", dish)) throw new Error("That name is too long.");
  await write("dishes", (t) => { t.objectStore("dishes").put(dish); });
}

// Drops a dish that nothing mentions any more, since no screen would show it.
async function pruneDish(id) {
  const d = await loadData(), dish = d.dishes.find((x) => x.id === id);
  if (dish && isLoose(dish, d)) await write("dishes", (t) => { t.objectStore("dishes").delete(id); });
}

// Takes the dish out of its list, its place's usual, its meals and their photos.
async function deleteDish(id) {
  const d = await loadData(), now = stamp();
  const meals = d.meals.filter((m) => m.items.some((i) => i.dishId === id));
  const photos = (await Promise.all(meals.map((m) => photosOf(m.id)))).flat().filter((p) => p.dishId === id);
  await write(["places", "dishes", "meals", "lists", "photos"], (t) => {
    t.objectStore("dishes").delete(id);
    for (const p of d.places) if (p.usual.some((u) => u.dishId === id)) t.objectStore("places").put({ ...p, usual: p.usual.filter((u) => u.dishId !== id), updatedAt: now });
    for (const m of meals) t.objectStore("meals").put({ ...m, items: m.items.filter((i) => i.dishId !== id), updatedAt: now });
    for (const l of d.lists) if (l.dishIds.includes(id)) t.objectStore("lists").put({ ...l, dishIds: l.dishIds.filter((x) => x !== id), updatedAt: now });
    for (const p of photos) t.objectStore("photos").put({ ...p, dishId: null });
  });
}

// What deleting a place takes with it, for the confirm box.
async function placeContents(id) {
  const d = await loadData();
  const dishIds = d.dishes.filter((x) => x.placeId === id).map((x) => x.id), mealIds = d.meals.filter((m) => m.placeId === id).map((m) => m.id);
  const photoIds = (await Promise.all(mealIds.map(photosOf))).flat().map((p) => p.id);
  return { dishIds, mealIds, photoIds, lists: d.lists };
}

async function deletePlace(id) {
  const { dishIds, mealIds, photoIds, lists } = await placeContents(id), now = stamp(), gone = new Set(dishIds);
  await write(["places", "dishes", "meals", "lists", "photos"], (t) => {
    t.objectStore("places").delete(id);
    for (const x of dishIds) t.objectStore("dishes").delete(x);
    for (const x of mealIds) t.objectStore("meals").delete(x);
    for (const x of photoIds) t.objectStore("photos").delete(x);
    for (const l of lists) if (l.dishIds.some((x) => gone.has(x))) t.objectStore("lists").put({ ...l, dishIds: l.dishIds.filter((x) => !gone.has(x)), updatedAt: now });
  });
}

// ---------- Best of lists ----------
// Adds a list, or renames the one with this id.
async function saveList(id, name) {
  const { lists } = await loadData(), now = stamp(), old = id ? lists.find((l) => l.id === id) : null;
  if (id && !old) throw new Error("That list was deleted.");
  const list = { ...(old ?? { id: crypto.randomUUID(), dishIds: [], createdAt: now }), name: clean(name), updatedAt: now };
  if (!list.name) throw new Error("Add a name.");
  // As with places: only a changed name is checked, so two brought back by Undo both stay editable.
  if (!(old && sameName(old.name, list.name)) && lists.some((l) => l.id !== list.id && sameName(l.name, list.name))) throw new Error(`${list.name} is already a list.`);
  if (!validateRecord("lists", list)) throw new Error("That name is too long.");
  await write("lists", (t) => { t.objectStore("lists").put(list); });
  return list;
}

// Puts the dish just above beforeId (at the end when that is gone or null), and takes it out of every other list.
async function placeInList(listId, dishId, beforeId = null) {
  const d = await loadData(), now = stamp(), list = d.lists.find((l) => l.id === listId);
  if (!list) throw new Error("That list was deleted.");
  if (!d.dishes.some((x) => x.id === dishId)) throw new Error("That dish was deleted.");
  const ids = list.dishIds.filter((x) => x !== dishId), at = ids.indexOf(beforeId);
  ids.splice(at < 0 ? ids.length : at, 0, dishId);
  await write("lists", (t) => {
    const os = t.objectStore("lists");
    for (const l of d.lists) if (l !== list && l.dishIds.includes(dishId)) os.put({ ...l, dishIds: l.dishIds.filter((x) => x !== dishId), updatedAt: now });
    os.put({ ...list, dishIds: ids, updatedAt: now });
  });
}

// Bring in and Go back can leave a dish on two lists; it stays on the one changed last.
async function oneListEach() {
  const seen = new Set(), now = stamp(), fixed = [];
  for (const l of (await loadData()).lists.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))) {
    const dishIds = l.dishIds.filter((id) => !seen.has(id));
    if (dishIds.length < l.dishIds.length) fixed.push({ ...l, dishIds, updatedAt: now });
    dishIds.forEach((id) => seen.add(id));
  }
  if (fixed.length) await write("lists", (t) => { for (const l of fixed) t.objectStore("lists").put(l); });
}

// Moves a dish to position `to` (0 = first) within its list.
async function moveInList(listId, dishId, to) {
  const { lists } = await loadData(), list = lists.find((l) => l.id === listId);
  if (!list?.dishIds.includes(dishId)) return;
  const ids = list.dishIds.filter((x) => x !== dishId);
  ids.splice(Math.max(0, Math.min(to, ids.length)), 0, dishId);
  await write("lists", (t) => { t.objectStore("lists").put({ ...list, dishIds: ids, updatedAt: stamp() }); });
}

async function removeFromList(listId, dishId) {
  const { lists } = await loadData(), list = lists.find((l) => l.id === listId);
  if (!list) return;
  await write("lists", (t) => { t.objectStore("lists").put({ ...list, dishIds: list.dishIds.filter((x) => x !== dishId), updatedAt: stamp() }); });
  await pruneDish(dishId);
}

// List id to the name on its box: "Best burger" is Burger, unless another list would be called the same.
function shortNames(titles) {
  const cut = (title) => { const s = title.replace(/^(the )?best (of )?/i, "").trim() || title; return s[0].toUpperCase() + s.slice(1); };
  const all = [...titles.values()].map(cut);
  return new Map([...titles].map(([id, title]) => [id, all.filter((s) => sameName(s, cut(title))).length > 1 ? title : cut(title)]));
}

async function deleteList(id) {
  const { lists } = await loadData(), list = lists.find((l) => l.id === id);
  if (!list) return;
  await write("lists", (t) => { t.objectStore("lists").delete(id); });
  for (const dishId of list.dishIds) await pruneDish(dishId);
}

// ---------- The half-finished meal ----------
// One record "meal" (the form, with a line per photo) and one record "p-<key>" per new photo, so typing never rewrites photos.
const putDraft = (rec) => run("draft", "readwrite", (t) => { t.objectStore("draft").put(rec); }).catch(reportSaveError);
const saveDraft = (d) => putDraft({ ...d, id: "meal", photos: d.photos.map(({ key, photoId, itemKey }) => ({ key, photoId: photoId ?? null, itemKey: itemKey ?? null })) });
const saveDraftPhoto = (ph) => putDraft({ id: "p-" + ph.key, blob: ph.blob, thumb: ph.thumb });
const clearDraft = () => run("draft", "readwrite", (t) => { t.objectStore("draft").clear(); }).catch(() => {});
const dropDraftPhoto = (key) => run("draft", "readwrite", (t) => { t.objectStore("draft").delete("p-" + key); }).catch(() => {});

// The day a meal form is for: a new meal follows the calendar until a date is chosen.
const draftDay = (d) => (d.editingId || d.dated ? d.date : today());

// The draft with its photos put back, or null. One from an earlier day keeps that day. A damaged one, or an edit of a meal that is gone, is dropped.
async function loadDraft() {
  const recs = new Map((await getAll("draft")).map((r) => [r.id, r]));
  const d = recs.get("meal");
  if (!d) return null;
  const objects = (a, key) => Array.isArray(a) && a.every((x) => typeof x?.[key] === "string");
  if (!objects(d.photos, "key") || !objects(d.items, "name") || ["placeName", "dishText", "priceText", "note"].some((k) => typeof d[k] !== "string")) { await clearDraft(); return null; }
  if (d.editingId && !(await get("meals", d.editingId))) { await clearDraft(); return null; }
  const saved = d.editingId ? new Map((await photosOf(d.editingId)).map((p) => [p.id, p])) : new Map();
  const photos = d.photos.map((ph) => {
    const src = ph.photoId ? saved.get(ph.photoId) : recs.get("p-" + ph.key);
    return src ? { ...ph, blob: src.blob, thumb: src.thumb } : null;
  }).filter(Boolean);
  return { ...d, photos, restored: true, dated: !!d.dated || d.date !== today() };
}

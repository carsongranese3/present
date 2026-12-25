// Data and rules for Bucket List; no screens here. The top half is pure functions (no storage, no DOM); the bottom half writes to IndexedDB.
// Contract: specs/christmas-2026-bucketlist.md, "Data model".

// ---------- Small helpers ----------
const fold = (s) => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").replace(/[ʻ‘’']/g, "").replace(/[–—]/g, "-").trim().replace(/\s+/g, " ").toLowerCase();
const sameName = (a, b) => fold(a) === fold(b);
const clean = (s) => String(s ?? "").trim().replace(/\s+/g, " ");
const textOrNull = (s) => String(s ?? "").trim() || null;
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const byName = (a, b) => a.name.localeCompare(b.name, "en", { numeric: true });
const hasPlace = (x) => x != null && x.lat != null && x.lng != null;

// Points on a round earth, so a line across the 180° meridian needs no special case.
const EARTH = 3958.8;
const vec = ({ lat, lng }) => { const a = lat * Math.PI / 180, b = lng * Math.PI / 180; return [Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b), Math.sin(a)]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const angle = (a, b) => Math.atan2(Math.hypot(...cross(a, b)), dot(a, b));
const milesBetween = (a, b) => EARTH * angle(vec(a), vec(b));
// { miles: how far p is from the straight line a to b, along: miles from a to the nearest point on it }
function fromLine(p, a, b) {
  const P = vec(p), A = vec(a), B = vec(b), n = cross(A, B), len = Math.hypot(...n);
  if (len > 1e-9) {
    const N = n.map((x) => x / len), off = dot(P, N), C = P.map((x, i) => x - off * N[i]);
    if (dot(cross(A, C), N) >= 0 && dot(cross(C, B), N) >= 0) return { miles: EARTH * Math.asin(Math.min(1, Math.abs(off))), along: EARTH * angle(A, C) };
  }
  const da = EARTH * angle(P, A), db = EARTH * angle(P, B);
  return da <= db ? { miles: da, along: 0 } : { miles: db, along: EARTH * angle(A, B) };
}

// ---------- What's worked out from the records ----------
const OWN_GROUP = { id: "yours", name: "Yours" };

// Everything the screens need, from the catalog and data { items, lists, picks, dones, people, trips, finished }.
// lists: Map id -> { id, name, group, custom, itemIds, added: Set of ids the user put in }. Unknown ids are left out, so a newer app's file never breaks a screen.
function buildIndex(catalog, data) {
  const items = new Map(catalog.items.map((i) => [i.id, i]));
  for (const i of data.items) items.set(i.id, { ...i, custom: true });
  const lists = new Map(catalog.lists.map((l) => [l.id, { ...l, custom: false, itemIds: [...l.itemIds], added: new Set() }]));
  for (const l of [...data.lists].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const known = l.itemIds.filter((id) => items.has(id)), base = lists.get(l.id);
    if (base) { for (const id of known) if (!base.itemIds.includes(id)) { base.itemIds.push(id); base.added.add(id); } }
    else if (l.name) lists.set(l.id, { id: l.id, name: l.name, group: OWN_GROUP.id, custom: true, itemIds: known, added: new Set(known) });
  }
  const listsOf = new Map();
  for (const l of lists.values()) for (const id of l.itemIds) listsOf.has(id) ? listsOf.get(id).push(l) : listsOf.set(id, [l]);
  const map = (recs) => new Map(recs.map((r) => [r.id, r]));
  return { groups: catalog.groups, items, lists, listsOf, picks: map(data.picks), dones: map(data.dones), people: map(data.people), trips: data.trips, finished: new Set(data.finished ?? []) };
}

const isDone = (ix, id) => ix.dones.has(id);
const listsWith = (ix, id) => ix.listsOf.get(id) ?? [];
const wholeListsWith = (ix, id) => listsWith(ix, id).filter((l) => ix.picks.has(l.id));
const isPicked = (ix, id) => ix.picks.has(id) || wholeListsWith(ix, id).length > 0;
// A closed place counts only when it was picked on its own or done, so a whole list can always be finished.
const listItems = (ix, l) => l.itemIds.filter((id) => !ix.items.get(id).closed || ix.picks.has(id) || isDone(ix, id));

// { whole, ids, done, total }: a whole picked list counts everything in it; otherwise only the items picked from it.
function listState(ix, l) {
  const whole = ix.picks.has(l.id);
  const ids = whole ? listItems(ix, l) : l.itemIds.filter((id) => ix.picks.get(id)?.listId === l.id);
  return { whole, ids, done: ids.filter((id) => isDone(ix, id)).length, total: ids.length };
}
// My List: the lists with something picked, newest pick first, and the items picked on their own.
function myList(ix) {
  const at = new Map(), touch = (id, t) => { if (!at.has(id) || at.get(id) < t) at.set(id, t); }, loose = [];
  for (const p of ix.picks.values()) {
    if (ix.lists.has(p.id)) touch(p.id, p.createdAt);
    else if (!ix.items.has(p.id)) continue;
    else if (ix.lists.get(p.listId)?.itemIds.includes(p.id)) touch(p.listId, p.createdAt);
    else if (!wholeListsWith(ix, p.id).length) loose.push(p.id);
  }
  return { lists: [...at.keys()].map((id) => ix.lists.get(id)).sort((a, b) => at.get(b.id).localeCompare(at.get(a.id)) || byName(a, b)), loose };
}
// The whole picked lists that checking off `ids` would finish for the first time.
function newlyFinished(ix, ids) {
  const now = new Set(ids);
  return [...ix.lists.values()].filter((l) => {
    if (!ix.picks.has(l.id) || ix.finished.has(l.id) || !l.itemIds.some((id) => now.has(id) && !isDone(ix, id))) return false;
    return listItems(ix, l).every((id) => now.has(id) || isDone(ix, id));
  });
}

// Everything done, newest first, undated last.
const memories = (ix) => [...ix.dones.values()].filter((d) => ix.items.has(d.id))
  .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));

// Who with: the item's own names and those on any list it is in.
function peopleOf(ix, id) {
  const out = new Map();
  for (const from of [id, ...listsWith(ix, id).map((l) => l.id)]) for (const n of ix.people.get(from)?.names ?? []) if (!out.has(fold(n))) out.set(fold(n), n);
  return [...out.values()];
}
const isWith = (ix, id, name) => peopleOf(ix, id).some((n) => sameName(n, name));
function allPeople(ix) {
  const out = new Map();
  for (const r of ix.people.values()) for (const n of r.names) if (!out.has(fold(n))) out.set(fold(n), n);
  return [...out.values()].sort((a, b) => a.localeCompare(b));
}

// ids in the order asked for. sort: "name" | "nearest" | "date". show: "all" | "todo" | "done". To do always comes before done, except by date.
function arrange(ix, ids, { sort = "name", show = "all", person = null, here = null } = {}) {
  const rows = ids.map((id) => ix.items.get(id)).filter((i) => i && (show === "all" || (show === "done") === isDone(ix, i.id)) && (!person || isWith(ix, i.id, person)));
  const far = (i) => (here && hasPlace(i) ? milesBetween(here, i) : Infinity), day = (i) => ix.dones.get(i.id)?.date ?? "";
  const order = { name: () => 0, nearest: (a, b) => (far(a) === far(b) ? 0 : far(a) - far(b)), date: (a, b) => day(b).localeCompare(day(a)) }[sort];
  return rows.sort((a, b) => (sort === "date" ? 0 : isDone(ix, a.id) - isDone(ix, b.id)) || order(a, b) || byName(a, b));
}

// Lists and items whose name (or city) has every word typed; names that start with it first.
function search(ix, text, most = 60) {
  const q = fold(text), words = q.split(" ").filter(Boolean);
  if (!words.length) return { lists: [], items: [], more: 0 };
  const hit = (...t) => { const all = fold(t.filter(Boolean).join(" ")); return words.every((w) => all.includes(w)); };
  const rank = (x) => (fold(x.name) === q ? 0 : fold(x.name).startsWith(q) ? 1 : hit(x.name) ? 2 : 3);
  const sorted = (xs) => xs.map((x) => [rank(x), x]).sort((a, b) => a[0] - b[0] || byName(a[1], b[1])).map((x) => x[1]);
  const items = sorted([...ix.items.values()].filter((i) => hit(i.name, i.city) && (!i.closed || isPicked(ix, i.id) || isDone(ix, i.id))));
  return { lists: sorted([...ix.lists.values()].filter((l) => hit(l.name))), items: items.slice(0, most), more: Math.max(0, items.length - most) };
}

// ---------- Trips ----------
const tripName = (t) => t.name || (t.stops.length === 1 ? t.stops[0].name : `${t.stops[0].name} to ${t.stops.at(-1).name}`);
// Where an item belongs on a trip: { stop } (index, nearest city within reach), { leg } (between stop leg and leg + 1) or null.
function tripSpot(t, item) {
  if (!hasPlace(item)) return null;
  let best = null;
  t.stops.forEach((s, i) => { const m = milesBetween(s, item); if (m <= t.miles && (!best || m < best.miles)) best = { stop: i, miles: m }; });
  if (best) return best;
  for (let i = 0; i + 1 < t.stops.length; i++) {
    const f = fromLine(item, t.stops[i], t.stops[i + 1]);
    if (f.miles <= t.miles && (!best || f.miles < best.miles)) best = { leg: i, miles: f.miles, along: f.along };
  }
  return best;
}
// The trip's page: { stops: [{ stop, on, picked, nearby }], legs: [{ on, picked, nearby }], other: [items] }.
// on = already on the trip. picked and nearby are suggestions: from My List, and from the rest. States and countries are only a center, so never suggested.
function tripPlan(ix, t) {
  const box = () => ({ on: [], picked: [], nearby: [] }), on = new Set(t.itemIds), other = [];
  const stops = t.stops.map((stop) => ({ stop, ...box() })), legs = t.stops.slice(1).map(box);
  for (const item of ix.items.values()) {
    const mine = on.has(item.id);
    if (!mine && (!hasPlace(item) || item.area || item.closed || isDone(ix, item.id))) continue;
    const spot = tripSpot(t, item);
    if (!spot) { if (mine) other.push(item); continue; }
    (spot.leg === undefined ? stops[spot.stop] : legs[spot.leg])[mine ? "on" : isPicked(ix, item.id) ? "picked" : "nearby"].push({ item, ...spot });
  }
  for (const s of stops) for (const k of ["on", "picked", "nearby"]) s[k].sort((a, b) => a.miles - b.miles || byName(a.item, b.item));
  for (const l of legs) for (const k of ["on", "picked", "nearby"]) l[k].sort((a, b) => a.along - b.along || byName(a.item, b.item));
  return { stops, legs, other: other.sort(byName) };
}

// ---------- Reading ----------
let catalogLoad = null;
const loadCatalog = () => (catalogLoad ??= fetch("catalog.json").then((r) => { if (!r.ok) throw new Error("catalog"); return r.json(); }).catch((e) => { catalogLoad = null; throw e; }));
async function loadData() {
  const names = ["items", "lists", "picks", "dones", "people", "trips"];
  const [settings, ...recs] = await Promise.all([get("settings", "settings"), ...names.map(getAll)]);
  return { ...Object.fromEntries(names.map((n, i) => [n, recs[i]])), finished: settings?.finished ?? [] };
}
// Ready-made things' photos: id without "item-" -> [file on Wikimedia Commons, who made it, license]. Without it the app shows drawings.
let credits = {}, creditsLoad = null;
const loadCredits = () => (creditsLoad ??= fetch("photos.json").then((r) => (r.ok ? r.json() : {})).then((c) => { credits = c; }, () => { creditsLoad = null; }));
const loadIndex = async () => buildIndex(...(await Promise.all([loadCatalog(), loadData(), loadCredits()])));
const oldestFirst = (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
const photosOf = async (itemId) => (await run("photos", "readonly", (t) => t.objectStore("photos").index("itemId").getAll(itemId))).sort((a, b) => b.main - a.main || oldestFirst(a, b));
// Map itemId -> its picture: the chosen one, otherwise the oldest.
async function mainPhotos() {
  const out = new Map();
  for (const p of (await getAll("photos")).sort((a, b) => b.main - a.main || oldestFirst(a, b))) if (!out.has(p.itemId)) out.set(p.itemId, p);
  return out;
}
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
  return { bytes: bytes + JSON.stringify(await loadData()).length, photos };
}

// ---------- Writing ----------
// Every change is one transaction, so nothing is ever half saved. One at a time: each reads what the one before it wrote.
let queue = Promise.resolve();
const inTurn = (fn) => (queue = queue.then(fn, fn));
async function write(stores, fn) {
  try { await run(stores, "readwrite", fn); } catch (e) { reportSaveError(); throw e; }
  lsSet("hasData", "1");
  markChanged();
}
const stamp = () => new Date().toISOString();
const newId = () => "my-" + crypto.randomUUID();
const check = (store, r, message = "Something here is too long.") => { if (!validateRecord(store, r)) throw new Error(message); return r; };
const putAll = (t, store, recs) => { for (const r of recs) t.objectStore(store).put(r); };
const dropAll = (t, store, ids) => { for (const id of ids) t.objectStore(store).delete(id); };

// Whole list on: single picks from it are covered by it. Off: both go.
const pickList = (id) => inTurn(async () => {
  const ix = await loadIndex(), singles = [...ix.picks.values()].filter((p) => p.listId === id).map((p) => p.id);
  await write("picks", (t) => { dropAll(t, "picks", singles); t.objectStore("picks").put({ id, listId: null, createdAt: stamp() }); });
});
const unpickList = (id) => inTurn(async () => {
  const ix = await loadIndex(), singles = [...ix.picks.values()].filter((p) => p.listId === id).map((p) => p.id);
  await write("picks", (t) => dropAll(t, "picks", [id, ...singles]));
});
const pickItem = (id, listId = null) => inTurn(async () => {
  const ix = await loadIndex();
  if (!isPicked(ix, id)) await write("picks", (t) => { t.objectStore("picks").put({ id, listId, createdAt: stamp() }); });
});
// Taking one item off a whole list leaves single picks for the rest of it.
const unpickItem = (id) => inTurn(async () => {
  const ix = await loadIndex(), now = stamp(), whole = wholeListsWith(ix, id), rest = new Map();
  for (const l of whole) for (const other of listItems(ix, l)) if (other !== id && !ix.picks.has(other)) rest.set(other, { id: other, listId: l.id, createdAt: now });
  await write("picks", (t) => { dropAll(t, "picks", [id, ...whole.map((l) => l.id)]); putAll(t, "picks", rest.values()); });
});

// Checks off one or many. date: "YYYY-MM-DD" or null. What's already done stays as it is. Resolves the lists this finished for the first time.
const markDone = (ids, date = today()) => inTurn(async () => {
  const ix = await loadIndex(), now = stamp();
  const recs = [...new Set(ids)].filter((id) => ix.items.has(id) && !isDone(ix, id)).map((id) => check("dones", { id, date, rating: null, note: null, createdAt: now, updatedAt: now }, "Choose a date that isn't in the future."));
  if (!recs.length) return [];
  const finished = newlyFinished(ix, recs.map((r) => r.id));
  await write(["dones", "settings"], (t) => {
    putAll(t, "dones", recs);
    if (!finished.length) return;
    const os = t.objectStore("settings"), g = os.get("settings");
    g.onsuccess = () => os.put({ ...(g.result ?? { id: "settings" }), finished: [...new Set([...(g.result?.finished ?? []), ...finished.map((l) => l.id)])].slice(-LIMITS.finished), updatedAt: now });
  });
  return finished;
});
// fields: any of { date, rating, note }.
const saveMemory = (id, fields) => inTurn(async () => {
  const old = await get("dones", id);
  if (!old) throw new Error("That isn't checked off any more.");
  if (fields.date && !(realDate(fields.date) && fields.date <= today())) throw new Error("Choose a date that isn't in the future.");
  const rec = check("dones", { ...old, ...fields, updatedAt: stamp() }, "That note is too long.");
  await write("dones", (t) => { t.objectStore("dones").put(rec); });
});
const uncheck = (id) => inTurn(() => write("dones", (t) => { t.objectStore("dones").delete(id); }));

// names on an item or a list; none removes the record. A name used before keeps its spelling.
const savePeople = (id, names) => inTurn(async () => {
  const ix = await loadIndex(), known = new Map(allPeople(ix).map((n) => [fold(n), n])), out = new Map();
  for (const raw of names) { const n = clean(raw); if (n && !out.has(fold(n))) out.set(fold(n), known.get(fold(n)) ?? n); }
  if (!out.size) return write("people", (t) => { t.objectStore("people").delete(id); });
  const rec = check("people", { id, names: [...out.values()], updatedAt: stamp() }, `Names can be ${LIMITS.person} letters, and up to ${LIMITS.people} of them.`);
  await write("people", (t) => { t.objectStore("people").put(rec); });
});

const newItem = (f, now) => check("items", { id: newId(), name: clean(f.name), city: textOrNull(f.city), address: textOrNull(f.address), lat: f.lat ?? null, lng: f.lng ?? null,
  about: textOrNull(f.about), note: textOrNull(f.note), fromAI: !!f.fromAI, createdAt: now, updatedAt: now });
// The stored record of a list with ids added at the end (a built-in list gets one of its own the first time).
async function withAdded(ix, listId, ids, now) {
  const l = ix.lists.get(listId), old = await get("lists", listId), fresh = ids.filter((id) => !l.itemIds.includes(id));
  return fresh.length ? check("lists", { id: listId, name: l.custom ? l.name : null, itemIds: [...(old?.itemIds ?? []), ...fresh], createdAt: old?.createdAt ?? now, updatedAt: now }, `A list can hold ${LIMITS.ids} of your own.`) : null;
}
// What to pick so everything just added is on My List: nothing for a list picked whole, else one pick each.
const picksFor = (ix, ids, listId, now) => (listId && ix.picks.has(listId) ? [] : ids.filter((id) => !isPicked(ix, id)).map((id) => ({ id, listId, createdAt: now })));

// Adds one thing. listId: a list, null for none; newList: the name of a new list to make for it. Resolves the item's id.
const addItem = (fields, listId = null, newList = "") => inTurn(async () => {
  if (!clean(fields.name)) throw new Error("Add a name.");
  const ix = await loadIndex(), now = stamp(), item = newItem(fields, now);
  if (clean(newList)) {
    const list = check("lists", { id: newId(), name: clean(newList), itemIds: [item.id], createdAt: now, updatedAt: now });
    await write(["items", "lists", "picks", "draft"], (t) => { t.objectStore("items").put(item); t.objectStore("lists").put(list); t.objectStore("picks").put({ id: list.id, listId: null, createdAt: now }); t.objectStore("draft").clear(); });
    return item.id;
  }
  if (listId && !ix.lists.has(listId)) throw new Error("That list was deleted. Choose another.");
  const list = listId ? await withAdded(ix, listId, [item.id], now) : null, picks = picksFor(ix, [item.id], listId, now);
  await write(["items", "lists", "picks", "draft"], (t) => { t.objectStore("items").put(item); if (list) t.objectStore("lists").put(list); putAll(t, "picks", picks); t.objectStore("draft").clear(); });
  return item.id;
});
// Puts things in a list: rows are { id } for something that exists, or an item's fields. A name already known is used, not copied.
async function resolveRows(ix, rows, now) {
  const known = new Map(), made = [], ids = [];
  for (const i of ix.items.values()) if (!known.has(fold(i.name)) && !i.closed) known.set(fold(i.name), i);
  for (const r of rows) {
    if (r.id) { if (ix.items.has(r.id)) ids.push(r.id); continue; }
    if (!clean(r.name)) continue;
    let i = known.get(fold(r.name));
    if (i?.city && r.city && !sameName(i.city, r.city)) i = null;   // same name, another town
    if (!i) { i = newItem(r, now); made.push(i); known.set(fold(i.name), i); }
    ids.push(i.id);
  }
  return { made, ids: [...new Set(ids)] };
}
const addList = (name, rows) => inTurn(async () => {
  if (!clean(name)) throw new Error("Name the list.");
  const ix = await loadIndex(), now = stamp(), { made, ids } = await resolveRows(ix, rows, now);
  const list = check("lists", { id: newId(), name: clean(name), itemIds: ids, createdAt: now, updatedAt: now });
  await write(["items", "lists", "picks", "draft"], (t) => { putAll(t, "items", made); t.objectStore("lists").put(list); t.objectStore("picks").put({ id: list.id, listId: null, createdAt: now }); t.objectStore("draft").clear(); });
  return list.id;
});
const addToList = (listId, rows) => inTurn(async () => {
  const ix = await loadIndex(), now = stamp();
  if (!ix.lists.has(listId)) throw new Error("That list was deleted.");
  const { made, ids } = await resolveRows(ix, rows, now), list = await withAdded(ix, listId, ids, now), picks = picksFor(ix, ids, listId, now);
  await write(["items", "lists", "picks"], (t) => { putAll(t, "items", made); if (list) t.objectStore("lists").put(list); putAll(t, "picks", picks); });
});
// Takes something the user added back out of a list. It stays on My List, on its own.
const takeOutOfList = (listId, itemId) => inTurn(async () => {
  const ix = await loadIndex(), old = await get("lists", listId), now = stamp(), wasPicked = isPicked(ix, itemId);
  if (!old) return;
  const elsewhere = wholeListsWith(ix, itemId).some((l) => l.id !== listId), pick = ix.picks.get(itemId);
  await write(["lists", "picks"], (t) => {
    t.objectStore("lists").put({ ...old, itemIds: old.itemIds.filter((id) => id !== itemId), updatedAt: now });
    if (pick?.listId === listId) t.objectStore("picks").put({ ...pick, listId: null });
    else if (wasPicked && !pick && !elsewhere) t.objectStore("picks").put({ id: itemId, listId: null, createdAt: now });
  });
});
const editItem = (id, fields) => inTurn(async () => {
  const old = await get("items", id);
  if (!old) throw new Error("That was deleted.");
  const rec = { ...old, ...fields, updatedAt: stamp() };
  rec.name = clean(rec.name);
  if (!rec.name) throw new Error("Add a name.");
  check("items", rec);
  await write("items", (t) => { t.objectStore("items").put(rec); });
});
const renameList = (id, name) => inTurn(async () => {
  const old = await get("lists", id);
  if (!old) throw new Error("That list was deleted.");
  if (!clean(name)) throw new Error("Name the list.");
  const rec = check("lists", { ...old, name: clean(name), updatedAt: stamp() });
  await write("lists", (t) => { t.objectStore("lists").put(rec); });
});

const photoIdsOf = async (ids) => (await Promise.all(ids.map(photosOf))).flat().map((p) => p.id);
// Everything that mentions these custom items goes with them.
async function eraseItems(ix, ids, listId, extra = () => {}) {
  const gone = new Set(ids), now = stamp(), photos = await photoIdsOf(ids);
  const lists = (await getAll("lists")).filter((l) => l.id !== listId && l.itemIds.some((id) => gone.has(id)));
  const trips = ix.trips.filter((x) => x.itemIds.some((id) => gone.has(id)));
  await write(["items", "lists", "picks", "dones", "people", "trips", "photos"], (t) => {
    for (const s of ["items", "picks", "dones", "people"]) dropAll(t, s, ids);
    dropAll(t, "photos", photos);
    for (const [s, recs] of [["lists", lists], ["trips", trips]]) putAll(t, s, recs.map((r) => ({ ...r, itemIds: r.itemIds.filter((id) => !gone.has(id)), updatedAt: now })));
    extra(t, now);
  });
}
const deleteItem = (id) => inTurn(async () => { const ix = await loadIndex(); if (ix.items.get(id)?.custom) await eraseItems(ix, [id]); });
// The custom items that would go with a list: only in it, never done, on no trip, with no photo or note of their own.
async function goesWithList(ix, listId) {
  const out = [];
  for (const id of ix.lists.get(listId).itemIds) {
    const i = ix.items.get(id);
    if (i.custom && !i.note && !isDone(ix, id) && !ix.people.has(id) && listsWith(ix, id).length === 1 && !ix.trips.some((t) => t.itemIds.includes(id)) && !(await photosOf(id)).length) out.push(id);
  }
  return out;
}
const deleteList = (id) => inTurn(async () => {
  const ix = await loadIndex(), l = ix.lists.get(id);
  if (!l?.custom) return;
  const going = await goesWithList(ix, id), gone = new Set(going);
  // What stays and isn't done must still be somewhere on My List.
  const keep = l.itemIds.filter((x) => !gone.has(x) && !isDone(ix, x) && ix.items.get(x).custom && !wholeListsWith(ix, x).some((o) => o.id !== id));
  await eraseItems(ix, going, id, (t, now) => {
    t.objectStore("lists").delete(id);
    t.objectStore("people").delete(id);
    dropAll(t, "picks", [id, ...[...ix.picks.values()].filter((p) => p.listId === id).map((p) => p.id)]);
    putAll(t, "picks", keep.map((x) => ({ id: x, listId: null, createdAt: now })));
  });
});

// ---------- Photos ----------
const addPhoto = (itemId, { blob, thumb }) => inTurn(async () => {
  const have = await photosOf(itemId);
  if (have.length >= LIMITS.photos) throw new Error(`${LIMITS.photos} photos is the most. Delete one first.`);
  await write("photos", (t) => { t.objectStore("photos").put({ id: crypto.randomUUID(), itemId, blob, thumb, main: false, createdAt: stamp() }); });
});
const makeMain = (photo) => inTurn(async () => {
  const all = await photosOf(photo.itemId);
  await write("photos", (t) => putAll(t, "photos", all.filter((p) => p.main !== (p.id === photo.id)).map((p) => ({ ...p, main: p.id === photo.id }))));
});
const deletePhoto = (id) => inTurn(() => write("photos", (t) => { t.objectStore("photos").delete(id); }));

// ---------- Saving trips ----------
const saveTrip = (id, fields) => inTurn(async () => {
  const old = id ? await get("trips", id) : null, now = stamp();
  if (id && !old) throw new Error("That trip was deleted.");
  const rec = { id: newId(), name: null, stops: [], itemIds: [], miles: 30, start: null, end: null, createdAt: now, ...old, ...fields, updatedAt: now };
  rec.name = clean(rec.name) || null;
  if (!rec.stops.length) throw new Error("Add a city.");
  if (rec.start && rec.end && rec.end < rec.start) throw new Error("The trip ends before it starts.");
  check("trips", rec);
  await write("trips", (t) => { t.objectStore("trips").put(rec); });
  return rec.id;
});
// Puts an item on a trip, and on My List when it isn't yet.
const addToTrip = (tripId, itemId) => inTurn(async () => {
  const ix = await loadIndex(), trip = ix.trips.find((t) => t.id === tripId), now = stamp();
  if (!trip || trip.itemIds.includes(itemId)) return;
  const rec = check("trips", { ...trip, itemIds: [...trip.itemIds, itemId], updatedAt: now }, `A trip can hold ${LIMITS.ids} things.`);
  const pick = isPicked(ix, itemId) || isDone(ix, itemId) ? null : { id: itemId, listId: listsWith(ix, itemId)[0]?.id ?? null, createdAt: now };
  await write(["trips", "picks"], (t) => { t.objectStore("trips").put(rec); if (pick) t.objectStore("picks").put(pick); });
});
const takeOffTrip = (tripId, itemId) => inTurn(async () => {
  const trip = await get("trips", tripId);
  if (trip) await write("trips", (t) => { t.objectStore("trips").put({ ...trip, itemIds: trip.itemIds.filter((x) => x !== itemId), updatedAt: stamp() }); });
});
const deleteTrip = (id) => inTurn(() => write("trips", (t) => { t.objectStore("trips").delete(id); }));

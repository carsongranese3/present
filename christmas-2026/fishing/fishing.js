// Fishing data layer: catches, photos, trips, bests, stats, tide/moon/sun, limits, import validation.
// Contract: "v2 data layer API delta (fishing.js)" in specs/christmas-2026-fishing.md.
// Classic script, loaded after config.js and shell.js; uses their globals (get, getAll, run, markChanged,
// reportSaveError, lsSet, ID_RE).

// Presets live here (not app.js) because saveCatch needs them to keep a preset's spelling ("redfish" → "Redfish").
// [type, its kinds, the one on its button]
const SPECIES_GROUPS = [
  ["Drums and sea trout", [
    "Redfish", "Speckled trout", "Black drum", "Whiting", "Silver trout", "Atlantic croaker", "Spot",
    "Sand seatrout", "Weakfish", "Southern kingfish", "Northern kingfish", "Silver perch"], "Redfish"],
  ["Snappers", [
    "Red snapper", "Mangrove snapper", "Lane snapper", "Yellowtail snapper", "Mutton snapper",
    "Vermilion snapper", "Cubera snapper", "Schoolmaster", "Dog snapper", "Blackfin snapper",
    "Silk snapper", "Queen snapper"], "Red snapper"],
  ["Groupers and sea bass", [
    "Grouper", "Gag grouper", "Red grouper", "Black grouper", "Scamp", "Goliath grouper", "Snowy grouper",
    "Rock hind", "Black sea bass", "Sand perch", "Yellowfin grouper", "Yellowedge grouper",
    "Warsaw grouper", "Nassau grouper", "Speckled hind", "Red hind", "Graysby", "Coney"], "Gag grouper"],
  ["Jacks and pompano", [
    "Jack crevalle", "Amberjack", "Pompano", "Permit", "Almaco jack", "African pompano",
    "Banded rudderfish", "Blue runner", "Rainbow runner", "Lookdown", "Leatherjack", "Lesser amberjack",
    "Horse-eye jack", "Bar jack", "Yellow jack", "Bigeye scad", "Atlantic moonfish"], "Pompano"],
  ["Mackerels and tunas", [
    "Spanish mackerel", "King mackerel", "Cero mackerel", "Wahoo", "Blackfin tuna", "Yellowfin tuna",
    "Bluefin tuna", "Skipjack tuna", "Bonito", "Albacore", "Bigeye tuna", "Atlantic mackerel"], "Bluefin tuna"],
  ["Big game", [
    "Tarpon", "Mahi-mahi", "Cobia", "Sailfish", "Blue marlin", "White marlin", "Swordfish",
    "Longbill spearfish", "Opah", "Pompano dolphinfish"], "Mahi-mahi"],
  ["Sharks", [
    "Blacktip shark", "Bull shark", "Lemon shark", "Nurse shark", "Bonnethead", "Hammerhead shark",
    "Sharpnose shark", "Spinner shark", "Tiger shark", "Sandbar shark", "Mako shark", "Great white shark",
    "Thresher shark", "Blue shark", "Silky shark", "Oceanic whitetip shark", "Spiny dogfish"], "Hammerhead shark"],
  ["Rays and skates", [
    "Stingray", "Cownose ray", "Eagle ray", "Butterfly ray", "Manta ray", "Clearnose skate", "Guitarfish",
    "Sawfish"], "Eagle ray"],
  ["Flounder and flatfish", [
    "Flounder", "Gulf flounder", "Southern flounder", "Summer flounder", "Halibut", "Hogchoker"], "Flounder"],
  ["More inshore", [
    "Snook", "Sheepshead", "Tripletail", "Bonefish", "Ladyfish", "Bluefish", "Mullet", "Pinfish", "Pigfish",
    "Mojarra", "Needlefish", "Lizardfish", "Gulf toadfish", "Southern puffer", "Remora", "Fat snook",
    "Ribbonfish", "Sea robin", "Stargazer", "White mullet", "Menhaden", "Ballyhoo", "Striped burrfish"], "Sheepshead"],
  ["Grunts and porgies", [
    "White grunt", "Jolthead porgy", "Red porgy", "French grunt", "Bluestriped grunt", "Tomtate",
    "Porkfish", "Whitebone porgy"], "Porkfish"],
  ["Colorful reef fish", [
    "Parrotfish", "Queen angelfish", "Squirrelfish", "French angelfish", "Gray angelfish", "Rock beauty",
    "Butterflyfish", "Blue tang", "Sergeant major", "Spanish hogfish", "Puddingwife", "Stoplight parrotfish"], "Queen angelfish"],
  ["More reef fish", [
    "Triggerfish", "Queen triggerfish", "Hogfish", "Barracuda", "Spadefish", "Lionfish", "Tilefish",
    "Blueline tilefish", "Bermuda chub", "Filefish", "Moray eel", "Ocean triggerfish", "Scrawled filefish",
    "Trumpetfish", "Cowfish", "Trunkfish", "Porcupinefish", "Bigeye", "Scorpionfish"], "Lionfish"],
  ["Bass and sunfish", [
    "Largemouth bass", "Smallmouth bass", "Spotted bass", "Peacock bass", "Striped bass", "White bass",
    "Sunshine bass", "Bluegill", "Redear sunfish", "Redbreast sunfish", "Warmouth", "Green sunfish",
    "Black crappie", "White crappie", "Rock bass", "Suwannee bass", "Shoal bass", "Yellow bass",
    "Pumpkinseed", "Longear sunfish", "Flier"], "Largemouth bass"],
  ["Catfish", [
    "Channel catfish", "Blue catfish", "Flathead catfish", "Bullhead", "Gafftopsail catfish",
    "Hardhead catfish", "White catfish", "Walking catfish", "Sailfin catfish", "Yellow bullhead"], "Blue catfish"],
  ["Trout and salmon", [
    "Rainbow trout", "Brown trout", "Brook trout", "King salmon", "Cutthroat trout", "Lake trout",
    "Steelhead", "Atlantic salmon", "Coho salmon", "Sockeye salmon", "Pink salmon", "Chum salmon",
    "Arctic char", "Arctic grayling"], "Rainbow trout"],
  ["Pikes and gars", [
    "Northern pike", "Chain pickerel", "Muskie", "Longnose gar", "Florida gar", "Alligator gar", "Bowfin",
    "Spotted gar", "Tiger muskie", "Redfin pickerel"], "Northern pike"],
  ["More freshwater", [
    "Walleye", "Yellow perch", "Common carp", "Grass carp", "Freshwater drum", "Tilapia", "Oscar",
    "Mayan cichlid", "Snakehead", "American shad", "American eel", "Sturgeon", "Sauger", "White perch",
    "Bigmouth buffalo", "White sucker", "Jaguar cichlid", "Clown knifefish", "Burbot", "Paddlefish",
    "Goldfish"], "Freshwater drum"],
];
// The commonest first: the first 8 are the choices offered on a new phone.
const SPECIES_PRESETS = [...new Set(["Redfish", "Speckled trout", "Flounder", "Sheepshead", "Black drum", "Red snapper",
  "Mangrove snapper", "Spanish mackerel", "King mackerel", "Cobia", "Tarpon", "Snook", "Grouper", "Pompano",
  "Triggerfish", "Amberjack", "Jack crevalle", "Whiting", ...SPECIES_GROUPS.flatMap(([, names]) => names)])];
const BAIT_PRESETS = ["Live shrimp", "Pinfish", "Cut bait", "Soft plastic", "Jig", "Spoon", "Topwater", "Fly"];
const MOON_NAMES = ["New moon", "Waxing crescent", "First quarter", "Waxing gibbous", "Full moon",
  "Waning gibbous", "Last quarter", "Waning crescent"];
const TIDE_STATES = ["rising", "falling", "high", "low"];
const TIDE_MAX_KM = 50;
const PHOTOS_MAX = 10;

// ---- internals ----
const _now = () => new Date().toISOString();
const _isIso = (s) => typeof s === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(s) && !isNaN(Date.parse(s));
const _nn = (v) => v === null || v === undefined;
const _norm = (s) => String(s ?? "").trim().replace(/\s+/g, " ");
const _key = (s) => _norm(s).toLowerCase();
const _fin = (v, lo, hi) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const _int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const _dec2 = (v) => Math.round(v * 100) / 100 === v;
const _name = (s, max) => typeof s === "string" && s === _norm(s) && s.length >= 1 && s.length <= max;
const _isId = (v) => typeof v === "string" && ID_RE.test(v);
const _fail = (message, code) => Object.assign(new Error(message), code ? { code } : {});
// Catch order: caughtAt ascending, ties createdAt ascending ("earlier").
const _order = (a, b) => (a.caughtAt < b.caughtAt ? -1 : a.caughtAt > b.caughtAt ? 1 : a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0);
const _newest = (a, b) => _order(b, a);

// Mutations run one at a time in call order, so rapid taps cannot lose an update.
let _queue = Promise.resolve();
function _mutate(fn) {
  const p = _queue.then(fn);
  _queue = p.catch(() => {});
  return p;
}

// One transaction with the save-error banner on failure; fn(t) may set up requests.
async function _write(names, fn) {
  try { await run(names, "readwrite", fn); } catch (e) { reportSaveError(); throw e; }
  lsSet("hasData", "1");
}

// Read every record of a store inside a transaction, then call fn(records).
function _scan(t, store, fn) {
  const r = t.objectStore(store).getAll();
  r.onsuccess = () => fn(r.result);
}

// A known name (preset or used) with the same letters ignoring case keeps its spelling.
function _spell(name, known) {
  const fold = (s) => s.toLowerCase().replaceAll("-", " "), k = fold(name);   // "mahi mahi" is Mahi-mahi
  return known.find((x) => fold(x) === k) ?? name;
}

// ---- import / write validation (config.js validateRecord) ----
function _validFishing(store, r) {
  const ts = _isIso(r.createdAt) && _isIso(r.updatedAt);
  if (store === "catches") {
    const loc = [r.lat, r.lng, r.accuracyM];
    const set = loc.every((v) => !_nn(v)), none = loc.every(_nn);
    const ids = r.photoIds;
    return _name(r.species, 60) && _isIso(r.caughtAt) && ts &&
      ["fix", "none", "unavailable"].includes(r.locationStatus) &&
      (set ? r.locationStatus === "fix" && _fin(r.lat, -90, 90) && _fin(r.lng, -180, 180) && _fin(r.accuracyM, 0, 1e6)
           : none && r.locationStatus !== "fix") &&
      typeof r.note === "string" && r.note.length <= 1000 &&
      (_nn(ids) || (Array.isArray(ids) && ids.length <= PHOTOS_MAX && ids.every(_isId) && new Set(ids).size === ids.length)) &&
      (_nn(r.lengthIn) || (_fin(r.lengthIn, 1, 150) && _dec2(r.lengthIn))) &&
      (_nn(r.weightLb) || (_fin(r.weightLb, 0.01, 1000) && _dec2(r.weightLb))) &&
      (_nn(r.kept) || typeof r.kept === "boolean") &&
      (_nn(r.bait) || _name(r.bait, 60)) &&
      (_nn(r.spotId) || _isId(r.spotId)) && (_nn(r.tripId) || _isId(r.tripId));
  }
  if (store === "photos") {
    return r.thumb instanceof Blob && (_nn(r.blob) || r.blob instanceof Blob) &&
      _int(r.width, 1, 8192) && _int(r.height, 1, 8192) && (_nn(r.savedAt) || _isIso(r.savedAt));
  }
  if (store === "spots") {
    return _name(r.name, 60) && _fin(r.lat, -90, 90) && _fin(r.lng, -180, 180) &&
      typeof r.note === "string" && r.note.length <= 500 && ts;
  }
  if (store === "trips") {
    return _isIso(r.startAt) && (_nn(r.endAt) || (_isIso(r.endAt) && r.endAt >= r.startAt)) &&
      (_nn(r.spotId) || _isId(r.spotId)) && typeof r.note === "string" && r.note.length <= 1000 && ts;
  }
  if (store === "settings") {
    const w = r.welcome;
    return r.id === "settings" && _isIso(r.updatedAt) &&
      (_nn(w) || (typeof w === "string" && w === w.trim() && w.length >= 1 && w.length <= 2000)) &&
      (_nn(r.welcomeShownAt) || _isIso(r.welcomeShownAt));
  }
  return false;
}

// ---- catches ----
async function listCatches() {
  return (await getAll("catches")).sort(_newest);
}
const getCatch = (id) => get("catches", id);
const getPhoto = (id) => get("photos", id);

// Strictly one of: a valid number, or null for "nothing entered".
function _optNum(v, lo, hi, what) {
  if (_nn(v) || v === "") return null;
  if (!_fin(v, lo, hi) || !_dec2(v)) throw _fail(`${what} isn't valid.`);
  return v;
}

function saveCatch(input) {
  return _mutate(async () => {
    const all = await getAll("catches");
    const old = input.id ? all.find((c) => c.id === input.id) : null;
    if (input.id && !old) throw _fail("Catch not found");
    const others = all.filter((c) => c.id !== input.id);
    const species = _norm(input.species);
    if (!species || species.length > 60) throw _fail("Choose a species (up to 60 letters).");
    const baitIn = _norm(input.bait);
    if (baitIn.length > 60) throw _fail("Bait is too long (60 letters max).");
    const photosIn = input.photos ?? [];
    if (!Array.isArray(photosIn) || photosIn.length > PHOTOS_MAX) throw _fail("10 photos max.");
    const now = _now();
    const fix = input.locationStatus === "fix";
    const rec = {
      id: old?.id ?? crypto.randomUUID(),
      species: _spell(species, [...SPECIES_PRESETS, ...others.map((c) => c.species)]),
      caughtAt: input.caughtAt,
      lat: fix ? input.lat : null, lng: fix ? input.lng : null,
      accuracyM: fix ? Math.round(input.accuracyM) : null,
      locationStatus: input.locationStatus,
      photoIds: [],
      note: String(input.note ?? "").trim(),
      createdAt: old?.createdAt ?? now, updatedAt: now
    };
    const opt = {
      lengthIn: _optNum(input.lengthIn, 1, 150, "Length"),
      weightLb: _optNum(input.weightLb, 0.01, 1000, "Weight"),
      kept: typeof input.kept === "boolean" ? input.kept : null,
      bait: baitIn ? _spell(baitIn, [...BAIT_PRESETS, ...others.map((c) => c.bait).filter(Boolean)]) : null,
      tripId: input.tripId || null
    };
    for (const [k, v] of Object.entries(opt)) if (v !== null) rec[k] = v;   // optional fields only when set
    const newPhotos = [];
    for (const ph of photosIn) {
      if (typeof ph === "string") {
        if (!old?.photoIds?.includes(ph)) throw _fail("That photo belongs to another catch.");
        rec.photoIds.push(ph);
      } else {
        if (!(ph?.blob instanceof Blob) || !(ph.thumb instanceof Blob)) throw _fail("Photo isn't valid.");
        const p = { id: crypto.randomUUID(), blob: ph.blob, thumb: ph.thumb, width: ph.width, height: ph.height };
        if (ph.fromLibrary) p.savedAt = now;
        newPhotos.push(p);
        rec.photoIds.push(p.id);
      }
    }
    if (!_validFishing("catches", rec)) throw _fail("Check the catch details.");
    const removed = (old?.photoIds ?? []).filter((id) => !rec.photoIds.includes(id));
    const before = personalBests(all);
    await _write(["catches", "photos"], (t) => {
      const ps = t.objectStore("photos");
      for (const p of newPhotos) ps.put(p);
      for (const id of removed) ps.delete(id);
      t.objectStore("catches").put(rec);
    });
    markChanged();
    const afterAll = [...others, rec];
    const after = personalBests(afterAll);
    const had = new Set(bestsHeld(before, rec.id).map((b) => b.kind + "|" + _key(b.species)));
    const gained = bestsHeld(after, rec.id).filter((b) => {
      if (had.has(b.kind + "|" + _key(b.species))) return false;
      if (b.kind === "first") return true;
      const f = b.kind === "longest" ? "lengthIn" : "weightLb";   // announced only when it beat an earlier holder
      return others.some((c) => _key(c.species) === _key(rec.species) && !_nn(c[f]));
    });
    return { catch: rec, gained };
  });
}

function deleteCatch(id) {
  return _mutate(async () => {
    const c = await get("catches", id);
    if (!c) return;
    await _write(["catches", "photos"], (t) => {
      for (const p of c.photoIds ?? []) t.objectStore("photos").delete(p);
      t.objectStore("catches").delete(id);
    });
    markChanged();
  });
}

// Up to 8: most recently used first (newest catch with that value), then presets.
function _chips(catches, field, presets) {
  const out = [];
  const seen = new Set();
  for (const c of [...catches].sort(_newest)) {
    const v = c[field];
    if (!v || seen.has(v.toLowerCase())) continue;
    seen.add(v.toLowerCase());
    out.push(v);
    if (out.length === 8) return out;
  }
  for (const v of presets) {
    if (out.length === 8) break;
    if (!seen.has(v.toLowerCase())) { seen.add(v.toLowerCase()); out.push(v); }
  }
  return out;
}
const speciesChips = (catches, presets) => _chips(catches, "species", presets);
const baitChips = (catches, presets) => _chips(catches, "bait", presets);

function knownNames(catches, field, presets) {
  const out = [...presets];
  const seen = new Set(presets.map((p) => p.toLowerCase()));
  for (const c of catches) {
    const v = c[field];
    if (v && !seen.has(v.toLowerCase())) { seen.add(v.toLowerCase()); out.push(v); }
  }
  return out;
}

function galleryItems(catches) {
  return [...catches].sort(_newest).flatMap((c) => (c.photoIds ?? []).map((photoId, i) => ({ photoId, catchId: c.id, isCover: i === 0 })));
}

// The Log form's draft. After 15 minutes its place and time are the past's: it takes no new position, and a blank one is dropped.
const draftOld = (d, now = Date.now()) => !(now - d.locAt < 15 * 60000);   // a draft from before locAt counts as old
const draftEntered = (d) => !!(d.species.trim() || d.photos.length || d.note.trim() || d.lengthText.trim() || d.lbText.trim() || d.ozText.trim() || d.kept !== null || d.bait);

function sameAgainDraft(c, trips, now) {
  const running = runningTrip(trips);
  return {
    species: c.species, bait: c.bait ?? null,
    tripId: running ? running.id : null,   // the source's trip only if it is the running one; else the F8 rule (running trip)
    caughtAt: new Date(now).toISOString(),
    photos: [], lengthIn: null, weightLb: null, kept: null, note: "", editingId: null
  };
}

// ---- photos: backup and Save to Photos (F11, F12) ----
function replacePhoto(catchId, oldPhotoId, processed) {
  return _mutate(async () => {
    const c = await get("catches", catchId);
    const i = c?.photoIds?.indexOf(oldPhotoId) ?? -1;
    if (i < 0) throw _fail("That photo isn't on this catch.");
    const now = _now();
    const p = { id: crypto.randomUUID(), blob: processed.blob, thumb: processed.thumb, width: processed.width, height: processed.height };
    if (processed.fromLibrary) p.savedAt = now;
    const rec = { ...c, photoIds: c.photoIds.map((x, k) => (k === i ? p.id : x)), updatedAt: now };
    await _write(["catches", "photos"], (t) => {
      t.objectStore("photos").put(p);
      t.objectStore("photos").delete(oldPhotoId);
      t.objectStore("catches").put(rec);
    });
    markChanged();
    return rec;
  });
}

function markPhotosSaved(photoIds) {
  return _mutate(async () => {
    let n = 0;
    const now = _now();
    await _write("photos", (t) => {
      const os = t.objectStore("photos");
      for (const id of new Set(photoIds)) {
        const g = os.get(id);
        g.onsuccess = () => { if (g.result && !g.result.savedAt) { n++; os.put({ ...g.result, savedAt: now }); } };
      }
    });
    return n;   // bookkeeping, not catch data: no markChanged()
  });
}

async function unsavedPhotos(catches) {
  const photos = new Map((await getAll("photos")).map((p) => [p.id, p]));
  return [...catches].sort(_order).flatMap((c) => (c.photoIds ?? [])
    .filter((id) => { const p = photos.get(id); return p && p.blob instanceof Blob && !p.savedAt; })
    .map((photoId) => ({ photoId, catchId: c.id })));
}

// ---- bests, stats, history (pure) ----
function _bySpecies(catches) {
  const m = new Map();
  for (const c of [...catches].sort(_order)) {
    const k = _key(c.species);
    if (!k) continue;
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(c);
  }
  return m;
}

function personalBests(catches) {
  const out = [];
  for (const list of _bySpecies(catches).values()) {
    const top = (f) => list.reduce((best, c) => (!_nn(c[f]) && (!best || c[f] > best[f]) ? c : best), null);   // ties: earlier keeps it
    out.push({ species: list[0].species, first: list[0], longest: top("lengthIn"), heaviest: top("weightLb") });
  }
  return out.sort((a, b) => a.species.localeCompare(b.species));
}

function bestsHeld(bests, catchId) {
  const out = [];
  for (const b of bests) {
    if (b.first?.id === catchId) out.push({ kind: "first", species: b.species, value: null });
    if (b.longest?.id === catchId) out.push({ kind: "longest", species: b.species, value: b.longest.lengthIn });
    if (b.heaviest?.id === catchId) out.push({ kind: "heaviest", species: b.species, value: b.heaviest.weightLb });
  }
  return out;
}

const _moonIndex = (iso) => MOON_NAMES.indexOf(moonAt(iso).name);

function _countList(items, keyOf, labelOf) {
  const m = new Map();
  for (const it of items) {
    const k = keyOf(it);
    if (!m.has(k)) m.set(k, { key: k, label: labelOf(it), count: 0 });
    m.get(k).count++;
  }
  return [...m.values()];
}

function catchStats(catches, { tides = null, species = null } = {}) {
  const list = species ? catches.filter((c) => _key(c.species) === _key(species)) : catches;
  const bySpecies = species ? [] : _countList(list, (c) => _key(c.species), (c) => c.species)
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).map((x) => ({ species: x.label, count: x.count }));
  const byMonth = Array(12).fill(0);
  for (const c of list) byMonth[new Date(c.caughtAt).getMonth()]++;
  let byTide = null;
  if (tides) {
    byTide = { rising: 0, falling: 0, high: 0, low: 0, none: 0 };
    for (const c of list) byTide[tideAt(tides, c.caughtAt, catchPosition(c)).state ?? "none"]++;
  }
  const byMoon = Array(8).fill(0);
  for (const c of list) byMoon[_moonIndex(c.caughtAt)]++;
  const byBait = _countList(list, (c) => (c.bait ? c.bait.toLowerCase() : null), (c) => c.bait ?? null)
    .sort((a, b) => (a.key === null) - (b.key === null) || b.count - a.count || String(a.label).localeCompare(String(b.label)))
    .map((x) => ({ bait: x.label, count: x.count }));
  const kept = { kept: 0, released: 0, unknown: 0 };
  for (const c of list) kept[c.kept === true ? "kept" : c.kept === false ? "released" : "unknown"]++;
  return { total: list.length, bySpecies, byMonth, byTide, byMoon, byBait, kept };
}

// Most items; tie → the value whose newest item is newest.
function _topRecent(pairs) {
  const m = new Map();
  for (const [v, c] of pairs) {
    const e = m.get(v) ?? { v, count: 0, newest: null };
    e.count++;
    if (!e.newest || _order(c, e.newest) > 0) e.newest = c;
    m.set(v, e);
  }
  return [...m.values()].sort((a, b) => b.count - a.count || _order(b.newest, a.newest))[0] ?? null;
}

function bestConditions(catches, { tides = null } = {}) {
  const withState = tides ? catches.map((c) => [tideAt(tides, c.caughtAt, catchPosition(c)).state, c]).filter(([s]) => s) : [];
  const out = { withTide: withState.length, total: catches.length, tide: null, moon: null };
  if (withState.length < 10) return out;
  const t = _topRecent(withState);
  const m = _topRecent(catches.map((c) => [moonAt(c.caughtAt).name, c]));
  out.tide = { state: t.v, count: t.count };
  out.moon = m && { name: m.v, count: m.count };
  return out;
}

// F16 wording, the only patterns the hint may use. w = nextStateWindow result for the top state (null: no tide here).
const _tideWord = { rising: "Rising", falling: "Falling", high: "High", low: "Low" };
const _clock = (iso) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).toLowerCase();
function hintText(bc, w, todayMoon, now) {
  if (!bc.tide) return [`After 10 catches with tide data, this shows the tide and moon you've caught the most on (${bc.withTide} so far).`];
  const word = _tideWord[bc.tide.state], of = `(${bc.tide.count} of ${bc.withTide} catches)`;
  const n = new Date(now), midnight = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1).getTime();
  const start = w && Date.parse(w.start);
  const tide = !w ? `Your best tide: ${word} ${of}`
    : w.isNow ? `${word} tide now until ${_clock(w.end)} — your best tide ${of}`
    : start < midnight ? `${word} tide from ${_clock(w.start)} — your best tide ${of}`
    : `Next ${word.toLowerCase()} tide: ${start < new Date(n.getFullYear(), n.getMonth(), n.getDate() + 2).getTime() ? "tomorrow" : new Date(start).toLocaleDateString("en-US", { month: "short", day: "numeric" })} ${_clock(w.start)} — your best tide ${of}`;
  const m = bc.moon, mof = `(${m.count} of ${bc.total} catches)`;
  const moon = todayMoon === m.name ? `${m.name} today — your best moon ${mof}` : `Moon today: ${todayMoon}. Your best moon: ${m.name} ${mof}`;
  return [tide, moon, "Counts from your own catches, not a forecast."];
}

// Clear a reference field on every record of store that points at id, inside transaction t.
function _clearRef(t, store, field, id, now, keepNull) {
  _scan(t, store, (recs) => {
    for (const r of recs) {
      if (r[field] !== id) continue;
      const next = { ...r, updatedAt: now };
      if (keepNull) next[field] = null; else delete next[field];
      t.objectStore(store).put(next);
    }
  });
}

// Set field to value on the given catches; returns how many changed.
function _setCatches(ids, field, value) {
  return _mutate(async () => {
    let n = 0;
    const now = _now();
    const want = new Set(ids);
    await _write("catches", (t) => {
      _scan(t, "catches", (recs) => {
        for (const r of recs) {
          if (!want.has(r.id) || (r[field] ?? null) === (value ?? null)) continue;
          const next = { ...r, updatedAt: now };
          if (value) next[field] = value; else delete next[field];
          t.objectStore("catches").put(next);
          n++;
        }
      });
    });
    if (n) markChanged();
    return n;
  });
}

// ---- trips ----
async function listTrips() {
  return (await getAll("trips")).sort((a, b) => (a.startAt < b.startAt ? 1 : a.startAt > b.startAt ? -1 : 0));
}

function runningTrip(trips) {
  return trips.filter((t) => _nn(t.endAt)).sort((a, b) => (a.startAt < b.startAt ? 1 : -1))[0] ?? null;
}

function _checkTrip(rec) {
  if (rec.note.length > 1000) throw _fail("The note is too long (1000 letters max).");
  if (!_isIso(rec.startAt)) throw _fail("Choose a start time.");
  if (!_nn(rec.endAt) && (!_isIso(rec.endAt) || rec.endAt < rec.startAt)) throw _fail("The end can't be before the start.");
  if (!_validFishing("trips", rec)) throw _fail("Check the trip details.");
}

function startTrip() {
  return _mutate(async () => {
    if (runningTrip(await getAll("trips"))) throw _fail("A trip is already running.", "in_progress");
    const now = _now();
    const rec = { id: crypto.randomUUID(), startAt: now, endAt: null, note: "", createdAt: now, updatedAt: now };
    _checkTrip(rec);
    await _write("trips", (t) => { t.objectStore("trips").put(rec); });
    markChanged();
    return rec;
  });
}

function endTrip(id, endAt) {
  return _mutate(async () => {
    const trip = await get("trips", id);
    if (!trip) throw _fail("Trip not found");
    if (!_nn(trip.endAt)) throw _fail("This trip has already ended.");
    const rec = { ...trip, endAt, updatedAt: _now() };
    _checkTrip(rec);
    await _write("trips", (t) => { t.objectStore("trips").put(rec); });
    markChanged();
    return rec;
  });
}

function saveTrip({ id, startAt, endAt, note }) {
  return _mutate(async () => {
    const old = id ? await get("trips", id) : null;
    if (id && !old) throw _fail("Trip not found");
    if (!old && _nn(endAt)) throw _fail("Choose an end time.");
    const now = _now();
    const rec = { id: old?.id ?? crypto.randomUUID(), startAt, endAt: endAt ?? null,
      note: String(note ?? "").trim(), createdAt: old?.createdAt ?? now, updatedAt: now };
    _checkTrip(rec);
    await _write("trips", (t) => { t.objectStore("trips").put(rec); });
    markChanged();
    return rec;
  });
}

function deleteTrip(id) {
  return _mutate(async () => {
    const now = _now();
    await _write(["trips", "catches"], (t) => {
      _clearRef(t, "catches", "tripId", id, now, false);
      t.objectStore("trips").delete(id);
    });
    markChanged();
  });
}

const setCatchesTrip = (catchIds, tripId) => _setCatches(catchIds, "tripId", tripId);

function unassignedInRange(catches, startAt, endAt) {
  return catches.filter((c) => !c.tripId && c.caughtAt >= startAt && c.caughtAt <= endAt);
}

function tripSummary(trip, catches) {
  const mine = catches.filter((c) => c.tripId === trip.id).sort(_order);
  const species = _countList(mine, (c) => _key(c.species), (c) => c.species)
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).map((x) => ({ species: x.label, count: x.count }));
  const top = (f) => mine.reduce((best, c) => (!_nn(c[f]) && (!best || c[f] > best[f]) ? c : best), null);
  return {
    count: mine.length, species, biggest: top("lengthIn") ?? top("weightLb"),
    durationMin: _nn(trip.endAt) ? null : Math.round((Date.parse(trip.endAt) - Date.parse(trip.startAt)) / 60000)
  };
}

// ---- bundled data: tides, moon, sun, limits ----
function haversineM(a, b) {
  const R = 6371008.8, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

const catchPosition = (c) => (_nn(c.lat) || _nn(c.lng) ? null : { lat: c.lat, lng: c.lng });

// The file (docs/data-shapes.md) → stations with absolute extreme times; null if it isn't that shape.
function decodeTides(doc) {
  try {
    if (!doc || doc.version !== 1 || !Number.isFinite(doc.from) || !Number.isFinite(doc.to) || !Array.isArray(doc.stations)) return null;
    const stations = doc.stations.map((s) => {
      const n = s.h.length;
      if (typeof s.id !== "string" || typeof s.name !== "string" || !_fin(s.lat, -90, 90) || !_fin(s.lng, -180, 180) ||
          !Number.isFinite(s.t0) || s.dt.length !== n - 1 || s.ty.length !== n || n < 2 ||
          !s.h.every(Number.isFinite) || !s.dt.every((d) => Number.isFinite(d) && d > 0) || !/^[HL]+$/.test(s.ty)) throw 0;
      const t = new Float64Array(n);
      t[0] = s.t0;
      for (let i = 1; i < n; i++) t[i] = t[i - 1] + s.dt[i - 1];
      return { id: s.id, name: s.name, lat: s.lat, lng: s.lng, t, h: s.h, ty: s.ty };
    });
    if (!stations.some((s) => s.id === doc.defaultStation)) return null;
    return { from: doc.from, to: doc.to, defaultStation: doc.defaultStation, stations };
  } catch { return null; }
}

async function _loadJson(file, decode) {
  try {
    const r = await fetch(file);
    return r.ok ? decode(await r.json()) : null;
  } catch { return null; }
}
let _tidesP = null, _limitsP = null;
function loadTides() { return (_tidesP ??= _loadJson("tides-tampa-bay.json", decodeTides)); }

// Station for a position: nearest (with km), the default for null, or null when over 50 km away.
function _station(tides, pos) {
  if (!pos) return { st: tides.stations.find((s) => s.id === tides.defaultStation), isDefault: true, km: null };
  let st = null, d = Infinity;
  for (const s of tides.stations) { const m = haversineM(pos, s); if (m < d) { d = m; st = s; } }
  return d / 1000 > TIDE_MAX_KM ? null : { st, isDefault: false, km: d / 1000 };
}

// Index i with t[i] <= m < t[i+1], or -1.
function _bracket(st, m) {
  const t = st.t;
  if (m < t[0] || m >= t[t.length - 1]) return -1;
  let lo = 0, hi = t.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (t[mid] <= m) lo = mid; else hi = mid; }
  return lo;
}

const _typeName = (c) => (c === "H" ? "high" : "low");

function _tideIn(st, ms) {
  const m = ms / 60000;
  const i = _bracket(st, m);
  if (i < 0) return null;
  const t1 = st.t[i], t2 = st.t[i + 1], h1 = st.h[i], h2 = st.h[i + 1];
  const f = (m - t1) / (t2 - t1);
  const h = h1 + (h2 - h1) * (1 - Math.cos(Math.PI * f)) / 2;
  const state = m - t1 <= 30 ? _typeName(st.ty[i]) : t2 - m <= 30 ? _typeName(st.ty[i + 1]) : h2 > h1 ? "rising" : "falling";
  return { state, heightFt: Math.round(h) / 10, nextIndex: i + 1 };
}

function tideAt(tides, caughtAt, pos) {
  const pick = _station(tides, pos);
  if (!pick) return { state: null, reason: "too_far" };
  const r = _tideIn(pick.st, Date.parse(caughtAt));
  if (!r) return { state: null, reason: "out_of_range" };
  return { state: r.state, heightFt: r.heightFt, stationName: pick.st.name, stationId: pick.st.id, isDefault: pick.isDefault,
    next: { type: _typeName(pick.st.ty[r.nextIndex]), at: new Date(pick.st.t[r.nextIndex] * 60000).toISOString() } };
}

const _localDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function tideDay(tides, pos, now) {
  const pick = _station(tides, pos);
  if (!pick) return { reason: "too_far" };
  const st = pick.st;
  const n = new Date(now);
  const days = [0, 1].map((k) => {
    const start = new Date(n.getFullYear(), n.getMonth(), n.getDate() + k);   // local midnight (DST-safe)
    const end = new Date(n.getFullYear(), n.getMonth(), n.getDate() + k + 1);
    const a = start.getTime() / 60000, b = end.getTime() / 60000;
    if (a < tides.from || b > tides.to) return { date: _localDate(start), extremes: null, reason: "out_of_range", late: b > tides.to };
    const extremes = [];
    for (let i = 0; i < st.t.length; i++) {
      if (st.t[i] >= b) break;
      if (st.t[i] >= a) extremes.push({ type: _typeName(st.ty[i]), at: new Date(st.t[i] * 60000).toISOString(), heightFt: st.h[i] / 10 });
    }
    return { date: _localDate(start), extremes };
  });
  return { stationId: st.id, stationName: st.name, isDefault: pick.isDefault, distanceKm: pick.km, days,
    now: tideAt(tides, n.toISOString(), pos) };
}

// F16 windows by heights: high/low = extreme ±30 min; rising/falling = between extremes, 30 min in from each.
function nextStateWindow(tides, stationId, state, now) {
  const st = tides.stations.find((s) => s.id === stationId);
  if (!st) return null;
  const m = new Date(now).getTime() / 60000;
  let i = Math.max(0, _bracket(st, m) - 1);
  if (m < st.t[0]) i = 0; else if (m >= st.t[st.t.length - 1]) return null;
  for (; i < st.t.length; i++) {
    let s, e;
    if (state === "high" || state === "low") {
      if (_typeName(st.ty[i]) !== state) continue;
      s = st.t[i] - 30; e = st.t[i] + 30;
    } else {
      if (i + 1 >= st.t.length) break;
      if ((st.h[i + 1] > st.h[i]) !== (state === "rising")) continue;
      s = st.t[i] + 30; e = st.t[i + 1] - 30;
      if (e <= s) continue;   // extremes under 60 min apart
    }
    if (e <= m) continue;
    return { start: new Date(s * 60000).toISOString(), end: new Date(e * 60000).toISOString(), isNow: s <= m };
  }
  return null;
}

// NOAA GML "General Solar Position Calculations"; date = phone-local YYYY-MM-DD; lng east-positive.
function sunTimes(date, lat, lng) {
  const [y, mo, d] = date.split("-").map(Number);
  const day0 = Date.UTC(y, mo - 1, d);
  const doy = Math.round((day0 - Date.UTC(y, 0, 1)) / 864e5) + 1;
  const daysInYear = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 366 : 365;
  const rad = Math.PI / 180;
  const event = (sign) => {
    let minutes = 720 - 4 * lng;   // first guess: solar noon (UTC minutes of the day)
    for (let k = 0; k < 2; k++) {
      const g = (2 * Math.PI / daysInYear) * (doy - 1 + (minutes / 60 - 12) / 24);
      const eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
      const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) +
        0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
      const x = Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(decl)) - Math.tan(lat * rad) * Math.tan(decl);
      if (x < -1 || x > 1) return null;
      const ha = Math.acos(x) / rad;
      minutes = 720 - 4 * (lng + sign * ha) - eqt;
    }
    return new Date(day0 + Math.round(minutes) * 60000).toISOString();
  };
  return { sunrise: event(1), sunset: event(-1) };
}

// Truncated Meeus elongation (docs/data-shapes.md "Moon: computed on the phone").
function moonAt(iso) {
  const T = (Date.parse(iso) / 864e5 + 2440587.5 - 2451545) / 36525;
  const r = Math.PI / 180, md = (x) => ((x % 360) + 360) % 360;
  const D = md(297.8501921 + 445267.1114034 * T), M = md(357.5291092 + 35999.0502909 * T), Mp = md(134.9633964 + 477198.8675055 * T);
  const e = md(D + 6.289 * Math.sin(Mp * r) - 2.1 * Math.sin(M * r) + 1.274 * Math.sin((2 * D - Mp) * r) +
    0.658 * Math.sin(2 * D * r) + 0.214 * Math.sin(2 * Mp * r) + 0.11 * Math.sin(D * r));
  return { name: MOON_NAMES[Math.floor(md(e + 22.5) / 45)], illumination: Math.round((1 - Math.cos(e * r)) / 2 * 100),
    age: Math.round(e / 360 * 29.530588853 * 10) / 10 };
}

function decodeLimits(doc) {
  const str = (s) => typeof s === "string" && s.length > 0;
  if (!doc || doc.version !== 1 || !/^\d{4}-\d\d-\d\d$/.test(doc.asOf) || !/^https:\/\/myfwc\.com\//.test(doc.fwcUrl) || !Array.isArray(doc.entries)) return null;
  const ok = doc.entries.every((e) => str(e.species) && Array.isArray(e.aliases) && e.aliases.every(str) &&
    Array.isArray(e.lines) && e.lines.every(str) && (e.seasonYear === null || Number.isInteger(e.seasonYear)) &&
    typeof e.url === "string" && /^https:\/\/myfwc\.com\//.test(e.url));
  return ok ? doc : null;
}
function loadLimits() { return (_limitsP ??= _loadJson("regulations-fl.json", decodeLimits)); }

function limitFor(limits, species) {
  if (!limits || !species) return null;
  const k = _key(species);
  return limits.entries.find((e) => _key(e.species) === k || e.aliases.some((a) => _key(a) === k)) ?? null;
}

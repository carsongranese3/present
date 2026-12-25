// Cards data layer: cards, photos, wishes, sets, settings, derived views, badges, backup estimate.
// Contract: "Data layer API" in specs/christmas-2026-cards.md. Classic script, loaded after config.js and shell.js,
// before app.js; uses their globals (get, getAll, put, del, run, markChanged, writeSettings, reportSaveError, lsSet).

// ---- internals ----
const _now = () => new Date().toISOString();
const _nn = (v) => v === null || v === undefined;
const _clean = (s) => String(s ?? "").trim().replace(/\s+/g, " ");
// For comparing typed text: case, spaces and the keyboard's curly apostrophes don't matter.
const foldText = (s) => _clean(s).toLowerCase().replace(/[‘’ʼ]/g, "'");
const _SECTIONS = ["pokemon", "sports"];
const _VARIANT = ["pokemonType", "rarity", "sport", "team", "year", "rookie"];
const _byNewest = (a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : a.id < b.id ? 1 : -1);
const _byOldest = (a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : 1);
const _cmpText = (a, b) => String(a).localeCompare(String(b), undefined, { sensitivity: "base", numeric: true });

// Mutations run one at a time in call order, so rapid taps cannot lose an update.
let _queue = Promise.resolve();
function _mutate(fn) {
  const p = _queue.then(fn);
  _queue = p.catch(() => {});
  return p;
}

// Writes and deletes in one transaction, so records can't disagree after a failure.
async function _commit({ puts = [], dels = [] }) {
  const names = [...new Set([...puts, ...dels].map(([s]) => s))];
  if (!names.length) return;
  try {
    await run(names, "readwrite", (t) => {
      for (const [s, rec] of puts) t.objectStore(s).put(rec);
      for (const [s, id] of dels) t.objectStore(s).delete(id);
    });
  } catch (e) { reportSaveError(); throw e; }
  lsSet("hasData", "1");
}

const _load = () => Promise.all([getAll("cards"), getAll("wants"), getAll("sets")]);
const _apply = (list, puts, store) => {
  const m = new Map(list.map((r) => [r.id, r]));
  for (const [s, rec] of puts) if (s === store) m.set(rec.id, rec);
  return [...m.values()];
};
// Badges the section gained from a change: after minus before.
function _gainedBy(section, before, after, sets) {
  return gainedBadges(badges(before.cards, before.wants, sets, section), badges(after.cards, after.wants, sets, section));
}
// A photo record can be deleted once no card or want points at it.
const _photoUsed = (photoId, cards, wants, skipCard, skipWant) =>
  cards.some((c) => c.photoId === photoId && c.id !== skipCard) || wants.some((w) => w.photoId === photoId && w.id !== skipWant);

function _photoRecord(processed) {
  return { id: crypto.randomUUID(), blob: processed.blob, thumb: processed.thumb, width: processed.width, height: processed.height, createdAt: _now() };
}

// Saving a card or a wish drops the draft in the same step, so a saved one is never offered again.
const _DRAFT = [["draft", "form"], ["draft", "photo"]];

// Builds the card record for saveCard/grantWish without writing: { duplicate } or { card, puts, dels }.
function _planCard(input, cards, wants) {
  const name = _clean(input.name);
  if (!name) throw new Error("Type the card's name first.");
  if (name.length > 80) throw new Error("That name is too long. Use 80 letters or fewer.");
  if (!_SECTIONS.includes(input.section)) throw new Error("Pick Pokémon or Sports.");
  const existing = input.id ? cards.find((c) => c.id === input.id) : null;
  if (input.id && !existing) throw new Error("Card not found.");
  const quantity = input.quantity ?? existing?.quantity ?? 1;
  if (!Number.isInteger(quantity) || quantity < (existing?.goneReason ? 0 : 1) || quantity > 999) throw new Error("Use a number of cards from 1 to 999.");
  const rec = { ...(existing ?? {}) };
  for (const k of _VARIANT) delete rec[k];
  const now = _now();
  Object.assign(rec, {
    id: existing?.id ?? crypto.randomUUID(), section: input.section, name,
    photoId: existing?.photoId ?? null, set: _clean(input.set), number: _clean(input.number),
    quantity, favorite: !!input.favorite, note: _clean(input.note),
    createdAt: existing?.createdAt ?? now, updatedAt: now
  });
  if (input.section === "pokemon") {
    if (!_nn(input.pokemonType)) rec.pokemonType = input.pokemonType;
    if (!_nn(input.rarity)) rec.rarity = input.rarity;
  } else {
    if (!_nn(input.sport)) rec.sport = input.sport;
    const team = _clean(input.team);
    if (team) rec.team = team;
    if (!_nn(input.year) && input.year !== "") rec.year = input.year;
    if (typeof input.rookie === "boolean") rec.rookie = input.rookie;
  }
  const puts = [], dels = [..._DRAFT];
  const oldPhoto = rec.photoId;
  if (input.photo === null) rec.photoId = null;
  else if (typeof input.photo === "string") rec.photoId = input.photo;
  else if (input.photo) {
    const ph = _photoRecord(input.photo);
    puts.push(["photos", ph]);
    rec.photoId = ph.id;
  }
  if (oldPhoto && oldPhoto !== rec.photoId && !_photoUsed(oldPhoto, cards, wants, rec.id, null)) dels.push(["photos", oldPhoto]);
  if (!validateRecord("cards", rec)) throw new Error("That card can't be saved. Check the year and the other boxes.");
  if (!existing && !input.force) {
    const dup = findDuplicate(cards, rec);
    if (dup) return { duplicate: dup };
  }
  puts.push(["cards", rec]);
  if (rec.favorite) puts.push(..._unstarOthers(cards, rec, now));
  return { card: rec, puts, dels };
}

// ---- cards ----
const listCards = () => getAll("cards");
const getCard = (id) => get("cards", id);
const getPhoto = (id) => get("photos", id);

function saveCard(input) {
  return _mutate(async () => {
    const [cards, wants, sets] = await _load();
    const plan = _planCard(input, cards, wants);
    if (plan.duplicate) return { duplicate: plan.duplicate };
    await _commit(plan);
    markChanged();
    const after = { cards: _apply(cards, plan.puts, "cards"), wants };
    return { card: plan.card, gained: _gainedBy(plan.card.section, { cards, wants }, after, sets) };
  });
}

// Replaces one card with fn(card) and writes it; no write when fn returns null.
async function _change(id, fn, needHeld, dels = []) {
  const [cards, wants, sets] = await _load();
  const card = cards.find((c) => c.id === id);
  if (!card) throw new Error("Card not found.");
  if (needHeld === true && card.quantity < 1) throw new Error("That card is gone.");
  const next = fn(card);
  if (!next) return { card, gained: [] };
  next.updatedAt = _now();
  if (!validateRecord("cards", next)) throw new Error("That change can't be saved.");
  await _commit({ puts: [["cards", next]], dels });
  markChanged();
  return { card: next, previous: card, gained: _gainedBy(card.section, { cards, wants }, { cards: _apply(cards, [["cards", next]], "cards"), wants }, sets) };
}

function addCopies(id, n) {
  return _mutate(async () => {
    const { card, gained } = await _change(id, (c) => (Math.min(999, c.quantity + n) === c.quantity ? null : { ...c, quantity: Math.min(999, c.quantity + n) }), true, _DRAFT);
    return { card, gained };
  });
}

function stepQuantity(id, delta) {
  return _mutate(async () => (await _change(id, (c) => {
    const q = c.quantity + delta;
    return q < 1 || q > 999 ? null : { ...c, quantity: q };
  }, true)).card);
}

function toggleFavorite(id) {
  return _mutate(async () => (await _change(id, (c) => ({ ...c, favorite: !c.favorite }))).card);
}

// The star is a pocket's cover: starring a card unstars the other cards of the same player / Pokémon
// (one commit); tapping the star of the cover clears it (the pocket then falls back, see binderSlots).
function setCover(id) {
  return _mutate(async () => {
    const cards = await getAll("cards");
    const card = cards.find((c) => c.id === id);
    if (!card) throw new Error("Card not found.");
    const now = _now();
    // A pocket can hold two stars (names once kept apart by a curly apostrophe): only the cover's star turns off.
    const cover = binderSlots(cards, binderOf(card)).find((s) => s.key === slotKey(card))?.cover ?? card;
    const next = { ...card, favorite: !(card.favorite && cover.id === id), updatedAt: now };
    const puts = [["cards", next], ..._unstarOthers(cards, next, now)];
    if (puts.some(([, r]) => !validateRecord("cards", r))) throw new Error("That change can't be saved.");
    await _commit({ puts });
    markChanged();
    return next;
  });
}

function markGone(id, reason) {
  return _mutate(async () => {
    if (reason !== "traded" && reason !== "lost") throw new Error("Traded or lost?");
    const r = await _change(id, (c) => ({ ...c, quantity: 0, goneReason: reason, goneAt: _now() }), true);
    return { card: r.card, previous: r.previous, gained: r.gained };
  });
}

function editTrade(id, { tradedWith, gotCardId }) {
  return _mutate(async () => (await _change(id, (c) => {
    if (c.goneReason !== "traded") throw new Error("Only traded cards have a trade.");
    const who = _clean(tradedWith), got = gotCardId || null;
    if (who.length > 60) throw new Error("That name is too long. Use 60 letters or fewer.");
    if (got === id) throw new Error("A card can't be traded for itself.");
    const next = { ...c };
    if (who) next.tradedWith = who; else delete next.tradedWith;
    if (got) next.gotCardId = got; else delete next.gotCardId;
    return next;
  })).card);
}

function bringBack(id) {
  return _mutate(async () => (await _change(id, (c) => {
    if (!c.goneReason) throw new Error("That card isn't gone.");
    const next = { ...c, quantity: 1 };
    for (const k of ["goneReason", "goneAt", "tradedWith", "gotCardId"]) delete next[k];
    return next;
  })).card);
}

function deleteCard(id) {
  return _mutate(async () => {
    const [cards, wants] = await _load();
    const card = cards.find((c) => c.id === id);
    if (!card) throw new Error("Card not found.");
    let photo = null;
    const dels = [["cards", id]];
    if (card.photoId && !_photoUsed(card.photoId, cards, wants, id, null)) {
      photo = (await get("photos", card.photoId)) ?? null;
      if (photo) dels.push(["photos", card.photoId]);
    }
    await _commit({ dels });
    markChanged();
    return { card, photo };
  });
}

// Undo: writes the records exactly as they were (no updatedAt change).
function restoreRecords({ card, photo, want }) {
  return _mutate(async () => {
    const puts = [];
    if (photo) puts.push(["photos", photo]);
    if (card) puts.push(["cards", card]);
    if (want) puts.push(["wants", want]);
    await _commit({ puts });
    markChanged();
  });
}

// ---- wishes ----
const listWants = () => getAll("wants");

function saveWant({ id, section, name, set, number, photo }) {
  return _mutate(async () => {
    const [cards, wants] = await _load();
    const nm = _clean(name);
    if (!nm) throw new Error("Type the card's name first.");
    if (nm.length > 80) throw new Error("That name is too long. Use 80 letters or fewer.");
    if (!_SECTIONS.includes(section)) throw new Error("Pick Pokémon or Sports.");
    const existing = id ? wants.find((w) => w.id === id) : null;
    if (id && !existing) throw new Error("Wish not found.");
    const now = _now();
    const rec = { ...(existing ?? {}), id: existing?.id ?? crypto.randomUUID(), section, name: nm,
      photoId: existing?.photoId ?? null, set: _clean(set), number: _clean(number),
      createdAt: existing?.createdAt ?? now, updatedAt: now };
    const puts = [], dels = [..._DRAFT];
    const old = rec.photoId;
    if (photo === null) rec.photoId = null;
    else if (photo) { const ph = _photoRecord(photo); puts.push(["photos", ph]); rec.photoId = ph.id; }
    if (old && old !== rec.photoId && !_photoUsed(old, cards, wants, null, rec.id)) dels.push(["photos", old]);
    if (!validateRecord("wants", rec)) throw new Error("That wish can't be saved.");
    puts.push(["wants", rec]);
    await _commit({ puts, dels });
    markChanged();
    return rec;
  });
}

function deleteWant(id) {
  return _mutate(async () => {
    const [cards, wants] = await _load();
    const want = wants.find((w) => w.id === id);
    if (!want) throw new Error("Wish not found.");
    let photo = null;
    const dels = [["wants", id]];
    if (want.photoId && !_photoUsed(want.photoId, cards, wants, null, id)) {
      photo = (await get("photos", want.photoId)) ?? null;
      if (photo) dels.push(["photos", want.photoId]);
    }
    await _commit({ dels });
    markChanged();
    return { want, photo };
  });
}

const grantDraft = (want) => ({ section: want.section, name: want.name, set: want.set, number: want.number, photo: want.photoId });

// One transaction: the card (new, or +copies with cardInput.addTo) and the granted want.
function grantWish(wantId, cardInput) {
  return _mutate(async () => {
    const [cards, wants, sets] = await _load();
    const want = wants.find((w) => w.id === wantId);
    if (!want) throw new Error("Wish not found.");
    if (want.grantedAt) throw new Error("That wish already came true.");
    let plan;
    if (cardInput.addTo) {
      const c = cards.find((x) => x.id === cardInput.addTo && x.quantity >= 1);
      if (!c) throw new Error("Card not found.");
      plan = { card: { ...c, quantity: Math.min(999, c.quantity + (cardInput.quantity ?? 1)), updatedAt: _now() }, puts: [], dels: [..._DRAFT] };
      plan.puts.push(["cards", plan.card]);
    } else {
      plan = _planCard({ ...cardInput, id: undefined }, cards, wants);
      if (plan.duplicate) return { duplicate: plan.duplicate };
    }
    const now = _now();
    const granted = { ...want, grantedAt: now, cardId: plan.card.id, photoId: null, updatedAt: now };
    plan.puts.push(["wants", granted]);
    if (want.photoId && plan.card.photoId !== want.photoId &&
        !_photoUsed(want.photoId, _apply(cards, plan.puts, "cards"), [], null, null)) plan.dels.push(["photos", want.photoId]);
    await _commit(plan);
    markChanged();
    const before = { cards, wants }, after = { cards: _apply(cards, plan.puts, "cards"), wants: _apply(wants, plan.puts, "wants") };
    return { card: plan.card, gained: _gainedBy(plan.card.section, before, after, sets) };
  });
}

// ---- draft: the one form being filled in, kept on this phone only (never in a file or an automatic copy) ----
// { kind: "card" | "wish", section, cardId, wantId, baseAt (updatedAt of the record being edited), trade, fields, photo: "same" | "none" | "new" }
// A new photo is its own record, so typing doesn't rewrite it. photo argument: undefined = leave it, null = drop it.
const saveDraft = (d, photo) => run("draft", "readwrite", (t) => {
  const os = t.objectStore("draft");
  if (photo) os.put({ id: "photo", blob: photo.blob, thumb: photo.thumb, width: photo.width, height: photo.height });
  else if (photo === null) os.delete("photo");
  os.put({ ...d, id: "form" });
});
const clearDraft = () => run("draft", "readwrite", (t) => { t.objectStore("draft").clear(); }).catch(() => {});

// The draft with its photo (img), its card or want, and `changed` when that record was saved again since; or null.
// A damaged one, or one whose card or wish is gone, is dropped.
async function loadDraft() {
  const [d, img] = await Promise.all([get("draft", "form"), get("draft", "photo")]);
  if (!d) return null;
  const f = d.fields ?? {}, texts = d.kind === "wish" ? ["name", "set", "number"] : ["name", "set", "number", "note", "team", "year"];
  const card = d.cardId ? await get("cards", d.cardId) : null, want = d.wantId ? await get("wants", d.wantId) : null;
  if (!["card", "wish"].includes(d.kind) || !_SECTIONS.includes(d.section) || texts.some((k) => typeof f[k] !== "string") ||
      (d.kind === "card" && !(_SECTIONS.includes(f.section) && Number.isInteger(f.quantity))) ||
      (d.cardId && !(card?.quantity >= 1)) || (d.wantId && (!want || want.grantedAt))) { await clearDraft(); return null; }
  return { ...d, card, want, photo: d.photo === "new" && !img ? "same" : d.photo, img: img ?? null, changed: (card ?? want)?.updatedAt !== (d.baseAt ?? undefined) };
}

// ---- sets ----
const listSets = () => getAll("sets");
const setKey = (section, name) => `${section}|${_clean(name).toLowerCase()}`;

function parseCardNumber(number) {
  const m = /^0*(\d{1,4})(\s*\/\s*\d{1,4})?$/.exec(String(number ?? "").trim());
  return m ? Number(m[1]) : null;
}

function setTotal(section, name, total) {
  return _mutate(async () => {
    const nm = _clean(name);
    if (!_SECTIONS.includes(section) || !nm) throw new Error("Pick a set first.");
    const key = setKey(section, nm);
    const mine = (await getAll("sets")).filter((s) => setKey(s.section, s.name) === key).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
    if (total === null) {
      await _commit({ dels: mine.map((s) => ["sets", s.id]) });
      if (mine.length) markChanged();
      return null;
    }
    if (!Number.isInteger(total) || total < 1 || total > 999) throw new Error("Use a number from 1 to 999.");
    const now = _now();
    const rec = mine[0] ? { ...mine[0], total, updatedAt: now } : { id: crypto.randomUUID(), section, name: nm, total, createdAt: now, updatedAt: now };
    await _commit({ puts: [["sets", rec]] });
    markChanged();
    return rec;
  });
}

// Cards of a section grouped by set key (cards with a set only): Map key -> card[]
function _bySet(cards, section) {
  const m = new Map();
  for (const c of cards) {
    if (c.section !== section || !_clean(c.set)) continue;
    const k = setKey(section, c.set);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(c);
  }
  return m;
}
// Most common spelling; ties go to the newest card's.
function _spelling(group) {
  const n = new Map();
  for (const c of [...group].sort(_byNewest)) { const s = _clean(c.set); n.set(s, (n.get(s) ?? 0) + 1); }
  let best = null;
  for (const [s, k] of n) if (!best || k > best[1]) best = [s, k];
  return best[0];
}
function _totalFor(sets, section, key) {
  const mine = sets.filter((s) => s.section === section && setKey(s.section, s.name) === key).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  return mine[0]?.total ?? null;
}

function setProgress(cards, sets, section) {
  const out = [];
  for (const [key, group] of _bySet(cards, section)) {
    const held = group.filter((c) => c.quantity >= 1);
    const total = _totalFor(sets, section, key);
    const nums = held.map((c) => parseCardNumber(c.number));
    const row = { key, name: _spelling(group), total, count: held.length, have: held.length, extra: 0, noNumber: 0, complete: false, missing: null };
    if (total !== null) {
      const got = new Set(nums.filter((n) => n !== null && n >= 1 && n <= total));
      row.have = got.size;
      row.extra = nums.filter((n) => n !== null && n > total).length;
      row.noNumber = nums.filter((n) => n === null || n < 1).length;
      row.complete = got.size >= total;
      if (nums.some((n) => n !== null)) {
        row.missing = [];
        for (let i = 1; i <= total; i++) if (!got.has(i)) row.missing.push(i);
      }
    }
    out.push(row);
  }
  return out.sort((a, b) => _cmpText(a.name, b.name));
}

function formatRanges(numbers, cap) {
  const shown = numbers.slice(0, cap);
  const parts = [];
  for (let i = 0; i < shown.length;) {
    let j = i;
    while (j + 1 < shown.length && shown[j + 1] === shown[j] + 1) j++;
    parts.push(j > i ? `${shown[i]}–${shown[j]}` : String(shown[i]));
    i = j + 1;
  }
  if (numbers.length > cap) parts.push(`...and ${numbers.length - cap} more`);
  return parts.join(", ");
}

// ---- views (pure) ----
const heldCards = (cards, section) => cards.filter((c) => c.section === section && c.quantity >= 1);

// Comparer for a sort name; used by the set detail ("number").
function cardComparer(sort) {
  const num = (c) => parseCardNumber(c.number);
  if (sort === "name") return (a, b) => _cmpText(a.name, b.name) || _byNewest(a, b);
  if (sort === "number") {
    return (a, b) => {
      const sa = _clean(a.set), sb = _clean(b.set);
      if (sa !== sb) return !sa ? 1 : !sb ? -1 : _cmpText(sa, sb);
      const na = num(a), nb = num(b);
      if (na !== nb) return na === null ? 1 : nb === null ? -1 : na - nb;
      if (na === null && a.number !== b.number) return _cmpText(a.number, b.number);
      return _cmpText(a.name, b.name) || _byNewest(a, b);
    };
  }
  return _byNewest;
}
function searchCards(cards, query, section) {
  const q = foldText(query);
  const held = heldCards(cards, section);
  if (!q) return held;
  return held.filter((c) => [c.name, c.set, c.number, c.note, label("pokemonType", c.pokemonType), label("rarity", c.rarity),
    label("sport", c.sport), c.team, c.year == null ? "" : String(c.year), c.rookie === true ? "rookie" : ""]
    .some((f) => foldText(f).includes(q)));
}

// ---- binders (V3): a shelf of binders, one per card type; one pocket per player / Pokémon ----
const BINDERS = ["pokemon", "baseball", "basketball", "football", "soccer", "hockey", "other"];
const binderOf = (c) => (c.section === "pokemon" ? "pokemon" : c.sport ?? "other");
const binderSection = (key) => (key === "pokemon" ? "pokemon" : "sports");
const binderName = (key) => (key === "pokemon" ? label("section", "pokemon") : label("sport", key));
// About how wide a name's longest word is in the pocket's font, in em, never under: the CSS shrinks a name that needs it.
const wordEm = (text) => Math.max(1, ...(text.match(/[^\s-]+-?/g) ?? []).map((w) =>
  [...w].reduce((sum, ch) => sum + (/[ijltfrI'’.-]/.test(ch) ? 0.28 : /[mwMW]/.test(ch) ? 0.68 : /\p{Lu}/u.test(ch) ? 0.57 : 0.45), 0)));
const slotKey = (c) => binderOf(c) + "|" + foldText(c.name);
// Puts that unstar every other card in rec's pocket (gone cards included, so one comes back unstarred).
const _unstarOthers = (cards, rec, now) => cards.filter((c) => c.id !== rec.id && c.favorite && slotKey(c) === slotKey(rec))
  .map((c) => ["cards", { ...c, favorite: false, updatedAt: now }]);

// Pockets of one binder, A to Z: { key, name, cards (newest first), count (copies), cover }.
// Cover: the starred card, else the newest with a photo, else the newest.
function binderSlots(cards, binder) {
  const groups = new Map();
  for (const c of cards) {
    if (c.quantity < 1 || binderOf(c) !== binder) continue;
    const k = slotKey(c);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(c);
  }
  return [...groups].map(([key, list]) => {
    list.sort(_byNewest);
    const cover = list.find((c) => c.favorite) ?? list.find((c) => c.photoId) ?? list[0];
    return { key, name: list[0].name, cards: list, count: list.reduce((a, c) => a + c.quantity, 0), cover };
  }).sort((a, b) => _cmpText(a.name, b.name) || (a.key < b.key ? -1 : 1));
}

// Pocket order inside a binder (chosen on the binder, remembered on the phone; A to Z by default).
const POCKET_SORTS = { az: "A to Z", za: "Z to A", newest: "Newest", most: "Most cards" };
function sortSlots(slots, sort) {
  const az = (a, b) => _cmpText(a.name, b.name) || (a.key < b.key ? -1 : 1);
  const by = { za: (a, b) => -az(a, b), newest: (a, b) => _byNewest(a.cards[0], b.cards[0]), most: (a, b) => b.count - a.count || az(a, b) };
  return [...slots].sort(by[sort] ?? az);
}

// Filters for one binder, built from its held cards: [{ field, name, values: [{ value, label }] }], empty groups left out.
// A filter is { field: value }; a card passes when it matches every field set (matchFilter).
function filterOptions(cards, binder) {
  const held = cards.filter((c) => c.quantity >= 1 && binderOf(c) === binder);
  const distinct = (get, order = _cmpText) => {
    const m = new Map();
    for (const c of held) { const v = get(c); if (v !== null && v !== undefined && v !== "") m.set(typeof v === "string" ? v.toLowerCase() : v, v); }
    return [...m.values()].sort(order);
  };
  const group = (field, name, values, show = (v) => String(v)) => ({ field, name, values: values.map((v) => ({ value: v, label: show(v) })) });
  const out = [group("set", "Set", distinct((c) => _clean(c.set)))];
  if (binder === "pokemon") {
    out.push(group("pokemonType", "Type", distinct((c) => c.pokemonType), (v) => label("pokemonType", v)),
      group("rarity", "Rarity", distinct((c) => c.rarity), (v) => label("rarity", v)));
  } else {
    out.push(group("team", "Team", distinct((c) => (c.team ? _clean(c.team) : null))),
      group("year", "Year", distinct((c) => c.year, (a, b) => b - a)),
      group("rookie", "Rookie", distinct((c) => (c.rookie === true ? true : null)), () => "Rookie cards"));
  }
  return out.filter((g) => g.values.length);
}
function matchFilter(card, filter = {}) {
  return Object.entries(filter).every(([f, v]) => {
    const have = f === "set" || f === "team" ? _clean(card[f]).toLowerCase() : card[f];
    return have === (typeof v === "string" && (f === "set" || f === "team") ? v.toLowerCase() : v);
  });
}

// ---- corner crop (photo straightening) ----
// Four points in any order -> top-left, top-right, bottom-right, bottom-left (screen y grows down).
function orderCorners(pts) {
  const cx = pts.reduce((a, p) => a + p[0], 0) / 4, cy = pts.reduce((a, p) => a + p[1], 0) / 4;
  const ring = [...pts].sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
  const start = ring.reduce((best, p, i) => (p[0] + p[1] < ring[best][0] + ring[best][1] ? i : best), 0);
  return [0, 1, 2, 3].map((k) => ring[(start + k) % 4]);
}
// Maps the unit square onto a quad (TL, TR, BR, BL): (u, v) in [0,1]² -> [x, y]. Heckbert's square-to-quad projection.
function squareToQuad(q) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = den ? (dx3 * dy2 - dx2 * dy3) / den : 0, h = den ? (dx1 * dy3 - dx3 * dy1) / den : 0;
  const a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, d = y1 - y0 + g * y1, e = y3 - y0 + h * y3;
  return (u, v) => { const w = g * u + h * v + 1; return [(a * u + b * v + x0) / w, (d * u + e * v + y0) / w]; };
}

// The shelf: binders of shown sections that hold cards, in BINDERS order.
function binderShelf(cards, settings) {
  const shown = (key) => settings?.[binderSection(key) === "pokemon" ? "showPokemon" : "showSports"] !== false;
  return BINDERS.filter(shown).map((key) => {
    const slots = binderSlots(cards, key);
    return { key, section: binderSection(key), name: binderName(key), slots, count: slots.reduce((a, s) => a + s.count, 0) };
  }).filter((b) => b.slots.length);
}

// Search across the shelf: the pockets holding a card that matches (F1 search rules), binder by binder.
function findSlots(cards, query, settings) {
  const hits = new Set(_SECTIONS.flatMap((s) => searchCards(cards, query, s)).map((c) => c.id));
  return binderShelf(cards, settings).flatMap((b) => b.slots.filter((s) => s.cards.some((c) => hits.has(c.id))).map((slot) => ({ binder: b.key, slot })));
}

function totals(cards, settings) {
  const t = (secs) => {
    const held = cards.filter((c) => secs.includes(c.section) && c.quantity >= 1);
    return { cards: held.reduce((a, c) => a + c.quantity, 0), different: held.length };
  };
  const shown = _SECTIONS.filter((s) => settings?.[s === "pokemon" ? "showPokemon" : "showSports"] !== false);
  return { pokemon: t(["pokemon"]), sports: t(["sports"]), all: t(shown) };
}

function findDuplicate(cards, input) {
  const k = (c) => `${foldText(c.name)}|${foldText(c.set)}|${foldText(c.number)}`;
  const want = k(input);
  return cards.find((c) => c.id !== input.id && c.quantity >= 1 && c.section === input.section && k(c) === want) ?? null;
}

const history = (cards, section) => cards.filter((c) => c.section === section && c.goneReason)
  .sort((a, b) => (a.goneAt < b.goneAt ? 1 : a.goneAt > b.goneAt ? -1 : 0));
const tradedFor = (cards, id) => cards.filter((c) => c.gotCardId === id);

// ---- badges ----
const _COUNTS = [1, 10, 25, 50, 100, 250];
const _countLabel = (n) => (n === 1 ? "First card!" : `${n} cards`);

function badges(cards, wants, sets, section) {
  const out = [];
  const add = (kind, label, earnedAt, cardId = null, wantId = null) => out.push({ kind, label, section, earnedAt, cardId, wantId });
  const ever = cards.filter((c) => c.section === section).sort(_byOldest);
  for (const n of _COUNTS) if (ever.length >= n) add(`count_${n}`, _countLabel(n), ever[n - 1].createdAt, ever[n - 1].id);
  const first = (pred) => ever.find(pred);
  if (section === "pokemon") {
    for (const r of ["rare", "holo", "special"]) {
      const c = first((x) => x.rarity === r);
      if (c) add(`first_${r}`, `First ${label("rarity", r)}`, c.createdAt, c.id);
    }
  } else {
    const c = first((x) => x.rookie === true);
    if (c) add("first_rookie", "First rookie", c.createdAt, c.id);
  }
  const traded = ever.filter((c) => c.goneReason === "traded").sort((a, b) => (a.goneAt < b.goneAt ? -1 : 1))[0];
  if (traded) add("first_trade", "First trade", traded.goneAt, traded.id);
  const granted = wants.filter((w) => w.section === section && w.grantedAt).sort((a, b) => (a.grantedAt < b.grantedAt ? -1 : 1))[0];
  if (granted) add("first_wish", "First wish come true", granted.grantedAt, granted.cardId ?? null, granted.id);
  const groups = _bySet(ever, section);
  for (const [key, group] of groups) {
    if (group.length >= 10) add(`set10:${key}`, `10 cards in ${_spelling(group)}`, group[9].createdAt, group[9].id);
  }
  for (const p of setProgress(cards, sets, section)) {
    if (!p.complete) continue;
    const counted = groups.get(p.key).filter((c) => c.quantity >= 1 && parseCardNumber(c.number) >= 1 && parseCardNumber(c.number) <= p.total)
      .sort(_byNewest)[0];
    add(`setdone:${p.key}`, `${p.name} complete!`, counted.createdAt, counted.id);
  }
  return out.sort((a, b) => (a.earnedAt < b.earnedAt ? 1 : a.earnedAt > b.earnedAt ? -1 : a.kind < b.kind ? -1 : 1));
}

function gainedBadges(before, after) {
  const had = new Set(before.map((b) => b.kind));
  return after.filter((b) => !had.has(b.kind));
}

// Badges not earned yet in this section, in a fixed order, each with how to get it.
// Set badges are per set, so one generic "any set" badge stands in until the first is earned.
function lockedBadges(cards, wants, sets, section) {
  const have = new Set(badges(cards, wants, sets, section).map((b) => b.kind.split(":")[0]));
  const n = cards.filter((c) => c.section === section).length;
  const all = _COUNTS.map((x) => [`count_${x}`, _countLabel(x), x === 1 ? "Add your first card" : `Add ${x} cards · ${x - n} to go`]);
  if (section === "pokemon") for (const r of ["rare", "holo", "special"]) all.push([`first_${r}`, `First ${label("rarity", r)}`, `Add a ${label("rarity", r)} card`]);
  else all.push(["first_rookie", "First rookie", "Add a rookie card"]);
  all.push(["first_trade", "First trade", "Trade a card"], ["first_wish", "First wish come true", "Get a card from your wish list"],
    ["set10", "10 in one set", "Add 10 cards from one set"], ["setdone", "Set complete!", "Finish a whole set"]);
  return all.filter(([kind]) => !have.has(kind)).map(([kind, name, hint]) => ({ kind, label: name, hint, section }));
}

function suggestions(cards, section, field) {
  const n = new Map();
  for (const c of cards) {
    if (c.section !== section) continue;
    const v = _clean(c[field]);
    if (v) n.set(v, (n.get(v) ?? 0) + 1);
  }
  const seen = new Set(), out = [];
  for (const [v] of [...n].sort((a, b) => b[1] - a[1] || _cmpText(a[0], b[0]))) {
    if (!seen.has(v.toLowerCase())) { seen.add(v.toLowerCase()); out.push(v); }
  }
  return out;
}

function label(field, value) {
  if (_nn(value) || value === "") return "";
  if (field === "section") return value === "pokemon" ? "Pokémon" : "Sports";
  const s = String(value);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// ---- settings, backup ----
async function getSettings() {
  const rec = await get("settings", "settings");
  if (!rec) return { id: "settings", showPokemon: true, showSports: true, sort: "newest", welcome: null, welcomeShownAt: null, updatedAt: null };
  return { ...rec, showPokemon: rec.showPokemon ?? true, showSports: rec.showSports ?? true, sort: rec.sort ?? "newest" };
}

function saveSettings(patch) {
  return _mutate(async () => {
    const cur = await getSettings();
    const next = {};
    for (const k of ["showPokemon", "showSports", "sort"]) if (k in patch) next[k] = patch[k];
    const merged = { ...cur, ...next };
    if (!merged.showPokemon && !merged.showSports) throw new Error("At least one section has to stay on.");
    if (!["newest", "name", "number"].includes(merged.sort)) throw new Error("Unknown sort.");
    if (Object.keys(next).every((k) => cur[k] === next[k])) return cur;
    await writeSettings((c) => ({ ...c, ...next, updatedAt: _now() }));
    return getSettings();
  });
}

// Backup file size: photo bytes x 4/3 (base64) + 1.5 KB per record, in every backed-up store (thumbs are left out).
async function backupSizeEstimate() {
  let bytes = 0, withPhoto = 0;
  for (const s of STORES.filter((x) => x.backup)) {
    const recs = await getAll(s.name);
    bytes += recs.length * 1500;
    for (const r of recs) {
      for (const [k, v] of Object.entries(r)) if (v instanceof Blob && !s.exportOmit?.includes(k)) bytes += Math.ceil(v.size * 4 / 3);
      if (s.name === "cards" && r.photoId) withPhoto++;
    }
  }
  return { bytes, cards: withPhoto };
}

// Cooking data layer: recipes (CRUD, favorites, search), cover photos, cooking log, cook-mode timers,
// Paste a list helpers, and the import draft check + cover frame.
// Contract: "Data layer API" in specs/christmas-2026-cooking.md. Classic script, loaded after config.js and
// shell.js, before app.js; uses their globals (get, getAll, run, markChanged, reportSaveError, lsSet, processPhoto).

// ---- internals ----
const _now = () => new Date().toISOString();
const _nn = (v) => v === null || v === undefined || v === "";
const _line = (s) => String(s ?? "").trim().replace(/\s+/g, " ");          // one line: runs of whitespace -> one space
const _block = (s) => String(s ?? "").replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim(); // keeps line breaks
const _fail = (code, field, message) => Object.assign(new Error(message), { code, field });

// Mutations run one at a time in call order, so rapid taps cannot lose an update.
let _queue = Promise.resolve();
function _mutate(fn) {
  const p = _queue.then(fn);
  _queue = p.catch(() => {});
  return p;
}

// Writes and deletes in one transaction, so a recipe and its photo can't disagree after a failure.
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

// Whole number in range, or null when blank; anything else is an error on that field.
function _intOrNull(v, lo, hi, field, label) {
  if (_nn(v)) return null;
  const n = typeof v === "number" ? v : Number(String(v).trim());
  if (!Number.isInteger(n) || n < lo || n > hi) throw _fail("range", field, `${label} must be a whole number from ${lo} to ${hi}.`);
  return n;
}

// ---- recipes ----
const getPhoto = (id) => get("photos", id);

// Stats from the cooking log for one recipe; cooks newest first.
function _stats(cooks) {
  const rated = cooks.filter((c) => Number.isInteger(c.rating));
  return {
    times: cooks.length,
    avgRating: rated.length ? Math.round((rated.reduce((s, c) => s + c.rating, 0) / rated.length) * 10) / 10 : null,
    lastAt: cooks[0]?.cookedAt ?? null,
    lastNextTime: cooks.find((c) => c.nextTime)?.nextTime ?? null
  };
}
const _byCooked = (a, b) => (a.cookedAt < b.cookedAt ? 1 : a.cookedAt > b.cookedAt ? -1 : 0);

// q: text in title, cuisine or any ingredient; fav: favorites only; cat: one category or "all"; sort: newest | az | made | last.
async function listRecipes({ q = "", fav = false, cat = "all", sort = "newest" } = {}) {
  const [recipes, cooks] = await Promise.all([getAll("recipes"), getAll("cooks")]);
  const by = new Map();
  for (const c of cooks.sort(_byCooked)) (by.get(c.recipeId) ?? by.set(c.recipeId, []).get(c.recipeId)).push(c);
  const needle = _line(q).toLowerCase();
  const tiles = recipes
    .filter((r) => (!fav || r.favorite) && (cat === "all" || r.category === cat))
    .filter((r) => !needle || [r.title, r.cuisine, ...r.ingredients.map((i) => i.name)].some((s) => s.toLowerCase().includes(needle)))
    .map((r) => {
      const s = _stats(by.get(r.id) ?? []);
      return { id: r.id, title: r.title, minutes: r.minutes ?? null, category: r.category ?? null, favorite: r.favorite,
        photoId: r.photoId ?? null, fromVideo: !!r.importedAt, createdAt: r.createdAt, times: s.times, lastAt: s.lastAt };
    });
  const az = (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base", numeric: true });
  const newest = (a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0);
  const cmp = {
    newest,
    az,
    made: (a, b) => b.times - a.times || az(a, b),
    last: (a, b) => (a.lastAt ?? "") < (b.lastAt ?? "") ? 1 : (a.lastAt ?? "") > (b.lastAt ?? "") ? -1 : az(a, b)
  }[sort] ?? newest;
  return tiles.sort(cmp);
}

async function getRecipe(id) {
  const recipe = await get("recipes", id);
  if (!recipe) return null;
  const cooks = (await getAll("cooks")).filter((c) => c.recipeId === id).sort(_byCooked);
  return { recipe, cooks, stats: _stats(cooks) };
}

// input: the recipe's fields (id to edit). opts.coverFile: a picked image; opts.removeCover: true drops the cover.
// Throws { code, field, message } on bad input; storage errors pass through (after the save-error banner).
function saveRecipe(input, { coverFile = null, removeCover = false } = {}) {
  return _mutate(async () => {
    const existing = input.id ? await get("recipes", input.id) : null;
    if (input.id && !existing) throw _fail("missing", "id", "That recipe is gone.");
    const title = _line(input.title);
    if (!title) throw _fail("required", "title", "Give the recipe a name.");
    if (title.length > 120) throw _fail("length", "title", "That name is too long. Use 120 letters or fewer.");
    const description = _line(input.description);
    if (description.length > 400) throw _fail("length", "description", "The description is too long. Use 400 letters or fewer.");
    const cuisine = _line(input.cuisine);
    if (cuisine.length > 40) throw _fail("length", "cuisine", "The cuisine is too long. Use 40 letters or fewer.");
    const category = _nn(input.category) ? null : input.category;
    if (category !== null && !CATEGORIES.includes(category)) throw _fail("value", "category", "Pick a category from the list.");

    const ingredients = (input.ingredients ?? [])
      .map((i) => ({ name: _line(i?.name), qty: _line(i?.qty) }))
      .filter((i) => i.name || i.qty);
    if (ingredients.some((i) => !i.name)) throw _fail("required", "ingredients", "Every ingredient needs a name.");
    if (ingredients.length > 80) throw _fail("length", "ingredients", "Use 80 ingredients or fewer.");
    if (ingredients.some((i) => i.name.length > 120 || i.qty.length > 40)) throw _fail("length", "ingredients", "An ingredient is too long (name 120, amount 40 letters).");

    const steps = (input.steps ?? [])
      .filter((s) => _block(s?.text))
      .map((s, n) => ({ text: _block(s.text), timer: _intOrNull(s.timer, 1, 86400, "steps", `Step ${n + 1}'s timer`) }));
    if (steps.length > 60) throw _fail("length", "steps", "Use 60 steps or fewer.");
    if (steps.some((s) => s.text.length > 1000)) throw _fail("length", "steps", "A step is too long. Use 1000 letters or fewer.");

    const sourceUrl = _line(input.sourceUrl) || null;
    if (sourceUrl && (sourceUrl.length > 500 || !/^https?:\/\/\S+$/i.test(sourceUrl))) throw _fail("value", "sourceUrl", "The link must start with https://");
    const sourceCaption = _block(input.sourceCaption) || null;
    if (sourceCaption && sourceCaption.length > 6000) throw _fail("length", "sourceCaption", "The caption is too long. Use 6000 letters or fewer.");

    const now = _now();
    const rec = {
      id: existing?.id ?? crypto.randomUUID(),
      title, description, category, cuisine,
      minutes: _intOrNull(input.minutes, 1, 2880, "minutes", "Total time"),
      servings: _intOrNull(input.servings, 1, 100, "servings", "Servings"),
      ingredients, steps,
      photoId: existing?.photoId ?? null,
      favorite: input.favorite ?? existing?.favorite ?? false,
      sourceUrl, sourceCaption,
      importedAt: existing?.importedAt ?? input.importedAt ?? null,
      createdAt: existing?.createdAt ?? now, updatedAt: now
    };
    const puts = [], dels = [];
    if (coverFile) {
      let ph;
      try { ph = await processPhoto(coverFile, 1200, 0.8); }
      catch { throw _fail("photo", "cover", "Couldn't read that photo. Try another."); }
      const photo = { id: crypto.randomUUID(), blob: ph.blob, thumb: ph.thumb, width: ph.width, height: ph.height, createdAt: now };
      puts.push(["photos", photo]);
      rec.photoId = photo.id;
    } else if (removeCover) rec.photoId = null;
    // A cover belongs to one recipe, so a replaced or removed one is deleted.
    if (existing?.photoId && existing.photoId !== rec.photoId) dels.push(["photos", existing.photoId]);
    if (!validateRecord("recipes", rec)) throw _fail("invalid", null, "That recipe can't be saved. Check the boxes.");
    puts.push(["recipes", rec]);
    await _commit({ puts, dels });
    markChanged();
    return rec;
  });
}

// Deletes the recipe and its cover in one go; its cooks stay in the log (with their saved title).
// Returns undo(), which puts both back exactly as they were.
function deleteRecipe(id) {
  return _mutate(async () => {
    const recipe = await get("recipes", id);
    if (!recipe) throw _fail("missing", "id", "That recipe is gone.");
    const photo = recipe.photoId ? await get("photos", recipe.photoId) : null;
    await _commit({ dels: [["recipes", id], ...(photo ? [["photos", photo.id]] : [])] });
    markChanged();
    return () => _mutate(async () => {
      await _commit({ puts: [["recipes", recipe], ...(photo ? [["photos", photo]] : [])] });
      markChanged();
    });
  });
}

function toggleFavorite(id) {
  return _mutate(async () => {
    const r = await get("recipes", id);
    if (!r) throw _fail("missing", "id", "That recipe is gone.");
    const next = { ...r, favorite: !r.favorite, updatedAt: _now() };
    await _commit({ puts: [["recipes", next]] });
    markChanged();
    return next;
  });
}

// ---- Paste a list (pure) ----
const _AMOUNT = String.raw`(?:\d+(?:[.,]\d+)?(?:\s+\d+\/\d+|\s*[½⅓⅔¼¾⅛])?|\d+\/\d+|[½⅓⅔¼¾⅛])(?:\s*(?:-|–|to)\s*(?:\d+(?:[.,]\d+)?|\d+\/\d+|[½⅓⅔¼¾⅛]))?`;
const _UNIT = String.raw`(?:fl\.?\s*oz|cups?|tablespoons?|tbsps?|tbs|teaspoons?|tsps?|ounces?|oz|pounds?|lbs?|grams?|g|kilograms?|kg|ml|milliliters?|liters?|l|quarts?|qts?|pints?|pts?|gallons?|gal|cloves?|cans?|jars?|packages?|pkgs?|sticks?|slices?|pieces?|pinch(?:es)?|dash(?:es)?|handfuls?|bunch(?:es)?|sprigs?|heads?|stalks?|inch(?:es)?|large|medium|small)\.?`;
const _QTY_RE = new RegExp(String.raw`^(${_AMOUNT}(?:\s*${_UNIT}(?![a-z]))?)\s+(.+)$`, "i");
const _BULLET_RE = /^\s*(?:[-*•·▪◦–]\s*|\d+\s*[.)]\s+|step\s*\d+\s*[:.)-]?\s*)/i;
const _lines = (text) => String(text ?? "").replace(/\r\n?/g, "\n").split("\n").map(_line).filter(Boolean);

// One ingredient per line; a leading amount (+ unit) becomes qty. Bullets and numbering are dropped.
function splitIngredients(text) {
  return _lines(text).map((l) => l.replace(_BULLET_RE, "")).filter(Boolean).map((l) => {
    const m = l.match(_QTY_RE);
    return m ? { name: m[2], qty: m[1] } : { name: l, qty: "" };
  });
}

// Numbered text ("1." "2)" "Step 3:" "4 -") -> one step per number, following lines joined in;
// otherwise one step per line.
function splitSteps(text) {
  const lines = _lines(text);
  const num = /^\s*(?:step\s*\d+\s*[.):-]|\d+\s*(?:\)|[.:](?!\d)|-(?=\s+\D)))\s*/i;   // not a range, decimal or size: "10-12 minutes", "1.5 cups", "10-inch pan"
  if (!lines.some((l) => num.test(l))) return lines.map((l) => l.replace(_BULLET_RE, "")).filter(Boolean).map((t) => ({ text: t, timer: null }));
  const out = [];
  for (const l of lines) {
    if (num.test(l) || !out.length) out.push(l.replace(num, ""));
    else out[out.length - 1] += " " + l;
  }
  return out.filter(Boolean).map((t) => ({ text: t, timer: null }));
}

// ---- cooking log (F5) ----
// input: { recipeId, cookedAt (ISO, default now), rating (1-5 or blank), note, nextTime }; opts.photoFile optional.
function logCook(input, { photoFile = null } = {}) {
  return _mutate(async () => {
    const recipe = await get("recipes", input.recipeId);
    if (!recipe) throw _fail("missing", "recipeId", "That recipe is gone.");
    const when = _nn(input.cookedAt) ? new Date() : new Date(input.cookedAt);
    if (isNaN(when)) throw _fail("value", "cookedAt", "Pick a date.");
    const cookedAt = when.toISOString();
    if (Date.parse(cookedAt) > Date.now() + 864e5) throw _fail("value", "cookedAt", "That date is in the future.");
    const rating = _intOrNull(input.rating, 1, 5, "rating", "Stars");
    const note = _block(input.note);
    if (note.length > 1000) throw _fail("length", "note", "\"How did it go?\" is too long. Use 1000 letters or fewer.");
    const nextTime = _line(input.nextTime);
    if (nextTime.length > 500) throw _fail("length", "nextTime", "\"Next time\" is too long. Use 500 letters or fewer.");
    const now = _now();
    const rec = { id: crypto.randomUUID(), recipeId: recipe.id, title: recipe.title, cookedAt, rating, note, nextTime, photoId: null, createdAt: now, updatedAt: now };
    const puts = [];
    if (photoFile) {
      let ph;
      try { ph = await processPhoto(photoFile, 1200, 0.8); }
      catch { throw _fail("photo", "photo", "Couldn't read that photo. Try another."); }
      const photo = { id: crypto.randomUUID(), blob: ph.blob, thumb: ph.thumb, width: ph.width, height: ph.height, createdAt: now };
      puts.push(["photos", photo]);
      rec.photoId = photo.id;
    }
    if (!validateRecord("cooks", rec)) throw _fail("invalid", null, "That can't be saved. Check the boxes.");
    puts.push(["cooks", rec]);
    await _commit({ puts });
    markChanged();
    return rec;
  });
}

// Deletes a cook and its photo; returns undo(), like deleteRecipe.
function deleteCook(id) {
  return _mutate(async () => {
    const cook = await get("cooks", id);
    if (!cook) throw _fail("missing", "id", "That entry is gone.");
    const photo = cook.photoId ? await get("photos", cook.photoId) : null;
    await _commit({ dels: [["cooks", id], ...(photo ? [["photos", photo.id]] : [])] });
    markChanged();
    return () => _mutate(async () => {
      await _commit({ puts: [["cooks", cook], ...(photo ? [["photos", photo]] : [])] });
      markChanged();
    });
  });
}

// Every cook, newest first, grouped by month in local time: [{ month: "2026-12", cooks: [cook + recipeExists] }].
async function listCooks() {
  const [cooks, recipes] = await Promise.all([getAll("cooks"), getAll("recipes")]);
  const ids = new Set(recipes.map((r) => r.id));
  const groups = [];
  for (const c of cooks.sort(_byCooked)) {
    const d = new Date(c.cookedAt);
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    if (groups.at(-1)?.month !== month) groups.push({ month, cooks: [] });
    groups.at(-1).cooks.push({ ...c, recipeExists: ids.has(c.recipeId) });
  }
  return groups;
}

// ---- cook-mode timers (F4): end times in localStorage, so they survive leaving the app ----
// timer { id, recipeId, title, step (0-based), endsAt (ms) }
function _readTimers() {
  try {
    const a = JSON.parse(lsGet("timers") || "[]");
    return Array.isArray(a) ? a.filter((t) => t && typeof t.id === "string" && Number.isFinite(t.endsAt) && Number.isInteger(t.step)) : [];
  } catch { return []; }
}
const _writeTimers = (a) => lsSet("timers", JSON.stringify(a));

function startTimer(recipeId, stepIndex, seconds, title = "") {
  const sec = Math.round(Number(seconds));
  if (!(sec >= 1 && sec <= 86400)) throw _fail("range", "timer", "A timer runs from 1 second to 24 hours.");
  const t = { id: crypto.randomUUID(), recipeId: String(recipeId), title: String(title).slice(0, 120), step: stepIndex, endsAt: Date.now() + sec * 1000 };
  _writeTimers([..._readTimers(), t]);
  return t;
}
// Adds time to a running timer (an ended one restarts from now).
function extendTimer(id, seconds) {
  const all = _readTimers();
  const t = all.find((x) => x.id === id);
  if (!t) return null;
  t.endsAt = Math.max(t.endsAt, Date.now()) + Math.round(seconds) * 1000;
  _writeTimers(all);
  return t;
}
// Soonest first, each with left (whole seconds, 0 once ended) and done.
function listTimers(now = Date.now()) {
  return _readTimers().sort((a, b) => a.endsAt - b.endsAt)
    .map((t) => ({ ...t, left: Math.max(0, Math.ceil((t.endsAt - now) / 1000)), done: t.endsAt <= now }));
}
const cancelTimer = (id) => _writeTimers(_readTimers().filter((t) => t.id !== id));

// ---- F6 import: model output -> a safe draft (pure) ----
// Accepts the model's text (fences or prose around the JSON are tolerated) or a parsed object.
// Throws { code: "unreadable" } if there is no JSON object, { code: "no_recipe" } if it holds no ingredients and no steps.
function coerceDraft(raw) {
  let obj = raw;
  if (typeof raw === "string") {
    const t = raw.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "").trim();
    try { obj = JSON.parse(t); }
    catch {
      const a = t.indexOf("{"), b = t.lastIndexOf("}");
      try { obj = a >= 0 && b > a ? JSON.parse(t.slice(a, b + 1)) : null; } catch { obj = null; }
    }
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) throw _fail("unreadable", null, "Gemini's answer couldn't be read.");
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) obj = {};
  let cut = false;
  const capTo = (s, n) => { if (s.length > n) { cut = true; return s.slice(0, n).trim(); } return s; };
  const str = (v, n, fn = _line) => capTo(typeof v === "string" || typeof v === "number" ? fn(v) : "", n);
  const int = (v, lo, hi) => { const n = Math.round(Number(v)); return typeof v !== "boolean" && v !== null && v !== "" && Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
  const list = (v, max) => { const a = Array.isArray(v) ? v : []; if (a.length > max) cut = true; return a.slice(0, max); };

  const ingredients = list(obj.ingredients, 80).map((i) =>
    typeof i === "string" ? { name: str(i, 120), qty: "" } : i && typeof i === "object" ? { name: str(i.name, 120), qty: str(i.qty, 40) } : null)
    .filter((i) => i && i.name);
  const steps = list(obj.steps, 60).map((s) =>
    typeof s === "string" ? { text: str(s, 1000, _block), timer: null }
      : s && typeof s === "object" ? { text: str(s.text, 1000, _block), timer: int(s.timer, 1, 86400) } : null)
    .filter((s) => s && s.text);
  if (!ingredients.length && !steps.length) throw _fail("no_recipe", null, "Couldn't find a recipe in that video.");
  const category = typeof obj.category === "string" && CATEGORIES.includes(obj.category.trim().toLowerCase()) ? obj.category.trim().toLowerCase() : null;
  const hero = Number(obj.hero_seconds);
  return {
    title: str(obj.title, 120), description: str(obj.description, 400), category, cuisine: str(obj.cuisine, 40),
    minutes: int(obj.minutes, 1, 2880), servings: int(obj.servings, 1, 100), ingredients, steps,
    heroSeconds: typeof obj.hero_seconds === "number" && Number.isFinite(hero) && hero > 0 ? hero : null,
    cut
  };
}

// The import's cover: a frame from the picked video at `seconds` (missing/0 -> 80 % of the length).
// Resolves to a JPEG Blob, or null if this phone can't decode the video.
async function grabFrame(file, seconds) {
  const v = document.createElement("video");
  const url = URL.createObjectURL(file);
  const wait = (ev) => new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error("timeout")), 15000);
    v.addEventListener(ev, () => { clearTimeout(t); res(); }, { once: true });
    v.addEventListener("error", () => { clearTimeout(t); rej(new Error("decode")); }, { once: true });
  });
  try {
    v.muted = true; v.playsInline = true; v.preload = "auto";
    const loaded = wait("loadeddata");
    v.src = url;
    await loaded;
    const d = Number.isFinite(v.duration) ? v.duration : 0;
    const at = seconds > 0 ? Math.min(seconds, Math.max(0, d - 0.1)) : d * 0.8;
    const seeked = wait("seeked");
    v.currentTime = at;
    await seeked;
    if (!v.videoWidth || !v.videoHeight) return null;
    const c = document.createElement("canvas");
    c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext("2d").drawImage(v, 0, 0);
    return await toJpeg(c, 0.9);
  } catch { return null; }
  finally { v.removeAttribute("src"); v.load(); URL.revokeObjectURL(url); }
}

// The privacy notice shows once, before the first import (settings.importNoticeSeenAt).
async function importNoticeSeen() { return !!(await get("settings", "settings"))?.importNoticeSeenAt; }
const markImportNoticeSeen = () => writeSettings((s) => ({ ...s, importNoticeSeenAt: _now(), updatedAt: _now() }));

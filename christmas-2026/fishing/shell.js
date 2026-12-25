// Shared helpers. Copied into each gift; leave alone unless the gift needs a change.
// Classic script: depends on the globals in config.js.

// test.html repoints these at a throwaway database and key prefix.
let DB_NAME = APP_ID;
let LS_PREFIX = APP_ID + ":";

const $ = (id) => document.getElementById(id);
const lsGet = (k) => localStorage.getItem(LS_PREFIX + k);
const lsSet = (k, v) => localStorage.setItem(LS_PREFIX + k, v);
// Only image data URLs are ever turned back into Blobs, and only for fields a store declares as "blob".
const IMG_DATA_URL = /^data:image\/(jpeg|png|webp);base64,/;
const ID_RE = /^[\w-]{1,64}$/;          // ids can end up in file names
const MAX_IMPORT_BYTES = 200e6;
const MAX_IMAGE_EDGE = 8192;

// ---------- Storage ----------

let dbPromise = null;

function openDb() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of STORES) {
        // shortcut: only creates missing stores; no index migration, upgrade when a gift changes indexes after release
        if (db.objectStoreNames.contains(s.name)) continue;
        const os = db.createObjectStore(s.name, { keyPath: "id" });
        for (const ix of s.indexes) os.createIndex(ix, ix);
      }
    };
    req.onsuccess = () => {
      req.result.onclose = dropDb;   // iOS can cut the connection while the app is in the background
      resolve(req.result);
    };
    req.onerror = () => { dropDb(); reject(req.error); };
  });
  return dbPromise;
}

// Forgets the connection, so the next call opens a new one.
function dropDb() { dbPromise = null; }

async function closeDb() {
  const p = dbPromise;
  dbPromise = null;
  try { (await p)?.close(); } catch { /* never opened */ }
}

// One transaction; fn gets it and may return a request whose result is resolved.
async function run(names, mode, fn) {
  const db = await openDb();
  let t;
  try { t = db.transaction(names, mode); }
  catch (e) {   // a dead connection fails before anything runs, so opening again is safe
    if (e.name !== "InvalidStateError") throw e;
    dropDb();
    t = (await openDb()).transaction(names, mode);
  }
  return new Promise((resolve, reject) => {
    let req;
    t.oncomplete = () => resolve(req?.result);
    t.onerror = t.onabort = () => {
      if (t.error?.name === "UnknownError") dropDb();   // Safari: "Connection to Indexed Database server lost"
      reject(t.error ?? new Error("Transaction aborted"));
    };
    try { req = fn(t); } catch (e) { try { t.abort(); } catch { /* done */ } reject(e); }
  });
}

const get = (store, id) => run(store, "readonly", (t) => t.objectStore(store).get(id));
const getAll = (store) => run(store, "readonly", (t) => t.objectStore(store).getAll());

function reportSaveError() { $("save-error")?.removeAttribute("hidden"); }

async function put(store, record) {
  try {
    await run(store, "readwrite", (t) => { t.objectStore(store).put(record); });
  } catch (e) { reportSaveError(); throw e; }
  lsSet("hasData", "1");
}

async function del(store, id) {
  try {
    await run(store, "readwrite", (t) => { t.objectStore(store).delete(id); });
  } catch (e) { reportSaveError(); throw e; }
}

let persistGranted = true;
async function requestPersist() {
  try {
    persistGranted = (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch { persistGranted = false; }
}

// ---------- Confirm dialog ----------

function confirmBox(message, yesLabel = "Yes", noLabel = "Cancel") {
  const d = $("confirm");
  $("confirm-msg").textContent = message;
  $("confirm-yes").textContent = yesLabel;
  $("confirm-no").textContent = noLabel;
  d.returnValue = "";
  return new Promise((resolve) => {
    d.addEventListener("close", () => resolve(d.returnValue === "yes"), { once: true });
    d.showModal();
  });
}

// ---------- Photos ----------

function photoButtons(container, onFile) {
  for (const [label, capture] of [["Take photo", true], ["From library", false]]) {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    if (capture) input.capture = "environment";
    input.hidden = true;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = label;
    btn.onclick = () => input.click();
    input.onchange = () => { const f = input.files[0]; input.value = ""; if (f) onFile(f); };
    container.append(btn, input);
  }
}

const toJpeg = (canvas, quality) =>
  new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("encode failed"))), "image/jpeg", quality));

async function drawJpeg(bmp, edge, q) {
  const s = Math.min(1, edge / Math.max(bmp.width, bmp.height)); // never upscale
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * s);
  c.height = Math.round(bmp.height * s);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  return { blob: await toJpeg(c, q), width: c.width, height: c.height };
}

// Decoding with orientation applied and re-encoding drops EXIF (including GPS).
async function processPhoto(file, maxEdge, quality) {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const main = await drawJpeg(bmp, maxEdge, quality);
    const thumb = await drawJpeg(bmp, 320, 0.7);
    return { blob: main.blob, thumb: thumb.blob, width: main.width, height: main.height };
  } finally { bmp.close(); }
}

// The same 320 px thumbnail processPhoto makes; rejects on an undecodable image.
async function makeThumb(blob) {
  const bmp = await createImageBitmap(blob, { imageOrientation: "from-image" });
  try { return (await drawJpeg(bmp, 320, 0.7)).blob; } finally { bmp.close(); }
}

// "shared" | "cancelled" | "unsupported"; other errors throw. Fishing: file may be an array of Files (F4, F12).
async function shareFile(file) {
  const files = Array.isArray(file) ? file : [file];
  if (!navigator.canShare?.({ files })) return "unsupported";
  try {
    await navigator.share({ files });
    return "shared";
  } catch (e) {
    if (e.name === "AbortError") return "cancelled";
    throw e;
  }
}

async function saveToPhotos(blob, name) {
  const file = new File([blob], name, { type: blob.type || "image/jpeg" });
  try { if ((await shareFile(file)) !== "unsupported") return; } catch { /* fall through to manual save */ }
  const d = document.createElement("dialog");
  d.className = "photo-view";
  const img = document.createElement("img");
  const url = URL.createObjectURL(blob);
  img.src = url;
  img.alt = "Your photo";
  const p = document.createElement("p");
  p.textContent = "Press and hold the photo, then tap Save to Photos.";
  const form = document.createElement("form");
  form.method = "dialog";
  const close = document.createElement("button");
  close.textContent = "Close";
  form.append(close);
  d.append(img, p, form);
  d.addEventListener("close", () => { URL.revokeObjectURL(url); d.remove(); });
  document.body.append(d);
  d.showModal();
}

// ---------- Backup ----------

// One fixed name, so Save to Files in the same folder offers to replace the old file.
const backupFileName = () => `${APP_ID}-backup.json`;

const blobToDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

function dataUrlToBlob(url) {
  const comma = url.indexOf(",");
  const bin = atob(url.slice(comma + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: url.slice(5, url.indexOf(";")) });
}

// Built from one string per record so a big photo set never becomes one giant string.
// snapshot: keep exportOmit fields, and write every store with a blob field as [] (photos are never copied).
async function buildBackup(snapshot = false) {
  const exportedAt = new Date().toISOString();
  const parts = [`{"app":${JSON.stringify(APP_ID)},"format":${BACKUP_FORMAT},"exportedAt":${JSON.stringify(exportedAt)}`];
  for (const s of STORES.filter((s) => s.backup)) {
    const hasBlob = Object.values(s.fields ?? {}).some((t) => t.startsWith("blob"));
    const recs = snapshot && hasBlob ? [] : await getAll(s.name);
    parts.push(`,${JSON.stringify(s.name)}:[`);
    for (let i = 0; i < recs.length; i++) {
      const o = {};
      // shortcut: only top-level Blob fields are embedded; upgrade if a gift nests Blobs
      for (const [k, v] of Object.entries(recs[i])) {
        if (!snapshot && s.exportOmit?.includes(k)) continue;
        o[k] = v instanceof Blob ? await blobToDataUrl(v) : v;
      }
      parts.push((i ? "," : "") + JSON.stringify(o));
    }
    parts.push("]");
  }
  parts.push("}");
  return { blob: new Blob(parts, { type: "application/json" }), exportedAt };
}

const BAD_BACKUP = "This isn't a file saved from this app.";

// Walks a JPEG's marker segments up to the image data; fn(marker, offset) returns a value to stop with.
function jpegWalk(b, fn) {
  let i = 2;
  while (i + 4 < b.length) {
    if (b[i] !== 0xff) return;
    while (b[i + 1] === 0xff && i + 4 < b.length) i++;   // fill bytes
    const m = b[i + 1];
    if (m === 0xda || m === 0xd9) return;
    const len = (b[i + 2] << 8) | b[i + 3];
    if (len < 2) return;
    const r = fn(m, i);
    if (r) return r;
    i += 2 + len;
  }
}

// JPEG carrying metadata: APP1 (EXIF or XMP, so GPS can't ride in) or APP13 (IPTC).
const jpegHasExif = (b) => !!jpegWalk(b, (m) => m === 0xe1 || m === 0xed);

// [width, height] from the file header (PNG, WebP, JPEG), or null if it isn't one of those.
// Reads past the end throw, which callers treat as a rejection.
function imageSize(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const tag = (i, s) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));
  if (b[0] === 0x89 && tag(1, "PNG")) return [v.getUint32(16), v.getUint32(20)];
  if (tag(0, "RIFF") && tag(8, "WEBP")) {
    if (tag(12, "VP8 ")) return [v.getUint16(26, true) & 0x3fff, v.getUint16(28, true) & 0x3fff];
    if (tag(12, "VP8L")) { const x = v.getUint32(21, true); return [(x & 0x3fff) + 1, ((x >>> 14) & 0x3fff) + 1]; }
    if (tag(12, "VP8X")) return [(b[24] | (b[25] << 8) | (b[26] << 16)) + 1, (b[27] | (b[28] << 8) | (b[29] << 16)) + 1];
    return null;
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    return jpegWalk(b, (m, i) => (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m) ? [v.getUint16(i + 7), v.getUint16(i + 5)] : 0)) ?? null;
  }
  return null;
}

const MAX_IMAGE_PIXELS = 50e6;

// Rejects an unreadable header or oversized image before decoding it, then must decode (rejects otherwise).
// Plain metadata-free JPEGs pass through byte-for-byte; anything else is re-encoded through processPhoto, which strips metadata.
async function cleanImage(blob) {
  const b = new Uint8Array(await blob.arrayBuffer());
  const [w, h] = imageSize(b) ?? [];
  if (!(w > 0 && h > 0) || Math.max(w, h) > MAX_IMAGE_EDGE || w * h > MAX_IMAGE_PIXELS) throw 0;
  const bmp = await createImageBitmap(blob, { imageOrientation: "from-image" });
  const edge = Math.max(bmp.width, bmp.height);
  bmp.close();
  if (edge > MAX_IMAGE_EDGE) throw 0;
  if (b[0] === 0xff && b[1] === 0xd8 && !jpegHasExif(b)) return blob;
  return (await processPhoto(blob, MAX_IMAGE_EDGE, 0.9)).blob;
}

// type: "string" | "number" | "boolean" | "blob" | "array", with a trailing "?" when null/absent is allowed.
async function checkField(type, v) {
  const optional = type.endsWith("?");
  const t = optional ? type.slice(0, -1) : type;
  if (v === null && optional) return null;
  if (t === "array") { // elements are the gift's to check, in validateRecord
    if (!Array.isArray(v)) throw 0;
    return v;
  }
  if (t === "blob") {
    if (typeof v !== "string" || !IMG_DATA_URL.test(v)) throw 0;
    return cleanImage(dataUrlToBlob(v));
  }
  if (typeof v !== t || (t === "number" && !Number.isFinite(v))) throw 0;
  return v;
}

// Strict, all-or-nothing: returns { stores: { name: [records with Blobs restored] }, total } or throws.
async function parseBackup(text) {
  try {
    const d = JSON.parse(text);
    if (!d || typeof d !== "object" || Array.isArray(d) || d.app !== APP_ID ||
        !Number.isInteger(d.format) || d.format < 1 || d.format > BACKUP_FORMAT) throw 0;
    const stores = {};
    let total = 0;
    for (const s of STORES.filter((s) => s.backup)) {
      if (s.optional && !(s.name in d)) d[s.name] = [];
      if (!Array.isArray(d[s.name])) throw 0;
      stores[s.name] = [];
      for (const r of d[s.name]) {
        if (!r || typeof r !== "object" || Array.isArray(r) || typeof r.id !== "string" || !ID_RE.test(r.id)) throw 0;
        let rec = r;
        if (s.fields) {
          rec = { id: r.id };
          for (const [k, v] of Object.entries(r)) {
            if (k === "id") continue;
            if (!Object.hasOwn(s.fields, k)) throw 0;      // undeclared field
            rec[k] = await checkField(s.fields[k], v);
          }
          for (const [k, type] of Object.entries(s.fields)) if (!(k in rec) && !type.endsWith("?")) throw 0;
        }
        for (const k of ["createdAt", "updatedAt"]) if (typeof rec[k] === "string" && Date.parse(rec[k]) > Date.now() + 864e5) throw 0; // from the future
        if (!validateRecord(s.name, rec)) throw 0;
        stores[s.name].push(rec);
      }
      total += stores[s.name].length;
    }
    // A missing or unreadable exportedAt is not a reason to reject.
    const exportedAt = typeof d.exportedAt === "string" && !isNaN(Date.parse(d.exportedAt)) ? d.exportedAt : null;
    return { stores, total, exportedAt };
  } catch { throw new Error(BAD_BACKUP); }
}

// Fields and values equal, ignoring key order (nested values come from the same JSON, so their order matches).
const sameRecord = (a, b) => {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => k in b && JSON.stringify(a[k]) === JSON.stringify(b[k]));
};

const blobSource = (s) => Object.keys(s.fields ?? {}).find((k) => k !== "thumb" && s.fields[k].startsWith("blob"));

// Going back keeps photos added since, and never points at a photo that is gone. has(id): the photo is there.
function keepPhotos(r, old, has) {
  if (old.photoId && r.photoId !== old.photoId && !(r.photoId && has(r.photoId))) return { ...r, photoId: old.photoId };
  if (Array.isArray(r.photoIds) && old.photoIds?.length) {
    const kept = r.photoIds.filter(has);
    const all = [...kept, ...old.photoIds.filter((id) => !kept.includes(id))];
    return { ...r, photoIds: all.length > 10 ? old.photoIds : all };   // 10: fishing's limit, a longer list would be refused
  }
  return r;
}

// File import: a record is replaced only when its updatedAt is later.
// restore: the snapshot's version wins whatever its updatedAt (stamped now); records without updatedAt are only added.
async function planMerge({ stores, total, exportedAt }, restore = false) {
  const plan = { total, exportedAt, added: 0, updated: 0, same: 0, writes: [] };
  const now = new Date().toISOString();
  const photos = new Set(restore && STORES.some((s) => s.name === "photos") ? [...(stores.photos ?? []), ...(await getAll("photos"))].map((r) => r.id) : []);
  for (const [name, recs] of Object.entries(stores)) {
    const store = STORES.find((s) => s.name === name);
    const omit = store.exportOmit ?? [];
    const have = new Map((await getAll(name)).map((r) => [r.id, r]));
    for (const r of recs) {
      const old = have.get(r.id);
      if (!old) { plan.added++; plan.writes.push([name, restore && typeof r.updatedAt === "string" ? { ...r, updatedAt: now } : r]); continue; }
      let r2 = restore ? keepPhotos(r, old, (id) => photos.has(id)) : r;
      // Legacy welcome-message field (removed 2026-12-16): restoring the same text keeps its shown time.
      if (restore && name === "settings" && (r.welcome ?? null) === (old.welcome ?? null)) r2 = { ...r2, welcomeShownAt: old.welcomeShownAt ?? null };
      const newer = restore
        ? typeof r.updatedAt === "string" && !sameRecord(r2, old)
        : typeof r.updatedAt === "string" && typeof old.updatedAt === "string" && r.updatedAt > old.updatedAt;
      if (!newer) { plan.same++; continue; }
      plan.updated++;
      const rec = restore ? { ...r2, updatedAt: now } : { ...r };
      const src = blobSource(store);
      // an import never drops a field the file couldn't carry, except a thumb whose photo just changed (rebuilt below)
      for (const f of omit) if (!(f in rec) && f in old && !(f === "thumb" && rec[src] instanceof Blob)) rec[f] = old[f];
      plan.writes.push([name, rec]);
    }
  }
  return plan;
}

// Thumbnails for records about to be written whose store leaves "thumb" out of backups. Async work
// can't run inside the write transaction, so this runs first; any failure rejects the whole import.
async function rebuildThumbs(plan, progress = () => {}) {
  const jobs = [];
  for (const [name, r] of plan.writes) {
    const s = STORES.find((s) => s.name === name);
    if (!s.exportOmit?.includes("thumb") || r.thumb) continue;
    const src = blobSource(s);
    if (src && r[src] instanceof Blob) jobs.push([r, r[src]]);
  }
  try {
    for (let i = 0; i < jobs.length; i++) {
      progress(i + 1, jobs.length);
      jobs[i][0].thumb = await makeThumb(jobs[i][1]);
    }
  } catch { throw new Error(BAD_BACKUP); }
}

async function applyMerge(plan) {
  if (!plan.writes.length) return;
  try {
    const names = [...new Set(plan.writes.map(([n]) => n))];
    await run(names, "readwrite", (t) => { for (const [n, r] of plan.writes) t.objectStore(n).put(r); });
  } catch (e) { reportSaveError(); throw e; }
  lsSet("hasData", "1");
}


// ---------- Snapshots (automatic copies inside the app) ----------

let SNAPSHOT_DELAY_MS = 30000;   // test.html shortens this
const SNAPSHOT_KEEP = 20;
let snapTimer = null;
const withoutStamp = (t) => t.replace(/"exportedAt":"[^"]*"/, "");

// Never rejects: the user's own data was already saved, a snapshot is extra.
// Resolves true when a snapshot exists that matches the data now (including an unchanged one), false if it couldn't be made.
async function snapshotNow(note = null) {
  clearTimeout(snapTimer);
  snapTimer = null;
  try {
    const { blob, exportedAt } = await buildBackup(true);
    const text = await blob.text();
    const all = (await getAll("snapshots")).sort((a, b) => (a.savedAt < b.savedAt ? -1 : 1));
    if (all.length && withoutStamp(all[all.length - 1].text) === withoutStamp(text)) return true;
    const rec = { id: crypto.randomUUID(), savedAt: exportedAt, note, text };
    const write = (drop) => run("snapshots", "readwrite", (t) => {
      const os = t.objectStore("snapshots");
      for (const s of drop) os.delete(s.id);
      os.put(rec);
    });
    const excess = Math.max(0, all.length - (SNAPSHOT_KEEP - 1));
    try { await write(all.slice(0, excess)); }
    catch { await write(all.slice(0, excess + 1)); } // quota: drop one more old one and retry once
    if (!restoring && $("backup")?.hidden === false) renderSnapshots().catch(() => {});
    return true;
  } catch { return false; }
}

const NO_SAFETY_COPY = "Couldn't make a safety copy first, so nothing was changed. Free some space and try again.";
let restoring = false;

async function listSnapshots() {
  return (await getAll("snapshots")).sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1))
    .map(({ id, savedAt, note }) => ({ id, savedAt, note }));
}

const when = (iso) => new Date(iso).toLocaleString();

// "restored" | "cancelled" | "failed". ask is the confirm dialog (tests pass their own).
async function restoreSnapshot(id, ask = confirmBox) {
  setStatus("");
  let snap, plan;
  try {
    snap = await get("snapshots", id);
    plan = await planMerge(await parseBackup(snap.text), true);
  } catch { setStatus("This version can't be brought back."); return "failed"; }
  const msg = `Version from ${when(snap.savedAt)}: ${plan.added} to bring back, ${plan.updated} to change back, ${plan.same} unchanged. Anything added since stays.`;
  if (!(await ask(msg, "Go back", "Cancel"))) return "cancelled";
  restoring = true;
  try {
    if (!(await snapshotNow("Before restore"))) { setStatus(NO_SAFETY_COPY); return "failed"; }
    await applyMerge(plan);
  } catch { setStatus("Couldn't go back. Nothing was changed."); return "failed"; }
  finally { restoring = false; }
  markChanged();
  afterDataChange();
  setStatus("Went back.");
  return "restored";
}

function afterDataChange() {
  if ($("cleared")) $("cleared").hidden = true;
  window.dispatchEvent(new Event("shell-data-changed"));
}

// Hidden with a change pending: iOS may end the app, so take the snapshot now.
document.addEventListener("visibilitychange", () => { if (document.hidden && snapTimer) snapshotNow(); });

// ---------- Settings record ----------

// get + put on the settings record in one transaction, keeping every field a gift keeps there.
// change(current) returns the record to write, or null for no write. Resolves the record as it ends up.
async function writeSettings(change) {
  let out;
  try {
    await run("settings", "readwrite", (t) => {
      const os = t.objectStore("settings");
      const g = os.get("settings");
      g.onsuccess = () => {
        const cur = g.result ?? { id: "settings" };
        const next = change(cur);
        out = next ?? cur;
        if (next) os.put(next);
      };
    });
  } catch (e) { reportSaveError(); throw e; }
  return out;
}

// ---------- First-open tour ----------
// The app defines tourCards() → [{ title, text, art?: [path d, ...], body?: Node, onClose?() }]; a "!" before a
// path's d marks it as the accent stroke. Shown once on the first open; Settings → Show the tour again.

function tourArt(paths) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 200 150");
  svg.setAttribute("aria-hidden", "true");
  for (const d of paths) {
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", d.replace(/^!/, ""));
    if (d.startsWith("!")) path.setAttribute("class", "accent");
    svg.append(path);
  }
  return svg;
}

let touring = null;

// Resolves when the tour closes (Done, Skip or Escape); every way out records it as seen.
function showTour(cards) {
  if (touring) return touring;
  if (!cards?.length) return Promise.resolve();
  const make = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const box = make("dialog", "tour");
  box.setAttribute("aria-label", "Tour");
  const skip = make("button", "tour-skip", "Skip");
  const next = make("button", "primary tour-next");
  skip.type = next.type = "button";
  const track = make("div", "tour-track");
  const slides = cards.map((c, n) => {
    const s = make("div", "tour-card");
    s.setAttribute("role", "group");
    s.setAttribute("aria-label", `${n + 1} of ${cards.length}`);
    if (c.art) { const a = make("div", "tour-art"); a.append(tourArt(c.art)); s.append(a); }
    const h = make("h2", null, c.title);
    h.tabIndex = -1;
    s.append(h, make("p", null, c.text));
    if (c.body) s.append(c.body);
    return s;
  });
  track.append(...slides);
  const dots = make("div", "tour-dots");
  dots.setAttribute("aria-hidden", "true");
  const dotEls = cards.map(() => make("span"));
  dots.append(...dotEls);
  const foot = make("div", "tour-foot");
  foot.append(dots, next);
  box.append(skip, track, foot);
  let i = -1;
  const show = (k) => {
    if (k === i) return;
    i = k;
    slides.forEach((s, j) => { s.inert = j !== k; });
    dotEls.forEach((d, j) => d.classList.toggle("on", j === k));
    next.textContent = k === cards.length - 1 ? "Done" : "Next";
  };
  // Read the card once scrolling settles: mid-animation positions would undo a fast Next.
  let settle;
  track.addEventListener("scroll", () => {
    clearTimeout(settle);
    settle = setTimeout(() => show(Math.min(cards.length - 1, Math.max(0, Math.round(track.scrollLeft / track.clientWidth)))), 120);
  }, { passive: true });
  const go = (k) => {
    const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollTo({ left: k * track.clientWidth, behavior: smooth ? "smooth" : "auto" });
    show(k);
    slides[k].querySelector("h2").focus({ preventScroll: true });
  };
  document.body.append(box);
  show(0);
  box.showModal();
  slides[0].querySelector("h2").focus({ preventScroll: true });
  touring = new Promise((resolve) => {
    const done = () => {
      try { lsSet("tourSeen", "1"); } catch {} // storage blocked: still close; the tour shows again next open
      box.close();
      box.remove();
      touring = null;
      for (const c of cards) c.onClose?.();
      resolve();
    };
    skip.onclick = done;
    box.addEventListener("cancel", (e) => { e.preventDefault(); done(); });
    next.onclick = () => (i < cards.length - 1 ? go(i + 1) : done());
  });
  return touring;
}

// ---------- Your data: save for a new phone, bring in, undo ----------

let pendingBackup = null;

function setStatus(msg) { const s = $("backup-status"); if (s) s.textContent = msg; }

let unsavedPhotoCount = 0;   // fishing F12: app.js keeps this current; 10+ shows the photo reminder
let reminderDismissed = false;

function refreshBanners() {
  if (!$("reminder")) return;
  $("reminder").hidden = reminderDismissed || unsavedPhotoCount < 10;
  $("reminder-photos").textContent = `${unsavedPhotoCount} photos not saved to Photos yet`;
}

// A change restarts the snapshot timer, so a burst of changes gives one snapshot.
function markChanged() {
  clearTimeout(snapTimer);
  snapTimer = setTimeout(snapshotNow, SNAPSHOT_DELAY_MS);
}

// UI-free: "saved" | "cancelled" | "ready" | "failed". "ready" = iOS dropped the tap's permission
// while building; the caller shows a Share the file button that calls shareReadyBackup().
async function saveBackup() {
  try {
    const { blob } = await buildBackup();
    pendingBackup = new File([blob], backupFileName(), { type: "application/json" });
  } catch { return "failed"; }
  return shareReadyBackup();
}

async function shareReadyBackup() {
  let r;
  try { r = await shareFile(pendingBackup); }
  catch (e) { return e.name === "NotAllowedError" ? "ready" : "failed"; }
  if (r === "cancelled") return "cancelled";
  if (r === "unsupported") {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(pendingBackup);
    a.download = pendingBackup.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  return "saved";
}

const SAVE_MESSAGES = {
  saved: "File saved. On the new phone, install the app, open Settings and tap Bring in.",
  cancelled: "",
  ready: "The file is ready.",
  failed: "Couldn't make the file. The phone may be out of memory. Nothing was changed."
};

async function exportBackup(share = false) {
  const btns = [$("export-btn"), $("share-backup-btn")];
  btns.forEach((b) => { b.disabled = true; });
  $("share-backup-btn").hidden = true;
  setStatus(share ? "" : "Preparing the file...");
  const r = await (share ? shareReadyBackup() : saveBackup());
  $("share-backup-btn").hidden = r !== "ready";
  setStatus(SAVE_MESSAGES[r]);
  btns.forEach((b) => { b.disabled = false; });
}

let importing = false;

async function importBackupFile(file) {
  if (importing) return;
  importing = true;
  const btn = $("import-btn");
  btn.disabled = true;
  try {
    if (file.size > MAX_IMPORT_BYTES) setStatus(BAD_BACKUP);
    else await runImport(await file.text());
  } finally { importing = false; btn.disabled = false; }
}

const previewText = (plan) => {
  const saved = plan.exportedAt ? `Saved ${when(plan.exportedAt)}.` : "Saved: unknown.";
  return `${saved} This file has ${plan.total} record${plan.total === 1 ? "" : "s"}: ${plan.added} new, ${plan.updated} updated, ${plan.same} already here.`;
};

// "imported" | "cancelled" | "rejected" | "failed". ask is the confirm dialog (tests pass their own).
async function runImport(text, ask = confirmBox) {
  setStatus("");
  let plan;
  try { plan = await parseBackup(text); } catch { setStatus(BAD_BACKUP); return "rejected"; }
  try { plan = await planMerge(plan); } catch { setStatus("Couldn't read the saved data. Nothing was changed."); return "failed"; }
  if (!(await ask(previewText(plan), "Bring in", "Cancel"))) return "cancelled";
  try { await rebuildThumbs(plan, (n, m) => setStatus(`Preparing photos ${n} of ${m}`)); }
  catch { setStatus(BAD_BACKUP); return "rejected"; }
  try {
    if (!(await snapshotNow("Before import"))) { setStatus(NO_SAFETY_COPY); return "failed"; }
    await applyMerge(plan);
  } catch { setStatus("Couldn't bring it in. Nothing was changed."); return "failed"; }
  markChanged();   // a copy of what came in, so the first mistake after it can be undone
  afterDataChange();
  setStatus(`Brought in: ${plan.added} new, ${plan.updated} updated.`);
  return "imported";
}

// Notes are stored data (older snapshots have them); shown in the new words.
const NOTE_NAMES = { "Before import": "before bringing in", "Before restore": "before going back", "After round": "after a round" };

async function renderSnapshots() {
  const list = $("snapshot-list");
  const snaps = await listSnapshots();
  list.replaceChildren(...snaps.map((s) => {
    const li = document.createElement("li");
    const p = document.createElement("p");
    p.textContent = when(s.savedAt) + (s.note ? ` (${NOTE_NAMES[s.note] ?? s.note})` : "");
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = "Go back";
    b.setAttribute("aria-label", "Go back to " + p.textContent);
    b.onclick = async () => {
      list.querySelectorAll("button").forEach((x) => { x.disabled = true; });
      await restoreSnapshot(s.id);
      renderSnapshots();
    };
    li.append(p, b);
    return li;
  }));
  $("snapshot-empty").hidden = snaps.length > 0;
}

async function renderBackupScreen() {
  if (!$("snapshot-list")) return; // test.html has no Settings screen
  $("persist-warning").hidden = persistGranted;
  try {
    const { usage } = await navigator.storage.estimate();
    $("storage-used").textContent = usage < 1e6 ? "Less than 1 MB used" : `About ${Math.round(usage / 1e6)} MB used`;
  } catch { $("storage-used").textContent = ""; }
  renderSnapshots().catch(() => { $("snapshot-empty").hidden = false; });
}

function openBackup() {
  $("app").hidden = true;
  $("backup").hidden = false;
  renderBackupScreen();
  $("backup-title").focus();
  scrollTo(0, 0);
}

function closeBackup() {
  $("backup").hidden = true;
  $("app").hidden = false;
}

// Returns false (after showing a full-screen message) if the app can't store data here.
async function initShell() {
  // Relative path keeps the scope at this folder; never widen it.
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
  const standalone = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
  // A browser tab only installs the app: no data is ever stored there (iOS keeps a tab's storage apart
  // from the home-screen app's). localhost shows the app so it can be tested on a computer.
  if (!standalone && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
    $("install").hidden = false;
    $(/CriOS\//.test(navigator.userAgent) ? "steps-chrome" : "steps-safari").hidden = false;   // Chrome on iPhone: Share is in its address bar
    $("banners").hidden = true;
    $("app").hidden = true;
    return false;
  }
  for (const b of document.querySelectorAll("[data-dismiss]")) {
    b.onclick = () => {
      b.closest(".banner").hidden = true;
      if (b.closest("#reminder")) reminderDismissed = true;
    };
  }
  try { await openDb(); }
  catch {
    $("fatal").hidden = false;
    $("app").hidden = true;
    return false;
  }
  await requestPersist();

  $("export-btn").onclick = () => exportBackup();
  $("share-backup-btn").onclick = () => exportBackup(true);
  const picker = $("import-input");
  $("import-btn").onclick = () => picker.click();
  // Open the Backup screen first so import errors show up where the user is looking.
  $("cleared-btn").onclick = () => { openBackup(); picker.click(); };
  picker.onchange = () => { const f = picker.files[0]; picker.value = ""; if (f) importBackupFile(f); };
  $("backup-close").onclick = closeBackup;
  const cards = () => (typeof tourCards === "function" ? tourCards() : []);
  if ($("tour-again")) $("tour-again").onclick = () => { if (!touring) showTour(cards()); }; // a double tap must not build a second key card

  if (lsGet("hasData")) {
    const counts = await Promise.all(STORES.filter((s) => s.backup).map((s) => getAll(s.name)));
    // Everything deleted by hand leaves automatic copies behind; a phone that cleared the data takes those too.
    $("cleared").hidden = !counts.every((a) => a.length === 0) || (await getAll("snapshots")).length > 0;
  }
  // Settings jump row: underline the word for the part on screen.
  const jump = document.querySelector(".jump");
  if (jump) {
    const links = [...jump.querySelectorAll("a")].map((a) => [a, document.getElementById(a.hash.slice(1))]).filter(([, t]) => t);
    const mark = () => {
      if ($("backup").hidden) return;
      const el = document.scrollingElement, line = innerHeight * 0.25;
      // the last part that reached the top quarter; at the very bottom, the last part (it can't scroll that high)
      let cur = links.filter(([, t]) => t.getBoundingClientRect().top <= line).pop() ?? links[0];
      if (el.scrollTop + innerHeight >= el.scrollHeight - 2 && el.scrollTop > 0) cur = links[links.length - 1];
      for (const [a] of links) a.setAttribute("aria-current", String(a === cur[0]));
      const a = cur[0];
      if (a.offsetLeft < jump.scrollLeft || a.offsetLeft + a.offsetWidth > jump.scrollLeft + jump.clientWidth) jump.scrollLeft = a.offsetLeft - 16;
    };
    addEventListener("scroll", mark, { passive: true });
    for (const [a, t] of links) a.onclick = (e) => { // no #hash history entries
      e.preventDefault();
      t.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    };
    $("backup").addEventListener("transitionend", mark);
    new MutationObserver(mark).observe($("backup"), { attributes: true, attributeFilter: ["hidden"] });
  }
  if (!lsGet("tourSeen")) showTour(cards());   // not awaited: the app draws underneath
  return true;
}

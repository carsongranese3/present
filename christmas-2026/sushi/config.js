// The one place this gift sets its id and settings. Everything else derives names from APP_ID.
const APP_ID = "christmas-2026-sushi";
const DB_VERSION = 1;                // new database; a store added after release needs a bump and optional: true
const STORES = [                     // IndexedDB object stores, all keyPath "id"
  // fields: every field except id, with its type: "string" | "number" | "boolean" | "blob" (image) | "array" (any JSON array),
  // "?" suffix = may be null or absent. Import rejects the whole file on any other field or type.
  // exportOmit: [field, ...] = left out of every exported record; "thumb" is rebuilt from the photo on import.
  { name: "places", indexes: [], backup: true, fields: {
      osmId: "string?", name: "string", address: "string?", city: "string?", lat: "number?", lng: "number?",
      note: "string?", createdAt: "string", updatedAt: "string" } },
  { name: "visits", indexes: [], backup: true, fields: {
      placeId: "string", date: "string", items: "array", with: "string?", price: "number?", omakase: "boolean",
      note: "string?", createdAt: "string", updatedAt: "string" } },
  { name: "kinds", indexes: [], backup: true,       // custom kinds only; the 62 built-in ones are in catalog.js
    fields: { group: "string", name: "string", createdAt: "string", updatedAt: "string" } },
  { name: "photos", indexes: ["visitId"], backup: true, exportOmit: ["thumb"],
    fields: { visitId: "string", kindId: "string?", blob: "blob", thumb: "blob?", createdAt: "string" } },
  { name: "settings", indexes: [], backup: true, fields: {   // welcome* = the shell's old welcome message
      hidden: "array?", welcome: "string?", welcomeShownAt: "string?", updatedAt: "string" } },
  { name: "draft", indexes: [], backup: false },     // the half-finished visit, its new photos as their own records
  { name: "snapshots", indexes: [], backup: false }  // automatic copies; never in a backup file
];
const BACKUP_FORMAT = 1;
const LIMITS = { name: 80, city: 80, kind: 60, with: 200, note: 1000, itemNote: 500, items: 100, price: 100000, photos: 6 };

// Extra checks beyond the field types. Ids are already limited to 1-64 chars of A-Z a-z 0-9 _ - by the shell.
function validateRecord(storeName, r) {
  if (!r || typeof r !== "object") return false;
  const nn = (v) => v === null || v === undefined;
  const iso = (v) => typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(v) && !isNaN(Date.parse(v));
  const id = (v) => typeof v === "string" && /^[\w-]{1,64}$/.test(v);
  const text = (v, lo, hi) => typeof v === "string" && v.trim().length >= lo && v.length <= hi;
  const opt = (v, hi) => nn(v) || text(v, 0, hi);
  const num = (v, lo, hi) => typeof v === "number" && v >= lo && v <= hi;
  if (storeName === "places") {
    return text(r.name, 1, LIMITS.name) && opt(r.osmId, 40) && opt(r.address, 200) && opt(r.city, LIMITS.city) && opt(r.note, LIMITS.note) &&
      nn(r.lat) === nn(r.lng) && (nn(r.lat) || (num(r.lat, -90, 90) && num(r.lng, -180, 180))) && iso(r.createdAt) && iso(r.updatedAt);
  }
  if (storeName === "visits") {
    return id(r.placeId) && realDate(r.date) && Date.parse(r.date) <= Date.now() + 2 * 864e5 &&   // not in the future, with slack for time zones
      Array.isArray(r.items) && r.items.length >= 1 && r.items.length <= LIMITS.items &&
      r.items.every((it) => it && typeof it === "object" && Object.keys(it).every((k) => ["kindId", "rating", "note"].includes(k)) &&
        id(it.kindId) && opt(it.note, LIMITS.itemNote) && (nn(it.rating) || (num(it.rating, 1, 5) && Number.isInteger(it.rating * 2)))) &&
      opt(r.with, LIMITS.with) && (nn(r.price) || num(r.price, 0, LIMITS.price)) && typeof r.omakase === "boolean" && opt(r.note, LIMITS.note) &&
      iso(r.createdAt) && iso(r.updatedAt);
  }
  if (storeName === "kinds") {
    return /^my-[0-9a-f-]{36}$/.test(r.id) && GROUPS.some((g) => g.id === r.group) && text(r.name, 1, LIMITS.kind) && iso(r.createdAt) && iso(r.updatedAt);
  }
  if (storeName === "photos") return id(r.visitId) && (nn(r.kindId) || id(r.kindId)) && r.blob instanceof Blob && iso(r.createdAt);
  if (storeName === "settings") {
    const w = r.welcome;
    return r.id === "settings" && iso(r.updatedAt) &&
      (nn(r.hidden) || (Array.isArray(r.hidden) && r.hidden.length <= 10000 && r.hidden.every((v) => text(v, 1, 40)))) &&
      (w == null || (typeof w === "string" && w === w.trim() && w.length >= 1 && w.length <= 2000)) &&
      (r.welcomeShownAt == null || iso(r.welcomeShownAt));
  }
  return false;
}

// "2026-02-30" and the like are not dates.
function realDate(s) {
  if (typeof s !== "string" || !/^\d{4}-\d\d-\d\d$/.test(s)) return false;
  const t = Date.parse(s + "T00:00:00Z");
  return !isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
}

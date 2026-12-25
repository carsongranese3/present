// The one place this gift sets its id and settings. Everything else derives names from APP_ID.
const APP_ID = "christmas-2026-bucketlist";
const DB_VERSION = 1;                // new database; a store added after release needs a bump and optional: true
const STORES = [                     // IndexedDB object stores, all keyPath "id"
  // fields: every field except id, with its type: "string" | "number" | "boolean" | "blob" (image) | "array" (any JSON array),
  // "?" suffix = may be null or absent. Import rejects the whole file on any other field or type.
  // exportOmit: [field, ...] = left out of every exported record; "thumb" is rebuilt from the photo on import.
  { name: "items", indexes: [], backup: true, fields: {   // custom items only; the built-in ones are in catalog.json
      name: "string", city: "string?", address: "string?", lat: "number?", lng: "number?", about: "string?", note: "string?",
      fromAI: "boolean", createdAt: "string", updatedAt: "string" } },
  { name: "lists", indexes: [], backup: true, fields: {   // custom lists, and what was added to a built-in one (its id, no name)
      name: "string?", itemIds: "array", createdAt: "string", updatedAt: "string" } },
  { name: "picks", indexes: [], backup: true, fields: { listId: "string?", createdAt: "string" } },
  { name: "dones", indexes: [], backup: true, fields: { date: "string?", rating: "number?", note: "string?", createdAt: "string", updatedAt: "string" } },
  { name: "people", indexes: [], backup: true, fields: { names: "array", updatedAt: "string" } },
  { name: "trips", indexes: [], backup: true, fields: {
      name: "string?", stops: "array", itemIds: "array", miles: "number", start: "string?", end: "string?", createdAt: "string", updatedAt: "string" } },
  { name: "photos", indexes: ["itemId"], backup: true, exportOmit: ["thumb"],
    fields: { itemId: "string", blob: "blob", thumb: "blob?", main: "boolean", createdAt: "string" } },
  { name: "settings", indexes: [], backup: true, fields: {   // welcome* = the shell's old welcome message
      finished: "array?", welcome: "string?", welcomeShownAt: "string?", updatedAt: "string" } },
  { name: "draft", indexes: [], backup: false },     // the half-finished entry
  { name: "snapshots", indexes: [], backup: false }  // automatic copies; never in a backup file
];
const BACKUP_FORMAT = 1;
const LIMITS = { item: 100, list: 60, city: 80, address: 200, about: 200, note: 1000, person: 40, people: 20, ids: 500, photos: 6, stops: 20, trip: 60, finished: 1000 };
const MILES = [10, 30, 60, 100];

// Extra checks beyond the field types. Ids are already limited to 1-64 chars of A-Z a-z 0-9 _ - by the shell.
function validateRecord(storeName, r) {
  if (!r || typeof r !== "object") return false;
  const nn = (v) => v === null || v === undefined;
  const iso = (v) => typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(v) && !isNaN(Date.parse(v));
  const id = (v) => typeof v === "string" && /^[\w-]{1,64}$/.test(v);
  const mine = (v) => /^my-[0-9a-f-]{36}$/.test(v);
  const text = (v, lo, hi) => typeof v === "string" && v.trim().length >= lo && v.length <= hi;
  const opt = (v, hi) => nn(v) || text(v, 0, hi);
  const num = (v, lo, hi) => typeof v === "number" && v >= lo && v <= hi;
  const ids = (v, most) => Array.isArray(v) && v.length <= most && v.every(id) && new Set(v).size === v.length;
  const past = (v) => realDate(v) && Date.parse(v) <= Date.now() + 2 * 864e5;   // not in the future, with slack for time zones
  if (storeName === "items") {
    return mine(r.id) && text(r.name, 1, LIMITS.item) && opt(r.city, LIMITS.city) && opt(r.address, LIMITS.address) && opt(r.about, LIMITS.about) && opt(r.note, LIMITS.note) &&
      nn(r.lat) === nn(r.lng) && (nn(r.lat) || (num(r.lat, -90, 90) && num(r.lng, -180, 180))) && iso(r.createdAt) && iso(r.updatedAt);
  }
  if (storeName === "lists") return (mine(r.id) ? text(r.name, 1, LIMITS.list) : /^list-/.test(r.id) && nn(r.name)) && ids(r.itemIds, LIMITS.ids) && iso(r.createdAt) && iso(r.updatedAt);
  if (storeName === "picks") return (nn(r.listId) || id(r.listId)) && iso(r.createdAt);
  if (storeName === "dones") {
    return (nn(r.date) || past(r.date)) && (nn(r.rating) || (num(r.rating, 1, 5) && Number.isInteger(r.rating * 2))) && opt(r.note, LIMITS.note) && iso(r.createdAt) && iso(r.updatedAt);
  }
  if (storeName === "people") return Array.isArray(r.names) && r.names.length >= 1 && r.names.length <= LIMITS.people && r.names.every((n) => text(n, 1, LIMITS.person)) && iso(r.updatedAt);
  if (storeName === "trips") {
    return mine(r.id) && (nn(r.name) || text(r.name, 1, LIMITS.trip)) && ids(r.itemIds, LIMITS.ids) && MILES.includes(r.miles) &&
      Array.isArray(r.stops) && r.stops.length >= 1 && r.stops.length <= LIMITS.stops &&
      r.stops.every((s) => s && typeof s === "object" && Object.keys(s).every((k) => ["name", "lat", "lng"].includes(k)) && text(s.name, 1, LIMITS.city) && num(s.lat, -90, 90) && num(s.lng, -180, 180)) &&
      (nn(r.start) || realDate(r.start)) && (nn(r.end) || (realDate(r.end) && (nn(r.start) || r.end >= r.start))) && iso(r.createdAt) && iso(r.updatedAt);
  }
  if (storeName === "photos") return id(r.itemId) && r.blob instanceof Blob && iso(r.createdAt);
  if (storeName === "settings") {
    const w = r.welcome;
    return r.id === "settings" && iso(r.updatedAt) && (nn(r.finished) || ids(r.finished, LIMITS.finished)) &&
      (w == null || (typeof w === "string" && w === w.trim() && w.length >= 1 && w.length <= 2000)) && (r.welcomeShownAt == null || iso(r.welcomeShownAt));
  }
  return false;
}

// "2026-02-30" and the like are not dates.
function realDate(s) {
  if (typeof s !== "string" || !/^\d{4}-\d\d-\d\d$/.test(s)) return false;
  const t = Date.parse(s + "T00:00:00Z");
  return !isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
}

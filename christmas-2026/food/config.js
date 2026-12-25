// The one place this gift sets its id and settings. Everything else derives names from APP_ID.
const APP_ID = "christmas-2026-food";
const DB_VERSION = 1;                // new database; a store added after release needs a bump and optional: true
const STORES = [                     // IndexedDB object stores, all keyPath "id"
  // fields: every field except id, with its type: "string" | "number" | "boolean" | "blob" (image) | "array" (any JSON array),
  // "?" suffix = may be null or absent. Import rejects the whole file on any other field or type.
  // exportOmit: [field, ...] = left out of every exported record (each must be declared "?"); not applied to snapshots.
  //   Listing "thumb" also makes import rebuild a missing thumb from the store's first other blob field.
  { name: "places", indexes: [], backup: true, fields: {
      name: "string", address: "string?", city: "string?", lat: "number?", lng: "number?", cuisines: "array",
      price: "number?", ways: "array", moods: "array", usual: "array",
      want: "boolean", wantFrom: "string?", wantWhy: "string?", closed: "boolean", note: "string?",
      createdAt: "string", updatedAt: "string" } },
  { name: "dishes", indexes: [], backup: true, fields: {
      placeId: "string", name: "string", verdict: "string?", createdAt: "string", updatedAt: "string" } },
  { name: "meals", indexes: [], backup: true, fields: {
      placeId: "string", date: "string", way: "string", items: "array", rating: "number?", price: "number?", note: "string?",
      createdAt: "string", updatedAt: "string" } },
  { name: "lists", indexes: [], backup: true, fields: {   // Best of lists (V2); in the schema now so V2 needs no upgrade
      name: "string", dishIds: "array", createdAt: "string", updatedAt: "string" } },
  { name: "photos", indexes: ["mealId"], backup: true, exportOmit: ["thumb"], fields: {
      mealId: "string", dishId: "string?", blob: "blob", thumb: "blob?", createdAt: "string" } },
  { name: "settings", indexes: [], backup: true, fields: {
      welcome: "string?", welcomeShownAt: "string?", updatedAt: "string" } },
  { name: "draft", indexes: [], backup: false },           // the half-finished meal and its photos
  { name: "snapshots", indexes: [], backup: false }        // automatic copies; never in a backup file
];
const BACKUP_FORMAT = 1;

const WAYS = [["in", "Eat in"], ["takeout", "Takeout"], ["delivery", "Delivery"]];
const MOODS = ["Comfort", "Quick", "Healthy", "Treat", "Date night", "Sit and stay"];
// Longest text each field takes; the forms use the same numbers.
const MAX = { name: 80, address: 200, city: 80, cuisine: 40, changes: 200, itemNote: 200, wantFrom: 80, wantWhy: 280, note: 1000, listName: 40, photos: 6 };

// A real calendar day written YYYY-MM-DD.
function isDay(v) {
  if (typeof v !== "string" || !/^\d{4}-\d\d-\d\d$/.test(v)) return false;
  const d = new Date(v + "T00:00:00Z");
  return !isNaN(d) && d.toISOString().slice(0, 10) === v;
}

// Extra checks beyond the field types (specs/christmas-2026-food.md, Data model). Unknown store -> false.
function validateRecord(storeName, r) {
  if (!r || typeof r !== "object") return false;
  const nn = (v) => v === null || v === undefined;
  const iso = (v) => typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(v) && !isNaN(Date.parse(v));
  const id = (v) => typeof v === "string" && /^[\w-]{1,64}$/.test(v);
  const text = (v, hi) => typeof v === "string" && v.trim().length >= 1 && v.length <= hi;
  const optText = (v, hi) => nn(v) || (typeof v === "string" && v.length <= hi);
  const num = (v, lo, hi) => nn(v) || (v >= lo && v <= hi);
  const unique = (a) => new Set(a).size === a.length;
  const subset = (a, allowed) => a.every((v) => allowed.includes(v)) && unique(a);
  const obj = (v, ...keys) => !!v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).every((k) => keys.includes(k));
  const stamps = () => iso(r.createdAt) && iso(r.updatedAt);
  if (storeName === "places") {
    return text(r.name, MAX.name) && optText(r.address, MAX.address) && optText(r.city, MAX.city) &&
      nn(r.lat) === nn(r.lng) && num(r.lat, -90, 90) && num(r.lng, -180, 180) &&
      r.cuisines.length <= 20 && r.cuisines.every((c) => text(c, MAX.cuisine)) &&
      (nn(r.price) || [1, 2, 3, 4].includes(r.price)) && subset(r.ways, WAYS.map(([k]) => k)) && subset(r.moods, MOODS) &&
      r.usual.every((u) => obj(u, "dishId", "changes") && id(u.dishId) && optText(u.changes, MAX.changes)) && unique(r.usual.map((u) => u.dishId)) &&
      optText(r.wantFrom, MAX.wantFrom) && optText(r.wantWhy, MAX.wantWhy) && optText(r.note, MAX.note) && stamps();
  }
  if (storeName === "dishes") {
    return id(r.placeId) && text(r.name, MAX.name) && (nn(r.verdict) || r.verdict === "again" || r.verdict === "never") && stamps();
  }
  if (storeName === "meals") {
    return id(r.placeId) && isDay(r.date) && Date.parse(r.date) <= Date.now() + 2 * 864e5 &&   // not in the future, with slack for time zones
      WAYS.some(([k]) => k === r.way) &&
      r.items.every((i) => obj(i, "dishId", "note") && id(i.dishId) && optText(i.note, MAX.itemNote)) &&
      (nn(r.rating) || (r.rating >= 1 && r.rating <= 5 && Number.isInteger(r.rating * 2))) &&
      num(r.price, 0, 1e6) && optText(r.note, MAX.note) && stamps();
  }
  if (storeName === "lists") {
    return text(r.name, MAX.listName) && r.dishIds.every(id) && unique(r.dishIds) && stamps();
  }
  if (storeName === "photos") {
    return id(r.mealId) && (nn(r.dishId) || id(r.dishId)) && r.blob instanceof Blob && iso(r.createdAt);
  }
  if (storeName === "settings") {
    const w = r.welcome;
    return r.id === "settings" && iso(r.updatedAt) &&
      (w == null || (typeof w === "string" && w === w.trim() && w.length >= 1 && w.length <= 2000)) &&
      (r.welcomeShownAt == null || iso(r.welcomeShownAt));
  }
  return false;
}

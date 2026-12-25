// The one place this gift sets its id and settings. Everything else derives names from APP_ID.
// Data model: specs/christmas-2026-cooking.md "Data model".
const APP_ID = "christmas-2026-cooking";
const DB_VERSION = 1;
const STORES = [                     // IndexedDB object stores, all keyPath "id"; field types as in specs/shell.md
  { name: "recipes", indexes: [], backup: true, fields: {
      title: "string", description: "string", category: "string?", cuisine: "string",
      minutes: "number?", servings: "number?", ingredients: "array", steps: "array",
      photoId: "string?", favorite: "boolean", sourceUrl: "string?", sourceCaption: "string?",
      importedAt: "string?", createdAt: "string", updatedAt: "string" } },
  { name: "photos", indexes: [], backup: true, exportOmit: ["thumb"],
    fields: { blob: "blob", thumb: "blob?", width: "number", height: "number", createdAt: "string" } },
  { name: "cooks", indexes: [], backup: true, fields: {
      recipeId: "string", title: "string", cookedAt: "string", rating: "number?", note: "string",
      nextTime: "string", photoId: "string?", createdAt: "string", updatedAt: "string" } },
  { name: "settings", indexes: [], backup: true, fields: {
      welcome: "string?", welcomeShownAt: "string?", importNoticeSeenAt: "string?", updatedAt: "string" } },
  { name: "snapshots", indexes: [], backup: false }
];
const BACKUP_FORMAT = 1;
// Free-tier Flash model with video input (checked 2026-12-14, docs/decisions.md). The recipient can't change it.
const GEMINI_MODEL = "gemini-3.1-flash-lite";
// Tried in order for the recipe import: when one is slow, overloaded (503), out of its own free quota (429) or retired
// (404), the next gets the same uploaded video (the cookbook project's chain). testKey lists models, so it checks no one model.
const GEMINI_MODELS = [GEMINI_MODEL, "gemini-3.5-flash", "gemini-3-flash-preview", "gemini-2.5-flash", "gemini-2.5-flash-lite"];
const MAX_VIDEO_MB = 200;

const CATEGORIES = ["breakfast", "lunch", "dinner", "side", "dessert", "snack", "drink", "other"];

// Extra checks beyond the field types (spec, validateRecord). Ids are already limited to
// 1-64 chars of A-Z a-z 0-9 _ - by the shell. Unknown store -> false.
function validateRecord(storeName, r) {
  if (!r || typeof r !== "object") return false;
  const nn = (v) => v === null || v === undefined;
  const iso = (v) => typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(v) && !isNaN(Date.parse(v));
  const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const idOk = (v) => nn(v) || (typeof v === "string" && /^[\w-]{1,64}$/.test(v));
  const text = (v, lo, hi) => typeof v === "string" && v.trim().length >= lo && v.length <= hi;
  const keys = (o, allowed) => o && typeof o === "object" && !Array.isArray(o) && Object.keys(o).every((k) => allowed.includes(k));
  if (storeName === "recipes") {
    const ingOk = (i) => keys(i, ["name", "qty"]) && text(i.name, 1, 120) && text(i.qty, 0, 40);
    const stepOk = (s) => keys(s, ["text", "timer"]) && text(s.text, 1, 1000) && (nn(s.timer) || int(s.timer, 1, 86400));
    return text(r.title, 1, 120) && text(r.description, 0, 400) && (nn(r.category) || CATEGORIES.includes(r.category)) &&
      text(r.cuisine, 0, 40) && (nn(r.minutes) || int(r.minutes, 1, 2880)) && (nn(r.servings) || int(r.servings, 1, 100)) &&
      Array.isArray(r.ingredients) && r.ingredients.length <= 80 && r.ingredients.every(ingOk) &&
      Array.isArray(r.steps) && r.steps.length <= 60 && r.steps.every(stepOk) &&
      idOk(r.photoId) && typeof r.favorite === "boolean" &&
      (nn(r.sourceUrl) || (text(r.sourceUrl, 1, 500) && /^https?:\/\/\S+$/i.test(r.sourceUrl))) &&
      (nn(r.sourceCaption) || text(r.sourceCaption, 1, 6000)) &&
      (nn(r.importedAt) || iso(r.importedAt)) && iso(r.createdAt) && iso(r.updatedAt);
  }
  if (storeName === "photos") {
    return r.blob instanceof Blob && int(r.width, 1, 8192) && int(r.height, 1, 8192) && iso(r.createdAt);
  }
  if (storeName === "cooks") {
    return typeof r.recipeId === "string" && idOk(r.recipeId) && text(r.title, 1, 120) && iso(r.cookedAt) &&
      (nn(r.rating) || int(r.rating, 1, 5)) && text(r.note, 0, 1000) && text(r.nextTime, 0, 500) &&
      idOk(r.photoId) && iso(r.createdAt) && iso(r.updatedAt);
  }
  if (storeName === "settings") {
    const w = r.welcome;
    return r.id === "settings" && iso(r.updatedAt) &&
      (w == null || (typeof w === "string" && w === w.trim() && w.length >= 1 && w.length <= 2000)) &&
      (r.welcomeShownAt == null || iso(r.welcomeShownAt)) &&
      (r.importNoticeSeenAt == null || iso(r.importNoticeSeenAt));
  }
  return false;
}

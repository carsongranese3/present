// The one place a new gift sets its id and settings. Everything else derives names from APP_ID.
const APP_ID = "christmas-2026-fishing";
const DB_VERSION = 1;                // new database: the first open creates every store below
const STORES = [                     // IndexedDB object stores, all keyPath "id"
  // fields: every field except id, with its type: "string" | "number" | "boolean" | "blob" (image) | "array" (any JSON array),
  // "?" suffix = may be null or absent. Import rejects the whole file on any other field or type.
  // exportOmit: [field, ...] = left out of every exported record (each must be declared "?"); not applied to snapshots.
  { name: "catches", indexes: ["caughtAt"], backup: true, fields: {
      species: "string", caughtAt: "string", lat: "number?", lng: "number?", accuracyM: "number?",
      locationStatus: "string", note: "string", photoIds: "array?", lengthIn: "number?",
      weightLb: "number?", kept: "boolean?", bait: "string?", spotId: "string?", tripId: "string?",
      createdAt: "string", updatedAt: "string" } },
  // F11: the backup file is data only; full photos are protected by Save to Photos (F12).
  { name: "photos", indexes: [], backup: true, exportOmit: ["blob"],
    fields: { blob: "blob?", thumb: "blob", width: "number", height: "number", savedAt: "string?" } },
  // The spots feature is gone; this store and the spotId fields stay so an older backup still opens.
  { name: "spots", indexes: [], backup: true,
    fields: { name: "string", lat: "number", lng: "number", note: "string", createdAt: "string", updatedAt: "string" } },
  { name: "trips", indexes: [], backup: true,
    fields: { startAt: "string", endAt: "string?", spotId: "string?", note: "string", createdAt: "string", updatedAt: "string" } },
  { name: "settings", indexes: [], backup: true,   // welcome message only (F17, shell part 16)
    fields: { welcome: "string?", welcomeShownAt: "string?", updatedAt: "string" } },
  { name: "draft", indexes: [], backup: false },     // the in-progress Log catch form (AC21)
  { name: "snapshots", indexes: [], backup: false }  // automatic copies (shell part 14); never in a backup file
];
const BACKUP_FORMAT = 1;
// Extra checks beyond the field types (fishing.js _validFishing); ids are already limited to 1-64 chars of A-Z a-z 0-9 _ -.
function validateRecord(storeName, record) {
  return _validFishing(storeName, record);
}

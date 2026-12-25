// The one place this gift sets its id and settings. Everything else derives names from APP_ID.
const APP_ID = "christmas-2026-golf"; // "<event>-<app>"
const DB_VERSION = 2;                 // 2 adds "settings" and "snapshots" (the shell's upgrade creates missing stores)
const STORES = [                     // IndexedDB object stores, all keyPath "id"
  // fields: every field except id, with its type: "string" | "number" | "boolean" | "array" (any JSON array),
  // "?" suffix = may be null or absent. Import rejects the whole file on any other field or type.
  // Array elements and value ranges are checked by validateRecord (golf.js).
  // optional: true = a backup file with no key for this store imports as if the key were [] (format-1 files).
  { name: "courses", indexes: [], backup: true,
    fields: { name: "string", holes: "number", pars: "array", createdAt: "string", updatedAt: "string",
      rating: "number?", slope: "number?", strokeIndex: "array?", greens: "array?", drawings: "array?" } },
  { name: "rounds", indexes: [], backup: true,
    fields: { courseId: "string", courseName: "string", date: "string", holes: "number", startHole: "number",
      pars: "array", scores: "array", currentHole: "number", status: "string",
      createdAt: "string", updatedAt: "string", completedAt: "string?",
      putts: "array?", fairways: "array?", rating: "number?", slope: "number?",
      shots: "array?", strokeIndex: "array?", greens: "array?" } },
  { name: "settings", indexes: [], backup: true, optional: true,   // club list (F7), welcome (F11), tracking (F13)
    fields: { clubs: "array?", welcome: "string?", welcomeShownAt: "string?",
      trackPutts: "boolean?", trackFairways: "boolean?", trackGps: "boolean?", updatedAt: "string" } },
  { name: "snapshots", indexes: [], backup: false }                // automatic copies (F14); never in a backup file
];
const BACKUP_FORMAT = 2;             // 2 adds "settings" and the v2 fields; format-1 files still import
// validateRecord(storeName, record) is defined in golf.js (sw.js loads only this file).

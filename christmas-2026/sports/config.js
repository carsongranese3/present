// The one place this gift sets its id and settings. Everything else derives names from APP_ID.
// Data model: specs/christmas-2026-sports.md "Data model".
const APP_ID = "christmas-2026-sports";
const DB_VERSION = 1;
const STORES = [                     // IndexedDB object stores, all keyPath "id"; field types as in specs/shell.md
  { name: "follows", indexes: [], backup: true, fields: {
      league: "string", teamId: "string", name: "string", abbr: "string", color: "string?",
      order: "number", createdAt: "string", updatedAt: "string" } },
  // Pick'em was removed 2026-12-19: kept only so no DB version change is needed; emptied at open, never backed up.
  { name: "picks", indexes: [], backup: false, fields: {
      league: "string", eventId: "string", followId: "string", gameDate: "string",
      homeId: "string", awayId: "string", homeName: "string", awayName: "string",
      pickedId: "string", result: "string?", finalScore: "string?",
      createdAt: "string", updatedAt: "string" } },
  { name: "quizRuns", indexes: [], backup: true, fields: {
      kind: "string", topic: "string", score: "number", total: "number", finishedAt: "string" } },
  { name: "cache", indexes: [], backup: false },     // normalized ESPN data; refetched after a restore
  { name: "settings", indexes: [], backup: true, fields: {
      welcome: "string?", welcomeShownAt: "string?", updatedAt: "string" } },
  { name: "snapshots", indexes: [], backup: false }
];
const BACKUP_FORMAT = 1;

// League keys -> ESPN site API path (spec "Leagues"). hasWeeks: the schedule groups by week.
const LEAGUES = {
  nfl:   { path: "football/nfl", label: "NFL", sport: "football", hasWeeks: true },
  cfb:   { path: "football/college-football", label: "College Football", sport: "football", hasWeeks: true },
  nba:   { path: "basketball/nba", label: "NBA", sport: "basketball", hasWeeks: false },
  mlb:   { path: "baseball/mlb", label: "MLB", sport: "baseball", hasWeeks: false },
  nhl:   { path: "hockey/nhl", label: "NHL", sport: "hockey", hasWeeks: false },
  mcbb:  { path: "basketball/mens-college-basketball", label: "College Basketball", sport: "basketball", hasWeeks: false },
  cbase: { path: "baseball/college-baseball", label: "College Baseball", sport: "baseball", hasWeeks: false }
};
const MAX_FOLLOWS = 10;

// Extra checks beyond the field types (spec, validateRecord). Ids are already limited to
// 1-64 chars of A-Z a-z 0-9 _ - by the shell. Unknown store -> false.
function validateRecord(storeName, r) {
  if (!r || typeof r !== "object") return false;
  const nn = (v) => v === null || v === undefined;
  const iso = (v) => typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?Z$/.test(v) && !isNaN(Date.parse(v));
  const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const text = (v, lo, hi) => typeof v === "string" && v.trim().length >= lo && v.length <= hi;
  const league = (v) => typeof v === "string" && Object.hasOwn(LEAGUES, v);
  const teamId = (v) => typeof v === "string" && /^\d{1,10}$/.test(v);
  if (storeName === "follows") {
    return league(r.league) && teamId(r.teamId) && r.id === `${r.league}-${r.teamId}` && text(r.name, 1, 80) && text(r.abbr, 0, 10) &&
      (nn(r.color) || (typeof r.color === "string" && /^[0-9a-fA-F]{6}$/.test(r.color))) && int(r.order, 0, 999) &&
      iso(r.createdAt) && iso(r.updatedAt);
  }
  if (storeName === "quizRuns") {
    return ["bundled", "team", "ai"].includes(r.kind) && text(r.topic, 1, 40) && int(r.total, 1, 50) && int(r.score, 0, r.total) && iso(r.finishedAt);
  }
  if (storeName === "settings") {
    const w = r.welcome;
    return r.id === "settings" && iso(r.updatedAt) &&
      (w == null || (typeof w === "string" && w === w.trim() && w.length >= 1 && w.length <= 2000)) &&
      (r.welcomeShownAt == null || iso(r.welcomeShownAt));
  }
  return false;
}

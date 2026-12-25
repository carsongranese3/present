// The one place this gift sets its id and settings. Everything else derives names from APP_ID.
// Data model: specs/christmas-2026-baseball.md "Data model".
const APP_ID = "christmas-2026-baseball";
const DB_VERSION = 1;
const STORES = [                     // IndexedDB object stores, all keyPath "id"; field types as in specs/shell.md
  { name: "results", indexes: [], backup: true, fields: {
      game: "string", mode: "string", date: "string", onDay: "boolean", puzzle: "array", moves: "array",
      score: "number?", won: "boolean", hinted: "boolean", finishedAt: "string", updatedAt: "string" } },
  { name: "settings", indexes: [], backup: true, optional: true, fields: {
      clock: "number?", welcome: "string?", welcomeShownAt: "string?", updatedAt: "string" } },
  { name: "snapshots", indexes: [], backup: false }
];
const BACKUP_FORMAT = 1;

const FIRST_DAY = "2026-12-25";      // the app's first day; daily puzzles are counted from it
const GAMES = ["center", "track", "magic", "lineups", "order"];
const CLOCKS = [25, 50, 0];          // Dead Center seconds; 0 = off

const isDate = (v) => typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v) && new Date(v + "T00:00:00Z").toJSON()?.slice(0, 10) === v;

const MAGIC_STATS = ["hr", "h", "sb", "rbi", "w", "sv", "so"];
const ORDER_STATS = [...MAGIC_STATS, "g", "best.hr", "best.sb"];

// The shape of a game's puzzle and moves, finished or part way. Used on saved results, imported files and unfinished runs.
function validPlay(game, puzzle, moves) {
  const text = (v, hi) => typeof v === "string" && v.length >= 1 && v.length <= hi;
  const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const obj = (v) => v && typeof v === "object" && !Array.isArray(v);
  const list = (v, n, each) => Array.isArray(v) && v.length === n && v.every(each);
  const upTo = (v, n, each) => Array.isArray(v) && v.length <= n && v.every(each);
  const unique = (v) => new Set(v).size === v.length;
  const id = (v) => text(v, 64);
  const tests = (v) => Array.isArray(v) && v.every((t) => Array.isArray(t) && typeof t[0] === "string");
  const q = puzzle?.[0];
  switch (game) {
    case "center": return list(puzzle, 7, (p) => obj(p) && text(p.text, 200) && tests(p.test)) &&
      upTo(moves, 7, (m) => obj(m) && typeof m.typed === "string" && m.typed.length <= 60 && (m.id === null || id(m.id)) && int(m.ft, 0, 500) && CLOCKS.includes(m.clock));
    case "track": return list(puzzle, 1, id) && upTo(moves, 5000, (m) => list(m, 2, () => true) && id(m[0]) && int(m[1], 0, 100)) && unique(moves.map((m) => m[0]));
    case "magic": return list(puzzle, 1, (p) => obj(p) && MAGIC_STATS.includes(p.stat) && int(p.target, 0, 1e6) &&
        list(p.slots, 5, (s) => obj(s) && (text(s.team, 8) || int(s.decade, 1800, 2100))) && list(p.solution, 5, id)) &&
      upTo(moves, 5, (m) => obj(m) && int(m.slot, 0, 4) && id(m.id) && int(m.n, 0, 1e6)) && unique(moves.map((m) => m.slot)) && unique(moves.map((m) => m.id));
    case "lineups": return list(puzzle, 4, (g) => obj(g) && text(g.label, 100) && tests(g.test) && int(g.level, 1, 4) && list(g.ids, 4, id)) &&
      unique(puzzle.flatMap((g) => g.ids)) && upTo(moves, 8, (m) => list(m, 4, id) && unique(m));
    case "order": return list(puzzle, 1, (p) => obj(p) && ORDER_STATS.includes(p.stat) && list(p.players, 9, (x) => obj(x) && id(x.id) && int(x.n, 0, 1e6))) &&
      upTo(moves, 9, (m) => int(m, 0, 8)) && unique(moves);
    default: return false;
  }
}

// A finished game's moves, and the score and won that go with them.
function finishedPlay({ game, puzzle, moves, score, won }) {
  const solved = (ok, n) => won === ok && (score ?? null) === (ok ? n : null);
  switch (game) {
    case "center": return moves.length === 7 && score === moves.reduce((s, m) => s + m.ft, 0);
    case "track": { const i = moves.findIndex((m) => m[1] === 100); return solved(i >= 0 && i === moves.length - 1, moves.length); }
    case "magic": {
      const total = moves.reduce((s, m) => s + m.n, 0), target = puzzle[0].target;
      return total > target ? solved(false) : moves.length === 5 && solved(true, target - total);
    }
    case "lineups": {
      const hit = (m) => puzzle.some((g) => g.ids.every((x) => m.includes(x)));
      const wrong = moves.filter((m) => !hit(m)).length, found = moves.length - wrong;
      return found === 4 && wrong < 4 ? solved(true, wrong) : wrong === 4 && solved(false);
    }
    case "order": return moves.length === 9 && won === true && Number.isInteger(score) && score <= 36;
    default: return false;
  }
}

// Extra checks beyond the field types. Ids are already limited to 1-64 chars of A-Z a-z 0-9 _ - by the shell.
function validateRecord(storeName, r) {
  if (!r || typeof r !== "object") return false;
  const iso = (v) => typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(v) && !isNaN(Date.parse(v));
  if (storeName === "results") {
    return GAMES.includes(r.game) && isDate(r.date) && iso(r.finishedAt) && iso(r.updatedAt) &&
      ((r.mode === "daily" && r.id === `${r.date}-${r.game}`) || (r.mode === "practice" && r.id === `best-${r.game}`)) &&
      (r.score == null || (Number.isInteger(r.score) && r.score >= 0)) &&
      JSON.stringify([r.puzzle, r.moves]).length <= 100000 &&
      validPlay(r.game, r.puzzle, r.moves) && finishedPlay(r);
  }
  if (storeName === "settings") {
    const w = r.welcome;
    return r.id === "settings" && iso(r.updatedAt) && (r.clock == null || CLOCKS.includes(r.clock)) &&
      (w == null || (typeof w === "string" && w === w.trim() && w.length >= 1 && w.length <= 2000)) &&
      (r.welcomeShownAt == null || iso(r.welcomeShownAt));
  }
  return false;
}

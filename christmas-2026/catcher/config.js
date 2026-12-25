// The one place this app sets its id and settings. Everything else derives names from APP_ID.
const APP_ID = "christmas-2026-catcher";
const DB_VERSION = 1;                // new database: the first open creates every store below
const STORES = [                     // IndexedDB object stores, all keyPath "id"
  // fields: every field except id, with its type: "string" | "number" | "boolean" | "blob" (image) | "video" | "array" (any JSON array),
  // "?" suffix = may be null or absent. Import rejects the whole file on any other field or type.
  // exportOmit: [field, ...] = left out of every exported record (each must be declared "?"); not applied to snapshots.
  { name: "clip", indexes: [], backup: true, fields: {
      type: "string", date: "string", setting: "string", angle: "string?", star: "boolean", note: "string?",
      duration: "number", fps: "number", speed: "number?",   // speed: 1 = real time, 0.25 = plays at a quarter, null = unknown
      mixed: "boolean",                                      // part of it is slowed: never timed, so speed stays null
      marks: "array", ratings: "array", draws: "array", info: "array", aiNote: "string?",
      createdAt: "string", updatedAt: "string" } },
  // Same id as its clip. The saved file leaves the videos out: they are too large (Save clips to Files copies them).
  { name: "media", indexes: [], backup: true, exportOmit: ["video"],
    fields: { video: "video?", thumb: "blob", createdAt: "string" } },
  { name: "atbat", indexes: [], backup: true, fields: {
      clipId: "string?", date: "string", pitches: "array", result: "string", note: "string?",
      createdAt: "string", updatedAt: "string" } },
  { name: "settings", indexes: [], backup: true,
    fields: { welcome: "string?", welcomeShownAt: "string?", points: "array?", focus: "array?", drills: "array?", checkins: "array?", updatedAt: "string" } },
  { name: "snapshots", indexes: [], backup: false }   // automatic copies (shell part 14); never in a backup file
];
const BACKUP_FORMAT = 1;

// Clip types and their marks, in order (spec F1, F3-F5). Mark names are stored as written here.
const TYPES = {
  throw: { name: "Throwdown", marks: ["Catch", "Release", "Tag"] },
  block: { name: "Block", marks: ["Pitch arrives", "Block", "Ball secured"] },
  frame: { name: "Frame", marks: ["Pitch arrives", "Catch", "Hold"] },
  transition: { name: "Transition", marks: ["Catch", "Exchange", "Release"] },
  swing: { name: "Swing", marks: ["Load", "Foot down", "Contact", "Finish"] },
  atbat: { name: "At-bat", marks: [] }
};
const SETTINGS = { practice: "Practice", game: "Game" };
const SPEEDS = [[1, "Real time"], [0.5, "1/2"], [0.25, "1/4"], [0.125, "1/8"]];
const INFO = { base: ["2nd", "3rd"], result: ["on the bag", "high", "wide", "short"],
  side: ["left", "right"], source: ["tee", "front toss", "live", "game"] };

// Drills (F4, F5): the starting checklist, editable in Settings. A rating stores the point's own words, so
// renaming or removing a point never changes an old rating.
const SKILLS = { block: "Blocking", frame: "Framing", transition: "Transitions", swing: "Swings" };
const DEFAULT_POINTS = Object.entries({
  block: ["first move down", "glove to the ground first", "chest over and angled to the plate", "chin tucked", "ball stays close", "recovery"],
  frame: ["quiet setup", "beats the ball to the spot", "thumb and wrist work", "catches toward the zone", "holds the finish"],
  transition: ["feet start on time", "glove to ear", "clean exchange", "direction to the base", "balance"],
  swing: ["balance", "hands back", "front side stays closed", "barrel path", "contact out front", "finish"]
}).flatMap(([type, names]) => names.map((name) => ({ type, name })));
const MAX_POINTS = 30;   // per skill
const RATINGS = ["Good", "Work on it", "Skip"];
const MAX_WHY = 200;     // a rating may carry `why`: what was good or bad, in the player's words
const MAX_SECONDS = { throw: 20, atbat: 300 }, MAX_EXERCISE = 60;   // longest clip kept, in file seconds

// Practice first (F10). A focus is a skill's checklist point, or the transfer part of a throwdown.
const MAX_FOCUS = 3, MAX_DRILL = 300, MAX_NOTE = 1000, MAX_NEXT = 200, MAX_CHECKINS = 2000;

// At-bats (F6). A pitch's spot is the middle of one square of a 5 by 5 drawing; the inner 3 by 3 is the strike zone.
const PITCH_TYPES = ["Fastball", "Changeup", "Curveball", "Slider", "Other"];
const ACTIONS = { take: "Take", miss: "Miss", foul: "Foul", "in play": "In play" };
const HITS = ["Single", "Double", "Triple", "Home run"];
const IN_PLAY_RESULTS = [...HITS, "Out", "Reached on error", "Sacrifice"];
const HBP = "Hit by pitch";
// How an at-bat logged without its pitches can have ended (F6, "Result only").
const RESULTS = [...IN_PLAY_RESULTS, "Walk", "Strikeout", HBP];
// x and y are both null when nobody knows where the pitch was.
const located = (p) => p.x !== null && p.y !== null;
const inZone = (p) => p.x > 0.2 && p.x < 0.8 && p.y > 0.2 && p.y < 0.8;

// The count after one more pitch, by baseball's rules. ended: null | "Walk" | "Strikeout" | "in play".
// A taken pitch counts as the umpire called it (call), wherever its spot is; the spot only feeds the zone figures.
function countAfter({ balls, strikes }, p) {
  if (p.action === "in play") return { balls, strikes, ended: "in play" };
  if (p.call === "ball") balls++;
  else if (p.action !== "foul" || strikes < 2) strikes++;   // a foul is never strike three
  return { balls, strikes, ended: balls === 4 ? "Walk" : strikes === 3 ? "Strikeout" : null };
}
const countOf = (pitches) => pitches.reduce(countAfter, { balls: 0, strikes: 0, ended: null });
const DRAW_POINTS = { line: 2, arrow: 2, circle: 2, angle: 3 };   // draws: { tool, t, points: [[x, y], ...] }, x and y 0-1 of the picture

// Extra checks beyond the field types; ids are already limited to 1-64 chars of A-Z a-z 0-9 _ -.
function validateRecord(storeName, r) {
  const iso = (v) => typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(v) && !isNaN(Date.parse(v));
  const day = (v) => /^\d{4}-\d\d-\d\d$/.test(v) && Date.parse(v) <= Date.now() + 864e5;   // never in the future
  const text = (v, max) => v == null || (typeof v === "string" && v.length <= max);
  const word = (v) => typeof v === "string" && v.length >= 1 && v.length <= 100;
  const num = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;
  const only = (o, keys) => o !== null && typeof o === "object" && !Array.isArray(o) && Object.keys(o).sort().join() === [...keys].sort().join();
  const list = (a, max, ok) => a.length <= max && a.every(ok);
  const pairs = (a, key, value) => list(a, 50, (x) => only(x, [key, value]) && word(x[key]) && word(x[value])) && new Set(a.map((x) => x[key])).size === a.length;
  const maybe = (o, key) => (o !== null && typeof o === "object" && key in o ? [key] : []);   // a field a record may leave out
  const stamps = () => iso(r.createdAt) && iso(r.updatedAt);
  if (storeName === "clip") {
    const time = (t) => num(t, 0, r.duration);
    return stamps() && Object.hasOwn(TYPES, r.type) && day(r.date) && Object.hasOwn(SETTINGS, r.setting) &&
      text(r.angle, 100) && text(r.note, 5000) && text(r.aiNote, 5000) &&
      num(r.duration, 0.001, 3600) && num(r.fps, 0.1, 2000) && (r.speed == null || (!r.mixed && SPEEDS.some(([s]) => s === r.speed))) &&
      list(r.marks, 20, (m) => only(m, ["name", "t"]) && word(m.name) && time(m.t)) && new Set(r.marks.map((m) => m.name)).size === r.marks.length &&
      list(r.ratings, 50, (x) => only(x, ["point", "value", ...maybe(x, "why")]) && word(x.point) && RATINGS.includes(x.value) &&
        (!("why" in x) || (typeof x.why === "string" && x.why.length >= 1 && x.why.length <= MAX_WHY && x.why === x.why.trim()))) && new Set(r.ratings.map((x) => x.point)).size === r.ratings.length && pairs(r.info, "name", "value") &&
      list(r.draws, 1000, (d) => only(d, ["tool", "t", "points"]) && typeof d.tool === "string" && Object.hasOwn(DRAW_POINTS, d.tool) && time(d.t) &&
        Array.isArray(d.points) && d.points.length === DRAW_POINTS[d.tool] &&
        d.points.every((p) => Array.isArray(p) && p.length === 2 && p.every((n) => num(n, 0, 1))));
  }
  if (storeName === "media") return iso(r.createdAt);
  if (storeName === "atbat") {
    if (!(stamps() && day(r.date) && text(r.clipId, 64) && text(r.note, 5000) && list(r.pitches, 100, (p) =>
      only(p, ["balls", "strikes", "type", "x", "y", "action", "call", ...maybe(p, "t")]) && (!("t" in p) || num(p.t, 0, 3600)) && (p.action === "take" ? p.call === "ball" || p.call === "strike" : p.call === null) && (p.type === null || PITCH_TYPES.includes(p.type)) &&
      ((p.x === null && p.y === null) || [p.x, p.y].every((n) => num(n, 0, 1))) && typeof p.action === "string" && Object.hasOwn(ACTIONS, p.action)))) return false;
    if (!r.pitches.length) return r.result === "" || RESULTS.includes(r.result);   // result only
    // the stored counts must be the ones the pitches add up to, and nothing follows the pitch that ended it
    let c = { balls: 0, strikes: 0, ended: null };
    for (const p of r.pitches) {
      if (c.ended || p.balls !== c.balls || p.strikes !== c.strikes) return false;
      c = countAfter(c, p);
    }
    if (r.result === HBP) return r.pitches.at(-1)?.action === "take";
    return c.ended === "in play" ? r.result === "" || IN_PLAY_RESULTS.includes(r.result) : r.result === (c.ended ?? "");
  }
  if (storeName === "settings") {
    const w = r.welcome;
    const points = r.points == null || (r.points.length <= MAX_POINTS * 4 &&
      r.points.every((p) => only(p, ["type", "name"]) && typeof p.type === "string" && Object.hasOwn(SKILLS, p.type) && word(p.name) && p.name === p.name.trim()) &&
      new Set(r.points.map((p) => p.type + "\n" + p.name)).size === r.points.length &&
      Object.keys(SKILLS).every((t) => r.points.filter((p) => p.type === t).length <= MAX_POINTS));
    // keys: the ones a record must have; optional: ones it may leave out
    const has = (o, keys, optional = []) => o !== null && typeof o === "object" && !Array.isArray(o) && keys.every((k) => k in o) && Object.keys(o).every((k) => keys.includes(k) || optional.includes(k));
    const named = (x) => word(x.point) && (x.type === "throw" ? x.point === "transfer" : typeof x.type === "string" && Object.hasOwn(SKILLS, x.type));
    const unique = (a) => new Set(a.map((x) => x.type + "\n" + x.point)).size === a.length;
    const some = (a, max, keys, ok = () => true) => a == null || (list(a, max, (x) => has(x, keys) && named(x) && ok(x)) && unique(a));
    const focus = some(r.focus, MAX_FOCUS, ["type", "point"]);
    const drills = some(r.drills, MAX_POINTS * 4 + 1, ["type", "point", "text"], (x) => typeof x.text === "string" && x.text.length >= 1 && x.text.length <= MAX_DRILL && x.text === x.text.trim());
    const checkins = r.checkins == null || (list(r.checkins, MAX_CHECKINS, (c) => has(c, ["date", "worked"], ["note", "next"]) && day(c.date) && Array.isArray(c.worked) &&
      some(c.worked, 10, ["type", "point"]) && text(c.note, MAX_NOTE) && text(c.next, MAX_NEXT)) && new Set(r.checkins.map((c) => c.date)).size === r.checkins.length);
    return r.id === "settings" && iso(r.updatedAt) && points && focus && drills && checkins &&
      (w == null || (w === w.trim() && w.length >= 1 && w.length <= 2000)) && (r.welcomeShownAt == null || iso(r.welcomeShownAt));
  }
  return true;
}

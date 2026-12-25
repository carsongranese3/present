"use strict";
// Scorecard photos (needs a Gemini key: hasAI()). The photo is shrunk to a JPEG and sent to Gemini only when the
// person taps the button; it is never stored. Everything Gemini returns is checked here before it reaches a form.

// A photo File/Blob → a Gemini inline image part (longest edge 1600px: card numbers are small).
async function imagePart(blob) {
  const bmp = await createImageBitmap(blob, { imageOrientation: "from-image" });
  let jpg;
  try { jpg = (await drawJpeg(bmp, 1600, 0.85)).blob; } finally { bmp.close(); }
  const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(jpg); });
  return { inline_data: { mime_type: "image/jpeg", data: String(url).split(",")[1] } };
}

const _ints = (description) => ({ type: "ARRAY", description, items: { type: "INTEGER" } });

// ---- A course's printed scorecard → a course draft ----
const COURSE_SCAN_SCHEMA = {
  type: "OBJECT",
  properties: {
    found: { type: "BOOLEAN", description: "true if the photo shows a golf scorecard" },
    name: { type: "STRING", description: "the course name as printed; empty if not shown" },
    holes: { type: "INTEGER", description: "9 or 18: how many holes the card has" },
    pars: _ints("par for hole 1, 2, 3… in order, one per hole; 0 if unreadable"),
    strokeIndex: _ints("the Handicap / HCP / stroke index row for hole 1, 2, 3… in order; 0 if none or unreadable"),
    tees: { type: "ARRAY", description: "each set of tees with a course rating and slope printed on the card",
      items: { type: "OBJECT", properties: { name: { type: "STRING" }, rating: { type: "NUMBER" }, slope: { type: "INTEGER" } } } }
  },
  required: ["found"]
};
const COURSE_SCAN_PROMPT = "Read this golf course scorecard. Give the course name, the number of holes, the par row and the " +
  "handicap (stroke index) row, hole 1 first, and every set of tees that has a course rating and slope printed. " +
  "Copy only what is printed; use 0 for anything you can't read. Ignore handwriting.";

// raw Gemini answer → { name, holes, pars, strokeIndex, tees } with only valid values (nulls elsewhere), or null.
function cleanCourseScan(raw) {
  if (!raw || typeof raw !== "object" || raw.found === false) return null;
  const holes = raw.holes === 9 || raw.holes === 18 ? raw.holes : Array.isArray(raw.pars) && raw.pars.length > 9 ? 18 : 9;
  const arr = (a, n, ok) => Array.from({ length: n }, (_, i) => (Array.isArray(a) && ok(a[i]) ? a[i] : null));
  const pars = arr(raw.pars, holes, (v) => Number.isInteger(v) && v >= 3 && v <= 5);
  let strokeIndex = null;
  if (holes === 18) {
    const si = arr(raw.strokeIndex, 18, (v) => Number.isInteger(v) && v >= 1 && v <= 18);
    const seen = si.filter((v) => v !== null);
    if (seen.length && new Set(seen).size === seen.length) strokeIndex = si;   // a repeated number means a misread: drop the row
  }
  const tees = holes !== 18 || !Array.isArray(raw.tees) ? [] : raw.tees.map((t) => ({
    name: typeof t?.name === "string" ? t.name.trim().replace(/\s+/g, " ").slice(0, 30) : "",
    rating: typeof t?.rating === "number" ? Math.round(t.rating * 10) / 10 : NaN,
    slope: t?.slope
  })).filter((t) => t.rating >= 50 && t.rating <= 85 && Number.isInteger(t.slope) && t.slope >= 55 && t.slope <= 155).slice(0, 8)
    .map((t, i) => ({ ...t, name: t.name || `Tees ${i + 1}` }));
  const name = typeof raw.name === "string" ? raw.name.trim().replace(/\s+/g, " ").slice(0, 60) : "";
  if (!name && pars.every((v) => v === null) && !strokeIndex && !tees.length) return null;
  return { name, holes, pars, strokeIndex, tees };
}

async function scanCourseCard(file) {
  return cleanCourseScan(await gemini([{ text: COURSE_SCAN_PROMPT }, await imagePart(file)], { schema: COURSE_SCAN_SCHEMA, timeout: 45000 }));
}

// ---- A filled-in scorecard → each player's scores for a round ----
const ROUND_SCAN_SCHEMA = {
  type: "OBJECT",
  properties: {
    found: { type: "BOOLEAN", description: "true if the photo shows a golf scorecard with handwritten scores" },
    players: { type: "ARRAY", description: "one entry per player row with handwritten scores",
      items: { type: "OBJECT", properties: {
        name: { type: "STRING", description: "the name or initials written for the row; empty if none" },
        scores: _ints("strokes written for hole 1 to 18 in order (18 numbers; 0 for a blank or unreadable box or a hole not on the card)"),
        putts: _ints("putts written for hole 1 to 18 if the card has a putts row for this player, else empty; -1 for blank")
      } } }
  },
  required: ["found"]
};
const ROUND_SCAN_PROMPT = "Read the handwritten scores on this golf scorecard. For each player row give the name or initials " +
  "and the strokes for holes 1 to 18 in order (use 0 where a box is blank, unreadable, or the hole isn't on the card). " +
  "Leave out the Out, In and Total columns. If a putts row is written under a player, give it too.";

// raw answer + the round → [{ name, scores, putts }] fitted to the round's holes (index i = hole startHole + i).
function cleanRoundScan(raw, round) {
  if (!raw || typeof raw !== "object" || raw.found === false || !Array.isArray(raw.players)) return [];
  const pick = (a, i) => (Array.isArray(a) ? a[round.startHole - 1 + i] : undefined);
  return raw.players.slice(0, 8).map((pl, k) => {
    const scores = Array.from({ length: round.holes }, (_, i) => {
      const v = pick(pl?.scores, i);
      return Number.isInteger(v) && v >= 1 && v <= 15 ? v : null;
    });
    const putts = Array.from({ length: round.holes }, (_, i) => {
      const v = pick(pl?.putts, i);
      return scores[i] !== null && Number.isInteger(v) && v >= 0 && v <= scores[i] - 1 ? v : null;
    });
    const name = typeof pl?.name === "string" ? pl.name.trim().replace(/\s+/g, " ").slice(0, 30) : "";
    return { name: name || `Player ${k + 1}`, scores, putts };
  }).filter((pl) => pl.scores.some((v) => v !== null));
}

async function scanRoundCard(file, round) {
  return cleanRoundScan(await gemini([{ text: ROUND_SCAN_PROMPT }, await imagePart(file)], { schema: ROUND_SCAN_SCHEMA, timeout: 45000 }), round);
}

// ---- A photo of one hole's map (tee sign, yardage book, card picture) → a hole drawing ----
const HOLE_DRAW_SCHEMA = {
  type: "OBJECT",
  properties: {
    found: { type: "BOOLEAN", description: "true if the photo shows a map or drawing of a golf hole" },
    tee: _ints("x, y of the tee"),
    pin: _ints("x, y of the middle of the green"),
    areas: { type: "ARRAY", description: "each drawn area as an outline",
      items: { type: "OBJECT", properties: {
        kind: { type: "STRING", enum: ["fairway", "green", "tee", "bunker", "water", "trees"] },
        points: _ints("the outline as x1, y1, x2, y2, … (6 to 24 points)")
      } } }
  },
  required: ["found"]
};
const HOLE_DRAW_PROMPT = "This photo shows a map of one golf hole (a tee sign, a yardage book page or a scorecard picture). " +
  "Trace it on a 100 by 100 grid: x from left to right, y from top to bottom, turned so the tee is at the bottom and the " +
  "green at the top, and filling most of the grid. Give the tee and the middle of the green as points, and each drawn " +
  "fairway, green, tee box, bunker, water and group of trees as an outline of 6 to 24 points. Trace only what is drawn.";

// raw Gemini answer → a drawing golf.js accepts (numbers only, clamped to the grid), or null.
function cleanHoleDrawing(raw) {
  if (!raw || typeof raw !== "object" || raw.found === false) return null;
  const c = (v) => Math.round(Math.min(100, Math.max(0, v)) * 10) / 10;
  const pt = (a) => (Array.isArray(a) && a.length >= 2 && a.slice(0, 2).every((v) => Number.isFinite(v)) ? [c(a[0]), c(a[1])] : null);
  const tee = pt(raw.tee), pin = pt(raw.pin);
  if (!tee || !pin) return null;
  const areas = (Array.isArray(raw.areas) ? raw.areas : []).map((a) => {
    const n = Array.isArray(a?.points) ? a.points : [];
    let pts = [];
    for (let i = 0; i + 1 < n.length; i += 2) if (Number.isFinite(n[i]) && Number.isFinite(n[i + 1])) pts.push([c(n[i]), c(n[i + 1])]);   // a bad pair is skipped, not shifted
    if (pts.length > 48) pts = pts.filter((_, i) => i % Math.ceil(pts.length / 48) === 0);
    return { kind: a?.kind, pts };
  }).filter((a) => DRAW_KINDS.includes(a.kind) && a.pts.length >= 3).slice(0, 60);
  const d = { tee, pin, areas };
  return _drawingOk(d) ? d : null;
}

async function drawHoleFromPhoto(file) {
  return cleanHoleDrawing(await gemini([{ text: HOLE_DRAW_PROMPT }, await imagePart(file)], { schema: HOLE_DRAW_SCHEMA, timeout: 45000 }));
}

// Opens the camera / photo picker; resolves the chosen File, or null if cancelled.
function pickPhoto() {
  return new Promise((resolve) => {
    const input = el("input", { type: "file", accept: "image/*", hidden: true });
    input.onchange = () => { resolve(input.files[0] ?? null); input.remove(); };
    input.oncancel = () => { resolve(null); input.remove(); };
    document.body.append(input);
    input.click();
  });
}

// Golf data layer: courses, rounds, settings, bundled course list, derived values, stats, import validation.
// Contract: "Data layer API" and "v2 data layer API delta" in specs/christmas-2026-golf.md.
// Classic script, loaded after config.js and shell.js; uses their globals (get, getAll, put, del, run, markChanged,
// snapshotNow, writeSettings, reportSaveError, lsSet, ID_RE).

// ---- internals ----
const _now = () => new Date().toISOString();
const _isPar = (p) => p === null || p === 3 || p === 4 || p === 5 || p === 6;
const _isIso = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}T/.test(s) && !isNaN(Date.parse(s));
const _isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && (d => !isNaN(d) && d.toISOString().startsWith(s))(new Date(s + "T00:00:00Z"));
const _normName = (s) => s.trim().replace(/\s+/g, " ").toLowerCase();
const _nn = (v) => v === null || v === undefined;
const _int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const _fin = (v, lo, hi) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const _r1 = (n) => Math.round(n * 10) / 10;
const _r2 = (n) => Math.round(n * 100) / 100;
const _mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const _ratingOk = (v) => _fin(v, 50, 85) && Math.round(v * 10) / 10 === v;
const _slopeOk = (v) => _int(v, 55, 155);
const _isPoint = (p) => !!p && typeof p === "object" && !Array.isArray(p) && Object.keys(p).length === 2 &&
  _fin(p.lat, -90, 90) && _fin(p.lng, -180, 180);
// Stroke index: length n, null or 1..n, no repeats; complete = no null.
function _siOk(si, n, complete) {
  if (!Array.isArray(si) || si.length !== n) return false;
  const seen = new Set();
  for (const v of si) {
    if (v === null) { if (complete) return false; continue; }
    if (!_int(v, 1, n) || seen.has(v)) return false;
    seen.add(v);
  }
  return true;
}
const _siComplete = (si) => _siOk(si, 18, true);
// Where a logged shot ended; water and out cost a penalty stroke.
const LIES = ["hole", "green", "fringe", "fairway", "rough", "bunker", "water", "out", "trees"];
const _PENALTY = ["water", "out"];
const _hasFix = (m) => "lat" in m || "lng" in m || "accuracy" in m || "time" in m;
// A shots entry: a GPS mark (V2 "Mark ball") and/or a logged shot (lie = where it ended). GPS is all four keys or none.
// `from: true` (hit first, 2026-12-16): the GPS is where the shot was hit FROM, and lie stays empty while the ball is in the air.
const _isMark = (m) => !!m && typeof m === "object" && !Array.isArray(m) &&
  Object.keys(m).every((k) => ["lat", "lng", "accuracy", "time", "club", "lie", "from"].includes(k)) &&
  (!("from" in m) || m.from === true) &&
  (_hasFix(m) ? _fin(m.lat, -90, 90) && _fin(m.lng, -180, 180) && typeof m.accuracy === "number" && m.accuracy > 0 && m.accuracy <= 10000 &&
    _isIso(m.time) : m.from === true || LIES.includes(m.lie)) &&
  (_nn(m.lie) || LIES.includes(m.lie)) &&
  (_nn(m.club) || (typeof m.club === "string" && ID_RE.test(m.club)));
// Hole drawing (course.drawings[i]): numbers only, in a 0..100 box, tee at the bottom, green at the top.
const DRAW_KINDS = ["fairway", "green", "tee", "bunker", "water", "trees"];
const _xy = (p) => Array.isArray(p) && p.length === 2 && p.every((v) => _fin(v, 0, 100));
const _drawingOk = (d) => !!d && typeof d === "object" && !Array.isArray(d) &&
  Object.keys(d).every((k) => ["tee", "pin", "areas", "geo"].includes(k)) && _xy(d.tee) && _xy(d.pin) &&
  Array.isArray(d.areas) && d.areas.length <= 60 &&
  d.areas.every((a) => a && Object.keys(a).length === 2 && DRAW_KINDS.includes(a.kind) &&
    Array.isArray(a.pts) && a.pts.length >= 3 && a.pts.length <= 48 && a.pts.every(_xy)) &&
  (_nn(d.geo) || (Object.keys(d.geo).length === 2 && _isPoint(d.geo.tee) && _isPoint(d.geo.pin)));
const _drawingsOk = (a, n) => Array.isArray(a) && a.length === n && a.every((d) => d === null || _drawingOk(d));
// Oldest first: date, then createdAt.
const _chrono = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0);

// One haversine for F5 shots, F6 nearest and F12 green distance.
function _meters(a, b) {
  const R = 6371008.8, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
const _yards = (a, b) => Math.round(_meters(a, b) / 0.9144);

// Mutations run one at a time in call order, so rapid taps cannot lose an update.
let _queue = Promise.resolve();
function _mutate(fn) {
  const p = _queue.then(fn);
  _queue = p.catch(() => {});
  return p;
}

async function _loadRound(id) {
  const r = await get("rounds", id);
  if (!r) throw new Error("Round not found");
  return r;
}
function _checkIndex(r, index) {
  if (!Number.isInteger(index) || index < 0 || index >= r.holes) throw new Error("Hole index out of range");
}
// Writes a changed round; a completed round counts as a change (for snapshots).
async function _saveRound(r) {
  r.updatedAt = _now();
  await put("rounds", r);
  if (r.status === "complete") markChanged();
  return r;
}
// Several records in one transaction, so they can't disagree after a failure.
async function _putAll(writes) {
  try {
    await run([...new Set(writes.map(([s]) => s))], "readwrite", (t) => { for (const [s, rec] of writes) t.objectStore(s).put(rec); });
  } catch (e) { reportSaveError(); throw e; }
  lsSet("hasData", "1");
}
// A per-hole array, created on first use (full length, other holes null).
const _holeArr = (r, key) => (r[key] ??= Array(r.holes).fill(null));

// ---- pure helpers (sync) ----
function todayLocal() {
  const d = new Date(), p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
const _sum = (scores) => scores.reduce((a, s) => a + (s ?? 0), 0);
function _pm(scores, pars) {
  let n = 0, any = false;
  scores.forEach((s, i) => { if (s != null && pars[i] != null) { n += s - pars[i]; any = true; } });
  return any ? (n >= 0 ? "+" : "-") + Math.abs(n) : "–";
}
function total(round) { return _sum(round.scores); }
function plusMinus(round) { return _pm(round.scores, round.pars); }
function outIn(round) {
  if (round.holes !== 18) return null;
  const part = (a, b) => ({ total: _sum(round.scores.slice(a, b)), plusMinus: _pm(round.scores.slice(a, b), round.pars.slice(a, b)) });
  return { out: part(0, 9), in: part(9, 18) };
}
function holeLabel(round, index) { return round.startHole + index; }
function blankCount(round) { return round.scores.filter((s) => s === null).length; }
const _qualifies = (r) => r.status === "complete" && !r.scores.includes(null);
function stats(rounds) {
  const totals = (holes) => rounds.filter((r) => _qualifies(r) && r.holes === holes).map(total);
  const best = (t) => (t.length ? Math.min(...t) : null);
  const avg = (t) => (t.length ? _r1(_mean(t)) : null);
  const t9 = totals(9), t18 = totals(18);
  return { best9: best(t9), avg9: avg(t9), best18: best(t18), avg18: avg(t18) };
}

function gir(round, index) {
  const s = round.scores[index], p = round.putts?.[index], par = round.pars[index];
  if (_nn(s) || _nn(p) || _nn(par)) return null;
  return s - p <= par - 2;
}
// One hole's measured shots. V2 marks and `from` shots: mark n is where shot n+1 was hit from (its club), so a leg runs
// to the next mark. Older logged shots: the mark is where shot n ended (its own club), so a leg runs from the previous
// logged shot's mark. Both ends need GPS; a `from` shot next to an older one makes no leg (different spots).
function _legs(m) {
  const log = m.some((x) => x.lie && !x.from), out = [];
  for (let i = 0; i + 1 < m.length; i++) {
    const a = m[i], b = m[i + 1];
    if (!_hasFix(a) || !_hasFix(b) || !!a.from !== !!b.from) continue;
    const before = a.from || !log;
    // A shot into water or out isn't a real distance; in older logs neither is the one after it (hit from a drop, not this mark).
    const penalty = _PENALTY.includes(a.lie) || (!before && _PENALTY.includes(b.lie));
    out.push({ a, b, club: (before ? a.club : b.club) ?? null, shot: before ? i + 1 : i + 2, penalty });
  }
  return out;
}
function shotDistances(round, index) {
  return _legs(round.shots?.[index] ?? []).map(({ a, b, club, shot }) =>
    ({ yards: _yards(a, b), approx: a.accuracy > 20 || b.accuracy > 20, club, shot }));
}
// What a hole's shot log adds up to: strokes (with penalties), putts (shots hit from the green), done when holed.
// `pending`: the last shot was hit (a `from` shot) but where it ended isn't set yet.
function shotLogTotals(marks) {
  const log = (marks ?? []).filter((m) => m.lie || m.from);
  return { shots: log.length, strokes: log.length + log.filter((m) => _PENALTY.includes(m.lie)).length,
    putts: log.filter((m, i) => i > 0 && log[i - 1].lie === "green").length, done: log.at(-1)?.lie === "hole",
    pending: !!log.at(-1)?.from && !log.at(-1).lie };
}
// Where each shot's dot goes on a hole drawing: its GPS mark when the drawing has geo, else an estimate toward the green.
function shotSpots(d, marks) {
  const [tx, ty] = d.tee, [px, py] = d.pin;
  let place = null;
  if (d.geo) {   // similarity map from flat metres (y flipped to point down) onto the drawing, fixed by tee and pin
    const flat = (g) => [(g.lng - d.geo.tee.lng) * 111320 * Math.cos(d.geo.tee.lat * Math.PI / 180), -(g.lat - d.geo.tee.lat) * 111320];   // same flat projection as tools/build_courses.py
    const [gx, gy] = flat(d.geo.pin), [vx, vy] = [px - tx, py - ty], k = gx * gx + gy * gy;
    if (k > 0) {
      const ar = (vx * gx + vy * gy) / k, ai = (vy * gx - vx * gy) / k;   // (v / g) as a complex number
      place = (m) => { const [x, y] = flat(m); return [tx + x * ar - y * ai, ty + x * ai + y * ar]; };
    }
  }
  const real = marks.map((m) => {
    const raw = place && "lat" in m ? place(m) : null;
    return raw && raw.every((v) => v >= -5 && v <= 105) ? raw.map((v) => Math.min(100, Math.max(0, v))) : null;
  });
  const atGreen = (m) => ["green", "fringe", "hole"].includes(m.lie), off = marks.filter((m) => !atGreen(m));
  let j = 0, g = 0;
  const pts = marks.map((m, i) => {
    if (real[i]) return real[i];
    if (atGreen(m)) { g++; return [px + (m.lie === "hole" ? 0 : 4 * Math.cos(g * 2.4)), py + (m.lie === "hole" ? 0 : 3 * Math.sin(g * 2.4))]; }
    const f = (++j) / (off.length + 1) * 0.85;
    return [tx + (px - tx) * f, ty + (py - ty) * f];
  });
  // Estimates that would sit behind the real dot before them, or past the one after, are spread between the two instead.
  const left = (q) => Math.hypot(q[0] - px, q[1] - py);
  return pts.map((q, i) => {
    if (real[i] || marks[i].lie === "hole") return q;
    const before = real.slice(0, i).findLast(Boolean), after = real.slice(i).find(Boolean);
    if (!before && !after) return q;
    const green = atGreen(marks[i]), gap = green ? 0 : 7;   // 7: a dot's width
    const start = real.slice(0, i).lastIndexOf(before) + 1, end = after ? real.indexOf(after) : marks.length;
    const run = pts.map((_, k) => k).filter((k) => k >= start && k < end && marks[k].lie !== "hole" && atGreen(marks[k]) === green);
    const from = before ?? d.tee, to = after ?? d.pin;
    if (run.every((k) => left(pts[k]) <= left(from) - gap && (!after || green || left(pts[k]) >= left(after) + gap))) return q;
    const f = (run.indexOf(i) + 1) / (run.length + 1) * (after ? 1 : 0.85);
    return [from[0] + (to[0] - from[0]) * f, from[1] + (to[1] - from[1]) * f];
  });
}
function greenDistance(round, index, fix) {
  const g = round.greens?.[index];
  return g ? _yards(fix, g) : null;
}

// F3 strokes received per hole (length 18).
function holeStrokes(ch, strokeIndex) {
  if (!_siComplete(strokeIndex)) return Array(18).fill(Math.max(0, Math.ceil(ch / 18)));
  if (ch >= 0) {
    const base = Math.floor(ch / 18), rem = ch % 18;
    return strokeIndex.map((si) => base + (si <= rem ? 1 : 0));
  }
  const p = -ch, base = Math.floor(p / 18), rem = p % 18;
  return strokeIndex.map((si) => -base - (si > 18 - rem ? 1 : 0));
}

// F3 index from up to 20 differentials (newest last); null below 3.
const _HCP_TABLE = [[3, 1, -2], [4, 1, -1], [5, 1, 0], [6, 2, -1], [8, 2, 0], [11, 3, 0], [14, 4, 0], [16, 5, 0], [18, 6, 0], [19, 7, 0], [20, 8, 0]];
function _lowestK(n) { const row = _HCP_TABLE.find(([max]) => n <= max); return { k: row[1], adj: row[2] }; }
function _indexOf(diffs) {
  if (diffs.length < 3) return null;
  const { k, adj } = _lowestK(diffs.length);
  const low = [...diffs].sort((a, b) => a - b).slice(0, k);
  return Math.min(54, _r1(_mean(low) + adj));
}
const _hcpQualifies = (r) => r.status === "complete" && r.holes === 18 && !r.scores.includes(null) && !r.pars.includes(null) &&
  !_nn(r.rating) && !_nn(r.slope);
function handicap(rounds) {
  const q = rounds.filter(_hcpQualifies).sort(_chrono);
  const all = [];   // { round, adjustedGross, differential } oldest first
  for (const r of q) {
    const before = _indexOf(all.slice(-20).map((d) => d.differential));
    let caps;
    if (before === null) caps = r.pars.map((p) => p + 5);
    else {
      const ch = Math.round(before * r.slope / 113 + (r.rating - _sum(r.pars)));
      const st = holeStrokes(ch, r.strokeIndex);
      caps = r.pars.map((p, i) => p + 2 + st[i]);
    }
    const ag = r.scores.reduce((a, s, i) => a + Math.min(s, caps[i]), 0);
    all.push({ round: r, adjustedGross: ag, differential: _r1((113 / r.slope) * (ag - r.rating)) });
  }
  const last = all.slice(-20);
  const index = _indexOf(last.map((d) => d.differential));
  const used = new Set();
  if (index !== null) {
    const { k } = _lowestK(last.length);
    last.map((d, i) => [d.differential, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, k).forEach(([, i]) => used.add(i));
  }
  const differentials = last.map((d, i) => ({ roundId: d.round.id, date: d.round.date, adjustedGross: d.adjustedGross,
    differential: d.differential, used: used.has(i) })).reverse();
  return { index, count: last.length, differentials };
}

function detailStats(rounds) {
  const done = rounds.filter((r) => r.status === "complete");
  const q = done.filter(_qualifies).sort(_chrono);
  const trend = (n) => q.filter((r) => r.holes === n).map((r) => ({ roundId: r.id, date: r.date, total: total(r) }));
  const groups = new Map();
  for (const r of q) {
    const key = `${r.courseId}|${r.holes}|${r.startHole}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  const courses = [...groups.values()].map((g) => {
    const latest = g[g.length - 1], t = g.map(total);
    return { courseId: latest.courseId, courseName: latest.courseName, holes: latest.holes, startHole: latest.startHole,
      count: g.length, best: Math.min(...t), avg: _r1(_mean(t)), _latest: latest };
  }).sort((a, b) => -_chrono(a._latest, b._latest)).map(({ _latest, ...c }) => c);
  const byPar = { 3: [], 4: [], 5: [] };
  let hit = 0, miss = 0, girYes = 0, girKnown = 0;
  const distribution = { eagleOrBetter: 0, birdie: 0, par: 0, bogey: 0, doubleOrWorse: 0 };
  for (const r of done) {
    r.scores.forEach((s, i) => {
      const par = r.pars[i];
      if (s != null && par != null) {
        byPar[par]?.push(s);
        const d = s - par;
        distribution[d <= -2 ? "eagleOrBetter" : d === -1 ? "birdie" : d === 0 ? "par" : d === 1 ? "bogey" : "doubleOrWorse"]++;
      }
      const fw = r.fairways?.[i];
      if (par != null && par >= 4 && !_nn(fw)) fw ? hit++ : miss++;
      const g = gir(r, i);
      if (g !== null) { girKnown++; if (g) girYes++; }
    });
  }
  const avgOf = (a) => (a.length ? _r2(_mean(a)) : null);
  const putts = (n) => {
    const t = q.filter((r) => r.holes === n && Array.isArray(r.putts) && !r.putts.includes(null)).map((r) => _sum(r.putts));
    return t.length ? _r1(_mean(t)) : null;
  };
  return {
    trend9: trend(9), trend18: trend(18), courses,
    par3Avg: avgOf(byPar[3]), par4Avg: avgOf(byPar[4]), par5Avg: avgOf(byPar[5]),
    puttsAvg9: putts(9), puttsAvg18: putts(18),
    fairwayPct: hit + miss ? Math.round((hit / (hit + miss)) * 100) : null,
    girPct: girKnown ? Math.round((girYes / girKnown) * 100) : null,
    distribution
  };
}

// Linear-interpolated percentile of sorted values.
function _pct(v, p) {
  const pos = p * (v.length - 1), lo = Math.floor(pos);
  return lo + 1 < v.length ? v[lo] + (pos - lo) * (v[lo + 1] - v[lo]) : v[lo];
}
function clubStats(rounds, clubs) {
  const dist = new Map();
  for (const r of rounds) {
    for (const marks of r.shots ?? []) {
      for (const { a, b, club, penalty } of _legs(marks ?? [])) {
        if (penalty || _nn(club) || club === "putter" || a.accuracy > 20 || b.accuracy > 20) continue;
        if (!dist.has(club)) dist.set(club, []);
        dist.get(club).push(_yards(a, b));
      }
    }
  }
  const out = [];
  for (const c of clubs) {
    if (c.id === "putter") continue;
    let v = (dist.get(c.id) ?? []).sort((a, b) => a - b), leftOut = 0;
    if (v.length >= 5) {
      const half = _pct(v, 0.5) / 2, kept = v.filter((d) => d >= half);
      leftOut = v.length - kept.length;
      v = kept;
    }
    if (c.hidden && !v.length) continue;
    const n = v.length;
    out.push({ clubId: c.id, name: c.name, count: n, avg: n ? Math.round(_mean(v)) : null, median: n ? Math.round(_pct(v, 0.5)) : null,
      p25: n >= 4 ? Math.round(_pct(v, 0.25)) : null, p75: n >= 4 ? Math.round(_pct(v, 0.75)) : null, leftOut });
  }
  return out;
}

function holeHistory(rounds, courseId, holeNumber, excludeRoundId) {
  const plays = [];
  for (const r of rounds) {
    if (r.status !== "complete" || r.id === excludeRoundId || r.courseId !== courseId) continue;
    const i = holeNumber - r.startHole;
    if (i < 0 || i >= r.holes || r.scores[i] === null) continue;
    plays.push({ roundId: r.id, date: r.date, score: r.scores[i], par: r.pars[i], putts: r.putts?.[i] ?? null,
      fairway: r.fairways?.[i] ?? null, shots: shotDistances(r, i), _r: r });
  }
  if (!plays.length) return null;
  plays.sort((a, b) => -_chrono(a._r, b._r));
  const putts = plays.filter((p) => p.putts !== null).map((p) => p.putts);
  return { played: plays.length, avg: _r1(_mean(plays.map((p) => p.score))), best: Math.min(...plays.map((p) => p.score)),
    puttsAvg: putts.length ? _r1(_mean(putts)) : null, plays: plays.map(({ _r, ...p }) => p) };
}

const _BREAKS = { 18: [100, 90, 80], 9: [50, 45, 40] };
const _COUNTS = [1, 10, 25, 50, 100];
function milestones(rounds) {
  const out = [], best = { 9: null, 18: null }, broke = new Set();
  let birdie = false, eagle = false, count = 0;
  for (const r of rounds.filter((x) => x.status === "complete").sort(_chrono)) {
    const add = (kind, label, hole, value) => out.push({ kind, label, roundId: r.id, date: r.date, courseName: r.courseName, hole, value });
    r.scores.forEach((s, i) => {
      if (s === null) return;
      const par = r.pars[i], h = holeLabel(r, i);
      if (par !== null && s === par - 1 && !birdie) { birdie = true; add("first_birdie", "First birdie", h, s); }
      if (par !== null && s <= par - 2 && !eagle) { eagle = true; add("first_eagle", "First eagle", h, s); }
      if (s === 1) add("hole_in_one", "Hole in one", h, s);
    });
    if (_qualifies(r)) {
      const t = total(r), n = r.holes;
      if (best[n] !== null && t < best[n]) add(`best_${n}`, `New best ${n}`, null, t);
      best[n] = best[n] === null ? t : Math.min(best[n], t);
      for (const b of _BREAKS[n]) if (t < b && !broke.has(b)) { broke.add(b); add(`break_${b}`, `Broke ${b}`, null, t); }
    }
    count++;
    if (_COUNTS.includes(count)) add(`rounds_${count}`, count === 1 ? "First round" : `${count} rounds played`, null, total(r));
  }
  return out;
}

function validateRecord(storeName, r) {
  if (!r || typeof r !== "object") return false;
  const arr = (a, n, ok) => Array.isArray(a) && a.length === n && a.every(ok);
  const ratingPair = (x, allowed) => (_nn(x.rating) && _nn(x.slope)) || (allowed && _ratingOk(x.rating) && _slopeOk(x.slope));
  const greensOk = (x) => _nn(x.greens) || arr(x.greens, x.holes, (g) => g === null || _isPoint(g));
  if (storeName === "courses") {
    return typeof r.name === "string" && r.name !== "" && r.name === r.name.trim() &&
      (r.holes === 9 || r.holes === 18) && arr(r.pars, r.holes, _isPar) &&
      _isIso(r.createdAt) && _isIso(r.updatedAt) &&
      ratingPair(r, r.holes === 18) &&
      (_nn(r.strokeIndex) || (r.holes === 18 && _siOk(r.strokeIndex, 18, false))) &&
      greensOk(r) && (_nn(r.drawings) || _drawingsOk(r.drawings, r.holes));
  }
  if (storeName === "rounds") {
    const full18 = r.holes === 18 && r.startHole === 1;
    return typeof r.courseId === "string" && r.courseId !== "" && typeof r.courseName === "string" && r.courseName !== "" &&
      _isDate(r.date) && (r.holes === 9 || r.holes === 18) &&
      (r.startHole === 1 || (r.startHole === 10 && r.holes === 9)) &&
      arr(r.pars, r.holes, _isPar) &&
      arr(r.scores, r.holes, (s) => s === null || _int(s, 1, 15)) &&
      Number.isInteger(r.currentHole) && r.currentHole >= 0 && r.currentHole < r.holes &&
      (r.status === "in_progress" || r.status === "complete") &&
      (r.status === "in_progress" ? r.completedAt === null : _isIso(r.completedAt)) &&
      _isIso(r.createdAt) && _isIso(r.updatedAt) &&
      ratingPair(r, full18) &&
      (_nn(r.strokeIndex) || (full18 && _siComplete(r.strokeIndex))) &&
      greensOk(r) &&
      (_nn(r.putts) || arr(r.putts, r.holes, (p, i) => p === null || (_int(p, 0, 14) && (r.scores[i] === null || p <= r.scores[i] - 1)))) &&
      (_nn(r.fairways) || arr(r.fairways, r.holes, (f, i) => f === null || (typeof f === "boolean" && r.pars[i] !== 3))) &&
      (_nn(r.shots) || arr(r.shots, r.holes, (m) => Array.isArray(m) && m.length <= 20 && m.every(_isMark)));
  }
  if (storeName === "settings") {
    const w = r.welcome;
    return r.id === "settings" && _isIso(r.updatedAt) &&
      (w == null || (typeof w === "string" && w === w.trim() && w.length >= 1 && w.length <= 2000)) &&
      (r.welcomeShownAt == null || _isIso(r.welcomeShownAt)) &&
      (_nn(r.clubs) || _clubsOk(r.clubs));
  }
  return false;
}
function _clubsOk(clubs) {
  if (!Array.isArray(clubs) || clubs.length > 40) return false;
  const ids = new Set(), names = new Set();
  for (const c of clubs) {
    if (!c || typeof c !== "object" || Array.isArray(c) || Object.keys(c).sort().join() !== "hidden,id,name") return false;
    if (typeof c.id !== "string" || !ID_RE.test(c.id) || ids.has(c.id)) return false;
    if (typeof c.name !== "string" || c.name !== c.name.trim() || c.name.length < 1 || c.name.length > 20) return false;
    const n = _normName(c.name);
    if (names.has(n) || typeof c.hidden !== "boolean") return false;
    ids.add(c.id); names.add(n);
  }
  return true;
}

// ---- courses ----
async function listCourses() {
  const [courses, rounds] = await Promise.all([getAll("courses"), getAll("rounds")]);
  const played = new Map();
  for (const r of rounds) if (!(played.get(r.courseId) >= r.createdAt)) played.set(r.courseId, r.createdAt);
  const desc = (a, b) => (a < b ? 1 : a > b ? -1 : 0);
  return courses.sort((a, b) => {
    const pa = played.get(a.id), pb = played.get(b.id);
    if (pa && pb) return desc(pa, pb);
    if (pa || pb) return pa ? -1 : 1;
    return desc(a.createdAt, b.createdAt);
  });
}
async function getCourse(id) { return (await get("courses", id)) ?? null; }

function saveCourse({ id, name, holes, pars, rating, slope, strokeIndex, greens, drawings } = {}) {
  return _mutate(async () => {
    if (typeof name !== "string" || !name.trim()) throw new Error("Course name is required");
    if (holes !== 9 && holes !== 18) throw new Error("A course has 9 or 18 holes");
    if (!Array.isArray(pars) || !pars.every(_isPar)) throw new Error("Par must be 3, 4, 5, 6 or not set");
    if (!(rating === undefined || rating === null || _ratingOk(rating))) throw new Error("Course rating must be 50.0 to 85.0, one decimal");
    if (!(slope === undefined || slope === null || _slopeOk(slope))) throw new Error("Slope must be a whole number from 55 to 155");
    if (!_nn(strokeIndex) && !_siOk(strokeIndex, 18, false)) throw new Error("Stroke index: 18 holes, each 1 to 18 or empty, no number twice");
    if (!_nn(greens) && !(Array.isArray(greens) && greens.every((g) => g === null || _isPoint(g)))) throw new Error("Bad green point");
    if (!_nn(drawings) && !(Array.isArray(drawings) && drawings.every((d) => d === null || _drawingOk(d)))) throw new Error("Bad hole drawing");
    name = name.trim();
    let old = null;
    if (id !== undefined) {
      old = await get("courses", id);
      if (!old) throw new Error("Course not found");
    }
    const keep = (v, k) => (v === undefined ? old?.[k] ?? null : v);
    let ra = keep(rating, "rating"), sl = keep(slope, "slope"), si = keep(strokeIndex, "strokeIndex"), gr = keep(greens, "greens"),
      dr = keep(drawings, "drawings");
    if (_nn(ra) !== _nn(sl)) throw new Error("Enter both course rating and slope, or neither");
    if (holes === 9) ra = sl = si = null;
    if (si && si.every((v) => v === null)) si = null;
    if (gr) {
      gr = Array.from({ length: holes }, (_, i) => gr[i] ?? null);
      if (gr.every((g) => g === null)) gr = null;
    }
    if (dr) {
      dr = Array.from({ length: holes }, (_, i) => dr[i] ?? null);
      if (dr.every((d) => d === null)) dr = null;
    }
    const dup = (await getAll("courses")).find((c) => c.id !== id && _normName(c.name) === _normName(name));
    if (dup) return { duplicate: dup };
    const t = _now();
    const course = { id: old ? old.id : crypto.randomUUID(), name, holes, pars: Array.from({ length: holes }, (_, i) => pars[i] ?? null),
      createdAt: old ? old.createdAt : t, updatedAt: t };
    if (ra !== null) { course.rating = ra; course.slope = sl; }
    if (si) course.strokeIndex = [...si];
    if (gr) course.greens = gr.map((g) => (g ? { lat: g.lat, lng: g.lng } : null));
    if (dr) course.drawings = structuredClone(dr);
    // Backfill full 18-hole rounds of this course that have no rating / stroke index yet (never overwrite).
    const writes = [["courses", course]];
    let changedComplete = false;
    if (holes === 18 && (ra !== null || _siComplete(si))) {
      for (const r of await getAll("rounds")) {
        if (r.courseId !== course.id || r.holes !== 18 || r.startHole !== 1) continue;
        let ch = false;
        if (ra !== null && _nn(r.rating)) { r.rating = ra; r.slope = sl; ch = true; }
        if (_siComplete(si) && _nn(r.strokeIndex)) { r.strokeIndex = [...si]; ch = true; }
        if (ch) { r.updatedAt = t; writes.push(["rounds", r]); if (r.status === "complete") changedComplete = true; }
      }
    }
    await _putAll(writes);
    if (changedComplete) markChanged();
    return { course };
  });
}
function deleteCourse(id) {
  return _mutate(async () => {
    if ((await getAll("rounds")).some((r) => r.courseId === id)) return false;
    await del("courses", id);
    return true;
  });
}

// ---- rounds ----
async function getInProgressRound() {
  const open = (await getAll("rounds")).filter((r) => r.status === "in_progress");
  return open.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0))[0] ?? null;
}
async function getRound(id) { return (await get("rounds", id)) ?? null; }
async function listRounds() {
  const desc = (a, b) => (a < b ? 1 : a > b ? -1 : 0);
  return (await getAll("rounds")).sort((a, b) =>
    (b.status === "in_progress") - (a.status === "in_progress") || desc(a.date, b.date) || desc(a.createdAt, b.createdAt));
}

function startRound({ courseId, part, date } = {}) {
  return _mutate(async () => {
    const course = await get("courses", courseId);
    if (!course) throw new Error("Course not found");
    if (!["all", "front9", "back9"].includes(part)) throw new Error("part must be all, front9 or back9");
    if (part !== "all" && course.holes !== 18) throw new Error("Front 9 and Back 9 need an 18-hole course");
    if (!_isDate(date)) throw new Error("Date must be YYYY-MM-DD");
    if ((await getAll("rounds")).some((r) => r.status === "in_progress")) {
      throw Object.assign(new Error("A round is already in progress"), { code: "in_progress" });
    }
    const startHole = part === "back9" ? 10 : 1;
    const holes = part === "all" ? course.holes : 9;
    const pars = course.pars.slice(startHole - 1, startHole - 1 + holes);
    const t = _now();
    const round = { id: crypto.randomUUID(), courseId: course.id, courseName: course.name, date, holes, startHole, pars,
      scores: Array(holes).fill(null), currentHole: 0, status: "in_progress", createdAt: t, updatedAt: t, completedAt: null };
    if (part === "all" && course.holes === 18) {
      if (!_nn(course.rating) && !_nn(course.slope)) { round.rating = course.rating; round.slope = course.slope; }
      if (_siComplete(course.strokeIndex)) round.strokeIndex = [...course.strokeIndex];
    }
    const g = course.greens?.slice(startHole - 1, startHole - 1 + holes);
    if (g?.length === holes && g.some((p) => p)) round.greens = g.map((p) => (p ? { lat: p.lat, lng: p.lng } : null));
    await put("rounds", round);
    return round;
  });
}

function stepScore(roundId, index, delta) {
  return _mutate(async () => {
    if (delta !== 1 && delta !== -1) throw new Error("delta must be +1 or -1");
    const r = await _loadRound(roundId);
    _checkIndex(r, index);
    const cur = r.scores[index];
    const next = cur === null ? (delta === 1 ? (r.pars[index] ?? 4) : null) : cur + delta;
    if (next === null || next < 1 || next > 15 || next === cur) return r;
    r.scores[index] = next;
    if (r.putts && r.putts[index] !== null && r.putts[index] > next - 1) r.putts[index] = next - 1;
    return _saveRound(r);
  });
}
// V3 tray: tap a number to set the score directly; same 1..15 range and putts clamp as stepScore.
function setScore(roundId, index, score) {
  return _mutate(async () => {
    if (!Number.isInteger(score) || score < 1 || score > 15) throw new Error("score must be 1-15");
    const r = await _loadRound(roundId);
    _checkIndex(r, index);
    if (r.scores[index] === score) return r;
    r.scores[index] = score;
    if (r.putts && r.putts[index] !== null && r.putts[index] > score - 1) r.putts[index] = score - 1;
    return _saveRound(r);
  });
}
function clearScore(roundId, index) {
  return _mutate(async () => {
    const r = await _loadRound(roundId);
    _checkIndex(r, index);
    if (r.scores[index] === null) return r;
    r.scores[index] = null;
    return _saveRound(r);
  });
}
function setPar(roundId, index, par) {
  return _mutate(async () => {
    if (!_isPar(par)) throw new Error("Par must be 3, 4, 5, 6 or null");
    const r = await _loadRound(roundId);
    _checkIndex(r, index);
    const c = await get("courses", r.courseId);
    const ci = index + r.startHole - 1;
    const courseChanged = !!c && ci < c.pars.length && c.pars[ci] !== par;
    const fwClear = par === 3 && !_nn(r.fairways?.[index]);
    if (r.pars[index] === par && !courseChanged && !fwClear) return r;
    r.pars[index] = par;
    if (fwClear) r.fairways[index] = null;
    r.updatedAt = _now();
    const writes = [["rounds", r]];
    if (courseChanged) { c.pars[ci] = par; c.updatedAt = r.updatedAt; writes.push(["courses", c]); }
    await _putAll(writes);
    if (r.status === "complete") markChanged();
    return r;
  });
}
function setCurrentHole(roundId, index) {
  return _mutate(async () => {
    const r = await _loadRound(roundId);
    _checkIndex(r, index);
    if (r.currentHole === index) return r;
    r.currentHole = index;
    r.updatedAt = _now();
    await put("rounds", r);
    return r;
  });
}
function finishRound(roundId) {
  return _mutate(async () => {
    const r = await _loadRound(roundId);
    if (r.status === "complete") return r;
    r.status = "complete";
    r.completedAt = r.updatedAt = _now();
    await put("rounds", r);
    markChanged();
    await snapshotNow("After round"); // never rejects
    return r;
  });
}
function deleteRound(roundId) {
  return _mutate(async () => {
    const r = await get("rounds", roundId);
    if (!r) return;
    await del("rounds", roundId);
    if (r.status === "complete") markChanged();
  });
}

function setPutts(roundId, index, putts) {
  return _mutate(async () => {
    const r = await _loadRound(roundId);
    _checkIndex(r, index);
    if (!(putts === null || _int(putts, 0, 14))) throw new Error("Putts must be 0 to 14 or empty");
    const s = r.scores[index];
    if (putts !== null && s !== null && putts > s - 1) throw new Error("Putts can't be more than strokes minus one");
    if ((r.putts?.[index] ?? null) === putts) return r;
    _holeArr(r, "putts")[index] = putts;
    return _saveRound(r);
  });
}
function setFairway(roundId, index, hit) {
  return _mutate(async () => {
    const r = await _loadRound(roundId);
    _checkIndex(r, index);
    if (!(hit === true || hit === false || hit === null)) throw new Error("Fairway must be hit, missed or empty");
    if (r.pars[index] === 3) throw new Error("No fairway on a par 3");
    if ((r.fairways?.[index] ?? null) === hit) return r;
    _holeArr(r, "fairways")[index] = hit;
    return _saveRound(r);
  });
}
function addShot(roundId, index, { lat, lng, accuracy, time } = {}) {
  return _mutate(async () => {
    const r = await _loadRound(roundId);
    _checkIndex(r, index);
    if (r.status === "complete") throw new Error("Can't add marks to a finished round");
    const m = { lat, lng, accuracy, time };
    if (!_isMark(m)) throw new Error("Bad GPS mark");
    r.shots ??= Array.from({ length: r.holes }, () => []);
    if (r.shots[index].length >= 20) throw new Error("At most 20 marks per hole");
    r.shots[index].push(m);
    return _saveRound(r);
  });
}
// Hole page: log the next shot (club, where it ended, optional GPS where it ended). "hole" ends the hole and fills
// its score, putts and (par 4/5) fairway from the log, except what was typed on the card.
function logShot(roundId, index, { club = null, lie, fix = null } = {}) {
  return _mutate(async () => {
    const r = await _loadRound(roundId);
    _checkIndex(r, index);
    const m = { lie };
    if (club !== null) m.club = club;
    if (fix) {
      if (r.status === "complete") throw new Error("Can't add GPS marks to a finished round");
      Object.assign(m, { lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy, time: fix.time });
    }
    if (!_isMark(m)) throw new Error("Bad shot");
    const marks = r.shots?.[index] ?? [];
    if (marks.length >= 20) throw new Error("At most 20 shots per hole");
    if (shotLogTotals(marks).done) throw new Error("This hole is finished");
    const was = _logCard(r, index);
    r.shots ??= Array.from({ length: r.holes }, () => []);
    r.shots[index].push(m);
    _scoreFromLog(r, index, was);
    return _saveRound(r);
  });
}
// What the shot log alone puts on the card: nulls until holed; fairways undefined when the log can't tell.
function _logCard(r, index) {
  const marks = r.shots?.[index] ?? [], t = shotLogTotals(marks);
  if (!t.done) return { scores: null, putts: null, fairways: null };
  const scores = Math.min(15, t.strokes), first = marks.find((x) => x.lie).lie;
  return { scores, putts: Math.min(t.putts, scores - 1),
    fairways: r.pars[index] === 3 || ["hole", "green", "fringe"].includes(first) ? undefined : first === "fairway" };
}
// After the log changed: score, putts and fairway follow it where the card is empty or still holds what the log gave
// before (`was`, _logCard before the change). Anything else was typed on the card and stays.
function _scoreFromLog(r, index, was) {
  const now = _logCard(r, index);
  for (const key of ["scores", "putts", "fairways"]) {
    const cur = r[key]?.[index] ?? null;
    if (now[key] !== undefined && now[key] !== cur && (cur === null || cur === was[key])) _holeArr(r, key)[index] = now[key];
  }
  const s = r.scores[index];
  if (s !== null && r.putts?.[index] > s - 1) r.putts[index] = s - 1;
}
// Hole page, hit first: the next shot (club, optional GPS of the spot it's hit from). Where it ended is set later
// with editShot. Rejects while the last shot's end isn't set, on a holed hole, at 20 entries, or a fix on a finished round.
function hitShot(roundId, index, { club = null, fix = null } = {}) {
  return _mutate(async () => {
    const r = await _loadRound(roundId);
    _checkIndex(r, index);
    const m = { from: true };
    if (club !== null) m.club = club;
    if (fix) {
      if (r.status === "complete") throw new Error("Can't add GPS marks to a finished round");
      Object.assign(m, { lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy, time: fix.time });
    }
    if (!_isMark(m)) throw new Error("Bad shot");
    const marks = r.shots?.[index] ?? [];
    if (marks.length >= 20) throw new Error("At most 20 shots per hole");
    const t = shotLogTotals(marks);
    if (t.done) throw new Error("This hole is finished");
    if (t.pending) throw new Error(`Say where shot ${t.shots} ended first`);
    r.shots ??= Array.from({ length: r.holes }, () => []);
    r.shots[index].push(m);
    return _saveRound(r);
  });
}
// Change any shot: `club` (id or null) and/or `lie` (where it ended; null only for the last `from` shot). "hole" only on
// the last shot. Score, putts and fairway follow the log. Works on finished rounds.
function editShot(roundId, index, shot, patch = {}) {
  return _mutate(async () => {
    const r = await _loadRound(roundId);
    _checkIndex(r, index);
    const marks = r.shots?.[index] ?? [];
    const m = marks[shot];
    if (!m) throw new Error("Shot not found");
    const was = _logCard(r, index);
    const next = { ...m };
    if ("club" in patch) { if (patch.club === null) delete next.club; else next.club = patch.club; }
    if ("lie" in patch) {
      if (patch.lie === null && !(m.from && shot === marks.length - 1)) throw new Error("Choose where it ended");
      if (patch.lie === "hole" && shot !== marks.length - 1) throw new Error("Only the last shot can go in the hole");
      if (patch.lie === null) delete next.lie; else next.lie = patch.lie;
    }
    if (!_isMark(next)) throw new Error("Bad shot");
    marks[shot] = next;
    if ("lie" in patch) _scoreFromLog(r, index, was);   // a club change leaves the card's numbers alone
    return _saveRound(r);
  });
}
// Remove any shot; the rest keep their order. Score, putts and fairway follow the log.
function deleteShot(roundId, index, shot) {
  return _mutate(async () => {
    const r = await _loadRound(roundId);
    _checkIndex(r, index);
    const marks = r.shots?.[index] ?? [];
    if (!marks[shot]) throw new Error("Shot not found");
    const was = _logCard(r, index);
    marks.splice(shot, 1);
    _scoreFromLog(r, index, was);
    if (r.shots.every((x) => !x.length)) delete r.shots;
    return _saveRound(r);
  });
}
function undoShot(roundId, index) {
  return _mutate(async () => {
    const r = await _loadRound(roundId);
    _checkIndex(r, index);
    if (!r.shots?.[index]?.length) return r;
    const was = _logCard(r, index);
    r.shots[index].pop();
    _scoreFromLog(r, index, was);
    if (r.shots.every((m) => !m.length)) delete r.shots;
    return _saveRound(r);
  });
}
function setShotClub(roundId, index, markIndex, clubId) {
  return _mutate(async () => {
    if (!(clubId === null || (typeof clubId === "string" && ID_RE.test(clubId)))) throw new Error("Bad club id");
    const r = await _loadRound(roundId);
    _checkIndex(r, index);
    const m = r.shots?.[index]?.[markIndex];
    if (!m) throw new Error("Mark not found");
    if ((m.club ?? null) === clubId) return r;
    if (clubId === null) delete m.club; else m.club = clubId;
    return _saveRound(r);
  });
}
function setGreen(roundId, index, { lat, lng } = {}) {
  return _mutate(async () => {
    const r = await _loadRound(roundId);
    if (r.status === "complete") throw new Error("Can't mark a green on a finished round");
    _checkIndex(r, index);
    const p = { lat, lng };
    if (!_isPoint(p)) throw new Error("Bad green point");
    const same = (g) => !!g && g.lat === lat && g.lng === lng;
    const c = await get("courses", r.courseId);
    const ci = index + r.startHole - 1;
    const courseOk = !!c && ci < c.holes;
    const roundCh = !same(r.greens?.[index]), courseCh = courseOk && !same(c.greens?.[ci]);
    if (!roundCh && !courseCh) return r;
    const t = _now(), writes = [];
    if (roundCh) { _holeArr(r, "greens")[index] = { lat, lng }; r.updatedAt = t; writes.push(["rounds", r]); }
    if (courseCh) {
      c.greens ??= Array(c.holes).fill(null);
      c.greens[ci] = { lat, lng };
      c.updatedAt = t;
      writes.push(["courses", c]);
    }
    await _putAll(writes);
    return r;
  });
}

// Save one hole's drawing on the course (null removes it).
function setDrawing(courseId, holeNumber, drawing) {
  return _mutate(async () => {
    if (!(drawing === null || _drawingOk(drawing))) throw new Error("Bad hole drawing");
    const c = await get("courses", courseId);
    if (!c) throw new Error("Course not found");
    if (!_int(holeNumber, 1, c.holes)) throw new Error("Hole out of range");
    const d = c.drawings ?? Array(c.holes).fill(null);
    d[holeNumber - 1] = drawing === null ? null : structuredClone(drawing);
    if (d.every((x) => x === null)) delete c.drawings; else c.drawings = d;
    c.updatedAt = _now();
    await put("courses", c);
    markChanged();
    return c;
  });
}

// ---- settings (F7, F11, F13); the welcome functions are the shell's ----
const DEFAULT_CLUBS = [["driver", "Driver"], ["3w", "3W"], ["5w", "5W"], ["hybrid", "Hybrid"],
  ...[3, 4, 5, 6, 7, 8, 9].map((n) => [`${n}i`, `${n}-iron`]), ["pw", "PW"], ["gw", "GW"], ["sw", "SW"], ["lw", "LW"], ["putter", "Putter"]]
  .map(([id, name]) => ({ id, name, hidden: false }));

async function getSettings() {
  return (await get("settings", "settings")) ??
    { id: "settings", clubs: null, welcome: null, welcomeShownAt: null, trackPutts: null, trackFairways: null, trackGps: null, updatedAt: null };
}
function clubList(settings) { return settings?.clubs ?? DEFAULT_CLUBS.map((c) => ({ ...c })); }
function tracking(settings) {
  const on = (v) => (typeof v === "boolean" ? v : true);
  return { trackPutts: on(settings?.trackPutts), trackFairways: on(settings?.trackFairways), trackGps: on(settings?.trackGps) };
}
function saveClubs(clubs) {
  return _mutate(async () => {
    if (!Array.isArray(clubs)) throw new Error("Clubs must be a list");
    const list = clubs.map((c) => ({ id: c?.id ?? crypto.randomUUID(), name: typeof c?.name === "string" ? c.name.trim() : c?.name, hidden: c?.hidden }));
    if (list.length > 40) throw new Error("At most 40 clubs");
    if (!_clubsOk(list)) throw new Error("Each club needs a name of 1 to 20 characters, different from the others");
    const cur = clubList(await getSettings());
    if (!cur.every((c) => list.some((x) => x.id === c.id))) throw new Error("Clubs can be hidden but not removed");
    let changed = false;
    const rec = await writeSettings((s) => {
      if (JSON.stringify(clubList(s)) === JSON.stringify(list)) return null;
      changed = true;
      return { ...s, clubs: list, updatedAt: _now() };
    });
    if (changed) { lsSet("hasData", "1"); markChanged(); }
    return rec;
  });
}
function saveTrack({ trackPutts, trackFairways, trackGps } = {}) {
  return _mutate(async () => {
    const next = { trackPutts, trackFairways, trackGps };
    if (!Object.values(next).every((v) => typeof v === "boolean")) throw new Error("Each switch must be on or off");
    let changed = false;
    const rec = await writeSettings((s) => {
      const cur = tracking(s);
      if (Object.keys(next).every((k) => cur[k] === next[k])) return null;
      changed = true;
      return { ...s, ...next, updatedAt: _now() };
    });
    if (changed) { lsSet("hasData", "1"); markChanged(); }
    return rec;
  });
}

// ---- bundled course list (F6); read-only, never stored ----
function _entryOk(e) {
  if (!e || typeof e !== "object" || Array.isArray(e)) return false;
  const h = e.holes;
  const perHole = (a, ok) => _nn(a) || (h !== null && Array.isArray(a) && a.length === h && a.every(ok));
  return typeof e.id === "string" && e.id !== "" && typeof e.name === "string" && e.name !== "" && e.name === e.name.trim() &&
    _fin(e.lat, -90, 90) && _fin(e.lng, -180, 180) && (e.city === null || typeof e.city === "string") &&
    (h === null || h === 9 || h === 18) &&
    perHole(e.pars, (p) => _int(p, 3, 6)) &&
    (e.tees === null || (Array.isArray(e.tees) && e.tees.every((t) => t && typeof t.name === "string" && _ratingOk(t.rating) && _slopeOk(t.slope)))) &&
    perHole(e.greens, (g) => g === null || _isPoint(g)) &&
    perHole(e.drawings, (d) => d === null || _drawingOk(d)) &&
    (_nn(e.strokeIndex) || (h !== null && _siOk(e.strokeIndex, h, false))) &&
    ["osm", "osm+card", "card"].includes(e.source);
}
let _refs = null;
async function loadCourseRefs() {
  if (_refs) return _refs;
  try {
    const d = await (await fetch("courses-tampa-bay.json")).json();
    if (!d || d.version !== 1 || !Array.isArray(d.courses)) return null;
    return (_refs = d.courses.filter(_entryOk));
  } catch { return null; }
}
function findCourseRefs(refs, query, near) {
  const norm = (s) => s.toLowerCase().replace(/\s+/g, "");
  const q = norm(query ?? "");
  const hits = refs.filter((e) => norm(e.name).includes(q)).map((entry) => ({ entry, m: near ? _meters(near, entry) : null }));
  if (near) hits.sort((a, b) => a.m - b.m || (a.entry.name < b.entry.name ? -1 : a.entry.name > b.entry.name ? 1 : 0));
  return hits.map(({ entry, m }) => ({ entry, miles: m === null ? null : _r1(m / 1609.344) }));
}
// Hole numbers in the part about to be played that have no par, and that have no map (the hole page draws a plain sketch).
function courseGaps(course, part = "all") {
  const from = part === "back9" ? 10 : 1, to = part === "front9" ? 9 : course.holes;
  const nums = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  return { holes: nums.length, pars: nums.filter((n) => _nn(course.pars[n - 1])), maps: nums.filter((n) => _nn(course.drawings?.[n - 1])) };
}
function courseDraft(entry, holes, teeIndex) {
  const h = entry.holes ?? holes;
  if (h !== 9 && h !== 18) throw new Error("Choose 9 or 18 holes");
  const tee = h === 18 && Number.isInteger(teeIndex) ? entry.tees?.[teeIndex] ?? null : null;
  return {
    name: entry.name, holes: h,
    pars: entry.pars ? [...entry.pars] : Array(h).fill(null),
    rating: tee ? tee.rating : null, slope: tee ? tee.slope : null,
    strokeIndex: h === 18 && entry.strokeIndex ? [...entry.strokeIndex] : null,
    greens: entry.greens && entry.greens.length === h ? entry.greens.map((g) => (g ? { lat: g.lat, lng: g.lng } : null)) : null,
    drawings: entry.drawings && entry.drawings.length === h ? structuredClone(entry.drawings) : null
  };
}

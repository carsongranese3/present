// Checklist points, at-bats and the sums behind At-bats and Progress. No screens here.

// ---------- Points and ratings ----------

async function loadPoints() {
  return (await get("settings", "settings"))?.points ?? DEFAULT_POINTS;
}
// patch: fields to change, or a function of the current record that returns them. Nothing invalid is written.
async function saveSettings(patch) {
  const rec = await writeSettings((cur) => {
    const next = { ...cur, ...(typeof patch === "function" ? patch(cur) : patch), updatedAt: now() };
    return validateRecord("settings", next) ? next : null;
  });
  markChanged();
  return rec;
}
const savePoints = async (points) => (await saveSettings({ points })).points ?? DEFAULT_POINTS;
const ratingOf = (clip, point) => clip.ratings.find((r) => r.point === point)?.value ?? null;
const whyOf = (clip, point) => clip.ratings.find((r) => r.point === point)?.why ?? "";
// why: what was good or bad about it. It belongs to this grade, so a new grade starts without one.
const setRating = (clip, point, value, why = "") => {
  const said = why.trim().slice(0, MAX_WHY).trim();
  clip.ratings = clip.ratings.filter((r) => r.point !== point).concat(value == null ? [] : { point, value, ...(said ? { why: said } : {}) });
};
// "Good" | "Work on it" | null (not graded). With no point it is the whole clip: one point to work on is enough.
const clipGrade = (clip, point = null) => {
  const values = point === null ? clip.ratings.map((r) => r.value) : [ratingOf(clip, point)];
  return values.includes("Work on it") ? "Work on it" : values.includes("Good") ? "Good" : null;
};
// Training clips by day, newest day first; inside a day one row per skill, in the order they were done.
function trainingDays(clips) {
  const days = new Map();
  for (const c of clips.filter((c) => SKILLS[c.type]).sort(byWhen)) days.set(c.date, [...(days.get(c.date) ?? []), c]);
  return [...days].reverse().map(([date, list]) => ({ date, clips: list,
    rows: Object.keys(SKILLS).map((type) => ({ type, clips: list.filter((c) => c.type === type) })).filter((r) => r.clips.length) }));
}
// The reasons used before for this point, newest first and each once: [{ value, why }].
function usedReasons(clips, type, point, most = 3) {
  const seen = new Set(), out = [];
  for (const c of clips.filter((c) => c.type === type).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))) {
    const r = c.ratings.find((x) => x.point === point && x.why), key = r && `${r.value}\n${r.why.toLowerCase()}`;
    if (!r || r.value === "Skip" || seen.has(key) || out.filter((x) => x.value === r.value).length >= most) continue;
    seen.add(key);
    out.push({ value: r.value, why: r.why });
  }
  return out;
}
// The skill's points as they are now, then any this data was rated on that have since left the list.
function pointNames(points, type, clips) {
  const listed = points.filter((p) => p.type === type).map((p) => p.name);
  return { listed, gone: [...new Set(clips.flatMap((c) => c.ratings.map((r) => r.point)))].filter((n) => !listed.includes(n)) };
}

// ---------- At-bats ----------

// The at-bat with this list of pitches: every count worked out again, and nothing left after the pitch that ends it.
// A picked result stays only while the pitch it came from is still the last one.
function repitch(atbat, pitches) {
  let count = { balls: 0, strikes: 0, ended: null };
  const out = [];
  for (const p of pitches) {
    if (count.ended) break;
    out.push({ ...p, balls: count.balls, strikes: count.strikes });
    count = countAfter(count, p);
  }
  const sameEnd = out.length === pitches.length && pitches.at(-1) === atbat.pitches.at(-1);
  const result = atbat.result === HBP && sameEnd ? HBP
    : count.ended === "in play" ? (sameEnd && IN_PLAY_RESULTS.includes(atbat.result) ? atbat.result : "") : count.ended ?? "";
  return { ...atbat, pitches: out, result };
}
// Adds a pitch to a copy of the at-bat; null if it has already ended. call: "ball" | "strike" for a take, otherwise null.
// t: its moment in the at-bat's video, in file seconds, when there is one.
function addPitch(atbat, { type, x, y, action, call = null, t = null }, hitBatter = false) {
  if (atbatDone(atbat)) return null;
  const next = repitch(atbat, [...atbat.pitches, { type, x, y, action: hitBatter ? "take" : action, call: hitBatter ? "ball" : call, ...(t === null ? {} : { t }) }]);
  return hitBatter ? { ...next, result: HBP } : next;
}
const undoPitch = (atbat) => repitch(atbat, atbat.pitches.slice(0, -1));
const removePitch = (atbat, i) => repitch(atbat, atbat.pitches.filter((_, k) => k !== i));
const setCall = (atbat, i, call) => repitch(atbat, atbat.pitches.map((p, k) => (k === i ? { ...p, call } : p)));
const atbatDone = (a) => (!a.pitches.length && !!a.result) || a.result === HBP || !!countOf(a.pitches).ended;
const atbatResult = (a) => a.result || (countOf(a.pitches).ended ? "Result not picked" : "Not finished");
// Type and location only: the counts and the result stand (repitch would read an edited last pitch as a new one).
const setPitch = (atbat, i, patch) => ({ ...atbat, pitches: atbat.pitches.map((p, k) => (k === i ? { ...p, ...patch } : p)) });

// Another video (or none) makes the saved moments meaningless.
const setVideo = (atbat, clipId) => (clipId === atbat.clipId ? atbat : { ...atbat, clipId, pitches: atbat.pitches.map(({ t, ...p }) => p) });

async function saveAtBat(atbat) {
  atbat.updatedAt = now();
  if (!validateRecord("atbat", atbat)) throw new Error("bad at-bat");
  await put("atbat", atbat);
  markChanged();
}
async function deleteAtBat(id) {
  await del("atbat", id);
  if (!(await getAll("clip")).length && !(await getAll("atbat")).length) localStorage.removeItem(LS_PREFIX + "hasData");
  markChanged();
}

// ---------- Rates ----------

const MIN_SAMPLE = 15;   // below this only the count is shown
const rateText = (n, of) => (of >= MIN_SAMPLE ? `${n} of ${of} (${Math.round((100 * n) / of)}%)` : `${n} of ${of}`);

const swung = (p) => p.action !== "take";
// Every figure as [how many, out of how many]. The ones that need a location use only pitches that have one.
function approach(atbats) {
  const all = atbats.flatMap((a) => a.pitches.map((p, i) => ({ ...p, first: i === 0, result: a.result, hit: p.action === "in play" && HITS.includes(a.result) })));
  const rate = (from, test) => [from.filter(test).length, from.length];
  const rows = (key, values) => values.map(([v, label]) => {
    const at = all.filter((p) => key(p) === v), n = (a) => at.filter((p) => p.action === a).length;
    return { label, pitches: at.length, take: n("take"), miss: n("miss"), foul: n("foul"), inPlay: n("in play"), hits: at.filter((p) => p.hit).length };
  }).filter((r) => r.pitches);
  const counts = [0, 1, 2, 3].flatMap((b) => [0, 1, 2].map((s) => [`${b}-${s}`, `${b}-${s}`]));
  const touched = (p) => p.action !== "miss", spotted = all.filter(located);
  const pitched = atbats.filter((a) => a.pitches.length), finished = pitched.filter(atbatDone);
  // hits of the balls put in play, by where the count stood; one with no result picked yet isn't counted
  const inPlay = all.filter((p) => p.action === "in play" && p.result);
  return { pitches: all,
    logged: { pitched: pitched.length, resultOnly: atbats.filter((a) => !a.pitches.length && a.result).length },
    contact: rate(all.filter(swung), touched),
    first: rate(all.filter((p) => p.first), swung),
    twoStrike: rate(all.filter((p) => p.strikes === 2 && swung(p)), touched),
    perAtBat: { pitches: finished.reduce((n, a) => n + a.pitches.length, 0), atbats: finished.length },
    byEdge: [["Ahead", (p) => p.balls > p.strikes], ["Even", (p) => p.balls === p.strikes], ["Behind", (p) => p.balls < p.strikes]]
      .map(([label, test]) => ({ label, hits: rate(inPlay.filter(test), (p) => p.hit) })),
    results: RESULTS.map((r) => [r, atbats.filter((a) => a.result === r).length]).filter(([, n]) => n),
    spotted: spotted.length,
    chase: rate(spotted.filter((p) => !inZone(p)), swung),
    zoneContact: rate(spotted.filter((p) => inZone(p) && swung(p)), touched),
    byCount: rows((p) => `${p.balls}-${p.strikes}`, counts),
    byType: rows((p) => p.type, [...PITCH_TYPES.map((t) => [t, t]), [null, "Not set"]]) };
}

// ---------- Progress ----------

const monthOf = (date) => date.slice(0, 7);
// Times by day, for one base and practice or game (a group from popGroups). accuracy is the day's coarsest.
function popDays(group) {
  return [...new Set(group.throws.map((x) => x.clip.date))].sort().map((date) => {
    const day = group.throws.filter((x) => x.clip.date === date);
    const avg = (k) => day.reduce((a, x) => a + x.times[k], 0) / day.length;
    return { date, n: day.length, pop: avg("pop"), transfer: avg("transfer"), throw: avg("throw"), accuracy: Math.max(...day.map((x) => x.times.accuracy)) };
  });
}
// How often each point was Good, by month, for the clips of one skill and practice or game. Skip doesn't count.
function goodByMonth(clips, points, type) {
  const rated = clips.filter((c) => c.ratings.some((r) => r.value !== "Skip"));
  const months = [...new Set(rated.map((c) => monthOf(c.date)))].sort();
  const { listed, gone } = pointNames(points, type, rated), tally = new Map();   // "month\npoint" -> [good, rated]
  for (const c of rated) for (const r of c.ratings) {
    if (r.value === "Skip") continue;
    const key = `${monthOf(c.date)}\n${r.point}`, cell = tally.get(key) ?? [0, 0];
    tally.set(key, [cell[0] + (r.value === "Good"), cell[1] + 1]);
  }
  // shortcut: at most 100 rows, the skill's own points first; page them if anyone ever renames that many.
  const rows = [...listed.map((point) => [point, false]), ...gone.map((point) => [point, true])].slice(0, 100)
    .map(([point, off]) => ({ point, gone: off, cells: months.map((m) => tally.get(`${m}\n${point}`) ?? [0, 0]) })).filter((r) => r.cells.some(([, of]) => of));
  return { months, rows };
}
// Oldest and newest clip with a video, per skill, practice or game, and base for throws.
function firstAndLast(clips, media) {
  const groups = new Map();
  for (const c of [...clips].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))) {
    if (!media.get(c.id)?.video) continue;
    const base = c.type === "throw" ? infoOf(c, "base") : null, key = [c.type, base, c.setting].join("|");
    if (!groups.has(key)) groups.set(key, { type: c.type, base, setting: c.setting, clips: [] });
    groups.get(key).clips.push(c);
  }
  return [...groups.values()].filter((g) => g.clips.length > 1).map((g) => ({ ...g, oldest: g.clips[0], newest: g.clips[g.clips.length - 1] }));
}

// ---------- Practice first (F10): what to work on, and whether it is getting better ----------

const WINDOW = 8;                        // "lately" is the last 8, compared with the 8 before
const TREND_MIN = 5;                     // needed in each of the two before there is a word
const FOCUS_MIN = 3;                     // of the last 8, before something can be suggested
const USUAL_OF = 10, USUAL_MIN = 3;      // usual: the average of the last 10 throws, once there are 3
const byWhen = (a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt);
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const goodOf = (history) => [history.filter((x) => x.good).length, history.length];

// Every time this point was rated Good or Work on it, oldest first. Skip doesn't count.
const pointHistory = (clips, type, point) => clips.filter((c) => c.type === type).sort(byWhen)
  .flatMap((c) => { const v = ratingOf(c, point); return v === "Good" || v === "Work on it" ? [{ clip: c, good: v === "Good" }] : []; });

const usualOf = (throws) => (throws.length < USUAL_MIN ? null
  : Object.fromEntries(["transfer", "throw"].map((k) => [k, mean(throws.slice(-USUAL_OF).map((x) => x.times[k]))])));
// Every timed throw, oldest first. usual: from the earlier throws of the same base and setting, null until there are 3.
function throwHistory(clips) {
  return popGroups(clips).groups.flatMap((g) => {
    const list = [...g.throws].sort((a, b) => byWhen(a.clip, b.clip));
    return list.map((x, i) => ({ ...x, base: g.base, setting: g.setting, usual: usualOf(list.slice(0, i)) }));
  }).sort((a, b) => byWhen(a.clip, b.clip));
}
// Compared in thousandths, so a difference of exactly the video's accuracy reads as the same.
function versus(value, usual, accuracy) {
  const ms = Math.round((value - usual) * 1000);
  return { by: Math.abs(ms) / 1000, word: Math.abs(ms) <= Math.round(accuracy * 1000) ? "same" : ms > 0 ? "slower" : "quicker" };
}
const versusText = (part, v) => (v.word === "same" ? `${part}: same as usual` : `${part} ${v.by.toFixed(2)} s ${v.word} than usual`);
// A throw is "good" for transfer when it wasn't slower than usual.
const transferHistory = (clips) => throwHistory(clips).filter((x) => x.usual)
  .map((x) => ({ clip: x.clip, good: versus(x.times.transfer, x.usual.transfer, x.times.accuracy).word !== "slower" }));
const historyOf = (clips, { type, point }) => (type === "throw" ? transferHistory(clips) : pointHistory(clips, type, point));

const GOOD_STEP = 0.25, TIME_STEP = 30;   // a quarter more or fewer Good; for times, 0.03 s and more than the accuracy
function trend(history) {
  const now = goodOf(history.slice(-WINDOW)), then = goodOf(history.slice(-2 * WINDOW, -WINDOW));
  if (now[1] < TREND_MIN || then[1] < TREND_MIN) return { now, then, word: null };
  const d = now[0] / now[1] - then[0] / then[1];
  return { now, then, word: d > GOOD_STEP - 1e-9 ? "Getting better" : d < 1e-9 - GOOD_STEP ? "Slipping" : "Holding" };
}
// throws: one base and setting, oldest first. part: "transfer" | "throw".
function timeTrend(throws, part) {
  const half = (list) => ({ n: list.length, avg: list.length ? mean(list.map((x) => x.times[part])) : null, accuracy: list.length ? Math.max(...list.map((x) => x.times.accuracy)) : 0 });
  const now = half(throws.slice(-WINDOW)), then = half(throws.slice(-2 * WINDOW, -WINDOW));
  if (now.n < TREND_MIN || then.n < TREND_MIN) return { now, then, word: null };
  const ms = Math.round((now.avg - then.avg) * 1000);
  const moved = Math.abs(ms) >= TIME_STEP && Math.abs(ms) > Math.round(Math.max(now.accuracy, then.accuracy) * 1000);
  return { now, then, word: !moved ? "Holding" : ms < 0 ? "Getting better" : "Slipping" };
}
// The transfer's word, and the base and setting it is for: the most recently thrown one with enough for a word, else the newest throw's.
function transferTrend(clips) {
  const all = throwHistory(clips).reverse();
  const at = ({ base, setting }) => ({ base, setting, ...timeTrend(all.filter((x) => x.base === base && x.setting === setting).reverse(), "transfer") });
  const groups = all.filter((x, i) => all.findIndex((y) => y.base === x.base && y.setting === x.setting) === i).map(at);
  return groups.find((g) => g.word) ?? groups[0] ?? null;
}
// Up to 3: lowest share of Good first, then the most recently missed; one per skill while other skills have one.
function suggestFocus(clips, points) {
  const found = [];
  const consider = (type, point, history) => {
    const [good, of] = goodOf(history), missed = history.filter((x) => !x.good);
    if (of >= FOCUS_MIN && missed.length) found.push({ type, point, share: good / of, when: missed[missed.length - 1].clip });
  };
  for (const type of Object.keys(SKILLS)) {
    const lately = clips.filter((c) => c.type === type && c.ratings.some((r) => r.value !== "Skip")).sort(byWhen).slice(-WINDOW);
    for (const { name } of points.filter((p) => p.type === type)) consider(type, name, pointHistory(lately, type, name));
  }
  consider("throw", "transfer", transferHistory(clips).slice(-WINDOW));
  found.sort((a, b) => a.share - b.share || byWhen(b.when, a.when));
  const first = found.filter((f) => found.find((x) => x.type === f.type) === f);
  return [...first, ...found.filter((f) => !first.includes(f))].slice(0, MAX_FOCUS).map(({ type, point }) => ({ type, point }));
}
const focusOf = (settings, clips, points) => (settings?.focus?.length ? settings.focus : suggestFocus(clips, points));
const sameFocus = (a, b) => a.type === b.type && a.point === b.point;
const isListed = (points, f) => f.type === "throw" || points.some((p) => p.type === f.type && p.name === f.point);

// One short drill for each starting point. A point the player added or renamed has none until they write one.
const DRILLS = Object.fromEntries(Object.entries({
  throw: { transfer: "From your knees, take soft tosses and get the ball into your throwing hand by your ear, without throwing. Do ten smooth ones before going any faster." },
  block: {
    "first move down": "From your stance, have a partner show a ball low and drop to both knees as soon as you see it. Ten times, resetting fully each time.",
    "glove to the ground first": "In full gear, on your knees with no ball, snap your glove to the dirt between your knees and hold it. Then add easy tosses that bounce in front of you.",
    "chest over and angled to the plate": "In full gear, have a partner toss tennis balls that bounce to each side. Round your shoulders over every one and turn your chest back toward the plate.",
    "chin tucked": "In full gear, block easy bounced tennis balls and watch each one into your chest. Keep your chin down until the ball stops.",
    "ball stays close": "In full gear, block easy tosses and look at where each ball ends up. Breathe out, keep your chest soft and try to keep it within a step.",
    recovery: "In full gear, block an easy toss, get to your feet, pick up the ball and set to throw. Go slowly until the steps feel the same every time."
  },
  frame: {
    "quiet setup": "Set your target and stay still while your partner counts to two, then tosses. Move only your glove to the ball.",
    "beats the ball to the spot": "Catch easy tosses from a short distance to different spots. Start your glove as soon as you see where the ball is going.",
    "thumb and wrist work": "Take easy tosses low and to each side from a few steps away. Turn your thumb around the outside of each ball, slowly.",
    "catches toward the zone": "Catch easy tosses at the edges and meet each one from the outside, moving your glove a little toward the middle.",
    "holds the finish": "After every catch, hold your glove still for a count of two before you give the ball back."
  },
  transition: {
    "feet start on time": "Have a partner toss to you and start your feet as the ball arrives. Stop in your throwing position and check it, with no throw.",
    "glove to ear": "Catch an easy toss and bring glove and hand together to your throwing-side ear. Stop there.",
    "clean exchange": "Put a ball in your glove and move it to your throwing hand with a four-seam grip, ten times slowly, then ten times quicker.",
    "direction to the base": "Draw a line toward second base and step along it after each catch. Check that your front shoulder points the same way.",
    balance: "Catch, set your feet, then freeze where you would let go for a count of two. If you tip, slow down."
  },
  swing: {
    balance: "Swing off a tee and hold your finish for a count of three.",
    "hands back": "Off a tee, take your stride and pause with your hands still back, then swing.",
    "front side stays closed": "Hit easy front toss the other way, keeping your front shoulder in as long as you can.",
    "barrel path": "Set the tee at the middle of the zone and hit line drives back up the middle.",
    "contact out front": "Move the tee a little ahead of your front foot and hit line drives from there.",
    finish: "Take easy swings off a tee and let the bat come all the way around before you stop."
  }
}).flatMap(([type, by]) => Object.entries(by).map(([point, text]) => [`${type}\n${point}`, text])));
const drillFor = (settings, f) => settings?.drills?.find((d) => sameFocus(d, f))?.text ?? DRILLS[`${f.type}\n${f.point}`] ?? null;

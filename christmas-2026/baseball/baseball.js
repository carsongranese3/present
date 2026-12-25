// Pure rules: no screen, no storage. Players come from players.json, most famous first (tools/build_players.py).

// ---------- Players ----------

// Rows -> player objects in the shape of the spec. all keeps the file's order: most famous first.
function readPlayers(data) {
  const at = Object.fromEntries(data.fields.map((f, i) => [f, i]));
  const part = (keys, v, empty) => Object.fromEntries(keys.map((k, i) => [k, v ? v[i] : empty]));
  const all = data.players.map((row) => {
    const p = {};
    for (const f of data.fields) p[f] = row[at[f]] ?? null;
    p.hof = !!p.hof;
    p.awards = part(data.awards, p.awards, 0);
    if (!p.best) p.best = { hr: 0, sb: 0, avg: null, w: p.w === null ? null : 0, so: p.w === null ? null : 0 };
    else p.best = part(data.best, p.best);
    return p;
  });
  return { all, byId: new Map(all.map((p) => [p.id, p])), teams: data.teams };
}

// The franchise with the most seasons, first one on a tie.
function mainTeam(p) {
  const years = new Map();
  for (const [t, from, to] of p.teams) years.set(t, (years.get(t) ?? 0) + to - from + 1);
  return [...years].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}

// ---------- Names ----------

const nameWords = (s) => {
  const w = s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[-‐–]/g, " ").replace(/[^a-z ]/g, "").split(" ").filter(Boolean);
  while (w.length > 1 && /^(jr|sr|ii|iii|iv)$/.test(w[w.length - 1])) w.pop();
  return w;
};
const nameKey = (s) => nameWords(s).join("");
// Everything that counts as this name: the whole name, and it without its first word(s), down to the last word.
const keysOf = (p) => (p.keys ??= nameWords(p.name).map((_, i, w) => w.slice(i).join("")));
const surname = (p) => keysOf(p)[keysOf(p).length - 1];

// Edits between two words (add, drop, change, or swap two neighbors), or max + 1 when there are more than max.
function edits(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let older = [], prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], older[j - 2] + 1);
    }
    if (Math.min(...row) > max) return max + 1;
    older = prev; prev = row;
  }
  return Math.min(prev[b.length], max + 1);
}

// Names that are someone else's, not a typo: any player's full name, the last name of a well-known player, or a common first name.
let realNames = null;
function isRealName(key, all) {
  if (realNames?.all !== all) {
    const keys = new Set(), firsts = new Map();
    for (const p of all) {
      keys.add(keysOf(p)[0]);
      if (p.fame > 60) keys.add(surname(p));
      const first = nameWords(p.name)[0];
      firsts.set(first, (firsts.get(first) ?? 0) + 1);
    }
    for (const [first, n] of firsts) if (n >= 5) keys.add(first);
    realNames = { all, keys };
  }
  return realNames.keys.has(key);
}

// One typed word as a misspelling of a real one: same first letter, 1 letter off (2 in 8+). Names of 3 letters or fewer must be exact.
function isTypo(typed, real) {
  const max = real.length >= 8 ? 2 : real.length > 3 ? 1 : 0;
  return typed[0] === real[0] && edits(typed, real, max) <= max;
}
// One word is checked against the last name; more are checked word by word, so a wrong first name isn't a typo.
function isNear(words, p) {
  if (words.length === 1) return keysOf(p).slice(1).concat(keysOf(p).length === 1 ? keysOf(p) : []).some((k) => isTypo(words[0], k));
  const real = nameWords(p.name).slice(-words.length);
  return real.length === words.length && words.every((w, i) => isTypo(w, real[i]));
}

// The player a typed answer means, among answers (most famous first).
// { player } | { player, typo: true } when it was misspelled | { used: player } when it only fits someone already used | null
function findAnswer(typed, answers, used, all) {
  const key = nameKey(typed);
  if (key.length < 2) return null;
  const pick = (hits) => {
    if (!hits.length) return null;
    const player = hits.find((p) => !used.has(p.id));
    return player ? { player } : { used: hits[0] };
  };
  const exact = pick(answers.filter((p) => keysOf(p).includes(key)));
  if (exact) return exact;
  if (key.length < 3 || isRealName(key, all)) return null;
  const words = nameWords(typed);
  const near = answers.filter((p) => isNear(words, p));
  const hit = new Set(near.map(surname)).size === 1 ? pick(near) : null;
  return hit?.player ? { ...hit, typo: true } : hit;
}

// ---------- Prompts ----------

// The same rules as matches() in tools/build_players.py. "pitcher" also takes in two-way players.
function fits(p, test) {
  return test.every(([field, op, value]) => {
    const v = field === "pitcher" ? p.pos === "P" || (p.ip ?? 0) >= 100 : field.split(".").reduce((o, k) => o?.[k], p);
    if (op === "has") return Array.isArray(v) && v.some((t) => t[0] === value);
    if (op === "first") return typeof v === "string" && v.split(" ")[0] === value;
    if (op === "=") return v === value;
    if (op === ">=") return v != null && v >= value;
    if (op === "<=") return v != null && v <= value;
    if (op === "during") return Array.isArray(v) && v.some((t) => t[0] === value[0] && t[1] <= value[1] + 9 && t[2] >= value[1]);   // Lineups: [team, decade]
    return false;
  });
}
const answersTo = (prompt, all) => all.filter((p) => fits(p, prompt.test));

// ---------- Days and chance ----------

const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dayNumber = (date) => Math.round((Date.parse(date + "T00:00:00Z") - Date.parse(FIRST_DAY + "T00:00:00Z")) / 864e5);

// Same text, same numbers on every phone (FNV-1a into mulberry32).
function seeded(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle(list, random) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Where Past days starts: FIRST_DAY, or the first daily played or started if that is earlier.
const firstDay = (results, runs) => [...results, ...runs.filter((r) => r.moves.length || r.game === "center")]
  .filter((r) => r.mode === "daily").reduce((d, r) => (r.date < d ? r.date : d), FIRST_DAY);

// Days in a row with `need` or more dailies finished on their own day, up to today (or yesterday, while today's is still open).
function streak(results, today, need = 1) {
  const games = new Map();
  for (const r of results) {
    if (r.mode !== "daily" || !r.onDay) continue;
    const d = dayNumber(r.date);
    games.set(d, (games.get(d) ?? new Set()).add(r.game));
  }
  const counts = (d) => (games.get(d)?.size ?? 0) >= need;
  let d = dayNumber(today), n = 0;
  if (!counts(d)) d--;
  while (counts(d)) { n++; d--; }
  return n;
}

// ---------- Dead Center ----------

const CENTER_PROMPTS = 7, HOME_RUN = 400, SINGLE = 200;

// prompts.json runs from broad to narrow. Cut in seven, one from each part, so every game goes broad to narrow.
// The parts differ in size, so the same seven don't come round together; each has over 30, so nothing repeats within 30 days.
function centerParts(prompts) {
  const size = Math.floor(prompts.length / CENTER_PROMPTS);
  let at = 0;
  return Array.from({ length: CENTER_PROMPTS }, (_, i) => {
    const part = prompts.slice(at, i === CENTER_PROMPTS - 1 ? undefined : at + size - 3 + i);
    at += part.length;
    return part;
  });
}
function centerDaily(date, prompts) {
  return centerParts(prompts).map((part, i) => {
    const n = dayNumber(date) % part.length;
    return shuffle(part, seeded(`center-${i}`))[n < 0 ? n + part.length : n];
  });
}
const centerPractice = (prompts, random = Math.random) => centerParts(prompts).map((part) => part[Math.floor(random() * part.length)]);

// Feet for the answer at place rank (0 = most famous) of count: 0, or 200 to 500. Half is the place among the prompt's answers,
// logarithmic because the names anyone can think of are all near the top. Half is how little known the player is in all of
// baseball, so a superstar stays short even in a list of superstars. Anything under a single is a groundball and goes nowhere.
const TOP_FAME = 92, LOW_FAME = 30;   // the most famous player's fame, and where a name counts as fully obscure
const distance = (rank, count, fame) => {
  const ft = Math.round(100 + (200 * Math.log(rank + 1)) / Math.log(count) +
  200 * Math.min(1, Math.max(0, (TOP_FAME - fame) / (TOP_FAME - LOW_FAME))));
  return ft < SINGLE ? 0 : ft;
};
// id = null when nothing right was named in time.
const hitName = (ft, id) => (!id ? "Strikeout" : ft >= HOME_RUN ? "Homerun" : ft >= 340 ? "Triple" : ft >= 275 ? "Double" : ft >= SINGLE ? "Single" : "Groundball");
// The farthest a round's seven answers could have gone.
const centerBest = (puzzle, all) => puzzle.reduce((sum, q) => { const a = answersTo(q, all); return sum + (a.length ? distance(a.length - 1, a.length, a[a.length - 1].fame) : 0); }, 0);

// Up to three correct answers rarer than place rank (-1 = no answer), spread from there to the rarest.
function rarer(answers, rank, used) {
  const n = answers.length, out = [];
  const low = rank < 0 ? 0 : Math.log(rank + 1) / Math.log(n);
  for (const step of [0.25, 0.5, 0.75]) {
    let i = Math.max(rank + 1, Math.round(n ** (low + (1 - low) * step)) - 1);
    while (i < n && (!distance(i, n, answers[i].fame) || used.has(answers[i].id) || out.some((o) => o.rank === i))) i++;
    if (i < n) out.push({ player: answers[i], rank: i, ft: distance(i, n, answers[i].fame) });
  }
  return out;
}

const centerTotal = (moves) => moves.reduce((s, m) => s + m.ft, 0);

// A run is one game under way: { mode, date, clock, puzzle, moves, startedAt }. startedAt = when the prompt now
// on screen came up (ms), null between prompts. The app adds at = when it was last saved (ms). Seconds left on the prompt; Infinity with the clock off.
function secondsLeft(run, now) {
  if (!run.clock) return Infinity;
  return Math.min(run.clock, run.clock - (now - run.startedAt) / 1000);
}

// ---------- The other four games ----------

const FRANCHISES = "ANA ARI ATL BAL BOS CHC CHW CIN CLE COL DET FLA HOU KCR LAD MIL MIN NYM NYY OAK PHI PIT SDP SEA SFG STL TBD TEX TOR WSN".split(" ");
const STAT_NAMES = { hr: "career home runs", h: "career hits", sb: "career stolen bases", rbi: "career RBI", w: "career pitching wins", sv: "career saves",
  so: "career pitching strikeouts", g: "career games", "best.hr": "home runs in his best season", "best.sb": "stolen bases in his best season" };
const statOf = (p, stat) => stat.split(".").reduce((o, k) => o?.[k], p) ?? 0;
const pickOne = (list, random) => list[Math.floor(random() * list.length)];

// ----- Warning Track -----

// The one table of weights (points out of 100) and how sharp each part is.
const TRACK = {
  pos: 20, years: 20, stats: 25, teams: 15, awards: 10, hands: 5, born: 5,
  posNear: 0.6,          // share of the position points within the infield, the outfield side or the bats (1B, DH)
  yearSpan: 36,          // first + last season this far apart = nothing for years played
  statSharp: 2.2,        // how fast a percentile gap costs points
  teamsFull: 0.6,        // this share of teams in common already earns all the team points
  bornSpan: 14,          // birth years this far apart = nothing
  mixedCap: 24           // a hitter against a pitcher with no season in common never scores more
};
const SECRETS = 600;
const NEAR = [["1B", "2B", "3B", "SS"], ["OF", "DH", "1B"], ["C", "1B"]];
const TRACK_STATS = { bat: ["hr", "h", "rbi", "r", "sb", "bb", "avg", "g"], arm: ["w", "l", "sv", "so", "ip", "era"] };
const kindOf = (p) => (p.pos === "P" ? "arm" : "bat");

// Where each stat stands (0..1) among real careers of the same kind; worked out once per player list.
const tables = new WeakMap();
function percentile(all, kind, stat, value) {
  let t = tables.get(all);
  if (!t) tables.set(all, (t = {}));
  const list = (t[kind + stat] ??= all.filter((p) => kindOf(p) === kind && (kind === "bat" ? p.g >= 300 : p.ip >= 300))
    .map((p) => p[stat] ?? 0).sort((a, b) => a - b));
  let lo = 0, hi = list.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (list[mid] < value) lo = mid + 1; else hi = mid; }
  return list.length ? lo / list.length : 0;
}

// 0..99 for anyone but the player himself, 100 for him. Every part is the same both ways round.
function closeness(a, b, all) {
  if (a.id === b.id) return 100;
  const W = TRACK, kind = kindOf(a), mixed = kind !== kindOf(b);
  const pos = a.pos === b.pos ? 1 : NEAR.some((g) => g.includes(a.pos) && g.includes(b.pos)) ? W.posNear : 0;
  const years = Math.max(0, 1 - (Math.abs(a.from - b.from) + Math.abs(a.to - b.to)) / W.yearSpan);
  let stats = 0;
  if (!mixed) {
    const gaps = TRACK_STATS[kind].map((s) => Math.abs(percentile(all, kind, s, a[s] ?? 0) - percentile(all, kind, s, b[s] ?? 0)));
    stats = Math.max(0, 1 - (W.statSharp * gaps.reduce((x, y) => x + y, 0)) / gaps.length);
  }
  const ta = new Set(a.teams.map((t) => t[0])), tb = new Set(b.teams.map((t) => t[0]));
  const shared = [...ta].filter((t) => tb.has(t)).length;
  const teams = Math.min(1, shared / Math.min(ta.size, tb.size) / W.teamsFull);
  const major = (p) => (p.awards.mvp + p.awards.cy > 0 ? 1 : 0);
  const stars = (p) => Math.min(p.awards.as, 10) / 10;
  const awards = 1 - 0.4 * Math.abs(a.hof - b.hof) - 0.3 * Math.abs(major(a) - major(b)) - 0.3 * Math.abs(stars(a) - stars(b));
  const hands = ((a.bats === b.bats) + (a.throws === b.throws)) / 2;
  const born = a.born && b.born ? Math.max(0, 1 - Math.abs(a.born - b.born) / W.bornSpan) : 0;
  let n = Math.round(W.pos * pos + W.years * years + W.stats * stats + W.teams * teams + W.awards * awards + W.hands * hands + W.born * born);
  if (mixed && (a.to < b.from || b.to < a.from)) n = Math.min(n, W.mixedCap);
  return Math.min(99, n);
}

// The day's secret player: the 600 most famous in a fixed shuffled order, so none returns for 600 days.
function makeTrack(random, data, date) {
  const top = data.players.all.slice(0, SECRETS);
  if (date === undefined) return [pickOne(top, random).id];
  const n = dayNumber(date) % top.length;
  return [shuffle(top, seeded("track"))[n < 0 ? n + top.length : n].id];
}

// ----- Magic Number -----

const MAGIC_FLOOR = { hr: 50, h: 700, sb: 60, rbi: 350, w: 50, sv: 30, so: 500 };
const slotTest = (s) => (s.team ? [["teams", "has", s.team]] : [["from", "<=", s.decade + 9], ["to", ">=", s.decade]]);

function makeMagic(random, data) {
  const famous = data.players.all.filter((p) => p.fame > 40);
  const slots = [...FRANCHISES.map((team) => ({ team })), ...Array.from({ length: 13 }, (_, i) => ({ decade: 1900 + 10 * i }))];
  for (let attempt = 0; attempt < 60; attempt++) {
    const stat = pickOne(Object.keys(MAGIC_FLOOR), random);
    const pool = famous.filter((p) => (p[stat] ?? 0) >= (attempt < 40 ? MAGIC_FLOOR[stat] : 1));
    const chosen = [], solution = [];
    let target = 0;
    for (const slot of shuffle(slots, random)) {
      const test = slotTest(slot), fit = pool.filter((p) => fits(p, test) && !solution.includes(p.id));
      if (fit.length < 5) continue;
      const p = pickOne(fit, random);
      chosen.push(slot); solution.push(p.id); target += p[stat];
      if (chosen.length === 5) return [{ stat, target, slots: chosen, solution }];
    }
  }
  throw new Error("no Magic Number puzzle");
}
const magicTotal = (moves) => moves.reduce((s, m) => s + m.n, 0);

// ----- Lineups -----

const MISTAKES = 4;
const KNOWN = 60;                      // fame above this: a player most fans know, about 600 of them
const known = (p) => p.fame > KNOWN;
const KNOWN_BY_LEVEL = [4, 3, 2, 1];   // Lineups: at least this many known players in each group, easiest group first
const KNOWN_IN_ORDER = 5;              // Batting Order: this many of the nine, where the stat allows
const POS_WORDS = { P: "pitcher", C: "catcher", "1B": "first baseman", "2B": "second baseman", "3B": "third baseman", SS: "shortstop", OF: "outfielder" };
const AWARD_WORDS = [["awards.mvp", "won an MVP"], ["awards.cy", "won a Cy Young"], ["awards.roy", "was Rookie of the Year"], ["awards.gg", "won a Gold Glove"],
  ["awards.wsmvp", "was a World Series MVP"], ["hof", "is in the Hall of Fame"]];
const MILESTONES = [["hr", "home runs", [300, 400, 500]], ["h", "hits", [2000, 2500, 3000]], ["sb", "stolen bases", [300, 400, 500]], ["rbi", "RBI", [1400, 1600]],
  ["w", "pitching wins", [200, 250, 300]], ["sv", "saves", [200, 300]], ["so", "pitching strikeouts", [2000, 2500, 3000]]];
const LEVELS = ["stat", "teamAward", "posAward", "teamDecade", "born", "first"];   // easiest first

// Every group the templates can make with 5 or more well-known members; built once per player list.
const groupSets = new WeakMap();
function lineupGroups(data) {
  if (groupSets.has(data.players.all)) return groupSets.get(data.players.all);
  const famous = data.players.all.filter((p) => p.fame > 45), names = data.players.teams;
  const kinds = Object.fromEntries(LEVELS.map((k) => [k, []]));
  const add = (kind, label, test, among = famous) => {
    const members = among.filter((p) => fits(p, test));
    if (members.length >= 5) kinds[kind].push({ label, test, members });
  };
  const award = (field) => (field === "hof" ? ["hof", "=", true] : [field, ">=", 1]);
  for (const [stat, word, marks] of MILESTONES) for (const n of marks) add("stat", `${n.toLocaleString("en-US")} or more career ${word}`, [[stat, ">=", n]]);
  for (const t of FRANCHISES) {
    const team = famous.filter((p) => fits(p, [["teams", "has", t]]));
    for (const [field, words] of AWARD_WORDS) add("teamAward", `Played for the ${names[t]} and ${words}`, [["teams", "has", t], award(field)], team);
    for (let d = 1950; d <= 2020; d += 10) add("teamDecade", `Played for the ${names[t]} in the ${d}s`, [["teams", "during", [t, d]]], team);
  }
  for (const [pos, word] of Object.entries(POS_WORDS))
    for (const [field, words] of AWARD_WORDS) add("posAward", `Mostly ${/^[aeiou]/.test(word) ? "an" : "a"} ${word}, and ${words}`, [["pos", "=", pos], award(field)]);
  for (let d = 1880; d <= 2000; d += 10) add("born", `Born in the ${d}s`, [["born", ">=", d], ["born", "<=", d + 9]]);
  const byFirst = new Map();
  for (const p of famous) { const first = p.name.split(" ")[0]; byFirst.set(first, [...(byFirst.get(first) ?? []), p]); }
  for (const [first, same] of byFirst) add("first", `First name ${first}`, [["name", "first", first]], same);
  groupSets.set(data.players.all, kinds);
  return kinds;
}

// How many ways the 16 can be sorted into the four groups, four each, counting every group each player fits. Stops at 2.
function solutions(players, tests) {
  const options = players.map((p) => tests.map((t, g) => (fits(p, t) ? g : -1)).filter((g) => g >= 0)).sort((a, b) => a.length - b.length);
  const room = tests.map(() => 4);
  let found = 0;
  const place = (i) => {
    if (i === options.length) { found++; return; }
    for (const g of options[i]) {
      if (!room[g] || found > 1) continue;
      room[g]--; place(i + 1); room[g]++;
    }
  };
  place(0);
  return found;
}

function makeLineups(random, data) {
  const kinds = lineupGroups(data);
  for (let attempt = 0; attempt < 500; attempt++) {
    const groups = [], taken = [];
    const four = shuffle(LEVELS.filter((k) => kinds[k].length), random).slice(0, 4);
    for (const kind of four) {
      const need = KNOWN_BY_LEVEL[four.filter((k) => LEVELS.indexOf(k) < LEVELS.indexOf(kind)).length];
      const free = (g) => g.members.filter((p) => !taken.some((t) => t.id === p.id || t.name === p.name));
      let options = kinds[kind].filter((g) => { const f = free(g); return f.length >= 4 && f.filter(known).length >= need; });
      // Some players should fit two groups: prefer a group that one already on the board also fits.
      const crossing = options.filter((g) => taken.some((p) => fits(p, g.test)));
      if (crossing.length && random() < 0.85) options = crossing;
      if (!options.length) break;
      const g = pickOne(options, random);
      const list = shuffle(free(g), random);
      const lure = list.find((p) => (need < 4 || known(p)) && groups.some((o) => fits(p, o.test)));
      const picks = lure ? [lure] : [];
      picks.push(...list.filter((p) => p !== lure && known(p)).slice(0, need - picks.filter(known).length));
      picks.push(...list.filter((p) => !picks.includes(p)).slice(0, 4 - picks.length));
      if (new Set(picks.map((p) => p.name)).size < 4) break;
      groups.push({ kind, label: g.label, test: g.test, ids: picks.map((p) => p.id) });
      taken.push(...picks);
    }
    if (groups.length < 4) continue;
    const crossers = taken.filter((p) => groups.filter((g) => fits(p, g.test)).length > 1).length;
    if (crossers < (attempt < 400 ? 2 : 1) || solutions(taken, groups.map((g) => g.test)) !== 1) continue;
    return groups.sort((a, b) => LEVELS.indexOf(a.kind) - LEVELS.indexOf(b.kind)).map(({ label, test, ids }, i) => ({ label, test, level: i + 1, ids }));
  }
  throw new Error("no Lineups puzzle");
}
const sameGroup = (a, ids) => a.every((id) => ids.includes(id));
const foundGroups = (puzzle, moves) => puzzle.filter((g) => moves.some((m) => sameGroup(g.ids, m)));
const mistakesIn = (puzzle, moves) => moves.filter((m) => !puzzle.some((g) => sameGroup(g.ids, m))).length;
const oneAway = (puzzle, ids) => puzzle.some((g) => g.ids.filter((id) => ids.includes(id)).length === 3);
const tileOrder = (puzzle) => { const ids = puzzle.flatMap((g) => g.ids); return shuffle(ids, seeded(ids.join())); };

// ----- Batting Order -----

function makeOrder(random, data) {
  const famous = data.players.all.filter((p) => p.fame > 45);
  for (let attempt = 0; attempt < 200; attempt++) {
    const stat = pickOne(Object.keys(STAT_NAMES), random);
    const pool = famous.filter((p) => statOf(p, stat) > 0);
    const values = pool.map((p) => statOf(p, stat)).sort((a, b) => a - b);
    if (values.length < 9) continue;
    // Nine equal bands from the low end to nearly the top, one player from each.
    const lo = values[Math.floor(values.length * 0.1)], width = (values[Math.floor(values.length * 0.98)] - lo) / 9;
    const nine = [], easy = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8], random).slice(0, KNOWN_IN_ORDER);
    for (let k = 0; k < 9; k++) {
      const band = pool.filter((p) => { const v = statOf(p, stat); return v >= lo + k * width && (k === 8 || v < lo + (k + 1) * width); });
      if (!band.length) break;
      const names = easy.includes(k) ? band.filter(known) : [];
      const p = pickOne(names.length ? names : band, random);
      if (nine.length && statOf(p, stat) - nine[nine.length - 1].n < Math.max(1, width * 0.25)) break;
      nine.push({ id: p.id, n: statOf(p, stat) });
    }
    if (nine.length === 9) return [{ stat, players: shuffle(nine, random) }];
  }
  throw new Error("no Batting Order puzzle");
}
// spots[i] = the spot (0 = highest) given to the i-th player shown. Pairs in the right order, out of 36.
function orderPairs(players, spots) {
  let n = 0;
  for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) if ((players[i].n > players[j].n) === (spots[i] < spots[j])) n++;
  return n;
}

// ---------- Any game ----------

// The day's puzzle, or (without a date) a practice one.
function makePuzzle(game, data, date) {
  const random = date === undefined ? Math.random : seeded(`${game}-${date}`);
  if (game === "center") return date === undefined ? centerPractice(data.prompts) : centerDaily(date, data.prompts);
  return { track: makeTrack, magic: makeMagic, lineups: makeLineups, order: makeOrder }[game](random, data, date);
}

function isOver(run) {
  const m = run.moves, q = run.puzzle[0];
  switch (run.game) {
    case "track": return !!run.gaveUp || m.some((x) => x[1] === 100);
    case "magic": return m.length === 5 || magicTotal(m) > q.target;
    case "lineups": return foundGroups(run.puzzle, m).length === 4 || mistakesIn(run.puzzle, m) >= MISTAKES;
    case "order": return m.length === 9;
    default: return m.length >= CENTER_PROMPTS;
  }
}

// { score, won } of a finished game; score null = not solved or bust.
function outcome(run) {
  const m = run.moves, q = run.puzzle[0];
  const solved = (won, score) => ({ won, score: won ? score : null });
  switch (run.game) {
    case "track": return solved(m.some((x) => x[1] === 100), m.length);
    case "magic": return solved(magicTotal(m) <= q.target, q.target - magicTotal(m));
    case "lineups": return solved(foundGroups(run.puzzle, m).length === 4, mistakesIn(run.puzzle, m));
    case "order": return { won: true, score: orderPairs(q.players, m) };
    default: return { won: true, score: centerTotal(m) };
  }
}

// The finished run as a "results" record.
function resultOf(run, now = new Date()) {
  const iso = now.toISOString();
  return { id: run.mode === "daily" ? `${run.date}-${run.game}` : `best-${run.game}`, game: run.game, mode: run.mode, date: run.date,
    onDay: run.mode === "daily" && localDate(now) === run.date, puzzle: run.puzzle, moves: run.moves,
    ...outcome(run), hinted: !!run.hinted, finishedAt: iso, updatedAt: iso };
}
// What may count as a best: no hint, solved, and for Dead Center only the 25-second clock.
const canBeBest = (r) => !r.hinted && r.score != null && (r.game !== "center" || r.moves.every((m) => m.clock === 25));
// Practice keeps only the best: never a hinted or unsolved game, and for Dead Center only 25-second ones.
function isNewBest(rec, best) {
  if (!canBeBest(rec)) return false;
  if (rec.game === "center" || rec.game === "order") return rec.score > (best?.score ?? 0);
  return best?.score == null || rec.score < best.score;
}

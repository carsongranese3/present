// Sports data layer: the team list per league, following teams (up to MAX_FOLLOWS), Team home / schedule /
// roster and standings from ESPN (cached), the bundled quiz and team trivia built from cached data.
// Contract: "Data layer API" in specs/christmas-2026-sports.md. Classic script, loaded after config.js,
// shell.js and espn.js; uses their globals (get, getAll, run, markChanged, reportSaveError, lsSet, fetchCached, ...).
const _now = () => new Date().toISOString();
const _fail = (code, message) => Object.assign(new Error(message), { code });

// Mutations run one at a time in call order, so rapid taps cannot lose an update.
let _queue = Promise.resolve();
function _mutate(fn) {
  const p = _queue.then(fn);
  _queue = p.catch(() => {});
  return p;
}
async function _commit({ puts = [], dels = [] }) {
  const names = [...new Set([...puts, ...dels].map(([s]) => s))];
  if (!names.length) return;
  try {
    await run(names, "readwrite", (t) => {
      for (const [s, rec] of puts) t.objectStore(s).put(rec);
      for (const [s, id] of dels) t.objectStore(s).delete(id);
    });
  } catch (e) { reportSaveError(); throw e; }
  lsSet("hasData", "1");
}

// TeamRef[] for a league, from the bundled teams.json (cached by the service worker, so it works offline).
// Each entry goes through the same checks as live ESPN data.
let _teams = null;
async function listTeams(league) {
  if (!Object.hasOwn(LEAGUES, league)) throw _fail("league", "Unknown league.");
  _teams ??= fetch("teams.json").then((r) => { if (!r.ok) throw new Error(); return r.json(); })
    .catch(() => { _teams = null; throw _fail("teams", "Couldn't load the team list. Close and reopen the app."); });
  const all = await _teams;
  return (Array.isArray(all?.leagues?.[league]) ? all.leagues[league] : []).map(normalizeTeamRef).filter(Boolean);
}

// Search a team list by name, short name, location words or abbreviation.
function findTeams(teams, q) {
  const needle = String(q ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!needle) return teams;
  return teams.filter((t) => t.name.toLowerCase().includes(needle) || t.short.toLowerCase().includes(needle) || t.abbr.toLowerCase() === needle);
}

const listFollows = async () => (await getAll("follows")).sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt));

// team: a TeamRef from listTeams. Throws code "limit" (already MAX_FOLLOWS), "exists", "league" or "team".
function follow(league, team) {
  return _mutate(async () => {
    if (!Object.hasOwn(LEAGUES, league)) throw _fail("league", "Unknown league.");
    const follows = await listFollows();
    const id = `${league}-${team?.id}`;   // "-" not ":": backup ids must match the shell's [\w-]
    if (follows.some((f) => f.id === id)) throw _fail("exists", "You already follow that team.");
    if (follows.length >= MAX_FOLLOWS) throw _fail("limit", `You can follow up to ${MAX_FOLLOWS} teams. Unfollow one first.`);
    const now = _now();
    const rec = { id, league, teamId: String(team?.id ?? ""), name: String(team?.name ?? "").slice(0, 80), abbr: String(team?.abbr ?? "").slice(0, 10),
      color: team?.color ?? null, order: follows.length ? follows[follows.length - 1].order + 1 : 0, createdAt: now, updatedAt: now };
    if (!validateRecord("follows", rec)) throw _fail("team", "That team can't be followed.");
    await _commit({ puts: [["follows", rec]] });
    markChanged();
    return rec;
  });
}

// Removes the follow and its cached ESPN data; its picks stay (they show from their own saved names).
function unfollow(followId) {
  return _mutate(async () => {
    const f = await get("follows", followId);
    if (!f) throw _fail("missing", "That team isn't followed.");
    const k = `${f.league}:${f.teamId}`;
    await _commit({ dels: [["follows", f.id], ...["team", "schedule", "roster", "news"].map((kind) => ["cache", `${kind}:${k}`])] });
    markChanged();
  });
}

// ids: every followed id, in the new order.
function reorderFollows(ids) {
  return _mutate(async () => {
    const follows = await listFollows();
    const same = ids.length === follows.length && new Set(ids).size === ids.length && ids.every((id) => follows.some((f) => f.id === id));
    if (!same) throw _fail("order", "The team list changed. Try again.");
    const now = _now();
    const puts = ids.map((id, order) => ({ ...follows.find((f) => f.id === id), order, updatedAt: now }))
      .filter((f) => follows.find((o) => o.id === f.id).order !== f.order)
      .map((f) => ["follows", f]);
    await _commit({ puts });
    if (puts.length) markChanged();
  });
}


// ---------- Team home, schedule, roster (F2–F4, F8) ----------
const HOUR = 36e5;
const _cacheKey = (kind, f) => `${kind}:${f.league}:${f.teamId}`;
async function _follow(followId) {
  const f = await get("follows", followId);
  if (!f) throw _fail("missing", "That team isn't followed.");
  return f;
}
// Schedule max age: 6 h, or 10 min when a game is within ±6 h (or live) by the cached copy.
function _scheduleAge(entry, now = Date.now()) {
  const games = entry?.data?.games ?? [];
  const near = games.some((g) => g.state === "in" || Math.abs(Date.parse(g.date) - now) < 6 * HOUR);
  return near ? 10 * 6e4 : 6 * HOUR;
}
async function _schedule(f, force = false) {
  const id = _cacheKey("schedule", f);
  const old = await get("cache", id).catch(() => undefined);
  return fetchCached(id, espnUrl(f.league, "schedule", f.teamId), force ? 0 : _scheduleAge(old), normalizeSchedule,
    (json, getJson) => wholeSeason(f.league, f.teamId, json, getJson));
}
// The last saved copy, however old; no request.
async function _saved(id) {
  const old = await get("cache", id).catch(() => undefined);
  if (!old) throw _fail("offline", "Connect to the internet to load this.");
  return { data: old.data, fetchedAt: old.fetchedAt, stale: true };
}
const _opp = (g, teamId) => (g.home.id === teamId ? g.away : g.home);
const _mine = (g, teamId) => (g.home.id === teamId ? g.home : g.away);

// The game to ask ESPN about now: in progress, or past its start time while the schedule still says "pre".
const dueGame = (games, now = Date.now()) => games.find((g) => g.state === "in") ??
  games.find((g) => g.state === "pre" && !g.timeTbd && Date.parse(g.date) <= now && Date.parse(g.date) > now - 6 * HOUR) ?? null;
// A schedule game with its live state and scores. Anything but "in" or "post" (a delay, no answer) leaves the schedule's own.
function _withLive(g, now) {
  if (g.state === "post" || !["in", "post"].includes(now?.state)) return g;
  const side = (k) => ({ ...g[k], score: now[k].score ?? g[k].score, winner: now[k].winner ?? g[k].winner });
  return { ...g, state: now.state, detail: now.detail || g.detail, home: side("home"), away: side("away") };
}

// next: the first game not finished (pre, or in); live: a game in progress; last: the latest finished game.
function _pickGames(games, now = Date.now()) {
  const live = games.find((g) => g.state === "in") ?? null;
  const next = games.find((g) => g.state === "pre" && Date.parse(g.date) > now - (g.timeTbd ? 30 : 6) * HOUR) ?? null;   // time TBD: saved as midnight
  const last = [...games].reverse().find((g) => g.state === "post") ?? null;
  return { live, next, last };
}

// { info: { follow, season, record, standing, logo }, next, live: { game, now: Live|null } | null, last, schedule, stale, fetchedAt }
// opts.force: skip the cache age (Refresh). opts.liveNow: false skips the live request (tests, offline). opts.saved: the
// saved copy only, no requests.
async function teamView(followId, { force = false, liveNow = true, saved = false } = {}) {
  const f = await _follow(followId), id = _cacheKey("schedule", f);
  let res = saved ? await _saved(id) : await _schedule(f, force);
  const due = liveNow && !res.stale ? dueGame(res.data.games ?? []) : null;
  const now = due ? await fetchLive(f.league, due) : null;
  // It just ended: load this team's record and next game, once (the final is saved below, so it isn't due again).
  if (now?.state === "post" && Date.now() - Date.parse(res.fetchedAt) > 6e4) res = await _schedule(f, true);
  const { data, stale, fetchedAt } = res;
  const games = (data.games ?? []).map((g) => (g.id === due?.id ? _withLive(g, now) : g));
  // Saved with the schedule, so a missed update or going offline never brings back an older score.
  if (now && JSON.stringify(games) !== JSON.stringify(data.games)) await run("cache", "readwrite", (t) => { t.objectStore("cache").put({ id, fetchedAt, data: { ...data, games } }); }).catch(() => {});
  const { live, next, last } = _pickGames(games);
  const any = games.find((g) => g.home.id === f.teamId || g.away.id === f.teamId);
  const info = { follow: f, season: data.season, record: data.record, standing: data.standing, logo: any ? _mine(any, f.teamId).logo : null };
  return { info, next, live: live ? { game: live, now: live.id === due?.id ? now : null } : null, last, schedule: games, skipped: data.skipped ?? 0, stale, fetchedAt, saved };
}

async function roster(followId, { force = false, saved = false } = {}) {
  const f = await _follow(followId);
  const { data, stale, fetchedAt } = await (saved ? _saved(_cacheKey("roster", f)) : fetchCached(_cacheKey("roster", f), espnUrl(f.league, "roster", f.teamId), force ? 0 : 7 * 24 * HOUR, normalizeRoster));
  const groups = data.groups ?? [];
  return { players: groups.flatMap((g) => g.players), groups, stale, fetchedAt, saved };
}

// Home: every followed team's games (live, next, last) and the newest stories across them. A team that can't
// load is left out (offline and no cache), so one bad team never blanks Home. Everything loads in parallel.
// opts.saved: only what is saved, no requests.
// -> { teams: [{ follow, view }], news: [NewsItem + { follow }] (newest first, 12 at most), stale, fetchedAt }
async function feed({ force = false, liveNow = true, saved = false } = {}) {
  const follows = await listFollows();
  const [views, lists] = await Promise.all([Promise.all(follows.map((f) => teamView(f.id, { force, liveNow, saved }).catch(() => null))),
    Promise.all(follows.map((f) => news(f, force, saved).catch(() => [])))]);
  const seen = new Set(), items = [];
  for (const [n, f] of follows.entries()) for (const it of lists[n]) if (!seen.has(it.id)) { seen.add(it.id); items.push({ ...it, follow: f }); }
  items.sort((a, b) => (a.published < b.published ? 1 : -1));
  const teams = follows.map((f, n) => ({ follow: f, view: views[n] })).filter((t) => t.view);
  return { teams, news: items.slice(0, 12), stale: teams.some((t) => t.view.stale), failed: follows.length - teams.length, saved };
}
// One team's stories, cached 30 min.
async function news(f, force = false, saved = false) {
  const { data } = await (saved ? _saved(_cacheKey("news", f)) : fetchCached(_cacheKey("news", f), espnUrl(f.league, "news", f.teamId), force ? 0 : 30 * 6e4, normalizeNews));
  return data.items ?? [];
}

// ---------- standings (F5) ----------
const COLLEGE = ["cfb", "mcbb", "cbase"];
const POLLS = { cfb: ["cfp", "ap"], mcbb: ["ap", "usa"], cbase: ["D1BaseballPoll"] };   // the Top 25 shown, first found
// The followed teams' standings, in "Your teams" order. Pro: each team's division and its whole conference (by seed);
// college: its conference, plus the Top 25 when the team is ranked. A table two followed teams share shows once.
// -> { sections: [{ id, kind: "division" | "conference" | "college" | "poll", league, title, sub, rows: [{ pos, team, record, gb,
//      pct, streak, conf, prev }], mine: [teamId] }], stale, missing } (missing: followed teams with no standings to show)
// opts.saved: only what is saved, no requests.
async function standingsView({ force = false, saved = false } = {}) {
  const follows = await listFollows();
  const groups = await Promise.all(follows.map((f) => (saved ? _saved(_cacheKey("schedule", f)) : _schedule(f)).then((r) => r.data.group ?? null, () => null)));
  const get6 = (id, url, norm, age) => (saved ? _saved(id) : fetchCached(id, url, force ? 0 : age, norm)).then((r) => r, () => null);
  // All at once, so a dead connection costs one timeout, not one per team; a table two teams share is one request.
  const loaded = await Promise.all(follows.map((f, n) => {
    const g = groups[n], college = COLLEGE.includes(f.league);
    return Promise.all([g ? get6(college ? `standings:${f.league}:${g.id}` : `standings:${f.league}`, standingsUrl(f.league, college ? g.id : null), normalizeStandings, 6 * HOUR) : null,
      g && college ? get6(`rankings:${f.league}`, espnUrl(f.league, "rankings"), (j) => normalizeRankings(j, POLLS[f.league]), 12 * HOUR) : null]);
  }));
  const sections = new Map();   // id -> section, in insertion (follow) order
  let stale = false, missing = 0;
  const add = (id, sec, teamId) => { const s = sections.get(id) ?? sections.set(id, { id, ...sec, mine: [] }).get(id); if (!s.mine.includes(teamId)) s.mine.push(teamId); };
  const rowsOf = (rows, useSeed) => rows.map((r, i) => ({ pos: useSeed && r.seed ? r.seed : i + 1, team: r.team, record: r.record, pct: r.pct, gb: r.gb, streak: r.streak, conf: r.conf, prev: null }));
  for (const [n, f] of follows.entries()) {
    const g = groups[n], college = COLLEGE.includes(f.league);
    const [res, rk] = loaded[n];
    if (!res) { missing++; continue; }
    stale ||= res.stale;
    const tables = res.data.tables;
    if (college) {
      for (const t of tables) if (t.rows.some((r) => r.team.id === f.teamId)) add(`c:${f.league}:${t.id}`, { kind: "college", league: f.league, title: t.name, sub: LEAGUES[f.league].label, rows: rowsOf(t.rows, true) }, f.teamId);
      const hit = rk?.data.ranks.some((r) => r.team.id === f.teamId);
      if (hit) add(`p:${f.league}`, { kind: "poll", league: f.league, title: rk.data.name, sub: [LEAGUES[f.league].label, rk.data.week].filter(Boolean).join(", "),
        rows: rk.data.ranks.map((r) => ({ pos: r.rank, team: r.team, record: r.record, pct: "", gb: "", streak: "", conf: "", prev: r.prev })) }, f.teamId);
      continue;
    }
    const div = tables.find((t) => t.id === g.id && t.rows.some((r) => r.team.id === f.teamId));
    if (!div) { missing++; continue; }
    add(`d:${f.league}:${div.id}`, { kind: "division", league: f.league, title: div.name, sub: LEAGUES[f.league].label, rows: rowsOf(div.rows, false) }, f.teamId);
    const conf = tables.filter((t) => div.parentId && t.parentId === div.parentId).flatMap((t) => t.rows);
    if (conf.length) add(`k:${f.league}:${div.parentId}`, { kind: "conference", league: f.league, title: div.parentName, sub: LEAGUES[f.league].label,
      rows: rowsOf(conf.sort((a, b) => (a.seed ?? 999) - (b.seed ?? 999)), true) }, f.teamId);
  }
  return { sections: [...sections.values()], stale, missing, saved };
}

// Pick'em was removed (2026-12-19): any saved picks are deleted when the app opens. The "picks" store stays (no DB
// version change) but is no longer backed up, so old backups with picks still restore, without them.
const clearPicks = () => run("picks", "readwrite", (t) => { t.objectStore("picks").clear(); }).catch(() => {});

// ---------- trivia (F6, F7) ----------
// Seeded random (mulberry32), so a run stays the same across reloads.
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function _shuffle(a, r) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
// Question { id, q, choices[], answer (index), why }: choices shuffled, answer follows its choice.
function _mix(q, r) {
  const order = _shuffle(q.choices.map((_, i) => i), r);
  return { id: q.id, q: q.q, choices: order.map((i) => q.choices[i]), answer: order.indexOf(q.answer), why: q.why ?? "" };
}

let _trivia = null;
async function loadTrivia() {
  _trivia ??= fetch("trivia.json").then((r) => { if (!r.ok) throw new Error(); return r.json(); })
    .catch(() => { _trivia = null; throw _fail("trivia", "Couldn't load the quiz. Close and reopen the app."); });
  return _trivia;
}

// 10 questions from a bundled topic, avoiding the ids in `avoid` (the last run) when enough are left.
async function quizQuestions(topic, seed, avoid = []) {
  const t = await loadTrivia();
  const all = (t.questions ?? []).filter((q) => q.topic === topic);
  if (!all.length) throw _fail("topic", "No questions for that topic.");
  const fresh = all.filter((q) => !avoid.includes(q.id));
  const r = rng(seed);
  return _shuffle(fresh.length >= 10 ? fresh : all, r).slice(0, 10).map((q) => _mix(q, r));
}

// One kind of team question: answer + 3 distinct wrong answers from the same data, or null when there aren't enough.
function _four(answer, pool, r) {
  const wrong = _shuffle([...new Set(pool.map(String))].filter((x) => x !== String(answer)), r).slice(0, 3);
  return wrong.length === 3 ? [String(answer), ...wrong] : null;
}
const _fmtDay = (iso) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

// Pure: questions about a team from its normalized schedule and roster. At most 3 per kind, 10 in all;
// [] when the pool has fewer than 5.
function buildTeamQuestions(team, schedule, rosterData, seed) {
  const r = rng(seed);
  const players = (rosterData?.groups ?? []).flatMap((g) => g.players);
  const games = (schedule?.games ?? []).filter((g) => g.state === "post" && Number.isInteger(g.home.score) && Number.isInteger(g.away.score) &&
    (g.home.id === team.teamId || g.away.id === team.teamId));
  const kinds = [];
  const add = (kind, id, q, choices, why) => { if (choices) kinds.push({ kind, id, q, choices, answer: 0, why }); };
  for (const p of players) {
    if (p.jersey) {
      add("jersey", `j-${p.name}`, `What number does ${p.name} wear?`, _four(p.jersey, players.filter((x) => x.jersey).map((x) => x.jersey), r), `${p.name} wears #${p.jersey}.`);
      const sameNo = players.filter((x) => x.jersey === p.jersey).length === 1;
      if (sameNo) add("who", `w-${p.jersey}`, `Who wears number ${p.jersey}?`, _four(p.name, players.filter((x) => x.jersey && x.jersey !== p.jersey).map((x) => x.name), r), `#${p.jersey} is ${p.name}.`);
    }
    if (p.pos) add("pos", `p-${p.name}`, `What position does ${p.name} play?`, _four(p.pos, players.map((x) => x.pos).filter(Boolean), r), `${p.name} plays ${p.pos}.`);
    if (p.college) add("college", `c-${p.name}`, `Which college did ${p.name} go to?`, _four(p.college, players.map((x) => x.college).filter(Boolean), r), `${p.name} went to ${p.college}.`);
    if (p.age) add("age", `a-${p.name}`, `How old is ${p.name}?`, _four(p.age, players.map((x) => x.age).filter(Boolean), r), `${p.name} is ${p.age}.`);
  }
  for (const g of games) {
    const opp = _opp(g, team.teamId), me = _mine(g, team.teamId), day = _fmtDay(gameDate(g));
    add("opp", `o-${g.id}`, `Who did the ${team.name} play on ${day}?`, _four(opp.name, games.map((x) => _opp(x, team.teamId).name), r), `They played ${opp.name}.`);
    if (me.score !== opp.score) {
      const won = me.score > opp.score;
      kinds.push({ kind: "wl", id: `r-${g.id}`, q: `Did the ${team.name} win or lose against ${opp.name} on ${day}?`, choices: [won ? "Won" : "Lost", won ? "Lost" : "Won"], answer: 0,
        why: `${won ? "Won" : "Lost"} ${me.score}-${opp.score}.` });
    }
    add("score", `s-${g.id}`, `What was the score against ${opp.name} on ${day}? (${team.name} first)`,
      _four(`${me.score}-${opp.score}`, games.map((x) => `${_mine(x, team.teamId).score}-${_opp(x, team.teamId).score}`), r), `It ended ${me.score}-${opp.score}.`);
  }
  const per = {}, out = [];
  for (const q of _shuffle(kinds, r)) {
    if ((per[q.kind] ?? 0) >= 3) continue;
    per[q.kind] = (per[q.kind] ?? 0) + 1;
    out.push(q);
    if (out.length === 10) break;
  }
  return out.length < 5 ? [] : out.map((q) => _mix(q, r));
}

// From the CACHED schedule and roster only (no fetch). Throws "nodata" when either isn't cached yet.
async function teamQuestions(followId, seed) {
  const f = await _follow(followId);
  const [s, ro] = await Promise.all([get("cache", _cacheKey("schedule", f)), get("cache", _cacheKey("roster", f))]);
  if (!s || !ro) throw _fail("nodata", "Open the team's Home and Roster once while online first.");
  return buildTeamQuestions(f, s.data, ro.data, seed);
}

function saveQuizRun({ kind, topic, score, total }) {
  return _mutate(async () => {
    const rec = { id: crypto.randomUUID(), kind, topic: String(topic), score, total, finishedAt: _now() };
    if (!validateRecord("quizRuns", rec)) throw _fail("invalid", "That score can't be saved.");
    await _commit({ puts: [["quizRuns", rec]] });
    markChanged();
    return rec;
  });
}

// { "<kind>:<topic>": best run } (highest share right; ties -> earliest).
async function bestScores() {
  const best = {};
  for (const r of (await getAll("quizRuns")).sort((a, b) => (a.finishedAt < b.finishedAt ? -1 : 1))) {
    const k = `${r.kind}:${r.topic}`, b = best[k];
    if (!b || r.score / r.total > b.score / b.total) best[k] = { score: r.score, total: r.total, finishedAt: r.finishedAt };
  }
  return best;
}

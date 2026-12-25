// ESPN client: turns ESPN's site API JSON into the app's normalized shapes (spec "Normalized shapes",
// docs/data-shapes.md) and caches them in IndexedDB. Only endpoints that send CORS headers are used:
// /teams/{id}/schedule, /teams/{id}/roster, /news?team={id} and /rankings (site API), /standings (the v2 API under /apis/v2) and event
// status/score (core API). The team list
// is bundled (teams.json, tools/build_teams.py) because ESPN's /teams endpoints have no CORS header. ESPN is unofficial and untrusted: every field is
// checked, strings are capped, unknown fields are dropped, and a malformed item is skipped, never thrown.
// Classic script, loaded after config.js and shell.js; uses their globals (get, put).
const ESPN_BASE = "https://site.api.espn.com/apis/site/v2/sports/";
const ESPN_CORE = "https://sports.core.api.espn.com/v2/sports/";
const ESPN_TIMEOUT_MS = 8000;

// ---- field helpers ----
const _obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const _arr = (v) => (Array.isArray(v) ? v : []);
const _str = (v, max) => (typeof v === "string" || typeof v === "number" ? String(v).trim().replace(/\s+/g, " ").slice(0, max) : "");
const _strOrNull = (v, max) => _str(v, max) || null;
const _id = (v, digits = 10) => { const s = _str(v, 20); return new RegExp(`^\\d{1,${digits}}$`).test(s) ? s : null; };
const _color = (v) => { const s = _str(v, 10); return /^[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : null; };
// Only ESPN's image CDN, and only plain URL characters (it ends up in an <img src>).
const _logoUrl = (v) => { const s = typeof v === "string" ? v.trim() : ""; return /^https:\/\/a\.espncdn\.com\/[\w\-./%]*$/.test(s) && !/\.\.|%2e/i.test(s) && s.length <= 300 ? s : null; };
function _logo(t) {
  const logos = _arr(t.logos);
  const pick = logos.find((l) => _arr(_obj(l).rel).includes("default")) ?? logos[0];
  return _logoUrl(_obj(pick).href ?? t.logo);
}
const _date = (v) => { const s = _str(v, 40); const t = Date.parse(s); return s && !isNaN(t) ? new Date(t).toISOString() : null; };
// score: "14", 14 or { value, displayValue } -> a whole number 0..999, else null.
function _score(v) {
  const raw = typeof v === "object" && v !== null ? (v.value ?? v.displayValue) : v;
  const n = typeof raw === "number" ? raw : raw === "" || raw == null ? NaN : Number(raw);
  return Number.isFinite(n) && n >= 0 && n <= 999 ? Math.round(n) : null;
}
const _OTHER = /POSTPONED|CANCELED|CANCELLED|SUSPENDED|FORFEIT|DELAYED|ABANDONED/;

// ---- normalizers (pure) ----
// TeamRef { id, name, short, abbr, color, logo }
function normalizeTeamRef(raw) {
  const t = _obj(raw);
  const id = _id(t.id);
  const name = _str(t.displayName || [t.location, t.name].filter(Boolean).join(" "), 80);
  if (!id || !name) return null;
  // ESPN sends shortDisplayName / abbreviation; the bundled teams.json keeps them as short / abbr. /rankings sends only
  // location + name ("Georgia" + "Bulldogs"): short is then the location.
  return { id, name, short: _str(t.shortDisplayName ?? t.short, 40) || (t.displayName ? "" : _str(t.location, 40)) || name, abbr: _str(t.abbreviation ?? t.abbr, 10), color: _color(t.color), logo: _logo(t) };
}

// One event -> Game { id, date, state, detail, home, away, week, timeTbd, neutral }, or null when unusable.
function normalizeGame(raw) {
  const e = _obj(raw);
  const c = _obj(_arr(e.competitions)[0]);
  const id = _id(e.id ?? c.id, 15);
  const date = _date(e.date ?? c.date);
  const type = _obj(_obj(c.status).type);
  const sides = {};
  for (const x of _arr(c.competitors)) {
    const s = _obj(x);
    const team = normalizeTeamRef(s.team);
    if (!team || (s.homeAway !== "home" && s.homeAway !== "away")) continue;
    sides[s.homeAway] = { id: team.id, name: team.name, short: team.short, abbr: team.abbr, score: _score(s.score),
      winner: typeof s.winner === "boolean" ? s.winner : null, logo: team.logo };
  }
  if (!id || !date || !sides.home || !sides.away || sides.home.id === sides.away.id) return null;
  const name = _str(type.name, 40).toUpperCase();
  const state = _OTHER.test(name) ? "other" : ["pre", "in", "post"].includes(type.state) ? type.state : "other";
  // Preseason and postseason weeks start again at 1: no week, so the date shows instead.
  const week = ![1, 3].includes(_obj(e.seasonType).type) && Number.isInteger(_obj(e.week).number) && e.week.number > 0 && e.week.number < 100 ? e.week.number : null;
  return { id, date, state, detail: _str(type.shortDetail || type.detail || type.description, 60), home: sides.home, away: sides.away,
    week, timeTbd: e.timeValid === false || c.timeValid === false, neutral: c.neutralSite === true };
}

// The day a game is on, as a local Date. ESPN stores a time-TBD game as midnight Eastern, which is the day before farther
// west: take its Eastern date.
const gameDate = (g) => new Date(g.timeTbd ? new Date(g.date).toLocaleDateString("en-US", { timeZone: "America/New_York" }) : g.date);

// /teams/{id}/schedule -> { season, record, standing, games: Game[] in date order }
function normalizeSchedule(json) {
  const j = _obj(json);
  const t = _obj(j.team);
  const events = _arr(j.events).slice(0, 500);
  const games = events.map(normalizeGame).filter(Boolean).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  // group: the team's division (pro) or conference (college); its id is a group id in /standings.
  const g = _obj(t.groups), groupId = _id(g.id);
  return { season: _str(_obj(j.season).displayName, 20), record: _str(t.recordSummary, 20), standing: _str(t.standingSummary, 80),
    group: groupId ? { id: groupId, parentId: _id(_obj(g.parent).id) } : null, games, skipped: events.length - games.length };
}

// /standings -> { season, tables: [{ id, name, parentId, parentName, rows: Row[] }] }, one table per group that lists teams
// (a division, or a conference with no divisions), best first. Row { team: TeamRef, record, pct, gb, streak, seed, conf }.
function normalizeStandings(json) {
  const tables = [];
  const walk = (node, parent, depth) => {
    const n = _obj(node);
    const id = _id(n.id), name = _str(n.name, 60);
    const entries = _arr(_obj(n.standings).entries).slice(0, 400);
    const rows = id && name ? entries.map(normalizeStandingRow).filter(Boolean) : [];
    if (rows.length) {   // a table whose rows can't be read is dropped, never shown empty
      const seeded = rows.every((r) => r.seed);
      // Best first: by playoff seed when every row has one (pro conference seeds also order a division), else by win %.
      rows.sort((a, b) => (seeded ? a.seed - b.seed : (parseFloat(b.pct) || 0) - (parseFloat(a.pct) || 0)));
      tables.push({ id, name, parentId: parent?.id ?? null, parentName: parent?.name ?? null, rows });
    }
    if (depth < 3) for (const c of _arr(n.children).slice(0, 60)) walk(c, id && name ? { id, name } : parent, depth + 1);
  };
  const j = _obj(json);
  walk(j, null, 0);
  return tables.length ? { season: _str(_obj(j.season).displayName, 20), tables: tables.slice(0, 80) } : null;
}
// One standings entry. Stats are keyed by their unique "type" (college repeats "wins" etc. for home, away and conference splits).
function normalizeStandingRow(raw) {
  const e = _obj(raw);
  const team = normalizeTeamRef(e.team);
  if (!team) return null;
  const st = {};
  for (const x of _arr(e.stats).slice(0, 200)) { const k = _str(_obj(x).type, 40); if (k && !(k in st)) st[k] = _obj(x); }
  const dv = (k, max = 12) => _str(st[k]?.displayValue, max);
  const n = (k) => (Number.isInteger(st[k]?.value) && st[k].value >= 0 ? st[k].value : null);
  const w = n("wins"), l = n("losses"), t = n("ties");
  // NHL's total is "27-5-3, 57 PTS": keep the record before the comma.
  const record = dv("total", 30).split(",")[0].trim() || (w != null && l != null ? `${w}-${l}${t ? "-" + t : ""}` : "");
  const seed = n("playoffseed");
  return { team, record, pct: dv("winpercent", 6) || dv("leaguewinpercent", 6), gb: dv("gamesbehind", 6), streak: dv("streak", 6),
    seed: seed && seed <= 400 ? seed : null, conf: dv("vsconf") };
}

// /rankings -> { name, week, ranks: [{ rank, prev, team: TeamRef, record }] } for the first poll of the wanted types, or null.
function normalizeRankings(json, types) {
  const polls = _arr(_obj(json).rankings).slice(0, 20).map(_obj);
  const poll = types.map((ty) => polls.find((r) => r.type === ty)).find(Boolean);
  if (!poll) return null;
  const pos = (v) => (Number.isInteger(v) && v >= 0 && v <= 99 ? v : null);
  const ranks = _arr(poll.ranks).slice(0, 25).map((x) => {
    const r = _obj(x), team = normalizeTeamRef(r.team), rank = pos(r.current);
    return team && rank ? { rank, prev: pos(r.previous), team, record: _str(r.recordSummary, 12) } : null;
  }).filter(Boolean);
  return ranks.length ? { name: _str(poll.shortName || poll.name, 40), week: _str(_obj(poll.occurrence).displayValue, 30), ranks } : null;
}

// Core API status + the two competitors' scores -> Live { state, detail, home, away } (scores whole numbers or null).
function normalizeLive(status, homeScore, awayScore) {
  const type = _obj(_obj(status).type);
  const name = _str(type.name, 40).toUpperCase();
  const state = _OTHER.test(name) ? "other" : ["pre", "in", "post"].includes(type.state) ? type.state : null;
  if (!state) return null;
  const side = (v) => ({ score: _score(v), winner: typeof _obj(v).winner === "boolean" ? v.winner : null });
  return { state, detail: _str(type.shortDetail || type.detail || type.description, 60), home: side(homeScore), away: side(awayScore) };
}

// Group keys ESPN uses on grouped rosters (NFL, MLB, NHL); unknown keys are turned into words.
const _GROUP_LABELS = { offense: "Offense", defense: "Defense", specialTeam: "Special teams", injuredReserveOrOut: "Injured / out",
  suspended: "Suspended", practiceSquad: "Practice squad", pitchers: "Pitchers", catchers: "Catchers", infielders: "Infielders",
  outfielders: "Outfielders", designatedHitter: "Designated hitter", centers: "Centers", forwards: "Forwards", defenses: "Defense", goalies: "Goalies" };
const _groupLabel = (k) => (typeof k === "string" && Object.hasOwn(_GROUP_LABELS, k) ? _GROUP_LABELS[k] : null) ?? (_str(k, 40).replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase()) || "Players");

// Player { name, jersey, pos, age, years, college }
function normalizePlayer(raw) {
  const p = _obj(raw);
  const name = _str(p.displayName || p.fullName, 80);
  if (!name) return null;
  const jersey = _str(p.jersey, 4);
  const age = Number.isInteger(p.age) && p.age > 10 && p.age < 70 ? p.age : null;
  const years = Number.isInteger(_obj(p.experience).years) && p.experience.years >= 0 && p.experience.years < 40 ? p.experience.years : null;
  return { name, jersey: /^\d{1,3}$/.test(jersey) ? jersey : null, pos: _strOrNull(_obj(p.position).abbreviation, 10),
    age, years, college: _strOrNull(_obj(p.college).name, 80) };
}

// /teams/{id}/roster -> { groups: [{ label, players }] }. Grouped ({ position, items }) or flat (players).
function normalizeRoster(json) {
  const list = _arr(_obj(json).athletes).slice(0, 300);   // caps: a flat roster or 300 groups
  const grouped = list.some((g) => Array.isArray(_obj(g).items));
  const groups = grouped
    ? list.map((g) => ({ label: _groupLabel(_obj(g).position), players: _arr(_obj(g).items).slice(0, 300).map(normalizePlayer).filter(Boolean) }))
    : [{ label: "Players", players: list.map(normalizePlayer).filter(Boolean) }];
  return { groups: groups.filter((g) => g.players.length) };
}

// Story links: only espn.com pages (http upgraded to https), plain URL characters; they open in Safari.
const _newsUrl = (v) => { const s = (typeof v === "string" ? v.trim() : "").replace(/^http:/, "https:"); return /^https:\/\/www\.espn\.com\/[\w\-./%?=&]*$/.test(s) && !/\.\.|%2e/i.test(s) && s.length <= 300 ? s : null; };
// NewsItem { id, headline, description, published, url }
function normalizeNewsItem(raw) {
  const a = _obj(raw);
  const id = _id(a.id, 15), headline = _str(a.headline, 200), published = _date(a.published), url = _newsUrl(_obj(_obj(a.links).web).href);
  if (!id || !headline || !published || !url) return null;
  return { id, headline, description: _str(a.description, 300), published, url };
}
// /news?team={id} -> { items: NewsItem[] newest first }
function normalizeNews(json) {
  const items = _arr(_obj(json).articles).slice(0, 50).map(normalizeNewsItem).filter(Boolean).sort((a, b) => (a.published < b.published ? 1 : -1));
  return { items };
}

// ---- URLs (ids are checked digits; the league must be a LEAGUES key) ----
// Standings: a pro league whole, split into divisions (?level=3); a college league one conference at a time (?group=id).
function standingsUrl(league, groupId) {
  if (!Object.hasOwn(LEAGUES, league)) throw new Error("Unknown league.");
  if (groupId != null && !_id(groupId)) throw new Error("Bad group id.");
  return `https://site.api.espn.com/apis/v2/sports/${LEAGUES[league].path}/standings?` + (groupId != null ? `group=${groupId}` : "level=3");
}
function espnUrl(league, kind, teamId) {
  if (!Object.hasOwn(LEAGUES, league)) throw new Error("Unknown league.");
  if (kind === "rankings") return `${ESPN_BASE}${LEAGUES[league].path}/rankings`;   // no team id: teamId ignored
  if (!_id(teamId)) throw new Error("Bad team id.");
  if (kind === "news") return `${ESPN_BASE}${LEAGUES[league].path}/news?team=${teamId}&limit=20`;
  if (kind !== "schedule" && kind !== "roster") throw new Error("Unknown kind.");
  return `${ESPN_BASE}${LEAGUES[league].path}/teams/${teamId}/${kind}`;
}
// ESPN's default schedule lists one part of the season: only bowls or playoffs once the postseason starts.
// Fetches the parts it left out (seasontype 2 regular, 3 postseason, 5 NBA play-in) and adds their events.
async function wholeSeason(league, teamId, json, getJson) {
  const events = _arr(_obj(json).events), now = _obj(_obj(json).season).type;
  const has = (type) => events.some((e) => _obj(_obj(e).seasonType).type === type);
  const over = !events.some((e) => ["pre", "in"].includes(normalizeGame(e)?.state));
  const year = _obj(_obj(json).requestedSeason).year ?? _obj(_obj(json).season).year;
  if (!Number.isInteger(year)) return json;
  const missing = [!has(2) && 2, over && (has(2) || now !== 3) && 3, league === "nba" && (over || now === 3) && 5].filter((type) => type && !has(type));
  const parts = await Promise.all(missing.map((type) => getJson(`${espnUrl(league, "schedule", teamId)}?season=${year}&seasontype=${type}`)));
  if (!parts.every((x) => Array.isArray(_obj(x).events))) throw new Error("unreadable");
  const seen = new Set();
  return { ...json, events: [events, ...parts.map((x) => x.events)].flat().filter((e) => { const id = _obj(e).id; return !id || (!seen.has(id) && seen.add(id)); }) };
}
// Core API: "football/nfl" -> "football/leagues/nfl/events/{e}/competitions/{e}"
function coreUrl(league, eventId, tail) {
  if (!Object.hasOwn(LEAGUES, league)) throw new Error("Unknown league.");
  if (!_id(eventId, 15)) throw new Error("Bad event id.");
  const [sport, slug] = LEAGUES[league].path.split("/");
  return `${ESPN_CORE}${sport}/leagues/${slug}/events/${eventId}/competitions/${eventId}/${tail}`;
}

// The live state of one game: 3 small requests (status + both scores), never cached (the schedule is).
// Resolves Live, or null when ESPN can't be reached or the answer can't be read.
async function fetchLive(league, game) {
  const one = async (tail) => {
    const res = await fetch(coreUrl(league, game.id, tail), { cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(ESPN_TIMEOUT_MS) });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.json();
  };
  try {
    if (!_id(game.home.id) || !_id(game.away.id)) return null;
    const [st, h, a] = await Promise.all([one("status"), one(`competitors/${game.home.id}/score`), one(`competitors/${game.away.id}/score`)]);
    return normalizeLive(st, h, a);
  } catch { return null; }
}

// ---- cache ----
const _inFlight = new Map();
// Returns { data, fetchedAt, stale }. Fresh cache -> no request. Else fetch, normalize, store; on any failure
// return the old entry with stale: true, or throw { code: "offline" } when there is none.
// complete(json, getJson): optional, fetches what the first answer left out; if it fails, the whole load fails.
function fetchCached(id, url, maxAgeMs, normalize, complete = (json) => json) {
  if (_inFlight.has(id)) return _inFlight.get(id);
  const p = (async () => {
    const old = await get("cache", id).catch(() => undefined);
    if (old && Date.now() - Date.parse(old.fetchedAt) < maxAgeMs) return { data: old.data, fetchedAt: old.fetchedAt, stale: false };
    const getJson = async (u) => {
      const res = await fetch(u, { cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(ESPN_TIMEOUT_MS) });
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    };
    try {
      const data = normalize(await complete(await getJson(url), getJson));
      if (!data) throw new Error("unreadable");
      const entry = { id, fetchedAt: new Date().toISOString(), data };
      // run(), not put(): a cache write must not set "hasData" (that would fake a data-cleared notice) or show
      // the save-error banner; the cache is a convenience, so a failed write still shows the data.
      await run("cache", "readwrite", (t) => { t.objectStore("cache").put(entry); }).catch(() => {});
      return { data, fetchedAt: entry.fetchedAt, stale: false };
    } catch {
      if (old) return { data: old.data, fetchedAt: old.fetchedAt, stale: true };
      throw Object.assign(new Error("Connect to the internet to load this."), { code: "offline" });
    }
  })();
  _inFlight.set(id, p);
  p.finally(() => _inFlight.delete(id)).catch(() => {});
  return p;
}

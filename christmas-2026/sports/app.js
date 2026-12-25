// Sports UI, V5: "The network", a sports-broadcast look (design/sports-network.dc.html, docs/design.md). Tab bar Home · Scores · (Ask, with a
// Gemini key) · Standings · Trivia; Home is a strip with one game per followed team, the picked game big in its team color (a broadcast wipe swaps it), then headlines.
// A team page (a team sheet: Schedule / Roster / News) opens from a game. Everything from ESPN is set with textContent / value only.
const keep = (kids) => kids.flat().filter((k) => k !== null && k !== undefined && k !== false && k !== "");
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith("aria-") || k.startsWith("data-") || k === "role" ? e.setAttribute(k, v) : (e[k] = v);
  e.append(...keep(kids));
  return e;
}
const btn = (text, onclick, className = "", props = {}) => el("button", { type: "button", textContent: text, onclick, className, ...props });
const p = (text, props = {}) => el("p", { textContent: text, ...props });
const bar = (...kids) => el("div", { className: "bar" }, ...kids);
const friendly = (e) => (e instanceof AIError || (e?.code && e.message) ? e.message : "Something went wrong. Nothing was changed.");
const swatch = (color) => { const s = el("span", { className: "swatch", "aria-hidden": "true" }); s.style.background = color ? "#" + color : "transparent"; return s; };
const MAX_SHOWN = 60;   // long college lists: search narrows them
const ago = (iso) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 6e4);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(iso).toLocaleDateString();
};
const countdown = (g) => {
  const ms = Date.parse(g.date) - Date.now();
  if (g.state !== "pre" || g.timeTbd || ms <= 0 || ms > 7 * 864e5) return "";
  const d = Math.floor(ms / 864e5), h = Math.floor((ms % 864e5) / 36e5), m = Math.floor((ms % 36e5) / 6e4);
  return "Starts in " + (d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${m} min`);
};
// From the followed team's side: "vs Rams" (home or neutral) / "at Rams" (away).
const matchup = (g, teamId) => {
  const away = g.away.id === teamId, opp = away ? g.home : g.away;
  return `${g.neutral || !away ? "vs" : "at"} ${opp.name}`;
};
const result = (g, teamId) => {
  const me = g.home.id === teamId ? g.home : g.away, opp = g.home.id === teamId ? g.away : g.home;
  if (!Number.isInteger(me.score) || !Number.isInteger(opp.score)) return g.detail || "Final";
  return `${me.score > opp.score ? "W" : me.score < opp.score ? "L" : "T"} ${me.score}-${opp.score}`;
};
// Black or white text, whichever reads better on the team color.
const inkOn = (hex) => {
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#000" : "#fff";
};


const GEAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61zM12 15.6a3.6 3.6 0 1 1 0-7.2 3.6 3.6 0 0 1 0 7.2z"/></svg>';
const BACK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.5 3 6 12l9.500 9 2.300-2.400L10.800 12l7-6.600z"/></svg>';
// Icon buttons: the svg is a constant from this file (never ESPN data).
const SPARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 .5c1.300 7 4.500 10.200 11.500 11.500-7 1.300-10.200 4.500-11.500 11.500C10.700 16.500 7.500 13.300.5 12 7.500 10.700 10.700 7.500 12 .5z"/></svg>';
// Court, field, rink and diamond lines behind a score, one per sport.
const GEO = {
  basketball: '<path d="M-40 -20H40C190 -20 260 60 260 150S190 320 40 320H-40M-40 92H118V208H-40"/><circle cx="118" cy="150" r="58"/>',
  football: '<path d="M52 -5-13 305M132 -5 67 305M212 -5 147 305M292 -5 227 305M372 -5 307 305M452 -5 387 305"/><path stroke-dasharray="3 13" stroke-width="12" d="M-10 98H400M-10 202H400"/>',
  hockey: '<circle cx="96" cy="150" r="112"/><path stroke-width="8" d="M128 -5 64 305"/><path d="M328 -5 264 305"/><circle cx="96" cy="150" r="9" fill="currentColor"/>',
  baseball: '<path d="M96 262 330 28M96 262-138 28M96 262 186 172 96 82 6 172zM-60 106A221 221 0 0 1 252 106"/><circle cx="96" cy="172" r="15"/>'
};
const geo = (league) => { const s = el("span", { className: "geo", "aria-hidden": "true" }); s.innerHTML = `<svg viewBox="0 0 390 300">${GEO[LEAGUES[league]?.sport] ?? ""}</svg>`; return s; };
const spark = () => { const s = el("span", { className: "spark", "aria-hidden": "true" }); s.innerHTML = SPARK; return s; };
const iconBtn = (svg, label, onclick) => { const b = el("button", { type: "button", className: "ib", onclick, "aria-label": label }); b.innerHTML = svg; return b; };
const head = (title) => el("div", { className: "head" }, el("h1", { textContent: title, tabIndex: -1 }), iconBtn(GEAR, "Settings", openSettings));
const calm = matchMedia("(prefers-reduced-motion: reduce)");
// A name or number that shrinks to fit: `room` letters fit at full size.
const fitted = (text, className, room, props = {}) => { const e = el("span", { className, textContent: text, ...props }); e.style.setProperty("--fit", Math.max(0.4, Math.min(1, room / text.length)).toFixed(2)); return e; };
const nick = (side) => side.short || side.name.split(" ").at(-1);   // games saved before V5 have no short name
// A logo on a slanted plate; without one, the abbreviation in the team's color.
const mark = (logo, abbr, f, big) => { const m = el("span", { className: "mk" + (big ? " xl" : ""), "aria-hidden": "true" }, logo ? logoImg(logo, big ? 56 : 28) : abbr); if (!logo) return tinted(m, f);
  m.classList.add("has-logo");
  m.firstChild.onerror = () => { m.classList.remove("has-logo"); m.textContent = abbr; tinted(m, f); };   // no logo to show: the letters
  return m; };
// Half of a big score: the number (or the start time on the followed team's half, the logo on the other), then the name.
function half(g, side, score, mine) {
  const t = side, n = g.state === "in" || g.state === "post" ? String(score ?? "–") : null;
  const [clock, ampm] = g.timeTbd ? ["TBD", ""] : time(g).split(/\s+/);
  return el("span", { className: "half" + (mine ? " own" : " opp") },
    n !== null ? el("span", { className: "num" + (n.length > 2 ? " n3" : ""), textContent: n })
      : mine && g.state === "pre" ? el("span", { className: "num time" + (clock.length > 4 ? " n5" : ""), textContent: clock }, ampm ? el("small", { textContent: ampm }) : null)
      : mark(t.logo, short(t), null, true),
    fitted(nick(t), "nm", 8.5));
}
// The broadcast wipe: panels cut at the house angle cross `box`, and what it now shows arrives behind them.
// `old` is what was there (a detached node); dir 1 comes from the right, -1 from the left. A new wipe cuts the last one short.
function wipe(box, old, dir, colors = ["var(--air)", "var(--paper)", "var(--team, var(--air))"]) {
  box.querySelectorAll(":scope > .wiping").forEach((x) => x.remove());
  const now = [...box.children];
  now.forEach((x) => x.getAnimations().forEach((a) => a.cancel()));
  if (calm.matches || !now.length) return;
  const h = box.offsetHeight, s = Math.ceil(Math.max(h, old?.offsetHeight ?? 0) * 0.2126);
  const cutIn = (e, delay) => e.animate(dir > 0
    ? [{ clipPath: `polygon(calc(100% + ${s}px) 0, calc(200% + ${s}px) 0, 200% 100%, 100% 100%)` }, { clipPath: `polygon(0 0, calc(200% + ${s}px) 0, 200% 100%, -${s}px 100%)` }]
    : [{ clipPath: `polygon(-100% 0, 0 0, -${s}px 100%, -100% 100%)` }, { clipPath: `polygon(-100% 0, calc(100% + ${s}px) 0, 100% 100%, -100% 100%)` }],
    { duration: 460, delay, easing: "cubic-bezier(.62, .02, .2, 1)", fill: "backwards" });
  const under = [];
  if (old) { old.setAttribute("aria-hidden", "true"); old.inert = true; old.classList.add("wiping"); old.querySelectorAll("[id]").forEach((x) => x.removeAttribute("id")); old.removeAttribute("id"); under.push(old); }
  colors.forEach((c, i) => { const e = el("span", { className: "wiping panel", "aria-hidden": "true" }); e.style.background = c; under.push(e); });
  box.prepend(...under);
  under.forEach((e, i) => { if (e.classList.contains("panel")) cutIn(e, [0, 55, 80][i - (old ? 1 : 0)]); });
  const last = now.map((e) => cutIn(e, colors.length ? 170 : 0)).at(-1);
  for (const n of box.querySelectorAll(":scope > :not(.wiping) :is(.num, .mk.xl)")) n.animate([{ transform: `translateX(${dir * 150}px)` }, { transform: "none" }], { duration: 500, delay: 300, easing: "cubic-bezier(.12, .8, .16, 1)", fill: "backwards" });
  const done = () => under.forEach((e) => e.remove());
  last.finished.then(done, done);
}
// The team's color on a node (--team, --team-ink), for the hero, tiles, stripes and the team band.
const tinted = (node, f) => { if (f?.color) { node.style.setProperty("--team", "#" + f.color); node.style.setProperty("--team-ink", inkOn(f.color)); } return node; };
const day = (g) => gameDate(g).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
const time = (g) => (g.timeTbd ? "Time TBD" : new Date(g.date).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }));
const short = (side) => side.abbr || side.name;
// A team logo from ESPN's CDN (espn.js only keeps a.espncdn.com URLs); a broken one just disappears.
const logoImg = (url, size = 24) => url ? el("img", { className: "logo", src: url, alt: "", width: size, height: size, loading: "lazy", referrerPolicy: "no-referrer", onerror() { this.remove(); } }) : null;

const ui = { sel: null };   // the followed team picked on Home; for this visit only
let current = () => showHome();
let cleanup = null;
let lastKey = "";
const TABS = ["home", "scores", "ask", "standings", "trivia"];
function screen(render, tab, ...kids) {
  cleanup?.(); cleanup = null;
  if (tab !== "ask" && asks.length) { lastChat = asks; asks = []; }   // leaving Ask ends its chat; "Last chat" brings it back
  current = render;
  closeBackup();
  document.body.classList.toggle("tabbed", TABS.includes(tab) || tab === "team");   // the tab bar on the main screens and a team's page
  document.body.classList.toggle("asking", tab === "ask");          // Ask's question box sits above the tab bar
  for (const b of document.querySelectorAll("#nav [data-tab]")) b.dataset.tab === (tab === "team" ? "home" : tab) ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current");
  const focused = document.activeElement?.id;
  $("app").replaceChildren(...keep(kids));
  // A new screen starts at the top with its title focused; a redraw of the same screen (a pick, a live score,
  // switching Games/Roster) keeps the scroll and puts focus back on the control that had it.
  const key = tab + "|" + ($("app").querySelector("h1")?.textContent ?? "");
  if (key !== lastKey) { scrollTo(0, 0); $("app").querySelector("h1")?.focus(); }
  else if (focused) $(focused)?.focus({ preventScroll: true });
  lastKey = key;
}

// Saved data on screen: "Offline" only when the phone is; else what couldn't update.
const staleNote = (what, saved) => (navigator.onLine ? `Couldn't update ${what}. Showing saved ${saved}` : `Offline — showing saved ${saved}`);
const staleTeams = (ts) => { const s = ts.filter((t) => t.v.stale); return s.length < 3 ? s.map((t) => t.f.name).join(" or ") : `${s.length} teams`; };
const freshLine = (v) => v.saved ? [] : [v.stale
  ? p(`${staleNote("this team", "data")} from ${new Date(v.fetchedAt).toLocaleString()}.`, { className: "note", role: "status" })
  : p(`Updated ${ago(v.fetchedAt)}.`, { className: "meta" }),
  v.skipped ? p("Some data couldn't be read.", { className: "note" }) : null];
// Shows "Loading…" and returns a token: when current !== token later, the user has moved on and the result is dropped.
// A redraw of the screen already showing (a pick, Games/Roster) keeps it until the new one is ready, so scroll and focus
// survive, and its Refresh or Try again says "Loading…"; a new screen shows "Loading…" and is marked so the real draw still
// counts as new (focuses its title).
const showBusy = () => { const b = document.querySelector("#app :is(#retry, [id$=refresh])"); if (b) b.textContent = "Loading…"; };
const loading = (title, tab, render, top = head(title)) => {
  if (lastKey === tab + "|" + title) { cleanup?.(); cleanup = null; current = render; showBusy(); return current; }
  screen(render, tab, top, p("Loading…", { role: "status" }));
  lastKey = "loading|" + lastKey;
  return current;
};
const offlineScreen = (title, tab, render, e) => screen(render, tab, head(title),
  p(e?.code === "offline" ? "Connect to the internet once to load your teams." : friendly(e), { role: "alert" }),
  el("div", { className: "row" }, btn("Try again", render, "primary", { id: "retry" })));
// True when `work` takes longer than a moment: a new screen then shows saved data until it's done.
// (On a screen already showing, only when `fresh`: it has something new to show, like another tab.)
const slow = (work, fresh = false) => (fresh || lastKey.startsWith("loading|")) && Promise.race([work.then(() => false, () => false), new Promise((r) => setTimeout(r, 400, true))]);
// Runs a change to the screen without moving what's being read, though a note above it comes or goes.
function steady(change) {
  const top = () => $("app").querySelector(".stage")?.getBoundingClientRect().top, y = scrollY, was = top();
  change();
  const now = top();
  if (y && was !== undefined && now !== undefined) scrollTo({ top: y + (now + scrollY - was - y), behavior: "instant" });
}
// Keeps Home, Scores and a team page up to date while they show: every 30 s during a game or once a start time has passed, and on coming back
// to the app, back online or into a new day. load() only asks ESPN for what is old (sports.js). Nothing runs while hidden.
function keepFresh(schedules, load, show, always) {
  const mine = current;
  let today = new Date().toDateString();
  let busy = false, again = false;
  const tick = async (woke) => {
    if (document.hidden) return;
    always?.();
    const date = new Date().toDateString();
    woke ||= today !== date;
    today = date;
    if (!woke && !schedules.some((s) => dueGame(s))) return;
    if (busy) { again ||= woke; return; }   // a load cut off while the app slept: go again after it
    busy = true;
    let next = null;
    try { do { again = false; next = await load(); } while (again && current === mine); } catch { /* keep what's showing */ }
    busy = false;
    if (next && current === mine) show(next, woke);
  };
  const t = setInterval(() => tick(false), 30000), wake = () => tick(true);
  document.addEventListener("visibilitychange", wake);
  addEventListener("online", wake);
  cleanup = () => { clearInterval(t); document.removeEventListener("visibilitychange", wake); removeEventListener("online", wake); };
}
const sig = (x) => JSON.stringify(x, (k, v) => (k === "fetchedAt" ? undefined : v));   // same data, whenever it was fetched

// ---------- Home — F2: one game per team in a strip, the picked one big in its team color, then headlines ----------
// The game a team shows on Home: live, else one that ended in the last 24 h, else the next, else the last.
const homeGame = (v) => v.live?.game ?? (v.last && Date.now() - Date.parse(v.last.date) < 864e5 ? v.last : null) ?? v.next ?? v.last ?? null;
const liveScore = (v, side) => v.live?.now?.[side].score ?? v.live?.game[side].score;

async function showHome(force = false) {
  const follows = await listFollows();
  if (!follows.length) return showPick(true);
  let here = loading("Your sports", "home", () => showHome());
  let fd;

  const chip = ({ follow: f, view: v }) => {
    const g = homeGame(v), on = f.id === ui.sel;
    const b = el("button", { type: "button", className: "chip", id: "chip-" + f.id, "aria-pressed": String(on),
      onclick: () => pick(f.id) });
    const sc = (side) => (g.state === "in" ? liveScore(v, side) : g[side].score) ?? "";
    b.append(...(!g ? [el("span", { className: "state", textContent: "No games" }), el("span", { className: "line" }, el("span", { textContent: f.name }))]
      : [el("span", { className: "state" + (g.state === "in" ? " live" : "") },
          g.state === "in" ? el("span", { className: "dot", "aria-hidden": "true" }) : null,
          g.state === "in" ? `Live, ${v.live.now?.detail || g.detail}` : g.state === "post" ? "Final" : g.state === "pre" ? `${gameDate(g).toLocaleDateString(undefined, { weekday: "short" })} ${time(g)}` : g.detail || "Not played"),
        el("span", { className: "line" }, el("span", {}, g.away.id === f.teamId ? el("b", { textContent: nick(g.away) }) : nick(g.away)), el("span", { textContent: String(sc("away")) })),
        el("span", { className: "line" }, el("span", {}, g.home.id === f.teamId ? el("b", { textContent: nick(g.home) }) : nick(g.home)), el("span", { textContent: String(sc("home")) }))]));
    return el("li", {}, tinted(b, f));
  };

  const hero = ({ follow: f, view: v }) => {
    const g = homeGame(v), tid = f.teamId, rec = v.info.record;
    const page = btn(g ? `${nick(g.home.id === tid ? g.home : g.away)} page` : "Team page", () => showTeam(f.id), "slab page", { id: "team-link", "aria-label": `${f.name} page` });
    const foot = (line) => el("div", { className: "foot" }, el("p", {}, line ? el("b", { textContent: line }) : null, rec ? el("span", { textContent: `Record ${rec}` }) : null), page);
    if (!g) return tinted(el("section", { className: "hero", "aria-labelledby": "hero-h" }, geo(f.league), el("h2", { id: "hero-h", className: "alone", textContent: f.name }), foot("No games scheduled yet")), f);
    const away = g.away.id === tid, me = away ? g.away : g.home, opp = away ? g.home : g.away, live = g.state === "in", detail = v.live?.now?.detail || g.detail;
    const mine = live ? liveScore(v, away ? "away" : "home") : me.score, theirs = live ? liveScore(v, away ? "home" : "away") : opp.score;
    const title = live ? "Live now" : g.state === "post" ? "Final" : g.state === "pre" ? "Next game" : g.detail || "Not played";
    const said = live ? `Live now, ${detail}: ${me.name} ${mine ?? "–"}, ${opp.name} ${theirs ?? "–"}` : g.state === "post" ? `Final: ${f.name}, ${result(g, tid)} ${matchup(g, tid)}` : `${title}: ${f.name} ${matchup(g, tid)}, ${day(g)}, ${time(g)}`;
    const place = away && !g.neutral ? `, at ${nick(opp)}` : "";
    return tinted(el("section", { className: "hero", "aria-labelledby": "hero-h", "aria-live": "polite" },
      geo(f.league),
      el("h2", { id: "hero-h", className: "vh", textContent: said }),
      el("div", { className: "duel", "aria-hidden": "true" },
        el("div", { className: "duel-top" }, live ? el("span", { className: "dot" }) : null, el("span", { className: "kind", textContent: title }),
          el("span", { className: "aside", textContent: countdown(g) })),
        el("div", { className: "halves" }, half(g, me, mine, true), half(g, opp, theirs, false))),
      foot((live ? detail : day(g)) + place),
      heroAI(f, v, g)), f);
  };

  // Follows saved before V3 have no abbr (a teams.json read bug): take it from one of the team's games.
  const abbrOf = (f) => f.abbr || fd.teams.find((t) => t.follow.id === f.id)?.view.schedule.map((g) => (g.home.id === f.teamId ? g.home : g.away)).find((x) => x.abbr)?.abbr || f.name.slice(0, 3);
  const logoOf = (f) => fd.teams.find((t) => t.follow.id === f.id)?.view.info.logo;
  const tile = (f) => mark(logoOf(f), abbrOf(f), f);
  const story = (s) => el("li", {}, el("a", { className: "story", href: s.url, target: "_blank", rel: "noopener noreferrer" },
    tile(s.follow),
    el("span", {}, el("b", { textContent: s.headline }), el("span", { className: "meta-line", textContent: `${s.follow.name}, ${ago(s.published)}` }))));

  const pick = (id) => {
    if (ui.sel === id) return;
    const at = (x) => fd.teams.findIndex((t) => t.follow.id === x), dir = at(id) > at(ui.sel) ? 1 : -1;
    ui.sel = id;
    const box = $("stage"), old = box.querySelector(".hero:not(.wiping)"), next = hero(fd.teams[at(id)]);
    for (const { follow: f } of fd.teams) $("chip-" + f.id)?.setAttribute("aria-pressed", String(f.id === id));
    $("chip-" + id)?.scrollIntoView({ block: "nearest", inline: "center", behavior: calm.matches ? "auto" : "smooth" });
    old.replaceWith(next);
    wipe(tinted(box, fd.teams[at(id)].follow), old, dir);
  };
  const draw = () => {
    // Open on a live game if there is one, else the first team in "Your teams" order.
    if (!fd.teams.some((t) => t.follow.id === ui.sel)) ui.sel = (fd.teams.find((t) => t.view.live) ?? fd.teams[0]).follow.id;
    const sel = fd.teams.find((t) => t.follow.id === ui.sel);
    screen(() => showHome(), "home",
      head("Your sports"),
      el("ul", { className: "strip", "aria-label": "Your games" }, ...fd.teams.map(chip)),
      tinted(el("div", { className: "stage", id: "stage" }, hero(sel)), sel.follow),
      fd.saved ? p("Updating…", { className: "meta updating", role: "status" })
        : fd.stale ? p(staleNote(staleTeams(fd.teams.map((t) => ({ f: t.follow, v: t.view }))), "scores."), { className: "note", role: "status" }) : null,
      fd.failed && !fd.saved ? p(`${fd.failed === 1 ? "One team" : fd.failed + " teams"} couldn't load. ${navigator.onLine ? "Refresh to try again." : "Connect to the internet and refresh."}`, { className: "note" }) : null,
      el("h2", { textContent: "Headlines" }),
      fd.news.length ? el("ul", { className: "list-card" }, ...fd.news.map(story)) : p("No stories right now.", { className: "meta" }),
      p("Stories and scores from ESPN.", { className: "small" }),
      el("div", { className: "row" }, btn("Refresh", () => showHome(true), "", { id: "refresh" })));
    $("chip-" + ui.sel)?.scrollIntoView({ block: "nearest", inline: "nearest" });
    if (fd.saved) return showBusy();
    keepFresh(fd.teams.map((t) => t.view.schedule), feed, (next, woke) => { if (next.teams.length && (woke || sig(next) !== sig(fd))) { fd = next; draw(); } },
      () => { const g = homeGame(fd.teams.find((t) => t.follow.id === ui.sel).view), left = $("stage").querySelector(".hero:not(.wiping) .aside"); if (g && left) left.textContent = countdown(g); });
  };
  try {
    const work = feed({ force });
    if (await slow(work)) {
      fd = await feed({ saved: true });
      if (current !== here) return;
      if (fd.teams.length) { draw(); here = current; }
    }
    fd = await work;
  } catch (e) { return current === here && offlineScreen("Your sports", "home", () => showHome(true), e); }
  if (current !== here) return;
  if (!fd.teams.length) return offlineScreen("Your sports", "home", () => showHome(true), { code: "offline" });
  draw();
}

// V4 (F12): a Gemini preview (next game) or recap (finished game) on the big card, written once per game and kept
// (ai.js gameBlurb). None for live games or without a key. Offline with nothing kept: the note is left off.
const blurbs = new Map();   // "<follow>|<game>|<state>" -> text, for this visit (no flash on a redraw)
function heroAI(f, v, g) {
  if (!hasAI() || !g || (g.state !== "pre" && g.state !== "post") || v.stale) return null;
  const key = `${f.id}|${g.id}|${g.state}`, kind = g.state === "post" ? "Recap" : "Preview";
  const text = el("p", { className: "ai-text", textContent: blurbs.get(key) ?? `Gemini is writing a ${kind.toLowerCase()}…` });
  const box = el("div", { className: "ai" }, el("p", { className: "ai-src" }, spark(), `${kind} by Gemini`));
  box.prepend(text);
  if (!blurbs.has(key)) gameBlurb(f, v, g).then((t) => { blurbs.set(key, t); text.textContent = t; },
    (e) => { if (e instanceof AIError && navigator.onLine) text.textContent = e.message; else box.remove(); });
  return box;
}

// ---------- Scores — F3: one day at a time (a day strip, a week back to two weeks ahead), every followed team's games ----------
let scoresDay = 0;   // the day picked on Scores, in days from today; kept for this visit only, until the date changes
let scoresOf = "";   // the date scoresDay counts from
async function showScores(force = false) {
  const follows = await listFollows();
  if (!follows.length) return showPick(true);
  let here = loading("Scores", "scores", () => showScores());
  const load = async (opts) => (await Promise.all(follows.map((f) => teamView(f.id, opts).then((v) => ({ f, v }), () => null)))).filter(Boolean);
  const work = load({ force });
  if (await slow(work)) {
    const saved = await load({ saved: true });
    if (current !== here) return;
    if (saved.length) { drawScores(follows, saved, load, true); here = current; }
  }
  const got = await work;
  if (current !== here) return;
  if (!got.length) return offlineScreen("Scores", "scores", () => showScores(true), { code: "offline" });
  drawScores(follows, got, load);
}
// got: [{ f, v }]; saved: only what was saved, while the new scores load.
function drawScores(follows, got, load, saved = false) {
  const today = new Date(new Date().toDateString());
  if (scoresOf !== today.toDateString()) { scoresOf = today.toDateString(); scoresDay = 0; }
  const days = [];   // -7 … +14 around today: { d, rel, rows: [{ f, g }] }
  for (let rel = -7; rel <= 14; rel++) days.push({ d: new Date(today.getFullYear(), today.getMonth(), today.getDate() + rel), rel, rows: [] });
  const seen = new Set();   // one row per game, even when two followed teams play each other
  for (const { f, v } of got) for (const g of v.schedule) {
    const day = days.find((x) => x.d.toDateString() === gameDate(g).toDateString());
    if (day && !seen.has(`${f.league}-${g.id}`)) { seen.add(`${f.league}-${g.id}`); day.rows.push({ f, g }); }
  }
  for (const x of days) x.rows.sort((a, b) => (a.g.date < b.g.date ? -1 : 1));
  if (!days.some((x) => x.rel === scoresDay)) scoresDay = 0;
  const near = (rel) => (rel === 0 ? "Today" : rel === 1 ? "Tomorrow" : rel === -1 ? "Yesterday" : "");
  const long = (x) => x.d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });

  // One game, both sides big: away on the left, home on the right, the followed team's half in its color. Opens the team.
  const row = ({ f, g }, i, all) => {
    const mineHome = g.home.id === f.teamId, res = g.state === "post" ? result(g, f.teamId) : "";
    const won = { W: "Won", L: "Lost", T: "Tied" }[/^[WLT] /.test(res) ? res[0] : ""] ?? "";
    const state = g.state === "in" ? `Live, ${g.detail}` : g.state === "post" ? "Final" : g.state === "pre" ? `${nick(g.away)} ${g.neutral ? "vs" : "at"} ${nick(g.home)}` : g.detail || "Not played";
    const scored = g.state === "in" || g.state === "post";
    const said = `${g.away.name}${scored ? ` ${g.away.score ?? "–"}` : ""} ${g.neutral ? "vs" : "at"} ${g.home.name}${scored ? ` ${g.home.score ?? "–"}` : ""}, ${scored ? state : g.state === "pre" ? time(g) : state}${won ? `, ${f.name} ${won.toLowerCase()}` : ""}. Open ${f.name}.`;
    return el("li", {}, tinted(el("button", { type: "button", className: "game" + (mineHome ? " home" : "") + (all.length === 1 ? " solo" : ""), id: `game-${f.league}-${g.id}`, onclick: () => showTeam(f.id), "aria-label": said },
      el("span", { className: "state" }, g.state === "in" ? el("span", { className: "dot", "aria-hidden": "true" }) : null, state, won ? el("span", { className: "won " + won.toLowerCase(), textContent: won }) : null),
      el("span", { className: "duel" }, geo(f.league), half(g, g.away, g.away.score, !mineHome), half(g, g.home, g.home.score, mineHome))), f));
  };

  // The strip is drawn once; a pick moves the pill and swaps only the day's games, so the pill can slide.
  const pill = el("span", { className: "pill", "aria-hidden": "true" });
  const chips = days.map((x) => el("button", { type: "button", className: "day" + (x.rows.length ? " has" : ""), id: "day-" + x.rel,
    "aria-pressed": "false", onclick: () => pick(x.rel) },
    el("span", { textContent: x.rel === 0 ? "Today" : x.d.toLocaleDateString(undefined, { weekday: "short" }) }),
    el("b", { textContent: String(x.d.getDate()) }),
    el("span", { className: "vh", textContent: `, ${long(x)}${x.rows.length ? "" : ", no games"}` }),   // the name starts with the visible text (voice control)
    el("i", { "aria-hidden": "true" })));
  const strip = el("div", { className: "days", role: "group", "aria-label": "Day" }, pill, ...chips);
  const month = p("", { className: "month" });
  const todayBtn = btn("Today", () => pick(0), "", { id: "scores-today" });
  const top = head("Scores");
  top.firstChild.after(month, todayBtn);
  const list = el("section", { id: "scores-day" });
  const said = p("", { className: "vh", role: "status" });   // a pick announces the day and its game count, not the whole list
  const pick = (rel, first) => {
    const dir = Math.sign(rel - scoresDay), old = first || !dir ? null : list.querySelector(".day-list:not(.wiping)");
    scoresDay = rel;
    const x = days.find((d) => d.rel === rel), i = days.indexOf(x), b = chips[i];
    for (const c of chips) c.setAttribute("aria-pressed", String(c === b));
    pill.style.transform = `translateX(${b.offsetLeft}px)`;
    b.scrollIntoView({ block: "nearest", inline: "center", behavior: first || calm.matches ? "auto" : "smooth" });
    todayBtn.hidden = rel === 0;
    month.textContent = x.d.toLocaleDateString(undefined, { month: rel === 0 ? "long" : "short", year: "numeric" });
    const nxt = days.slice(i + 1).find((d) => d.rows.length);
    said.textContent = `${long(x)}: ${x.rows.length ? x.rows.length + (x.rows.length === 1 ? " game" : " games") : "no games"}.`;
    list.replaceChildren(el("div", { className: "day-list" },
      el("h2", { className: "vh", textContent: near(rel) ? `${near(rel)}, ${x.d.toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : x.d.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" }) }),
      ...(x.rows.length ? [el("ul", { className: "games" }, ...x.rows.map(row))]
        : [el("div", { className: "none" }, p("No games.", { className: "big" }),
            nxt ? el("div", {}, btn(`Next games: ${nxt.d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}`, () => pick(nxt.rel), "slab", { id: "scores-next" }))
              : rel !== 0 ? el("div", {}, btn("Back to today", () => pick(0), "slab")) : null)])));
    if (old) wipe(list, old, dir, ["var(--air)"]);
  };
  screen(() => showScores(), "scores",
    top,
    saved ? p("Updating…", { className: "meta updating", role: "status" })
      : got.some((x) => x.v.stale) ? p(staleNote(staleTeams(got), "scores."), { className: "note", role: "status" }) : null,
    got.length < follows.length && !saved ? p(`Some teams couldn't load. ${navigator.onLine ? "Refresh to try again." : "Connect to the internet."}`, { className: "note" }) : null,
    strip, said, list,
    el("div", { className: "row" }, btn("Refresh", () => showScores(true), "", { id: "scores-refresh" })));
  pill.classList.add("still");   // no slide on the first placement
  pick(scoresDay, true);
  requestAnimationFrame(() => pill.classList.remove("still"));
  if (saved) return showBusy();
  keepFresh(got.map((x) => x.v.schedule), load, (next) => { if (next.length && (sig(next) !== sig(got) || scoresOf !== new Date().toDateString())) drawScores(follows, next, load); });
}

// ---------- Team page — F3, F4: a team sheet. A fixed top (team, stat boxes, Schedule / Roster / News), then a table ----------
let teamTab = "games";
let teamTabWas = 0;   // the slab slides from the last tab's place
let sheet = {};   // on the team page now: q (the roster search), skip (how many earlier games are folded), so an update keeps them
let allGamesOf = null;   // the team whose earlier games are showing
const TEAM_TABS = [["games", "Schedule"], ["roster", "Roster"], ["news", "News"]];
const LONG_SEASON = (league) => LEAGUES[league]?.sport !== "football";   // Last 10 instead of a home record
// From the followed team's side: W/L/T streak, home record, last 10, over the games with a final score.
function teamStats(f, v) {
  const played = v.schedule.filter((g) => g.state === "post" && /^[WLT] /.test(result(g, f.teamId)));
  const mark = (g) => result(g, f.teamId)[0];
  let streak = "–";
  if (played.length) { const last = mark(played.at(-1)); let n = 0; for (let i = played.length - 1; i >= 0 && mark(played[i]) === last; i--) n++; streak = last + n; }
  const rec = (gs) => { const w = gs.filter((g) => mark(g) === "W").length, l = gs.filter((g) => mark(g) === "L").length, t = gs.length - w - l; return gs.length ? `${w}-${l}${t ? "-" + t : ""}` : "–"; };
  const m = /^(\S+) in (.+)$/.exec(v.info.standing || "");
  const college = ["cfb", "mcbb", "cbase"].includes(f.league);
  return { record: v.info.record || rec(played), place: m?.[1] ?? "–", placeLabel: college ? "Conference" : "Division", group: m?.[2] ?? "", streak,
    fourth: LONG_SEASON(f.league) ? [rec(played.slice(-10)), "Last 10"] : [rec(played.filter((g) => g.home.id === f.teamId && !g.neutral)), "Home"] };
}

async function showTeam(followId, force = false) {
  const f = await get("follows", followId);
  if (!f) return showHome();
  const tabIx = TEAM_TABS.findIndex(([k]) => k === teamTab);
  const stats = (s) => el("dl", { className: "stats" }, ...[[s.record, "Record"], [s.place, s.placeLabel], [s.streak, "Streak"], s.fourth].map(([val, label]) =>
    el("div", {}, el("dt", { textContent: label }), el("dd", {}, fitted(val, "", 6)))));
  const sheetTop = (v) => {
    const s = v ? teamStats(f, v) : null;
    const mine = v?.schedule.map((g) => (g.home.id === f.teamId ? g.home : g.away)).find((x) => x.short)?.short;
    const last = mine && f.name.endsWith(" " + mine) ? mine : f.name.split(" ").at(-1), first = f.name.slice(0, -last.length).trim();
    const slab = el("span", { className: "slide", "aria-hidden": "true" });
    slab.style.transform = `translateX(${(v ? teamTabWas : tabIx) * 100}%)`;
    if (v) requestAnimationFrame(() => { slab.style.transform = `translateX(${tabIx * 100}%)`; teamTabWas = tabIx; });
    return [tinted(el("div", { className: "team-top" }, geo(f.league),
      el("div", { className: "top" }, iconBtn(BACK, "Back", () => showHome()), iconBtn(GEAR, "Settings", openSettings)),
      el("div", { className: "id" },
        el("div", {}, el("h1", { tabIndex: -1 }, first ? el("small", { textContent: first + " " }) : null, fitted(last, "big-name", 7)), p([LEAGUES[f.league]?.label, s?.group].filter(Boolean).join(", "))),
        v?.info.logo ? mark(v.info.logo, "", f, true) : null)), f),
      s ? stats(s) : null,
      tinted(el("div", { className: "seg three stick", id: "team-tabs", role: "group", "aria-label": "Show" }, slab,
        ...TEAM_TABS.map(([k, t]) => btn(t, () => { teamTab = k; sheet = {}; showTeam(followId); }, "", { id: "w-" + k, "aria-pressed": String(teamTab === k) }))), f)];
  };
  const render = () => showTeam(followId);
  let here = loading(f.name, "team", render, el("div", {}, ...keep(sheetTop(null))));
  if (lastKey.startsWith("loading|")) sheet = {};
  const tab = teamTab;
  // d: { v, side: the roster or the stories, err }
  const load = async (opts = {}) => {
    const err = (e) => ({ err: e });
    const [v, part] = await Promise.all([teamView(f.id, opts),
      tab === "roster" ? roster(f.id, opts).then((side) => ({ side }), err) : tab === "news" ? news(f, opts.force, opts.saved).then((side) => ({ side }), err) : {}]);
    return { v, ...part };
  };
  const part = () => keep(d.v.saved && d.err ? [p("Loading…", { className: "meta updating", role: "status" })]
    : tab === "roster" ? rosterPart(d.side, d.err) : tab === "news" ? newsPart(d.side, d.err) : gamesPart(f, d.v));
  const pane = el("div", { className: "pane" }), note = el("div", { role: "status" }), games = [];   // games: what keepFresh watches
  const refresh = btn("Refresh", () => showTeam(followId, true), "", { id: "team-refresh" });
  let d;
  const fill = (same) => {
    if (!same) pane.replaceChildren(...part());
    note.replaceChildren(...(d.v.saved ? [p("Updating…", { className: "meta updating" })] : []));
    refresh.textContent = d.v.saved ? "Loading…" : "Refresh";
    games[0] = d.v.schedule;
  };
  const draw = () => {
    const moved = Math.sign(tabIx - teamTabWas) * (lastKey === "team|" + f.name ? 1 : 0);   // which way the picked tab lies
    fill();
    screen(render, "team",
      ...sheetTop(d.v),
      note,
      tinted(el("div", { className: "stage" }, pane), f),
      el("div", { className: "row" }, refresh));
    if (moved) wipe(pane.parentElement, null, moved, []);
    const top = $("team-tabs");
    // The table's column row sticks right under the tabs, whatever their height.
    const ro = new ResizeObserver(() => document.body.style.setProperty("--sheet-h", Math.floor(top.getBoundingClientRect().height) + "px"));
    ro.observe(top);
    cleanup = () => ro.disconnect();
  };
  // New data on the page already showing: only what changed is replaced, so scroll, focus, a roster search and opened games stay.
  const update = (next) => {
    const same = tab !== "games" && sig([d.side, d.err]) === sig([next.side, next.err]), focused = document.activeElement?.id;
    d = next;
    steady(() => {
      $("app").querySelector(".stats").replaceWith(stats(teamStats(f, d.v)));
      fill(same);
    });
    if (focused) $(focused)?.focus({ preventScroll: true });
  };
  try {
    const work = load({ force });
    if (await slow(work, tabIx !== teamTabWas)) {
      const saved = await load({ saved: true }).catch(() => null);
      if (current !== here) return;
      if (saved) { d = saved; draw(); here = current; }
    }
    const next = await work;
    if (current !== here) return;
    if (d) update(next); else { d = next; draw(); }
  } catch (e) { return current === here && screen(render, "team", ...sheetTop(null), p(e?.code === "offline" ? "Connect to the internet once to load this team." : friendly(e), { role: "alert" }), el("div", { className: "row" }, btn("Try again", () => showTeam(followId, true), "primary", { id: "retry" }))); }
  const unwatch = cleanup;
  keepFresh(games, load, (next, woke) => { if (woke || sig(next) !== sig(d)) update(next); });
  const stop = cleanup;
  cleanup = () => { stop(); unwatch(); };
}

function gamesPart(f, v) {
  if (allGamesOf === f.id) sheet.skip = 0;
  const byWeek = LEAGUES[f.league].hasWeeks && v.schedule.some((g) => g.week);
  const nextId = v.live?.game.id ?? v.next?.id;
  const md = (g) => gameDate(g).toLocaleDateString(undefined, { month: "numeric", day: "numeric" });
  const res = (g) => g.state === "post" ? result(g, f.teamId) : g.state === "in" ? `Live, ${g.detail}`
    : g.state === "pre" ? time(g) : g.detail || "Not played";
  // Opens a few games before the next one; a button brings back the earlier ones.
  const at = v.schedule.findIndex((g) => g.id === nextId), skip = sheet.skip ??= Math.max(0, (at < 0 ? v.schedule.length : at) - 5);
  const earlier = skip > 1 ? btn(`Earlier games (${skip})`, () => {
    const h = document.documentElement.scrollHeight, y = scrollY;
    allGamesOf = f.id;
    const [table] = gamesPart(f, v);
    earlier.nextElementSibling.replaceWith(table); earlier.remove();
    scrollTo({ top: y + document.documentElement.scrollHeight - h, behavior: "instant" });   // the games on screen stay put
    table.querySelector("tbody tr").tabIndex = -1; table.querySelector("tbody tr").focus({ preventScroll: true });
  }, "earlier", { id: "earlier" }) : null;
  const row = (g) => el("tr", g.id === nextId ? { id: "next-game", className: "next" } : {},
    el("td", { className: "when", textContent: byWeek ? (g.week ? String(g.week) : md(g)) : md(g) }),
    el("td", {}, el("strong", { textContent: matchup(g, f.teamId) }), byWeek ? el("span", { className: "meta-line", textContent: day(g) }) : null),
    el("td", { className: "res" + (g.state === "in" ? " live" : /^W /.test(res(g)) ? " win" : /^L /.test(res(g)) ? " loss" : ""), textContent: /^[WLT] /.test(res(g)) ? "" : res(g) }, ...(/^[WLT] /.test(res(g)) ? [el("b", { textContent: res(g)[0] }), " ", res(g).slice(2)] : [])));
  return [...(earlier ? [earlier] : []), v.schedule.length ? el("table", { className: "sheet" },
      el("thead", {}, el("tr", {}, el("th", { scope: "col", textContent: byWeek ? "Wk" : "Date" }), el("th", { scope: "col", textContent: "Opponent" }), el("th", { scope: "col", className: "res", textContent: "Result" }))),
      el("tbody", {}, ...v.schedule.slice(earlier ? skip : 0).map(row)))
    : p("No games scheduled yet."),
    ...freshLine(v)];
}

function rosterPart(r, err) {
  if (!r) return [p(err?.code === "offline" ? "Connect to the internet once to load the roster." : friendly(err), { role: "alert" })];
  const search = el("input", { type: "search", id: "roster-search", name: "roster-search", autocomplete: "off", placeholder: "Name or number", value: sheet.q ?? "" });
  const body = el("tbody", {});
  const count = p("", { role: "status", className: "meta" });   // announces "No player matches." too
  const line = (pl) => el("tr", {},
    el("td", { className: "num", textContent: pl.jersey || "" }),
    el("td", {}, el("strong", { textContent: pl.name }), pl.college ? el("span", { className: "meta-line", textContent: pl.college }) : null),
    el("td", { textContent: pl.pos || "" }));
  const draw = () => {
    const q = search.value.trim().toLowerCase();
    const match = (pl) => !q || pl.name.toLowerCase().includes(q) || pl.jersey === q.replace(/^#/, "");
    const shown = r.groups.map((g) => ({ label: g.label, players: g.players.filter(match) })).filter((g) => g.players.length);
    body.replaceChildren(...shown.flatMap((g) => [el("tr", { className: "group" }, el("th", { scope: "colgroup", colSpan: 3, textContent: g.label })), ...g.players.map(line)]));
    const n = shown.reduce((a, g) => a + g.players.length, 0);
    count.textContent = !r.players.length ? "No roster yet." : n ? (q ? `${n} ${n === 1 ? "player" : "players"}` : "") : "No player matches.";
  };
  search.oninput = () => { sheet.q = search.value; draw(); };
  draw();
  return [el("label", { htmlFor: "roster-search", textContent: "Search the roster" }), search, count,
    el("table", { className: "sheet" },
      el("thead", {}, el("tr", {}, el("th", { scope: "col", className: "num", textContent: "#" }), el("th", { scope: "col", textContent: "Name" }), el("th", { scope: "col", textContent: "Pos" }))),
      body),
    ...freshLine(r)];
}

function newsPart(items, err) {
  if (!items) return [p(err?.code === "offline" ? "Connect to the internet once to load stories." : friendly(err), { role: "alert" })];
  if (!items.length) return [p("No stories right now.", { className: "meta" })];
  return [el("ul", { className: "list-card" }, ...items.map((s) => el("li", {}, el("a", { className: "story", href: s.url, target: "_blank", rel: "noopener noreferrer" },
    el("span", {}, el("b", { textContent: s.headline }), el("span", { className: "meta-line", textContent: ago(s.published) })))))),
    p("Stories from ESPN.", { className: "small" })];
}

// ---------- Ask — F11 (V4, only with a Gemini key): questions about your teams, answered from their ESPN data ----------
let asks = [];      // this visit's questions and answers, oldest first: { q, team, state: "wait"|"done"|"err", answer, src, err }
let lastChat = [];  // the chat before: leaving Ask starts a fresh one; "Last chat" brings this one back
let askBox = null;  // the question form, kept across redraws so typing is never lost
const syncSend = () => { const w = asks.some((a) => a.state === "wait"); askBox.send.disabled = w; askBox.send.textContent = w ? "Asking…" : "Ask"; };
async function showAsk() {
  if (!hasAI()) return showHome();
  const follows = await listFollows();
  if (!follows.length) return showPick(true);
  const log = el("ol", { className: "ask-log", role: "log", "aria-label": "Answers" });
  const ask = async (q) => {
    q = q.trim();
    if (!q || asks.some((a) => a.state === "wait")) return;
    // The question bubble takes the color of a team it names, else the first team.
    const a = { q, team: follows.find((f) => q.toLowerCase().includes(f.name.toLowerCase().split(" ").at(-1))) ?? follows[0], state: "wait" };
    asks.push(a);
    tryBox?.remove();   // suggestions only before the first question
    askBox.input.value = "";
    askBox.send.disabled = true; askBox.send.textContent = "Asking…";
    log.append(item(a));
    a.node.scrollIntoView({ block: "end", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    try {
      const r = await askTeams(q);
      Object.assign(a, { state: "done", answer: r.answer, src: `From ${r.team ? "the " + r.team.name : "your teams'"} ${r.source ?? "ESPN data"}, by Gemini` });
    } catch (e) { Object.assign(a, { state: "err", err: friendly(e) }); }
    syncSend();   // an answer for an earlier chat must not unlock a question still waiting in this one
    a.fill();
  };
  const item = (a) => {
    const ans = el("div", { className: "ans" });
    a.fill = () => ans.replaceChildren(...(a.state === "wait" ? [p("Asking Gemini…", { className: "meta" })]
      : a.state === "err" ? [p(a.err), btn("Ask again", () => { asks.splice(asks.indexOf(a), 1); a.node.remove(); askBox.input.focus(); ask(a.q); }, "more")]
      : [p(a.answer), el("p", { className: "ai-src" }, spark(), a.src)]));
    a.fill();
    a.node = el("li", {}, tinted(el("p", { className: "you", textContent: a.q }), a.team), ans);
    return a.node;
  };
  log.append(...asks.map(item));
  if (!askBox) {
    const input = el("input", { type: "text", id: "ask-q", name: "ask-q", autocomplete: "off", enterKeyHint: "send", maxLength: 300, placeholder: "Ask about your teams…" });
    const send = el("button", { type: "submit", className: "primary", textContent: "Ask", id: "ask-send" });
    const form = el("form", { className: "ask-form" }, el("label", { htmlFor: "ask-q", className: "vh", textContent: "Your question" }), input, send);
    askBox = { form, input, send };
  }
  askBox.form.onsubmit = (e) => { e.preventDefault(); ask(askBox.input.value); };
  syncSend();   // a fresh chat isn't held up by a question left waiting in the last one
  const tryBox = asks.length ? null : el("section", { className: "tries-box" },
    el("h2", { textContent: "Try asking" }),
    el("ul", { className: "list-card tries" }, ...askSuggestions(follows).map((t) => el("li", {}, btn(t, () => ask(t), "try")))));
  const n = lastChat.length;
  const back = !asks.length && n ? btn(`Last chat (${n} question${n === 1 ? "" : "s"})`, () => { asks = lastChat; lastChat = []; showAsk(); }, "", { id: "ask-last" }) : null;
  screen(showAsk, "ask",
    head("Ask"),
    back,
    log,
    tryBox,
    p("Gemini can get things wrong.", { className: "small" }),
    askBox.form);
}

// ---------- Standings — F5: each followed team's division / conference table (pro) or conference + Top 25 (college) ----------
let standMode = "division";   // pro tables: "division" or "conference"; for this visit
let standWas = 0;             // the slab slides from the last mode's place
let standTeam = null;         // the follow id whose tables show (one team at a time); first team when unset
async function showStandings(force = false) {
  const follows = await listFollows();
  if (!follows.length) return showPick(true);
  let here = loading("Standings", "standings", () => showStandings());
  // A team or table pick redraws what is loaded, so it works at once and an update still on its way isn't dropped.
  const draw = (v) => { drawStandings(follows, v, () => { draw(v); }); here = current; };
  try {
    const work = standingsView({ force });
    if (await slow(work)) {
      const saved = await standingsView({ saved: true });
      if (current !== here) return;
      if (saved.sections.length) draw(saved);
    }
    const v = await work;
    if (current !== here) return;
    if (!v.sections.length) return offlineScreen("Standings", "standings", () => showStandings(true), { code: "offline" });
    steady(() => draw(v));
  } catch (e) { return current === here && offlineScreen("Standings", "standings", () => showStandings(true), e); }
}
function drawStandings(follows, v, redraw) {
  const sel = follows.find((f) => f.id === standTeam) ?? follows[0];
  const mineOf = (f) => v.sections.filter((x) => x.league === f.league && x.mine.includes(f.teamId));
  const refOf = (f) => mineOf(f).flatMap((x) => x.rows).find((r) => r.team.id === f.teamId)?.team;   // logo + short name
  const teamWords = follows.length > 1 ? el("div", { className: "team-strip", role: "group", "aria-label": "Team" },
    ...follows.map((f) => {
      const b = btn("", () => { standTeam = f.id; redraw(); $("st-" + f.id)?.focus({ preventScroll: true }); }, "", { id: "st-" + f.id, "aria-pressed": String(f === sel), "aria-label": f.name });
      b.append(mark(refOf(f)?.logo, f.abbr || f.name.slice(0, 3), f), refOf(f)?.short || f.name.split(" ").at(-1));
      return tinted(b, f);
    })) : null;
  const mine = mineOf(sel);
  const pro = mine.some((x) => x.kind === "division");
  const shown = mine.filter((x) => x.kind === (pro ? standMode : "division") || x.kind === "college" || x.kind === "poll");
  const modeIx = standMode === "division" ? 0 : 1, slab = el("span", { className: "slide", "aria-hidden": "true" });
  slab.style.transform = `translateX(${standWas * 100}%)`;
  requestAnimationFrame(() => { slab.style.transform = `translateX(${modeIx * 100}%)`; standWas = modeIx; });
  const words = pro ? el("div", { className: "seg", role: "group", "aria-label": "Pro tables" }, slab,
    ...[["division", "Division"], ["conference", "Conference"]].map(([k, t]) => btn(t, () => { standMode = k; redraw(); $("sw-" + k)?.focus({ preventScroll: true }); }, "", { id: "sw-" + k, "aria-pressed": String(standMode === k) }))) : null;
  const table = (sec) => {
    const poll = sec.kind === "poll", college = sec.kind === "college", conf = sec.kind === "conference";
    // GB is to the division leader, so a conference table shows win % instead.
    const cols = poll ? ["#", "Team", "Record", "Last week"] : ["#", "Team", "W-L", college ? "Conf" : conf ? "Pct" : "GB", "Streak"];
    const row = (r) => {
      const f = sec.mine.includes(r.team.id) ? follows.find((x) => x.league === sec.league && x.teamId === r.team.id) : null;
      const kids = keep([logoImg(r.team.logo, 22), r.team.short || r.team.name]);
      let name = el("span", { className: "nm" }, ...kids);
      if (f) { name = btn("", () => showTeam(f.id), "nm to-team", { "aria-label": `${r.team.name}, open team page` }); name.append(...kids); }
      name.style.setProperty("--fit", Math.min(1, 8 / Math.max(...(r.team.short || r.team.name).split(/[ -]/).map((w) => w.length))).toFixed(2));   // 8 letters fit on one line
      const cells = poll ? [r.record, r.prev ? String(r.prev) : "–"] : [r.record, (college ? r.conf : conf ? r.pct : r.gb) || "–", r.streak || "–"];
      return (f ? tinted : (x) => x)(el("tr", f ? { className: "mine" } : {},
        el("td", { className: "pos", textContent: String(r.pos) }),
        el("th", { scope: "row" }, name),
        ...cells.map((c, i) => el("td", { textContent: c, className: !poll && i === 2 ? { W: "win", L: "loss" }[c[0]] ?? "" : "" }))), f);
    };
    const t = el("table", { className: "standings" },
      el("caption", { className: "vh", textContent: `${sec.title}, ${sec.sub}` }),
      el("thead", {}, el("tr", {}, ...cols.map((c, i) => el("th", { scope: "col", textContent: c, className: i === 1 ? "tl" : "" })))),
      el("tbody", {}, ...sec.rows.map(row)));
    return el("section", { className: "stand" }, el("h2", { textContent: sec.title }), p(sec.sub, { className: "meta" }), el("div", { className: "table-wrap" }, t));
  };
  screen(() => showStandings(), "standings",
    head("Standings"),
    teamWords,
    words,
    v.saved ? p("Updating…", { className: "meta updating", role: "status" }) : v.stale ? p(staleNote("some standings", "tables."), { className: "note", role: "status" }) : null,
    mine.length || v.saved ? null : p(`${sel.name} standings couldn't load. Connect to the internet and refresh.`, { className: "note" }),
    el("div", { className: "stage" }, el("div", { className: "pane" }, ...shown.map(table))),
    p("Standings and rankings from ESPN.", { className: "small" }),
    el("div", { className: "row" }, btn("Refresh", () => showStandings(true), "", { id: "standings-refresh" })));
  if (pro && standWas !== modeIx) wipe($("app").querySelector(".stage"), null, modeIx - standWas, []);
  $("st-" + sel.id)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  if (v.saved) showBusy();
}

// ---------- Trivia — F6, F7 ----------
async function showTrivia() {
  const here = loading("Trivia", "trivia", showTrivia);
  let topics = [];
  try { topics = (await loadTrivia()).topics ?? []; } catch (e) { return current === here && offlineScreen("Trivia", "trivia", showTrivia, e); }
  const best = await bestScores();
  const follows = await listFollows();
  if (current !== here) return;
  const score = (k) => (best[k] ? `Best ${best[k].score}/${best[k].total}` : "Not played yet");
  screen(showTrivia, "trivia",
    head("Trivia"),
    el("h2", { textContent: "Know your team" }),
    follows.length ? el("ul", { className: "topics" }, ...follows.map((f) => el("li", {},
      btn(f.name, () => startQuiz("team", f.id, f.name)), el("span", { className: "meta-line", textContent: score(`team:${f.id}`) })))) : p("Follow a team first."),
    hasAI() && follows.length ? el("h2", { textContent: "History by Gemini" }) : null,
    hasAI() && follows.length ? el("ul", { className: "topics" }, ...follows.map((f) => el("li", {},
      btn(`${f.name} history`, () => startQuiz("ai", f.id, `${f.name} history`)), el("span", { className: "meta-line", textContent: score(`ai:${f.id}`) })))) : null,
    el("h2", { textContent: "Quiz" }),
    el("ul", { className: "topics" }, ...topics.map((t) => el("li", {},
      btn(t.label, () => startQuiz("bundled", t.key, t.label)), el("span", { className: "meta-line", textContent: score(`bundled:${t.key}`) })))));
}

// The unfinished quiz run kept in localStorage, or null if there is none or it is corrupt.
function savedRun() {
  let r; try { r = JSON.parse(lsGet("quizRun") || "null"); } catch { return null; }
  const sane = Number.isInteger(r?.seed) && Number.isInteger(r?.at) && r.at >= 0 && Number.isInteger(r?.score) && r.score >= 0 && r.score <= r.at &&
    (r.kind !== "ai" || (Array.isArray(r.qs) && r.qs.length >= 5 && cleanAIQuiz({ questions: r.qs }).length === r.qs.length));   // Gemini's questions are kept in the run
  return sane && !r.finished ? r : null;
}

async function startQuiz(kind, topic, label) {
  // The seed is kept for the run, so a reload mid-run shows the same questions.
  const saved = savedRun();
  const run = saved && saved.kind === kind && saved.topic === topic ? saved : { kind, topic, seed: Date.now() >>> 0, at: 0, score: 0 };
  let qs;
  const lastOf = (k) => { try { return JSON.parse(lsGet(k) || "[]"); } catch { return []; } };
  if (kind === "ai" && !run.qs) {
    // Gemini writes a new set each time (V4, F13); the mixed set is kept in the run so a reload shows the same one.
    screen(() => startQuiz(kind, topic, label), "trivia", el("h1", { textContent: label, tabIndex: -1 }), p("Gemini is writing 10 questions…", { role: "status" }));
    const here = current;
    try { const r = rng(run.seed); run.qs = (await aiTeamQuestions(topic, lastOf("lastQuiz:ai:" + topic))).map((q) => _mix(q, r)); }   // one rng: each question its own order
    catch (e) {
      if (current !== here) return;
      screen(() => startQuiz(kind, topic, label), "trivia", el("h1", { textContent: label, tabIndex: -1 }), p(friendly(e), { role: "alert" }), bar(btn("Try again", () => startQuiz(kind, topic, label), "primary"), btn("Back", showTrivia)));
      return $("app").querySelector("h1")?.focus();   // same title as the loading screen, so screen() wouldn't move focus
    }
    if (current !== here) return;
  }
  try {
    qs = kind === "ai" ? run.qs : kind === "team" ? await teamQuestions(topic, run.seed)
      : await quizQuestions(topic, run.seed, (() => { try { return JSON.parse(lsGet("lastQuiz:" + topic) || "[]"); } catch { return []; } })());
  } catch (e) { return screen(() => startQuiz(kind, topic, label), "trivia", el("h1", { textContent: label, tabIndex: -1 }), p(friendly(e), { role: "alert" }), bar(btn("Back", showTrivia))); }
  if (!qs.length) return screen(() => startQuiz(kind, topic, label), "trivia", el("h1", { textContent: label, tabIndex: -1 }),
    p("Not enough team data yet. Open the team's Home and Roster while online, then try again."), bar(btn("Back", showTrivia)));
  lsSet("quizRun", JSON.stringify(run));
  showQuestion(kind, topic, label, qs, run);
}

function showQuestion(kind, topic, label, qs, run) {
  if (run.at >= qs.length) return finishQuiz(kind, topic, label, qs, run);
  const q = qs[run.at];
  const feedback = p("", { role: "status", className: "feedback" });
  const next = btn(run.at === qs.length - 1 ? "See score" : "Next question", () => showQuestion(kind, topic, label, qs, run), "primary", { hidden: true });
  const choices = q.choices.map((c, i) => btn(c, () => {
    const right = i === q.answer;
    if (right) run.score++;
    run.at++;
    lsSet("quizRun", JSON.stringify(run));
    choices.forEach((b, j) => { b.disabled = true; if (j === q.answer) b.classList.add("right"); if (j === i && !right) b.classList.add("wrong"); });
    choices[q.answer].textContent = "✓ " + q.choices[q.answer];
    if (!right) choices[i].textContent = "✗ " + c;
    feedback.textContent = (right ? "Right! " : `Not quite. The answer is ${q.choices[q.answer]}. `) + q.why;
    next.hidden = false;
    next.focus();
  }, "choice"));
  screen(() => showQuestion(kind, topic, label, qs, run), "trivia",
    el("h1", { textContent: `Question ${run.at + 1} of ${qs.length}`, tabIndex: -1 }),
    p(label, { className: "meta" }),
    kind === "ai" ? el("p", { className: "small" }, spark(), "Written by Gemini. It can get facts wrong.") : null,
    p(q.q, { className: "question", id: "question" }),
    el("div", { className: "stack", role: "group", "aria-labelledby": "question" }, ...choices),
    feedback,
    bar(next, btn("Quit", () => { localStorage.removeItem(LS_PREFIX + "quizRun"); showTrivia(); })));
  // On screen now: closing the app here reopens the quiz. Any other screen clears it (the run itself is kept for Trivia).
  lsSet("quizOpen", "1");
  cleanup = () => localStorage.removeItem(LS_PREFIX + "quizOpen");
}

async function finishQuiz(kind, topic, label, qs, run) {
  if (!run.finished) {
    run.finished = true;
    lsSet("quizRun", JSON.stringify(run));
    if (kind === "bundled") lsSet("lastQuiz:" + topic, JSON.stringify(qs.map((q) => q.id)));
    if (kind === "ai") lsSet("lastQuiz:ai:" + topic, JSON.stringify(qs.map((q) => q.q)));
    try { await saveQuizRun({ kind, topic, score: run.score, total: qs.length }); } catch { /* save-error banner shown */ }
  }
  const best = (await bestScores())[`${kind}:${topic}`];
  screen(() => finishQuiz(kind, topic, label, qs, run), "trivia",
    el("h1", { textContent: `${run.score} out of ${qs.length}`, tabIndex: -1 }),
    p(label),
    best ? p(`Your best: ${best.score}/${best.total}`) : null,
    bar(btn("Play again", () => { localStorage.removeItem(LS_PREFIX + "quizRun"); startQuiz(kind, topic, label); }, "primary"), btn("Back to Trivia", showTrivia)));
}

// ---------- your teams (Settings) ----------
async function showFollows() {
  const follows = await listFollows();
  if (!follows.length) return showPick(true);
  // Logos come from the bundled team list (a follow record has none).
  const logos = new Map();
  await Promise.all([...new Set(follows.map((f) => f.league))].map((lg) => listTeams(lg).then((ts) => ts.forEach((t) => logos.set(`${lg}-${t.id}`, t.logo)), () => {})));
  const status = p("", { role: "status" });
  const move = async (i, d) => {
    const ids = follows.map((f) => f.id);
    [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
    try { await reorderFollows(ids); showFollows(); } catch (e) { status.textContent = friendly(e); }
  };
  const list = el("ul", { className: "list" }, ...follows.map((f, i) => el("li", { className: "follow" },
    logoImg(logos.get(f.id), 28) ?? swatch(f.color),
    el("span", { textContent: `${f.name}, ${LEAGUES[f.league]?.label ?? f.league}` }),
    i > 0 ? btn("Up", () => move(i, -1), "", { "aria-label": `Move ${f.name} up` }) : null,
    i < follows.length - 1 ? btn("Down", () => move(i, 1), "", { "aria-label": `Move ${f.name} down` }) : null,
    btn("Unfollow", async () => {
      if (!(await confirmBox(`Unfollow ${f.name}?`, "Unfollow", "Keep"))) return;
      try { await unfollow(f.id); showFollows(); } catch (e) { status.textContent = friendly(e); }
    }, "danger", { "aria-label": `Unfollow ${f.name}` }))));

  screen(showFollows, "settings",
    el("h1", { textContent: "Your teams", tabIndex: -1 }),
    list,
    status,
    p("Data from ESPN. Not affiliated with ESPN or any league."),
    bar(btn("Add or remove teams", () => showPick(false), "primary"), btn("Back", openSettings)));
}

// ---------- pick teams — F1 (design/sports-team-picker.dc.html): one search over every league; with no search, a row of
// league words to browse. Tap a team to follow it (highlighted), tap again to unfollow; picks show as removable pills. ----------
let pickLeague = "nfl";   // the league word picked for browsing, or "all"; for this visit
async function showPick(first) {
  const status = p("", { role: "status" });
  const search = el("input", { type: "search", id: "team-search", name: "team-search", autocomplete: "off", placeholder: "Any team, any league" });
  const words = el("div", { className: "words leagues", role: "group", "aria-label": "Browse a league" });
  const pills = el("div", { className: "pills", role: "group", "aria-label": "Your teams" });
  const list = el("ul", { className: "list" });
  const follows = await listFollows();
  let all = [];   // [{ league, t }] across every league, from the bundled team list
  const busy = new Set();   // a team being saved ignores repeat taps; other teams can be tapped meanwhile (saves run in order)
  const count = () => `${follows.length} of ${MAX_FOLLOWS} picked.`;
  const done = btn("Done", () => (first ? showHome() : showFollows()), "primary");
  const isOn = (id) => follows.some((f) => f.id === id);
  const refOf = (id) => all.find((x) => `${x.league}-${x.t.id}` === id)?.t;   // logo and short name ("Celtics": two Boston teams are both BOS)

  const toggle = async (league, t) => {
    const id = `${league}-${t.id}`;
    if (busy.has(id)) return;
    busy.add(id);
    try {
      if (isOn(id)) { await unfollow(id); follows.splice(follows.findIndex((f) => f.id === id), 1); status.textContent = `Removed ${t.name}. ${count()}`; }
      else { const rec = await follow(league, t); follows.push(rec); if (!ui.sel) ui.sel = rec.id; status.textContent = `Added ${t.name}. ${count()}`; }
      list.querySelector(`[data-id="${id}"]`)?.setAttribute("aria-pressed", String(isOn(id)));
      drawPills();
    } catch (e) { status.textContent = friendly(e); }
    busy.delete(id);
  };

  const drawPills = () => {
    done.disabled = first && !follows.length;
    pills.replaceChildren(...follows.map((f) => {
      const b = btn("", () => toggle(f.league, { id: f.teamId, name: f.name }), "pill", { "aria-label": `Remove ${f.name}` });
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';   // a constant from this file
      b.prepend(logoImg(refOf(f.id)?.logo, 26) ?? swatch(f.color), refOf(f.id)?.short || f.abbr || f.name);
      return tinted(b, f);
    }));
  };
  const drawWords = () => words.replaceChildren(...[["all", "All"], ...Object.entries(LEAGUES).map(([k, L]) => [k, L.label])].map(([k, label]) =>
    btn(label, () => { pickLeague = k; drawWords(); draw(); words.querySelector('[aria-pressed="true"]')?.focus(); }, "", { "aria-pressed": String(k === pickLeague) })));
  const allOn = () => pickLeague === "all";

  const draw = () => {
    const q = search.value.trim();
    search.placeholder = allOn() ? "Any team, any league" : `Search ${LEAGUES[pickLeague].label}`;   // a search stays in the picked league; All searches everything
    const hits = q ? new Set(findTeams(all.map((x) => x.t), q)) : null;
    // "All" mixes leagues, so its rows name their league.
    const found = all.filter((x) => (allOn() || x.league === pickLeague) && (!hits || hits.has(x.t)));
    // Names starting with the search first ("bos": Boston before the Lobos), then pro before college ("lakers": LA, then Grand Valley State).
    const rank = (x) => (x.t.name.toLowerCase().startsWith(q.toLowerCase()) ? 0 : 2) + (["cfb", "mcbb", "cbase"].includes(x.league) ? 1 : 0);
    if (q) found.sort((a, b) => rank(a) - rank(b));
    list.replaceChildren(...found.slice(0, MAX_SHOWN).map(({ league, t }) => {
      const id = `${league}-${t.id}`;
      const b = btn("", () => toggle(league, t), "pick", { "aria-pressed": String(isOn(id)), "data-id": id });
      b.append(...keep([logoImg(t.logo, 32) ?? swatch(t.color), el("span", { textContent: t.name }),
        allOn() ? el("span", { className: "league", textContent: LEAGUES[league].label }) : null, el("span", { className: "check", "aria-hidden": "true", textContent: "✓" })]));
      return el("li", {}, tinted(b, t));
    }));
    status.textContent = !all.length ? status.textContent
      : found.length > MAX_SHOWN ? `${count()} Type a name to see more teams.` : found.length ? count() : (allOn() ? "No team matches. Try a city or nickname." : `No ${LEAGUES[pickLeague].label} team matches. Try All to search every league.`);
  };
  search.oninput = draw;
  drawPills(); drawWords();

  screen(() => showPick(first), first ? "first" : "settings",
    el("h1", { textContent: first ? "Pick your teams" : "Your teams", tabIndex: -1 }),
    p(`Up to ${MAX_FOLLOWS} teams.`),
    el("label", { htmlFor: "team-search", className: "vh", textContent: "Search teams" }),
    search,
    status,
    pills,
    words,
    list,
    first ? bar(done, btn("Settings", openSettings)) : bar(done));

  status.textContent = "Loading teams…";
  try {
    all = (await Promise.all(Object.keys(LEAGUES).map((k) => listTeams(k).then((ts) => ts.map((t) => ({ league: k, t })))))).flat();
  } catch (e) { status.textContent = friendly(e); return; }
  status.textContent = "";
  drawPills();   // now with logos
  draw();
}


// Light / Dark / Auto: this phone only (theme.js applies it).
function drawThemeChoice() {
  let now = "light";
  try { now = localStorage.getItem(APP_ID + ":theme") ?? "light"; } catch { /* storage blocked: Light */ }
  $("theme-box").replaceChildren(...[["light", "Light"], ["auto", "Auto"], ["dark", "Dark"]].map(([v, t]) =>
    btn(t, () => { try { localStorage.setItem(APP_ID + ":theme", v); } catch { /* still applies for this visit */ } applyTheme(v); drawThemeChoice(); $("theme-box").querySelector('[aria-pressed="true"]')?.focus(); }, "", { "aria-pressed": String(now === v) })));
}

function openSettings() {
  cleanup?.(); cleanup = null;
  current = openSettings;   // a screen still loading sees it was left and drops its result
  lastKey = "";
  document.body.classList.remove("asking");
  document.body.classList.add("tabbed");   // Settings keeps the bottom tab bar (user, 2026-12-16)...
  listFollows().then((f) => { if (!f.length && current === openSettings) document.body.classList.remove("tabbed"); }, () => {}); // ...except before a team is picked
  for (const b of document.querySelectorAll("#nav [data-tab]")) b.removeAttribute("aria-current");
  drawThemeChoice();
  openBackup();
}

(async () => {
  if (!(await initShell())) return;
  $("nav-home").onclick = () => showHome();
  $("nav-scores").onclick = () => showScores();
  $("nav-ask").onclick = showAsk;
  const syncAsk = () => { $("nav-ask").hidden = !hasAI(); };   // Ask only with a saved key
  syncAsk();
  document.addEventListener("ai-key-changed", syncAsk);
  $("nav-standings").onclick = () => showStandings();
  clearPicks();   // Pick'em was removed: delete any saved picks (sports.js)
  $("nav-trivia").onclick = showTrivia;
  $("teams-btn").onclick = showFollows;
  $("backup-close").onclick = () => showHome();
  window.addEventListener("shell-data-changed", () => current());
  // A quiz on screen when the app was closed resumes where it was.
  try {
    const run = lsGet("quizOpen") && savedRun();
    if (run) {
      const name = run.kind === "team" || run.kind === "ai" ? (await get("follows", run.topic))?.name : null;
      const label = run.kind === "team" ? name : run.kind === "ai" ? name && `${name} history` : ((await loadTrivia()).topics ?? []).find((t) => t.key === run.topic)?.label;
      localStorage.removeItem(LS_PREFIX + "quizOpen");   // set again once a question shows
      if (label) return startQuiz(run.kind, run.topic, label);
    }
  } catch { /* start on Home */ }
  showHome();
})();

// First-open tour (shell's showTour): three cards, then the Gemini key card (gemini.js) if no key is saved.
function tourCards() {
  return [
    { title: "Your teams, one front page", text: "Home shows your teams' games on top and the latest headlines below. Tap a game to open it in the big card.",
      art: ["M20 25h160v35H20z", "M20 75h160M20 95h120M20 115h140", "!M60 42h20M120 42h20"] },
    { title: "Scores and standings", text: "Scores lists every game by day. Standings shows where your teams sit in their division or conference.",
      art: ["M30 30h140v90H30z", "M30 60h140M30 90h140", "!M140 37l6 6 12-12"] },
    { title: "Test what you know", text: "Trivia has quick quizzes about your teams and the leagues. Change your teams any time in Settings.",
      art: ["M100 20a50 50 0 1 0 0.1 0", "!M85 60c0-12 30-12 30 2 0 12-15 10-15 24M100 102v2"] },
    keyTourCard()
  ].filter(Boolean);
}

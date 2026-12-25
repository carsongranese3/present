// The Dugout: Today, Practice, Past days, Stats, the five games and Settings. The rules are in baseball.js, the AI extras in ai.js.
const keep = (kids) => kids.flat().filter((k) => k !== null && k !== undefined && k !== false && k !== "");
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith("aria-") || k === "role" ? e.setAttribute(k, v) : (e[k] = v);
  e.append(...keep(kids));
  return e;
}
const btn = (text, onclick, className = "", props = {}) => el("button", { type: "button", textContent: text, onclick, className, ...props });
const p = (text, props = {}) => el("p", { textContent: text, ...props });

// The svgs are constants from this file, never data.
const GEAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>';
const BACK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4 7 12l8 8"/></svg>';
const HELP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 9a4 4 0 1 1 5.6 3.7c-1.1.5-1.6 1.2-1.6 2.3v.6M12 19.5v.1"/></svg>';
const iconBtn = (svg, label, onclick) => { const b = el("button", { type: "button", className: "ib", onclick, "aria-label": label }); b.innerHTML = svg; return b; };

// The scoreboard the screens are painted on, and the wall of brick and ivy under it.
const board = (className, ...kids) => el("div", { className: `wood ${className}` }, ...kids);
const wall = () => el("div", { className: "wall", "aria-hidden": "true" });
const messageBoard = (text, role, ...kids) => board("message", p(text, { role }), ...kids);
const fitted = (tag, text, props = {}) => el(tag, { textContent: text, ...props, className: `fit ${props.className ?? ""}` });

const feet = (n) => `${n.toLocaleString("en-US")} ft`;
const say = (text) => { $("live").textContent = text; };

// ---------- Data ----------

let data = null;      // { players: { all, byId, teams }, prompts }
let loading = null;
function loadData() {
  loading ??= (async () => {
    const read = async (f) => { const r = await fetch(f); if (!r.ok) throw new Error(f); return r.json(); };
    const [players, prompts] = await Promise.all([read("players.json"), read("prompts.json")]);
    data = { players: readPlayers(players), prompts };
  })().catch((e) => { loading = null; throw e; });
  return loading;
}

const yearsOf = (x) => (x.from === x.to ? String(x.from) : `${x.from}–${x.to}`);
const about = (x) => `${yearsOf(x)}, ${data.players.teams[mainTeam(x)] ?? "Unknown team"}`;
const nameOf = (id) => data.players.byId.get(id)?.name ?? "Unknown player";

// ---------- Screens ----------

let current = () => showToday();
let cleanup = null;
function screen(render, tab, ...kids) {
  cleanup?.(); cleanup = null;
  current = render;
  closeBackup();
  setTab(tab);
  if (tab) inGame(null);
  say("");
  const app = $("app");
  app.replaceChildren(...keep(kids));
  if (!app.querySelector(".wall")) { const bar = app.querySelector(".bar"); bar ? bar.before(wall()) : app.append(wall()); }
  document.body.dataset.game = app.querySelector("[data-game]")?.dataset.game ?? "";
  fitNames(app);
  keyboard();
  scrollTo(0, 0);
  app.querySelector("h1")?.focus();
}
// The tab bar shows on the main screens and Settings, not inside a game.
function setTab(tab) {
  $("nav").hidden = !tab;
  document.body.classList.toggle("tabbed", !!tab);
  for (const b of document.querySelectorAll("#nav .tab")) b.dataset.tab === tab ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current");
}
const focusBox = (input) => { input.focus({ preventScroll: true }); keyboard(); };
// With the phone's keyboard up, the game pulls in so the type-in box and what it is for stay above it.
function keyboard() {
  const vv = window.visualViewport, box = document.activeElement;
  const up = !!vv && innerHeight - vv.height * vv.scale > 120 && !!box?.matches("#app input");
  const was = document.body.classList.contains("kb");
  document.body.classList.toggle("kb", up);
  if (up && !was) box.closest(".typing")?.scrollIntoView({ block: "start" });
}
const head = (title) => el("div", { className: "head signrow" }, el("h1", { textContent: title, tabIndex: -1, className: "sign" }), iconBtn(GEAR, "Settings", openSettings));
const subHead = (title, back, ...extra) => el("div", { className: "head top" }, iconBtn(BACK, "Back", back), el("h1", { textContent: title, tabIndex: -1 }), ...extra);
const gameHead = (game, back) => {
  const top = subHead(GAME[game].name, back, iconBtn(HELP, "Rules", () => showRules(game)));
  top.querySelector("h1").prepend(emblem(game, "em sm"));
  top.dataset.game = game;
  return top;
};
const gameRow = (game, label, state, onclick) => el("li", {},
  el("button", { type: "button", className: "game", onclick }, game && emblem(game), el("strong", { textContent: label }), " ", state));
const many = (n, word, more = `${word}s`) => `${n} ${n === 1 ? word : more}`;

const GAME = {
  center: { name: "Dead Center", rules: [
    "Seven prompts, 25 seconds each. Type a player who fits.",
    "The less famous the player, the farther the ball flies. A super obvious name is a groundball, worth 0 ft. 400 ft or more is a homerun.",
    "A last name is enough. If players share it, you get the most famous one. Small typos are fine.",
    "Wrong guess? Keep trying until time runs out. No answer is 0 ft.",
    "Each player counts once a game.",
    "The clock keeps running if you leave."] },
  track: { name: "Warning Track", rules: [
    "Find the secret player, one of the 600 most famous.",
    "Each guess gets a number: the closer to 100, the closer the player. Only the secret player scores 100.",
    "It weighs position, years played, career stats, teams, awards, bats and throws, and birth year.",
    "Guess as often as you like. Your score is the number of guesses.",
    "A game with a hint can't be a best."] },
  magic: { name: "Magic Number", rules: [
    "Pick five players whose career totals add up as close to the target as you can without going over.",
    "Each slot has a team or a decade the player must have played in.",
    "A pick locks in. A player counts once.",
    "Going over is a bust. Otherwise your score is how far under you finish; 0 is perfect.",
    "A game with a hint can't be a best."] },
  lineups: { name: "Lineups", rules: [
    "Sort 16 players into four groups of four.",
    "Some players seem to fit two groups. Only one full answer works.",
    "Three of four right says One away. The fourth mistake ends the game.",
    "Levels run from ● (easiest) through ▲ and ■ to ◆ (hardest).",
    "Position means where he played most."] },
  order: { name: "Batting Order", rules: [
    "Nine players appear one at a time.",
    "Put each in a spot from 1 to 9, highest first. It locks before you see the next.",
    "Your score is the number of pairs in the right order, out of 36."] }
};

function scoreText(r) {
  if (r.game === "center") return feet(r.score);
  if (r.game === "order") return `${r.score} of 36`;
  if (r.game === "magic") return r.score === null || r.score === undefined ? "Bust" : r.score === 0 ? "Exact" : `${r.score.toLocaleString("en-US")} under`;
  if (r.score === null || r.score === undefined) return "Not solved";
  return r.game === "track" ? `Solved in ${r.score}` : `Solved, ${many(r.score, "mistake")}`;
}
function progressText(run) {
  const n = run.moves.length;
  if (!n && run.game !== "center") return "Not started";   // opened and saved, nothing done yet
  return `In progress, ${run.game === "center" ? `${n} of 7` : run.game === "track" ? many(n, "guess", "guesses")
    : run.game === "magic" ? `${n} of 5` : run.game === "order" ? `${n} of 9` : `${foundGroups(run.puzzle, run.moves).length} of 4 groups`}`;
}

const dayName = (date) => new Date(date + "T12:00:00").toLocaleDateString(undefined, { month: "long", day: "numeric" });
const longDay = (date) => new Date(date + "T12:00:00").toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
const addDays = (date, n) => new Date(Date.parse(date + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const cantRead = (again) => messageBoard("Couldn't read your games.", "alert", el("div", { className: "row" }, btn("Try again", again, "primary")));
// The saved results for a screen, or null once it has been left or shows that they couldn't be read.
async function readResults(again, tab, top) {
  current = again;
  try {
    const results = await getAll("results");
    return current === again ? results : null;
  } catch {
    if (current === again) screen(again, tab, top, cantRead(again));
    return null;
  }
}

// How a game stands, as the board shows it: hung plates once done, a shutter half up while going, shut before.
const door = (text, open) => el("span", { className: `door ${open ? "half" : ""}` }, el("span", { className: "shutter", "aria-hidden": "true" }), el("b", { textContent: text }));
const counted = (label, value, after = "") => el("span", { className: "res" }, label && el("span", { textContent: `${label} ` }), nums(value), after && el("span", { textContent: ` ${after}` }));
function scorePlates(r) {
  if (r.game === "center") return counted("", r.score.toLocaleString("en-US"), "ft");
  if (r.game === "order") return counted("", r.score, "of 36");
  if (r.score === null || r.score === undefined) return el("span", { className: "tag" }, el("b", { textContent: scoreText(r) }));
  if (r.game === "track") return counted("Solved in", r.score);
  if (r.game === "lineups") return counted("Solved,", r.score, r.score === 1 ? "mistake" : "mistakes");
  return r.score === 0 ? el("span", { className: "tag" }, el("b", { textContent: "Exact" })) : counted("", r.score.toLocaleString("en-US"), "under");
}
const goingDoor = (run) => { const t = progressText(run); return t === "Not started" ? door(t) : door(t.replace("In progress, ", "In progress "), true); };

// The five games for one day: its result, how far it got, or not started.
function dayCard(date, results) {
  return el("ul", { className: "games" }, GAMES.map((game) => {
    const done = results.find((r) => r.id === `${date}-${game}`), run = readRuns(game)[date];
    return gameRow(game, GAME[game].name, done ? scorePlates(done) : run ? goingDoor(run) : door("Not started"), () => openGame(game, "daily", date));
  }));
}

const streakLine = (label, n) => el("p", { className: "streak" }, el("span", { textContent: `${label}: ` }), nums(n), el("span", { textContent: ` ${n === 1 ? "day" : "days"}` }));

let shownDay = null;
async function showToday() {
  const today = localDate();
  shownDay = today;
  const top = head("The Dugout"), results = await readResults(showToday, "today", top);
  if (!results) return;
  const n = streak(results, today), all = streak(results, today, GAMES.length);
  screen(showToday, "today", top,
    board("",
      p(longDay(today), { className: "date" }),
      dayCard(today, results),
      el("div", { className: "streaks" }, el("div", {}, streakLine("Streak", n), streakLine("All five", all)), operator())));
}

// The person who hangs the numbers, at a window in the board.
const operator = (cls = "") => el("span", { className: `win ${cls}`, "aria-hidden": "true" }, drawing(
  '<g class="man"><path d="M8 72c0-16 9-22 22-22s22 6 22 22z" fill="#6F7F78"/><path d="M24 42h12v12H24z" fill="#9A6A48"/><ellipse cx="30" cy="33" rx="12" ry="14" fill="#B07D57"/><path d="M17 29c0-10 5-16 13-16s13 6 13 16c-4-2-22-2-26 0z" fill="#A5382A"/><path d="M14 30c6-4 24-4 31 0-5 2-26 2-31 0z" fill="#7F2A1F"/></g>', "", "0 0 60 70"));

async function showPractice() {
  const top = head("Practice"), results = await readResults(showPractice, "practice", top);
  if (!results) return;
  screen(showPractice, "practice", top,
    board("",
      el("ul", { className: "games" }, GAMES.map((game) => {
        const best = results.find((r) => r.id === `best-${game}`), run = readRuns(game).practice;
        const tag = run ? el("span", { className: "tag" }, el("b", { textContent: progressText(run) })) : best
          ? el("span", { className: "tag" }, "Best: ", el("b", { textContent: scoreText(best) })) : door("Not started");
        return gameRow(game, GAME[game].name, tag, () => openGame(game, "practice", localDate()));
      })),
      hasAI() && themeForm()));
}

// Themed Dead Center round (F11): Gemini proposes the conditions, ai.js checks and words them. Never a best.
function themeForm() {
  const input = el("input", { id: "theme", type: "text", maxLength: THEME_MAX, autocomplete: "off", enterKeyHint: "go" });
  const note = el("p", { role: "status" });
  const go = el("button", { textContent: "Make the round", className: "primary" });
  const form = el("form", { className: "theme typing", onsubmit: async (e) => {
    e.preventDefault();
    const theme = input.value.trim();
    if (!theme || go.disabled) return;
    go.disabled = true;
    note.textContent = "Gemini is making seven prompts…";
    try {
      await loadData();
      const puzzle = await askThemedRound(theme, data, () => form.isConnected);
      const clock = await readClock();
      if (!form.isConnected) return;   // left Practice, even if back since
      if (readRuns("center").practice && !(await confirmBox("Replace the Dead Center practice game in progress?", "Replace", "Keep it"))) { note.textContent = ""; go.disabled = false; return; }
      startScreen({ game: "center", mode: "practice", date: localDate(), clock, puzzle, moves: [], startedAt: null, themed: true }, `Theme: ${theme}`);
    } catch (err) {
      note.textContent = err instanceof AIError ? err.message : "Couldn't make the round. Try again.";
      go.disabled = false;
    }
  } }, el("h2", {}, el("label", { htmlFor: "theme", textContent: "Themed Dead Center round" })), el("div", { className: "answer" }, input, go), note);
  return form;
}

const PAGE = 30;
async function showDays(count = PAGE) {
  const again = () => showDays(count);
  const top = head("Past days"), results = await readResults(again, "days", top);
  if (!results) return;
  const first = firstDay(results, GAMES.flatMap((game) => Object.values(readRuns(game))));
  const dates = [];
  for (let d = addDays(localDate(), -1); d >= first && dates.length <= count; d = addDays(d, -1)) dates.push(d);
  const more = dates.length > count;
  dates.length = Math.min(dates.length, count);
  screen(again, "days", top,
    board("",
      dates.length === 0 && p(`Past days start after ${dayName(first)}.`),
      dates.length === 0 && el("div", { className: "row" }, btn("Play today", showToday, "primary")),
      el("ul", { className: "games days" }, dates.map((d) => {
        const n = results.filter((r) => r.mode === "daily" && r.date === d).length;
        const pegs = el("span", { className: "pegs", "aria-hidden": "true" }, GAMES.map((_, i) => el("i", { className: i < n ? "on" : "" })));
        return gameRow(null, longDay(d), el("span", { className: "daycount" }, pegs, el("span", { textContent: `${n} of 5` })), () => showDay(d));
      })),
      more && el("div", { className: "row" }, btn("Older", async () => {
        await showDays(count + PAGE);
        $("app").querySelectorAll(".game")[count]?.focus();
      }))));
}
async function showDay(date) {
  const again = () => showDay(date);
  const top = subHead(dayName(date), () => showDays()), results = await readResults(again, "days", top);
  if (!results) return;
  screen(again, "days", top, board("", dayCard(date, results)));
}

// Bars per game: the labels and which bar a daily result falls in.
const band = (tops, v) => { const i = tops.findIndex((t) => v <= t); return i < 0 ? tops.length : i; };
const BARS = {
  center: [["Under 500 ft", "500–999", "1,000–1,499", "1,500–1,999", "2,000 and up"], (r) => band([499, 999, 1499, 1999], r.score)],
  track: [["1–5 guesses", "6–10", "11–20", "21 and up", "Not solved"], (r) => (r.score == null ? 4 : band([5, 10, 20], r.score))],
  magic: [["Exact", "1–10 under", "11–50", "51 and up", "Bust"], (r) => (r.score == null ? 4 : band([0, 10, 50], r.score))],
  lineups: [["No mistakes", "1 mistake", "2 mistakes", "3 mistakes", "Not solved"], (r) => (r.score == null ? 4 : Math.min(r.score, 3))],
  order: [["0–17 pairs", "18–23", "24–29", "30–35", "All 36"], (r) => band([17, 23, 29, 35], r.score)]
};
async function showStats() {
  const top = head("Stats"), results = await readResults(showStats, "stats", top);
  if (!results) return;
  const today = localDate();
  screen(showStats, "stats", top,
    board("",
      el("div", { className: "stk" }, streakLine("Streak", streak(results, today)), streakLine("All five", streak(results, today, GAMES.length))),
      GAMES.map((game) => {
        const daily = results.filter((r) => r.game === game && r.mode === "daily");
        const practice = results.find((r) => r.id === `best-${game}`);
        const scored = daily.filter((r) => r.score != null);
        const high = game === "center" || game === "order";
        const best = [...scored, ...(practice ? [practice] : [])].filter(canBeBest).sort((a, b) => (high ? b.score - a.score : a.score - b.score))[0];
        const avg = high && scored.length ? Math.round(scored.reduce((s, r) => s + r.score, 0) / scored.length) : null;
        const [labels, at] = BARS[game];
        const counts = labels.map((_, i) => daily.filter((r) => at(r) === i).length);
        const most = Math.max(1, ...counts);
        return el("section", { className: "gm" }, el("h2", {}, emblem(game, "em sm"), GAME[game].name),
          daily.length === 0 && p(best ? `No daily games yet. Practice best: ${scoreText(best)}` : "No games yet."),
          daily.length > 0 && p(`Played ${daily.length}. ${high ? `Average ${game === "center" ? feet(avg) : `${avg} of 36`}` : `Solved ${scored.length}`}.${best ? ` Best: ${scoreText(best)}.` : ""}`),
          daily.length > 0 && el("ul", { className: "chart" }, labels.map((label, i) => {
            const bar = el("span", { className: "fill", "aria-hidden": "true" });
            bar.style.width = `${(100 * counts[i]) / most}%`;
            bar.hidden = !counts[i];
            return el("li", {}, el("span", { textContent: label }), el("span", { className: "groove" }, bar), el("span", { className: "bn", textContent: String(counts[i]) }));
          })));
      })));
}

function openSettings() {
  cleanup?.(); cleanup = null;
  current = openSettings;
  setTab("settings");
  document.body.dataset.game = "";
  drawTheme();
  drawClock();
  openBackup();
}

// One value of a few, picked in place.
function segments(box, options, now, pick) {
  $(box).replaceChildren(...options.map(([v, label]) => btn(label, () => pick(v), "", { "aria-pressed": String(v === now) })));
}
function drawTheme() {
  let now = "light";
  try { now = localStorage.getItem(APP_ID + ":theme") ?? "light"; } catch { /* storage blocked: Light */ }
  segments("theme-box", [["light", "Light"], ["auto", "Auto"], ["dark", "Dark"]], now, (v) => {
    try { localStorage.setItem(APP_ID + ":theme", v); } catch { /* still applies for this visit */ }
    applyTheme(v);
    drawTheme();
    $("theme-box").querySelector('[aria-pressed="true"]')?.focus();
  });
}
const readClock = async () => (await get("settings", "settings").catch(() => null))?.clock ?? 25;
async function drawClock() {
  segments("clock-box", [[25, "25 seconds"], [50, "50 seconds"], [0, "Off"]], await readClock(), async (v) => {
    try { await writeSettings((cur) => ({ ...cur, clock: v, updatedAt: new Date().toISOString() })); markChanged(); } catch { /* writeSettings showed the banner */ }
    await drawClock();
    $("clock-box").querySelector('[aria-pressed="true"]')?.focus();
  });
}

function showRules(game) {
  $("rules-title").textContent = GAME[game].name;
  $("rules-list").replaceChildren(...GAME[game].rules.map((t) => el("li", { textContent: t })));
  $("rules").showModal();
}

// ---------- Runs: any game under way ----------

// localStorage run:<game> = { "<date>": daily run, ..., practice?: run }. Damaged ones are dropped.
const runKey = (run) => (run.mode === "daily" ? run.date : "practice");
const isRun = (r) => ["daily", "practice"].includes(r?.mode) && isDate(r.date) && validPlay(r.game, r.puzzle, r.moves) &&
  (r.game !== "center" || (CLOCKS.includes(r.clock) && (r.startedAt === null || Number.isFinite(r.startedAt))));
function readRuns(game) {
  try {
    const runs = JSON.parse(lsGet(`run:${game}`));
    if (!runs || typeof runs !== "object" || Array.isArray(runs)) return {};
    for (const k of Object.keys(runs)) {
      const r = runs[k];
      if (r && typeof r === "object") r.game = game;   // V1's Dead Center runs have no game
      if (!isRun(r) || runKey(r) !== k) delete runs[k];
    }
    return runs;
  } catch { return {}; }
}
function writeRun(run, over = false) {
  const runs = readRuns(run.game);
  if (over) delete runs[runKey(run)]; else runs[runKey(run)] = run;
  try { lsSet(`run:${run.game}`, JSON.stringify(runs)); } catch { reportSaveError(); }
  if (over) inGame(null);
}
// The game on screen, "<game> <run key>": opening the app goes back into it. null = none.
const inGame = (run) => { try { lsSet("inGame", run ? `${run.game} ${runKey(run)}` : ""); } catch { /* storage blocked: opens on Today */ } };

const homeOf = (x) => (x.mode !== "daily" ? showPractice : x.date === localDate() ? showToday : () => showDay(x.date));
const pastDay = (run) => (run.mode === "daily" && run.date !== localDate() ? `, ${dayName(run.date)}` : "");
const status = (...parts) => el("div", { className: "status" }, parts.filter(Boolean).map((t) => (typeof t === "string" ? p(t) : t)));

// The result of a finished day, the run wherever it was left, or a new one.
async function openGame(game, mode, date) {
  const back = homeOf({ mode, date });
  const again = () => openGame(game, mode, date);
  current = again;
  if (mode === "daily") {
    let done;
    try { done = await get("results", `${date}-${game}`); }
    catch {   // not taken for unplayed: a new game would replace the finished one
      if (current === again) screen(again, null, gameHead(game, back), cantRead(again));
      return;
    }
    if (current !== again) return;
    if (done) return showResult(done);
  }
  if (!data) {
    screen(again, null, gameHead(game, back), messageBoard("Loading…", "status"));
    const token = current;
    try { await loadData(); }
    catch {
      if (current === token) screen(again, null, gameHead(game, back), messageBoard("Couldn't load the players. Connect to the internet and try again.", "alert", el("div", { className: "row" }, btn("Try again", again, "primary"))));
      return;
    }
    if (current !== token) return;   // left while loading
  }
  const run = readRuns(game)[mode === "daily" ? date : "practice"];
  if (run) return playRun(run);
  const token = current;
  const clock = game === "center" ? await readClock() : undefined;
  if (current !== token) return;
  let puzzle;
  try { puzzle = makePuzzle(game, data, mode === "daily" ? date : undefined); }
  catch {
    screen(again, null, gameHead(game, back), messageBoard("Couldn't make this puzzle.", "alert", el("div", { className: "row" }, btn("Back", back, "primary"))));
    return;
  }
  const fresh = { game, mode, date, puzzle, moves: [] };
  if (game === "center") return startScreen({ ...fresh, clock, startedAt: null });
  writeRun(fresh);   // saved as soon as it is opened, so an app update can't change it halfway
  playRun(fresh);
}

// Dead Center waits for Start, since its clock runs from then.
function startScreen(run, note = "") {
  screen(() => startScreen(run, note), null, gameHead("center", homeOf(run)),
    board("ready", note && p(note), el("div", { className: "bigrow" }, shutSlots(), el("span", { className: "ft", textContent: "ft", "aria-hidden": "true" }), operator())),
    wall(), field(el("div", { className: "row start" }, btn("Start", () => nextPrompt(run), "primary")), tee()));
}

// Back into a run wherever it was left.
function playRun(run) {
  if (isOver(run)) return finishRun(run);
  inGame(run);
  if (run.game !== "center") return PLAY[run.game](run);
  if (run.startedAt === null) return run.moves.length ? showAnswer(run) : nextPrompt(run);
  askPrompt(run);
}

// Saves the finished game (daily always; practice only a new best), then shows how it went.
async function finishRun(run, late = false) {
  cleanup?.(); cleanup = null;   // stop the clock before waiting on storage
  const rec = resultOf(run);
  const token = current;
  try {
    if (!run.themed && (run.mode === "daily" || isNewBest(rec, await get("results", rec.id)))) { await put("results", rec); markChanged(); }
    writeRun(run, true);
  } catch { reportSaveError(); }   // the run stays, so opening it again retries
  if (current !== token) return;
  run.game === "center" ? showAnswer(run, rec, late, true) : showResult(rec);
}

// ---------- Finding a player (Warning Track, Magic Number) ----------

// A type-in box with matching names. onPick(player) returns a problem to show beside the box, or nothing.
function finder(label, onPick) {
  const input = el("input", { id: "find", type: "text", maxLength: 60, autocomplete: "off", spellcheck: false, enterKeyHint: "search", "aria-describedby": "find-note" });
  input.setAttribute("autocorrect", "off");
  input.setAttribute("autocapitalize", "words");
  const note = el("p", { className: "note", id: "find-note", role: "status" });
  const list = el("ul", { className: "found" });
  const tell = (t) => { note.textContent = ""; setTimeout(() => { note.textContent = t; }, 50); };
  const pick = (player) => { const problem = onPick(player); if (problem) { tell(problem); input.focus(); } };
  input.oninput = () => {
    const key = nameKey(input.value);
    const hits = [];
    if (key.length >= 2) for (const x of data.players.all) { if (keysOf(x).some((k) => k.startsWith(key)) && hits.push(x) === 8) break; }
    list.replaceChildren(...hits.map((x) => el("li", {}, el("button", { type: "button", className: "mt", onclick: () => pick(x) },
      fitted("strong", x.name), el("small", { textContent: about(x) })))));
    fitNames(list);
    list.scrollLeft = 0;
    note.textContent = key.length >= 2 && !hits.length ? "No player by that name." : "";
    say(hits.length ? many(hits.length, "match", "matches") : "");
  };
  const buttons = () => [...list.querySelectorAll("button")];
  const move = (e) => {
    const all = buttons(), i = all.indexOf(document.activeElement);
    if ((e.key === "ArrowDown" || (e.key === "ArrowRight" && i >= 0)) && i < all.length - 1) { e.preventDefault(); all[i + 1].focus(); }
    if ((e.key === "ArrowUp" || e.key === "ArrowLeft") && i >= 0) { e.preventDefault(); (i ? all[i - 1] : input).focus(); }
  };
  const form = el("form", { className: "finder typing", onkeydown: move, onsubmit: (e) => {
    e.preventDefault();
    const all = buttons();
    if (all.length === 1) all[0].click(); else all[0]?.focus();   // never guesses one of several for you
  } }, el("label", { htmlFor: "find", textContent: label }), el("div", { className: "answer" }, input), note, list);
  return { form, input, tell };
}

// The Hint button and, once given, the hint (F11). One a game; a hinted game can't be a best.
// The screen may be redrawn, or left, while Gemini answers: the hint goes to the game on screen, or to the saved one.
let hintBox = null;           // { run, box, draw } of the game drawn last
const asking = new Set();     // games waiting for a hint
const hintKey = (run) => run.game + runKey(run) + JSON.stringify(run.puzzle);
function hintParts(run, player) {
  const box = el("div");
  const draw = (problem = "") => {
    const waiting = asking.has(hintKey(run));
    box.replaceChildren(...(run.hint ? [p(`Hint by Gemini: ${run.hint.text}`, { className: "ai-text", tabIndex: -1 })]
      : !hasAI() || !player ? []
      : [el("div", { className: "row" }, btn("Hint", () => getHint(run, player), "", { "aria-disabled": String(waiting) })), p(waiting ? "Asking Gemini…" : problem)]));
  };
  hintBox = { run, box, draw };
  draw();
  return [box];
}
async function getHint(run, player) {
  const key = hintKey(run), slot = run.slot;
  if (asking.has(key)) return;
  const here = () => (hintBox.box.isConnected && hintKey(hintBox.run) === key ? hintBox : null);
  const redraw = (words) => {
    if (!here() || $("app").hidden) return;
    const had = here().box.contains(document.activeElement);   // never taken from the box you type in, or another button
    here().draw(words);
    say(here().run.hint?.text ?? words);
    if (had) here().box.querySelector(".ai-text, button")?.focus();
  };
  asking.add(key);
  redraw("Asking Gemini…");
  let problem = "";
  try {
    const text = await askHint(player, data, () => !!here());
    const now = here()?.run ?? readRuns(run.game)[runKey(run)];
    if (now && hintKey(now) === key && !isOver(now)) {
      Object.assign(now, { hinted: true, hint: { text: slot === undefined ? text : `Slot ${slot + 1}: ${text}` } });
      writeRun(now);
    }
  } catch (e) { problem = e instanceof AIError ? e.message : "Couldn't get a hint. Try again."; }
  asking.delete(key);
  redraw(problem);
}

// ---------- Warning Track ----------

// Each guess hangs on its own line, as far toward 100 as it is close.
const guessList = (moves, fresh = false) => {
  const latest = moves[moves.length - 1];
  return el("ol", { className: "ladder" }, [...moves].sort((a, b) => b[1] - a[1]).map((m) => {
    const x = data.players.byId.get(m[0]);
    const li = el("li", { className: `${m === latest ? "last" : ""} ${m === latest && fresh ? "new" : ""} ${m[1] < 50 ? "low" : ""}` },
      el("span", { className: "who" }, fitted("strong", nameOf(m[0])), x && el("small", { textContent: about(x) }), m === latest && el("small", { className: "late", textContent: "Latest guess" })),
      el("span", { className: "hang", textContent: String(m[1]) }));
    li.style.setProperty("--v", m[1]);
    return li;
  }));
};
function playTrack(run, fresh = false) {
  const secret = data.players.byId.get(run.puzzle[0]);
  if (!secret) return retire(run);
  const box = finder("Player", (x) => {
    if (isOver(run)) return;   // a second tap while it saves
    if (run.moves.some((m) => m[0] === x.id)) return `You already guessed ${x.name}.`;
    const n = closeness(x, secret, data.players.all);
    run.moves.push([x.id, n]);
    writeRun(run);
    if (isOver(run)) return void finishRun(run);
    playTrack(run, true);
    say(`${x.name}: ${n}`);
  });
  screen(() => playTrack(run), null, gameHead("track", homeOf(run)),
    board("wallboard",
      el("div", { className: "status" }, el("p", {}, nums(run.moves.length), ` ${run.moves.length === 1 ? "guess" : "guesses"}${pastDay(run)}`)),
      box.form,
      ...hintParts(run, secret),
      run.moves.length > 0 && guessList(run.moves, fresh)),
    wall(),
    el("div", { className: "field" }, el("div", { className: "row ends" }, btn("Give up", async () => {
      if (!(await confirmBox("Give up and see the player? It counts as not solved.", "Give up", "Keep playing"))) return;
      run.gaveUp = true;
      writeRun(run);
      finishRun(run);
    }))));
  focusBox(box.input);
}

// A puzzle whose player is gone after a data update can't be played: drop it and offer a new one.
function retire(run) {
  writeRun(run, true);
  screen(() => openGame(run.game, run.mode, run.date), null, gameHead(run.game, homeOf(run)), messageBoard("The player list changed, so this game can't go on.", "status",
    el("div", { className: "row" }, btn("Start a new one", () => openGame(run.game, run.mode, run.date), "primary"))));
}

// ---------- Magic Number ----------

const slotName = (s) => (s.team ? `Played for the ${data.players.teams[s.team] ?? "Unknown team"}` : `Played in the ${s.decade}s`);
// A player hung in a slot: name, what the slot asked for, and the number.
const hung = (id, under, n, cls = "") => el("span", { className: `mp ${cls}` },
  el("span", { className: "w" }, fitted("strong", nameOf(id)), " ", el("small", { textContent: under })), " ", el("span", { className: "n", textContent: n.toLocaleString("en-US") }));
function playMagic(run, landed) {
  const q = run.puzzle[0], unit = STAT_NAMES[q.stat];
  const filled = (i) => run.moves.find((m) => m.slot === i);
  if (![0, 1, 2, 3, 4].includes(run.slot) || filled(run.slot)) run.slot = [0, 1, 2, 3, 4].find((i) => !filled(i));
  const used = run.moves.map((m) => m.id);
  const fitting = () => answersTo({ test: slotTest(q.slots[run.slot]) }, data.players.all).filter((x) => x.fame > 40 && !used.includes(x.id));
  // The hint points at the stored answer for the chosen slot, or another fitting player once that one is used.
  const target = used.includes(q.solution[run.slot]) ? fitting()[0] : data.players.byId.get(q.solution[run.slot]);
  const box = finder(`Slot ${run.slot + 1}: ${slotName(q.slots[run.slot])}`, (x) => {
    if (isOver(run)) return;
    if (used.includes(x.id)) return `You already used ${x.name}.`;
    if (!fits(x, slotTest(q.slots[run.slot]))) return `${x.name} doesn't fit: ${slotName(q.slots[run.slot])}.`;
    const n = x[q.stat] ?? 0, slot = run.slot;
    run.moves.push({ slot, id: x.id, n });
    delete run.slot;
    writeRun(run);
    if (isOver(run)) return void finishRun(run);
    playMagic(run, slot);
    say(`${x.name}: ${n}. Total ${magicTotal(run.moves)}.`);
  });
  const total = magicTotal(run.moves), fresh = landed !== undefined;
  screen(() => playMagic(run), null, gameHead("magic", homeOf(run)),
    board(fresh ? "knock" : "",
      el("h2", { className: "tgt" }, nums(q.target.toLocaleString("en-US")), " ", el("span", { textContent: unit })),
      status(el("p", { className: fresh ? "turn" : "" }, "Total ", el("b", { className: "wide", textContent: total.toLocaleString("en-US") })),
        el("p", { className: fresh ? "turn" : "" }, el("b", { className: "wide", textContent: (q.target - total).toLocaleString("en-US") }), ` to go${pastDay(run)}`)),
      box.form,
      ...hintParts(run, target),
      el("ol", { className: "slots" }, q.slots.map((s, i) => {
        const m = filled(i);
        return el("li", {}, m
          ? hung(m.id, slotName(s), m.n, i === landed ? "new" : "")
          : el("button", { type: "button", className: "slot-shut", "aria-pressed": String(i === run.slot),
            onclick: () => { run.slot = i; writeRun(run); playMagic(run); $("find").focus(); } },
          el("span", { className: "shutter", "aria-hidden": "true" }), el("b", { textContent: `${i + 1}. ${slotName(s)}` })));
      }))));
  focusBox(box.input);
}

// ---------- Lineups ----------

const levelMark = (level) => drawing(['<circle cx="10" cy="10" r="8"/>', '<path d="M10 1.5 19 18H1z"/>', '<path d="M2.5 2.5h15v15h-15z"/>', '<path d="M10 0 20 10 10 20 0 10z"/>'][level - 1], "sy", "0 0 20 20");
const groupBlock = (g, cls = "") => el("div", { className: `group level-${g.level} ${cls}` },
  el("strong", {}, levelMark(g.level), el("span", { className: "vh", textContent: `Level ${g.level}. ` }), el("span", { textContent: g.label })),
  el("span", { textContent: g.ids.map(nameOf).join(", ") }));
function nameTile(id, props, onclick) {
  const [first, last] = splitName(nameOf(id));
  return el("button", { type: "button", className: "tile", onclick, ...props },
    first && el("span", { textContent: first }), first && " ", fitted("b", last));
}
// moved: "hit" drops the new group in, "miss" shakes the four that were wrong.
function playLineups(run, message = "", moved = "", missed = []) {
  const found = foundGroups(run.puzzle, run.moves);
  const done = new Set(found.flatMap((g) => g.ids));
  const left = MISTAKES - mistakesIn(run.puzzle, run.moves);
  const picked = new Set((Array.isArray(run.selected) ? run.selected : []).filter((id) => !done.has(id)).slice(0, 4));
  const note = el("p", { className: "note", role: "status", tabIndex: -1, textContent: message });
  const submit = btn("Submit", () => {
    const ids = [...picked];
    if (ids.length !== 4) return;
    if (run.moves.some((m) => sameGroup(ids, m))) { note.textContent = "You already tried those four."; return; }
    run.moves.push(ids);
    const hit = run.puzzle.find((g) => sameGroup(g.ids, ids));
    if (hit) delete run.selected;
    writeRun(run);
    if (isOver(run)) return finishRun(run);
    const said = hit ? `Correct: ${hit.label}.` : oneAway(run.puzzle, ids) ? "One away." : "Not a group.";
    playLineups(run, said, hit ? "hit" : "miss", ids);
    $("app").querySelector(".note").focus();
    say(said);
  }, "primary");
  const count = el("p", { className: "meta" });
  const sync = () => { submit.disabled = picked.size !== 4; count.textContent = `${picked.size} of 4 selected`; };
  const tiles = tileOrder(run.puzzle).filter((id) => !done.has(id)).map((id) => {
    const t = nameTile(id, { "aria-pressed": String(picked.has(id)) }, () => {
      if (picked.has(id)) picked.delete(id);
      else if (picked.size < 4) picked.add(id);
      else return say("Four are already selected.");
      t.setAttribute("aria-pressed", String(picked.has(id)));
      run.selected = [...picked];
      writeRun(run);
      sync();
    });
    if (moved === "miss" && missed.includes(id)) t.classList.add("miss");
    return t;
  });
  sync();
  const lastHit = moved === "hit" && run.puzzle.find((g) => sameGroup(g.ids, run.moves[run.moves.length - 1]));
  screen(() => playLineups(run), null, gameHead("lineups", homeOf(run)),
    board("",
      found.map((g) => groupBlock(g, g === lastHit ? "new" : "")),
      el("ul", { className: "levels", "aria-hidden": "true" }, run.puzzle.filter((g) => !found.includes(g)).map((g) => g.level).sort().map((l) => el("li", { className: `level-${l}` }, levelMark(l)))),
      status(el("p", {}, nums(left), ` ${left === 1 ? "mistake" : "mistakes"} left${pastDay(run)}`), count),
      el("div", { className: "tiles", role: "group", "aria-label": "Players" }, tiles),
      note,
      el("div", { className: "row end" }, btn("Clear", () => { delete run.selected; writeRun(run); playLineups(run); }), submit)));
}

// ---------- Batting Order ----------

// hungSpot: the spot just filled, whose plate swings onto its hooks.
function playOrder(run, hungSpot) {
  const q = run.puzzle[0], i = run.moves.length;
  const player = data.players.byId.get(q.players[i].id);
  if (!player) return retire(run);
  const taken = new Map(run.moves.map((spot, n) => [spot, q.players[n].id]));
  const batter = fitted("h2", player.name, { id: "batter", tabIndex: -1 });
  batter.dataset.min = 20;
  batter.dataset.max = 36;
  const shownAt = hungSpot === undefined ? -Infinity : performance.now();   // a double tap must not also place the next player
  screen(() => playOrder(run), null, gameHead("order", homeOf(run)),
    board("",
      status(`${i + 1} of 9${pastDay(run)}`, `Most ${STAT_NAMES[q.stat]} first`),
      el("div", { className: `up ${hungSpot === undefined ? "" : "new"}` }, batter, p(about(player))),
      el("ol", { className: "spots" }, Array.from({ length: 9 }, (_, spot) => el("li", {},
        el("span", { className: "no", "aria-hidden": "true", textContent: String(spot + 1) }),
        el("span", { className: "hooks" }, taken.has(spot)
          ? el("span", { className: `np ${spot === hungSpot ? "new" : ""}` }, el("span", { className: "vh", textContent: `${spot + 1}. ` }), fitted("span", nameOf(taken.get(spot))))
          : el("button", { type: "button", className: "open", "aria-label": `Spot ${spot + 1} for ${player.name}`, onclick: () => {
            if (run.moves.length !== i || performance.now() - shownAt < 400) return;   // the first: a second tap while it saves
            run.moves.push(spot);
            writeRun(run);
            if (isOver(run)) return finishRun(run);
            playOrder(run, spot);
            say(`${player.name} in spot ${spot + 1}.`);
          } })))).map((li, spot) => { li.style.setProperty("--i", spot); return li; }))));
  batter.focus({ preventScroll: true });
}

const PLAY = { track: playTrack, magic: playMagic, lineups: playLineups, order: playOrder };

// ---------- Dead Center ----------

function nextPrompt(run) {
  run.startedAt = Date.now();
  writeRun(run);
  inGame(run);
  askPrompt(run);
}

// The three distance windows, shutters down.
const shutSlots = () => el("span", { className: "big", "aria-hidden": "true" }, [0, 1, 2].map(() => el("span", { className: "slot" }, el("span", { className: "shutter" }))));
// The grass under the wall, where the batter stands.
const field = (...kids) => el("div", { className: "field" }, ...kids);
const BALL = '<circle cx="20" cy="20" r="18" fill="#FBF6E6" stroke="#C9BE9E"/><path d="M9 7c6 7 6 19 0 26M31 7c-6 7-6 19 0 26" fill="none" stroke="#A5382A" stroke-width="2"/><path d="M10 13l5-2M12 20h5M10 27l5 2M30 13l-5-2M28 20h-5M30 27l-5 2" stroke="#A5382A" stroke-width="1.5"/>';
const BAT = '<path d="M14 3C4 4 2 10 2 17s2 13 12 14c40 1 80-6 120-9l100-2c2 4 4 6 8 6 5 0 6-4 6-9s-1-9-6-9c-4 0-6 2-8 6l-100-2C94 9 54 2 14 3z" class="wd"/><path d="M12 24c42 2 82-4 122-6l100-1v3l-100 2C94 25 54 32 14 31c-6-1-9-3-11-7z" class="wd2"/><path d="M178 13.2l54 1v5.6l-54 1z" fill="#20292C"/>';
const tee = () => el("div", { className: "tee", "aria-hidden": "true" }, el("span", { className: "ball" }, drawing(BALL, "")), drawing(BAT, "bat", "0 0 250 34"));
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
// A swing and a miss: the bat comes round, the ball stays.
function whiff() {
  const bat = $("app").querySelector(".tee .bat");
  if (bat && !reduced()) bat.animate([{ transform: "rotate(3deg)" }, { transform: "rotate(-13deg)", offset: 0.2 }, { transform: "rotate(74deg)", offset: 0.55 }, { transform: "rotate(3deg)" }], { duration: 520, easing: "ease-out" });
}
// The ball's flight: out of the park for a home run, up to the wall and down into the ivy for anything shorter.
function fly(ft) {
  const ball = $("app").querySelector(".tee .ball"), slots = $("app").querySelector(".bigrow"), ivy = $("app").querySelector(".wall");
  if (!ball || reduced() || !ball.animate) return;
  whiff();
  const from = ball.getBoundingClientRect(), over = ft >= HOME_RUN;
  if (ft < SINGLE) {   // a groundball hops along the grass
    const far = innerWidth * 0.85 - from.left, hop = (x, y, offset) => ({ transform: `translate(${far * x}px, ${y}px) rotate(${x * 900}deg)`, offset });
    return void ball.animate([hop(0, 0, 0), hop(0.25, -26, 0.2), hop(0.5, 0, 0.42), hop(0.68, -11, 0.6), hop(0.84, 0, 0.78), hop(1, 0, 1)], { duration: 900, delay: 120, easing: "ease-out", fill: "both" });
  }
  const x = innerWidth * (over ? 0.62 : 0.5) - from.left, land = ivy.getBoundingClientRect().top - from.top;
  const high = over ? -from.top - 60 : (slots.getBoundingClientRect().top - from.top) * (0.25 + (0.75 * (ft - 200)) / 200);
  const at = (px, py, turn, size, offset) => ({ transform: `translate(${px}px, ${py}px) rotate(${turn}deg) scale(${size})`, offset });
  ball.animate(over
    ? [at(0, 0, 0, 1, 0), at(x * 0.5, high * 0.75, 260, 0.75, 0.45), at(x, high, 520, 0.4, 1)]
    : [at(0, 0, 0, 1, 0), at(x * 0.55, high, 260, 0.7, 0.55), at(x * 0.85, land, 420, 0.6, 0.9), at(x * 0.87, land + 10, 440, 0.6, 1)],
  { duration: over ? 800 : 900, delay: 120, easing: "cubic-bezier(.2,.6,.4,1)", fill: "both" });
}

function askPrompt(run) {
  const n = run.moves.length;
  const prompt = run.puzzle[n];
  const answers = answersTo(prompt, data.players.all);
  const used = new Set(run.moves.map((m) => m.id).filter(Boolean));
  const input = el("input", { id: "answer", type: "text", maxLength: 60, autocomplete: "off", spellcheck: false, enterKeyHint: "go", "aria-label": "Player's name" });
  input.setAttribute("autocorrect", "off");
  input.setAttribute("autocapitalize", "words");
  const note = el("p", { className: "note", role: "status" });
  const clock = el("span", { className: "clock", role: "timer", "aria-live": "off" });
  const dial = drawing('<path class="post" d="M-14 40v30M14 40v30"/><circle class="rim" r="48"/><circle class="face" r="43"/><path class="wedge"/>' +
    `<g class="ticks">${Array.from({ length: 25 }, (_, i) => `<path d="M0 ${i % 5 ? -31 : -33}V-37" transform="rotate(${i * 14.4})"/>`).join("")}</g>` +
    '<circle class="face" r="20"/><text y="11" text-anchor="middle"></text>', "dial", "-52 -52 104 120");
  const num = el("span", { className: "vh" });
  clock.append(dial, num);

  const settle = (typed, player, late = false) => {
    if (run.moves.length !== n) return;   // a second tap while the seventh saves
    const rank = player ? answers.indexOf(player) : -1;
    run.moves.push({ typed, id: player?.id ?? null, ft: player ? distance(rank, answers.length, player.fame) : 0, clock: run.clock });
    run.startedAt = null;
    writeRun(run);
    run.moves.length === CENTER_PROMPTS ? finishRun(run, late) : showAnswer(run, null, late, true);
  };
  const timeUp = () => secondsLeft(run, Date.now()) <= 0;
  let fixedAt = -Infinity;
  const form = el("form", { className: "answer", onsubmit: (e) => {
    e.preventDefault();
    if (timeUp()) return settle("", null, true);
    const typed = input.value.trim();
    if (!typed) return;
    const hit = findAnswer(typed, answers, used, data.players.all);
    if (hit?.typo) {   // the spelling is fixed in the box, and only a second Enter plays it
      input.value = hit.player.name;
      fixedAt = performance.now();
      note.textContent = `Did you mean ${hit.player.name}?`;
      return input.focus();
    }
    if (performance.now() - fixedAt < 400) return;   // a double tap must not play a name nobody has read yet
    if (hit?.player) return settle(typed, hit.player);
    whiff();
    note.textContent = "";
    setTimeout(() => { note.textContent = hit?.used ? `You already used ${hit.used.name}.` : `Not ${typed}.`; }, 50);   // cleared first, so the same words are announced again
    input.select();
  } }, input, el("button", { className: "primary", textContent: "Swing" }));

  screen(() => askPrompt(run), null, gameHead("center", homeOf(run)),
    run.clock > 0 && el("div", { className: "clockrow" }, clock),
    board("asking typing",
      el("div", { className: "status" }, p(`${n + 1} of ${CENTER_PROMPTS}${pastDay(run)}`)),
      el("h2", { className: "prompt", id: "prompt", textContent: prompt.text }),
      el("div", { className: "bigrow" }, shutSlots(), el("span", { className: "ft", textContent: "ft", "aria-hidden": "true" }), operator()),
      el("div", { className: "tot" }, el("span", { textContent: "Distance so far" }), nums(centerTotal(run.moves).toLocaleString("en-US")), el("span", { textContent: "ft" }))),
    wall(),
    field(form, note, el("div", { className: "row end" }, btn("Skip", () => settle("", null))), tee()));
  input.setAttribute("aria-describedby", "prompt");
  focusBox(input);

  if (!run.clock) return;
  let last = Infinity;
  const tick = () => {
    if (timeUp()) return settle("", null, true);
    const left = secondsLeft(run, Date.now()), s = Math.ceil(left);
    if (s === last) return;
    // The wedge is the time left, a full circle at the start.
    const a = (Math.min(s / run.clock, 0.9999)) * 2 * Math.PI;
    dial.querySelector(".wedge").setAttribute("d", `M0 0V-29A29 29 0 ${a > Math.PI ? 1 : 0} 1 ${(29 * Math.sin(a)).toFixed(2)} ${(-29 * Math.cos(a)).toFixed(2)}Z`);
    dial.querySelector("text").textContent = s;
    num.textContent = `${s} s`;
    clock.classList.toggle("low", s <= 5);
    for (const mark of [10, 5]) if (s <= mark && last > mark && last !== Infinity) say(`${mark} seconds`);
    last = s;
  };
  const timer = setInterval(tick, 200);
  document.addEventListener("visibilitychange", tick);
  cleanup = () => { clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  tick();
}

// What the last answer was worth, and rarer ones. rec is set after the seventh, when the game is over. late = the clock ran out.
// swung = it was just answered: play the hit. Nothing waits for it, and the clock is stopped.
function showAnswer(run, rec = null, late = false, swung = false) {
  const m = run.moves[run.moves.length - 1];
  const prompt = run.puzzle[run.moves.length - 1];
  const answers = answersTo(prompt, data.players.all);
  const player = answers.find((x) => x.id === m.id);
  const used = new Set(run.moves.map((x) => x.id).filter(Boolean));
  const others = rarer(answers, player ? answers.indexOf(player) : -1, used);
  const home = m.ft >= HOME_RUN;
  const hit = hitName(m.ft, m.id), line = `${feet(m.ft)}, ${hit.toLowerCase()}`;
  const digits = String(m.ft).padStart(3, " ");
  const slots = el("span", { className: "big", "aria-hidden": "true" }, [...digits].map((d, i) => el("span", { className: "slot" },
    d !== " " && el("span", { className: `pl ${["t1", "b", "t4"][i]} p${i}`, textContent: d }), d === " " && el("span", { className: "shutter" }))));
  const shownAt = swung ? performance.now() : -Infinity;   // a double tap on Swing must not also press Next
  const name = m.id ? nameOf(m.id) : late ? "Time's up" : "No answer";
  screen(() => showAnswer(run, rec, late), null, gameHead("center", homeOf(run)),
    board(`answered ${swung ? `swung ${m.id ? "hit" : ""}` : ""}`,
      el("div", { className: "status" }, p(`${run.moves.length} of ${CENTER_PROMPTS}${pastDay(run)}`)),
      p(prompt.text, { className: "asked" }),
      el("h2", { className: "distance vh", id: "distance", tabIndex: -1, textContent: line }),
      el("div", { className: "bigrow" }, slots, el("span", { className: "ft", textContent: "ft", "aria-hidden": "true" }), operator()),
      el("div", { className: "tot" }, el("span", { textContent: "Distance so far" }), nums(centerTotal(run.moves).toLocaleString("en-US")), el("span", { textContent: "ft" }),
        el("p", { className: `hr ${home ? "" : !m.id ? "out" : m.ft < SINGLE ? "ground" : "base"}`, "aria-hidden": "true", textContent: hit }))),
    wall(),
    field(el("div", { className: "after" },
      el("div", { className: "who2" }, fitted("h3", name), player && p(about(player))),
      btn(rec ? "See the result" : "Next", () => performance.now() - shownAt > 400 && (rec ? showResult(rec) : nextPrompt(run)), "primary")),
    tee()),
    others.length > 0 && board("rarer", el("h3", { textContent: "Rarer answers" }),
      el("ul", { className: "lines" }, others.map((o) => el("li", {},
        el("span", {}, fitted("strong", o.player.name), el("small", { textContent: about(o.player) })), el("span", { className: "ftp", textContent: feet(o.ft) }))))),
    wall());
  if (swung && m.id) fly(m.ft);
  else if (swung) whiff();
  $("distance").focus({ preventScroll: true });
  if (late) say("Time's up");
}

// ---------- Results ----------

const trueSpots = (players) => { const sorted = [...players].sort((a, b) => b.n - a.n); return players.map((x) => sorted.indexOf(x)); };

// The player a story is about: one per game, the one the game turned on.
function featured(rec) {
  const q = rec.puzzle[0], by = data.players.byId;
  let ids = [];
  if (rec.game === "center") ids = [...rec.moves].sort((a, b) => b.ft - a.ft).map((m) => m.id);
  if (rec.game === "track") ids = [q];
  if (rec.game === "magic") ids = [...[...rec.moves].sort((a, b) => b.n - a.n).map((m) => m.id), ...q.solution];
  if (rec.game === "lineups") ids = rec.puzzle.flatMap((g) => g.ids).sort((a, b) => (by.get(b)?.fame ?? 0) - (by.get(a)?.fame ?? 0));
  if (rec.game === "order") ids = [...q.players].sort((a, b) => b.n - a.n).map((x) => x.id);
  return ids.map((id) => by.get(id)).find(Boolean);
}
function storyParts(rec) {
  const player = hasAI() && featured(rec);
  if (!player) return [];
  const out = el("p", { role: "status", className: "ai-text" });
  const ask = btn(`Story: ${player.name}`, async () => {
    ask.disabled = true;
    out.textContent = "Asking Gemini…";
    try {
      const story = await askStory(player, data, () => out.isConnected);
      out.textContent = `Written by Gemini: ${story}`;
      ask.hidden = true;
      out.tabIndex = -1;
      if (out.isConnected) out.focus();
    } catch (e) {
      out.textContent = e instanceof AIError ? e.message : "Couldn't get the story. Try again.";
      ask.disabled = false;
    }
  });
  return [el("div", { className: "row" }, ask), out];
}

const playerLine = (id, value, extra) => el("li", {},
  el("span", {}, fitted("strong", nameOf(id)), data.players.byId.get(id) && el("small", { textContent: about(data.players.byId.get(id)) }), extra && el("small", { textContent: extra })),
  value !== undefined && el("span", { className: "ftp", textContent: value.toLocaleString("en-US") }));

const RESULT = {
  center: (rec) => [el("ol", { className: "lines" }, rec.puzzle.map((q, i) => el("li", {},
    el("span", {}, fitted("strong", rec.moves[i].id ? nameOf(rec.moves[i].id) : "No answer"), el("small", { textContent: q.text })),
    el("span", { className: `ftp ${rec.moves[i].ft >= HOME_RUN ? "far" : ""}`, textContent: feet(rec.moves[i].ft) }))))],
  track: (rec) => [el("h3", { textContent: "The player" }), el("ul", { className: "lines" }, playerLine(rec.puzzle[0])),
    rec.moves.length > 0 && el("h3", { textContent: "Your guesses" }), rec.moves.length > 0 && el("div", { className: "wallboard inset" }, guessList(rec.moves))],
  magic: (rec) => {
    const q = rec.puzzle[0];
    return [p(`Target ${q.target.toLocaleString("en-US")} ${STAT_NAMES[q.stat]}. Your total ${magicTotal(rec.moves).toLocaleString("en-US")}.`),
      el("h3", { textContent: "Your picks" }), el("ol", { className: "slots" }, rec.moves.map((m) => el("li", {}, hung(m.id, slotName(q.slots[m.slot]), m.n)))),
      el("h3", { textContent: "An exact five" }), el("ol", { className: "lines" }, q.solution.map((id, i) => playerLine(id, data.players.byId.get(id)?.[q.stat] ?? undefined, slotName(q.slots[i]))))];
  },
  lineups: (rec) => rec.puzzle.map((g) => groupBlock(g)),
  order: (rec) => {
    const q = rec.puzzle[0], spots = trueSpots(q.players);
    return [p(`Most ${STAT_NAMES[q.stat]} first`),
      el("ol", { className: "lines order" }, Array.from({ length: 9 }, (_, spot) => {
        const right = q.players[spots.indexOf(spot)], mine = q.players[rec.moves.indexOf(spot)];
        return el("li", { className: mine === right ? "right" : "" }, el("span", { className: "no", "aria-hidden": "true", textContent: String(spot + 1) }),
          el("span", {}, el("span", { className: "vh", textContent: `${spot + 1}. ` }), fitted("strong", nameOf(right.id)), el("small", { textContent: mine === right ? "You had him here" : `You had ${nameOf(mine.id)}` })),
          el("span", { className: "ftp", textContent: right.n.toLocaleString("en-US") }));
      }))];
  }
};

// The final score in plates, with the words it is read with.
function scoreBoard(rec) {
  const h = el("h2", { className: "distance", tabIndex: -1 }, el("span", { className: "vh", textContent: scoreText(rec) }));
  const show = rec.score === null || rec.score === undefined || (rec.game === "magic" && rec.score === 0)
    ? [el("span", { className: "sorry", textContent: scoreText(rec) })]
    : { center: () => [nums(rec.score.toLocaleString("en-US")), el("span", { textContent: "ft" }), el("small", { textContent: `of ${feet(Math.max(rec.score, centerBest(rec.puzzle, data.players.all)))}` })],
      order: () => [nums(rec.score), el("span", { textContent: "of 36" })],
      track: () => [el("span", { textContent: "Solved in" }), nums(rec.score)],
      lineups: () => [el("span", { textContent: "Solved," }), nums(rec.score), el("span", { textContent: rec.score === 1 ? "mistake" : "mistakes" })],
      magic: () => [nums(rec.score.toLocaleString("en-US")), el("span", { textContent: "under" })] }[rec.game]();
  h.append(el("span", { className: "scoreb", "aria-hidden": "true" }, show));
  return h;
}

function showResult(rec) {
  const back = homeOf(rec);
  const again = () => showResult(rec);
  if (!data) {   // names need the player list
    screen(again, null, gameHead(rec.game, back), messageBoard("Loading…", "status"));
    const token = current;
    loadData().then(() => { if (current === token) showResult(rec); },
      () => { if (current === token) screen(again, null, gameHead(rec.game, back), messageBoard("Couldn't load the players. Connect to the internet and try again.", "alert", el("div", { className: "row" }, btn("Try again", again, "primary")))); });
    return;
  }
  screen(again, null, gameHead(rec.game, back),
    board("result",
      scoreBoard(rec),
      rec.hinted && p("With a hint"),
      RESULT[rec.game](rec),
      ...storyParts(rec)),
    rec.mode === "practice" ? el("div", { className: "bar" }, btn("Play again", () => openGame(rec.game, "practice", localDate()), "primary")) : wall());
  $("app").querySelector(".distance").focus({ preventScroll: true });
}

// ---------- Start ----------

// First-open tour (shell's showTour): one card a game, then the Gemini key card if no key is saved.
function tourCards() {
  // Closing the tour would leave focus nowhere.
  const refocus = () => ($("backup").hidden ? $("app").querySelector("h1") : $("tour-again"))?.focus();
  return [
    { onClose: refocus, title: "Dead Center", text: "Seven prompts, 25 seconds each. Type a player who fits. The less famous the player, the farther the ball flies.", art: emblem("center", "tour-em") },
    { title: "Warning Track", text: "Find the secret player. Each guess gets a number, and 100 is him.", art: emblem("track", "tour-em") },
    { title: "Magic Number", text: "Pick five players whose career totals come as close to the target as you can without going over.", art: emblem("magic", "tour-em") },
    { title: "Lineups", text: "Sort 16 players into four groups of four. Four mistakes and the game is over.", art: emblem("lineups", "tour-em") },
    { title: "Batting Order", text: "Nine players, one at a time. Put each in order by a stat before you see the next.", art: emblem("order", "tour-em") },
    { title: "New every day", text: "Today has five new games. Practice has as many as you want.",
      art: ["M45 35h110v90H45z", "M45 60h110M70 25v20M130 25v20", "!M82 92l12 12 24-26"] },
    keyTourCard()
  ].filter(Boolean);
}

(async () => {
  if (!(await initShell())) return;
  $("cleared-btn").onclick = () => { openSettings(); $("import-input").click(); };
  const tabs = { today: showToday, practice: showPractice, days: () => showDays(), stats: showStats };
  for (const b of document.querySelectorAll("#nav .tab")) b.onclick = tabs[b.dataset.tab];
  // A tap finishes any motion still playing, so nothing is ever waited for.
  $("app").addEventListener("pointerdown", () => { for (const a of document.getAnimations()) if (a.effect.getComputedTiming().endTime !== Infinity) a.finish(); }, true);
  window.visualViewport?.addEventListener("resize", keyboard);
  document.addEventListener("focusout", () => setTimeout(keyboard, 100));
  addEventListener("resize", () => fitNames($("app")));
  document.fonts?.ready.then(() => fitNames($("app")));
  $("rules").addEventListener("click", (e) => {   // Safari has no closedby: a tap outside the box closes it
    const r = $("rules").getBoundingClientRect();
    if (e.target === $("rules") && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) $("rules").close();
  });
  window.addEventListener("shell-data-changed", () => { if (current === openSettings) drawClock(); else current(); });
  document.addEventListener("ai-key-changed", () => { if (current !== openSettings) current(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && current === showToday && shownDay !== localDate()) showToday(); });
  loadData().catch(() => {});   // ahead of time; a game shows the error if it is still missing
  // The game that was on screen comes back where it was, whichever day it is from.
  const [game, key] = (lsGet("inGame") ?? "").split(" ");
  const run = readRuns(game)[key];
  run ? openGame(run.game, run.mode, run.date) : showToday();
})();

// Golf UI: Last light, layered cut paper (design/golf-last-light.dc.html, docs/design.md).
// Calls only the golf.js contract and the shell; every change is awaited, then re-rendered from the returned record.
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith("aria-") || k === "role" ? e.setAttribute(k, v) : (e[k] = v);
  e.append(...kids.filter((k) => k !== null && k !== undefined && k !== ""));
  return e;
}
const SVG_NS = "http://www.w3.org/2000/svg";
function svg(tag, attrs = {}, ...kids) {
  const e = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...kids);
  return e;
}
const btn = (text, onclick, className = "", props = {}) => el("button", { type: "button", textContent: text, onclick, className, ...props });
const bar = (...kids) => el("div", { className: "bar" }, ...kids);
const p = (text, props = {}) => el("p", { textContent: text, ...props });
// Nothing here yet: a window with a drawn hole and one button; it goes away with the first round.
const startWindow = (title) => el("section", { className: "empty" }, windowArt(), el("h2", { textContent: title }), btn("Play a round", play, "primary"));
const h2 = (text) => el("h2", { textContent: text });

// ---- screen switching: wake lock (F4) and GPS attempts (F5/F12) follow the screen ----
let nextKey = "", screenKey = "", redraw = null;
function show(...kids) {
  const key = nextKey;
  nextKey = "";
  const same = key !== "" && key === screenKey;   // a redraw of the same screen (e.g. a shot edit) keeps the scroll
  if (key !== screenKey) { cancelFix(); gps = null; greenMsg = ""; }
  if (!key.startsWith("card:")) hist = null;
  screenKey = key;
  syncWake(key.startsWith("card:"));
  $("app").replaceChildren(...kids.filter((k) => k !== null && k !== undefined && k !== ""));
  if (!same) window.scrollTo(0, 0);
}

let wake = null, wantWake = false;
async function syncWake(on) {
  wantWake = on;
  if (on && !wake && "wakeLock" in navigator && document.visibilityState === "visible") {
    try {
      wake = await navigator.wakeLock.request("screen");
      wake.addEventListener("release", () => { wake = null; });
      if (!wantWake) syncWake(false);
    } catch { wake = null; /* unsupported or refused: scoring unaffected, no message */ }
  } else if (!on && wake) {
    const w = wake;
    wake = null;
    w.release().catch(() => {});
  }
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) cancelFix();
  else if (wantWake) syncWake(true);
});

// Run a screen; if it throws (storage failure, missing record), show a plain error with a way home.
async function guard(fn) {
  try { await fn(); } catch (e) {
    show(el("h1", { textContent: "Something went wrong" }), p(String(e?.message ?? e), { role: "alert" }),
      bar(btn("Home", showHome, "primary")));
  }
}
// Mutation handler: on a rejected call keep the screen as is (shell shows the save-error banner for storage failures).
const act = (fn) => async () => { try { await fn(); } catch { /* keep screen */ } };

const fmt = (n) => (n == null ? "–" : String(n));
const tally = (r) => `${total(r)} (${plusMinus(r)})`;
const range = (r) => `holes ${r.startHole}-${r.startHole + r.holes - 1}`;
const signed = (d) => (d >= 0 ? "+" : "-") + Math.abs(d);
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const shortDate = (d) => {
  const dt = new Date(d + "T12:00:00");
  return dt.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(dt.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) });
};
const hasGeo = () => "geolocation" in navigator;

let S = null;   // settings record (F7 clubs, F13 tracking), reloaded after every settings change
const clubs = () => clubList(S);
const clubName = (id) => (id == null ? "" : clubs().find((c) => c.id === id)?.name ?? "Unknown club");

// ---------- GPS fixes (F5 rules; F12 uses the same) ----------
let fixJob = null, gps = null, greenMsg = "";
function cancelFix() { fixJob?.cancel(); }
// { fix } (≤ 20 m) | { weak: best } | { error: "denied" | "nofix" | "cancelled" }
function watchFix() {
  return new Promise((resolve) => {
    let best = null, done = false, id = null, timer = null;
    const finish = (v) => {
      if (done) return;
      done = true;
      if (id !== null) navigator.geolocation.clearWatch(id);
      clearTimeout(timer);
      fixJob = null;
      resolve(v);
    };
    fixJob = { cancel: () => finish({ error: "cancelled" }) };
    timer = setTimeout(() => finish(best ? { weak: best } : { error: "nofix" }), 15000);
    id = navigator.geolocation.watchPosition((pos) => {
      const c = pos.coords;
      const f = { lat: c.latitude, lng: c.longitude, accuracy: Math.min(10000, Math.max(0.1, c.accuracy)), time: new Date().toISOString() };
      if (f.accuracy <= 20) finish({ fix: f });
      else if (!best || f.accuracy < best.accuracy) best = f;
    }, (e) => { if (e.code === 1) finish({ error: "denied" }); }, { enableHighAccuracy: true, maximumAge: 0 });
  });
}
// Runs one fix attempt with the F5 messages, then onFix(fix, weak). intro: extra text shown while finding.
async function gpsFlow(intro, onFix) {
  const key = screenKey;
  gps = { text: (intro ? intro + " " : "") + "Finding your position…", actions: [["Cancel", () => { cancelFix(); }]] };
  redraw();
  const res = await watchFix();
  if (screenKey !== key) return;   // left the hole or the Scorecard meanwhile: nothing saved or shown
  if (res.fix) { gps = null; await onFix(res.fix, false); }
  else if (res.weak) {
    const yd = Math.round(res.weak.accuracy / 0.9144);
    gps = { text: `GPS is weak (±${yd} yd).`, actions: [
      ["Try again", () => gpsFlow(intro, onFix)],
      ["Use anyway", async () => { gps = null; if (screenKey !== key) return; await onFix(res.weak, true); redraw?.(); }]] };
  } else if (res.error === "denied") gps = { text: "Location is off for this app. Scoring still works.", actions: [] };
  else if (res.error === "nofix") gps = { text: "Couldn't get a GPS fix. Try again.", actions: [] };
  else gps = null;
  redraw?.();
}

// ---------- V3 pieces: icons, score marks, card strips, tab bar ----------
const ICON = {
  home: ["M3 11l9-7 9 7", "M5 10v10h14V10"],
  rounds: ["M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z", "M8 8h8M8 12h8M8 16h5"],
  plus: ["M12 5v14M5 12h14"],
  stats: ["M3 20h18M6 20v-8M11 20V5M16 20v-11"],
  settings: ["M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z",
    "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"],
  back: ["M15 5l-7 7 7 7"],
  next: ["M9 5l7 7-7 7"],
  close: ["M6 6l12 12M18 6L6 18"],
  flag: ["M6 21V3l11 4-11 4", "M3 21h10"],
  share: ["M12 15V3", "M8 7l4-4 4 4", "M5 11v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8"],
};
const icon = (name) => svg("svg", { viewBox: "0 0 24 24", "aria-hidden": "true" }, ...ICON[name].map((d) => svg("path", { d })));

// Birdie or better = circle, bogey = square, double or worse = double square; par or unknown par = the plain number.
function mark(s, par) {
  if (s == null) return "";
  if (par == null || s === par) return String(s);
  const d = s - par;
  return el("i", { className: `mk ${d < 0 ? "b" : d === 1 ? "o" : "d"}`, textContent: String(s) });
}
const sum = (arr) => arr.reduce((a, v) => a + (v ?? 0), 0);
const scoredCount = (r) => r.scores.filter((v) => v !== null).length;
const holesText = (r) => (r.holes === 18 ? "18 holes" : r.startHole === 10 ? "Back 9" : "9 holes");
// One nine of a round: hole numbers over the scores; end = the last cell's text.
function strip(r, a, end) {
  return el("div", { className: "strip", "aria-hidden": "true" },
    ...Array.from({ length: 9 }, (_, k) => el("span", {}, el("small", { textContent: String(r.startHole + a + k) }),
      el("span", {}, a + k < r.holes ? mark(r.scores[a + k], r.pars[a + k]) : ""))),
    el("span", {}, el("small", { textContent: r.holes === 18 ? (a ? "In" : "Out") : "Total" }), el("span", { textContent: end })));
}

// ---------- Paper drawings. Colors are classes (style.css), so light and dark share one drawing; shadows are plain shapes, not filters. ----------
const PINE = "M0-46L11-26H6L15-11H8L19 6H-19L-8-11H-15L-6-26H-11Z";
const pine = (x, y, k, c = "") => svg("g", { transform: `translate(${x} ${y}) scale(${k})` },
  svg("path", { class: "sh", d: PINE, transform: "translate(0 4)" }), svg("path", { class: `pine ${c}`, d: PINE }));
// One sheet of paper: a soft shadow above its edge, the sheet, and the light catching the edge.
const sheetPath = (d, cls) => [svg("path", { class: "sh wide", d }), svg("path", { class: "sh", d }), svg("path", { class: `lay ${cls}`, d })];
const CLOTH = "M0 0L33 10L0 22Z";
const MOON = ["M228 150C232 116,275 106,308 113C334 119,338 145,332 172C326 205,340 230,400 244V460H-10V320C120 296,226 252,228 150Z",
  "M206 140C212 92,268 80,314 88C348 95,358 130,354 165C350 200,364 216,400 226V460H-10V296C90 274,202 240,206 140Z",
  "M182 130C190 66,265 52,322 62C366 70,382 110,380 150C378 184,388 196,400 204V460H-10V274C60 256,176 226,182 130Z",
  "M158 120C168 40,260 24,330 34C380 42,410 90,410 140V460H-10V252C40 238,148 212,158 120Z"];
// The course at the end of the day: Home's hero, and cropped as the window of an empty page.
const courseScene = (viewBox = "0 0 390 420", cls = "scene") => svg("svg", { class: cls, viewBox, preserveAspectRatio: "xMidYMax slice", "aria-hidden": "true" },
  svg("path", { class: "sky", d: "M-10-10H400V460H-10Z" }), svg("circle", { class: "moon", cx: 282, cy: 163, r: 32 }),
  ...sheetPath("M-10 226C80 214,190 232,290 214S380 220,400 214V460H-10Z", "glow"),
  ...MOON.flatMap((d, i) => sheetPath(`M-10-10H400V460H-10Z${d}`, `ring${i + 1}`)),
  ...sheetPath("M-10 292C60 256,130 282,200 266S340 238,400 258V460H-10Z", "hill1"),
  svg("path", { class: "wall", d: "M36 280H126V320H36Z" }), svg("path", { class: "roof", d: "M26 282L42 256H120L136 282ZM104 248h10v14h-10z" }),
  svg("path", { class: "gable", d: "M66 268L81 250L96 268Z" }), svg("path", { class: "lamp", d: "M44 289h12v13H44zM62 289h12v13H62zM90 289h12v13H90zM108 289h12v13h-12z" }),
  svg("path", { class: "roof", d: "M77 289h10v26H77z" }),
  pine(154, 306, 0.8, "far"), pine(172, 312, 1.05),
  ...sheetPath("M-10 316C50 298,120 304,180 316S320 296,400 290V460H-10Z", "hill2"),
  ...sheetPath("M-10 330C60 312,150 326,210 320S330 308,400 306V460H-10Z", "hill3"),
  ...sheetPath("M-10 344C60 326,130 344,190 332S330 318,400 320V460H-10Z", "hill4"),
  svg("ellipse", { class: "lay hill3", cx: 262, cy: 363, rx: 86, ry: 27 }), svg("ellipse", { class: "lay green", cx: 262, cy: 364, rx: 62, ry: 18 }),
  svg("ellipse", { class: "cup", cx: 258, cy: 363, rx: 7, ry: 2.6 }), svg("path", { class: "pole", d: "M258 362V234" }),
  svg("path", { class: "cloth", d: CLOTH, transform: "translate(259 234)" }),
  pine(22, 382, 1.3), pine(52, 392, 0.95, "far"), pine(368, 384, 1.25));
const windowArt = () => courseScene("130 190 260 170", "window-art");

// The tab bar's paper cutouts; the open tab's is bigger and in color.
const GEAR = "M-2.8-10.1L-2.5-14.8H2.5L2.8-10.1L5.2-9.1L8.7-12.2L12.2-8.7L9.1-5.2L10.1-2.8L14.8-2.5V2.5L10.1 2.8L9.1 5.2L12.2 8.7L8.7 12.2L5.2 9.1L2.8 10.1L2.5 14.8H-2.5L-2.8 10.1L-5.2 9.1L-8.7 12.2L-12.2 8.7L-9.1 5.2L-10.1 2.8L-14.8 2.5V-2.5L-10.1-2.8L-9.1-5.2L-12.2-8.7L-8.7-12.2L-5.2-9.1ZM0-5A5 5 0 1 0 0 5A5 5 0 1 0 0-5Z";
const CUTOUT = {
  home: [["c1", "M-15-17H15V6H-15Z"], ["c2", "M-20-15L-11-28H11L20-15Z"], ["c3", "M-10-10h6v7h-6zM4-10h6v7H4z"], ["c4", "M-3-10h6V6h-6z"]],
  rounds: [["c1", "M-13-24L0-21V8L-13 5Z"], ["c2", "M0-21L13-24V5L0 8Z"], ["ln", "M-9-15l6 1.4M-9-9l6 1.4M-9-3l6 1.4M4-13.6l6-1.4M4-7.6l6-1.4"]],
  stats: [["c1", "M-14-8l7 14h-14z"], ["c2", "M-1-18l8 24h-16z"], ["c3", "M13-30l9 36h-18z"]],
  settings: [["c2", GEAR]],
};
const cutout = (name) => svg("svg", { viewBox: "-24 -32 48 40", class: `cut cut-${name}`, "aria-hidden": "true" },
  ...CUTOUT[name].map(([c, d]) => svg("path", { class: c, d, ...(name === "settings" ? { transform: "translate(0 -9)" } : {}) })));
async function play() {
  await guard(async () => {
    const cur = await getInProgressRound();
    if (cur) showInProgress(cur); else await showNewRound();
  });
}
function tabBar(cur) {
  const tab = (key, label, fn) => el("button", { type: "button", className: "tab", onclick: fn, ...(cur === key ? { "aria-current": "page" } : {}) },
    cutout(key), el("span", { textContent: label }));
  return el("nav", { className: "tabs", "aria-label": "Main" },
    tab("home", "Home", showHome),
    tab("rounds", "Rounds", () => guard(showHistory)),
    el("div", { className: "play" }, el("button", { type: "button", className: "add", "aria-label": "Play", onclick: play }, icon("plus")),
      el("span", { textContent: "Play", "aria-hidden": "true" })),
    tab("stats", "Stats", () => guard(showStats)),
    tab("settings", "Settings", openGolfBackup));
}


// ---------- Home ----------
async function showHome() {
  await guard(async () => {
    const [cur, rounds] = await Promise.all([getInProgressRound(), listRounds()]);
    const s = stats(rounds), h = handicap(rounds);
    const recent = rounds.filter((r) => r.status === "complete").slice(0, 3);
    const hero = el("div", { className: "hero" }, courseScene(), el("h1", { textContent: "Shot by Shot" }),
      rounds.length ? el("div", { className: "hcp" }, el("p", { textContent: "Handicap estimate" }),
        el("p", { className: "num", textContent: h.index === null ? "–" : String(h.index) }),
        h.index === null ? "" : p("Not official", { className: "muted" }),
        s.best18 === null ? "" : el("p", { className: "best" }, "Best 18 ", el("b", { className: "num", textContent: String(s.best18) }))) : "");
    let live = "";
    if (cur) {
      const a = cur.holes === 18 && cur.currentHole >= 9 ? 9 : 0;
      const n = scoredCount(cur);
      live = el("section", { className: "sheet live" },
        el("div", { className: "live-top" },
          el("div", {}, el("h2", { textContent: cur.courseName }), p(n ? `${plusMinus(cur)} thru ${n}` : "No scores yet")),
          btn("Resume", () => showInProgress(cur), "primary")),
        strip(cur, a, String(sum(cur.scores.slice(a, a + 9)) || "")));
    }
    show(
      hero, live,
      recent.length ? el("section", { className: "sheet recents" }, el("h2", { textContent: "Recent rounds" }), ...recent.map((r) => {
        const oi = outIn(r);
        return el("button", { type: "button", className: "recent", onclick: () => guard(() => showSummary(r.id)),
          "aria-label": `${r.courseName}, ${shortDate(r.date)}, ${holesText(r)}, ${tally(r)}` },
          el("span", {}, el("b", { textContent: r.courseName }), el("br"),
            el("span", { className: "muted", textContent: `${shortDate(r.date)}, ${oi ? `out ${oi.out.total}, in ${oi.in.total}` : holesText(r)}` })),
          el("span", { className: "tot" }, el("span", { className: "num", textContent: String(total(r)) }), ` (${plusMinus(r)})`));
      })) : "",
      !rounds.length ? el("section", { className: "sheet start" }, el("h2", { textContent: "No rounds yet" }), btn("Play a round", play, "primary")) : "",
      tabBar("home"));
  });
}

// ---------- Round in progress: Resume / Finish now / Discard ----------
function showInProgress(cur) {
  show(
    el("h1", { textContent: "Round in progress" }),
    p(`${cur.courseName}, ${cur.date}, ${tally(cur)}. Finish or discard it before starting another.`),
    bar(
      btn("Resume", () => guard(() => showScorecard(cur.id, cur.currentHole)), "primary"),
      btn("Finish now", act(async () => { if (await finishWithConfirm(cur)) await guard(() => showSummary(cur.id, { finished: true })); })),
      btn("Discard", act(async () => {
        if (!(await confirmBox("Discard this round? Its scores are lost.", "Discard", "Keep"))) return;
        await deleteRound(cur.id);
        showHome();
      }), "danger"),
      btn("Back", showHome)));
}

// Returns true if the round is now complete.
async function finishWithConfirm(r) {
  const n = blankCount(r);
  if (n > 0 && !(await confirmBox(`${n} ${n === 1 ? "hole has" : "holes have"} no score. Finish anyway?`, "Finish", "Keep scoring"))) return false;
  await finishRound(r.id);
  return true;
}

// Before a round: a pop-up naming the holes with no par or no map. Resolves true to go on.
// Missing pars ask every time (they can be set); missing maps alone only before the first round there.
async function checkCourse(course, pick) {
  const g = courseGaps(course, pick.part);
  const named = (a) => {
    if (a.length === g.holes) return "any of the holes";
    const runs = a.reduce((o, n) => { const l = o.at(-1); if (l && l[1] === n - 1) l[1] = n; else o.push([n, n]); return o; }, []);
    const t = runs.map(([x, y]) => (x === y ? `${x}` : `${x}${y === x + 1 ? ", " : " to "}${y}`)).join(", ");
    return a.length === 1 ? `hole ${t}` : `holes ${t}`;
  };
  if (!g.pars.length && (!g.maps.length || (await listRounds()).some((r) => r.courseId === course.id))) return true;
  const msg = [g.pars.length ? `Par isn't known for ${named(g.pars)}.` : "",
    g.maps.length ? `There's no map for ${named(g.maps)}. ${g.maps.length > 1 ? "The drawings there are sketches, not the real holes." : "The drawing there is a sketch, not the real hole."}` : ""].filter(Boolean).join("\n\n");
  if (await confirmBox(msg, g.pars.length ? "Play anyway" : "Play", g.pars.length ? "Set pars" : "Cancel")) return true;
  if (g.pars.length) showCourseEditor(course, pick);
  return false;
}

// ---------- New round ----------
let teeing = false;   // a double tap on Tee off starts one round and still lands on its Scorecard
// pick = { courseId, part, date } survives re-renders.
async function showNewRound(pick = { courseId: null, part: "all", date: todayLocal() }) {
  const courses = await listCourses();
  if (!courses.some((c) => c.id === pick.courseId)) pick.courseId = courses[0]?.id ?? null;
  const course = courses.find((c) => c.id === pick.courseId);
  if (course?.holes !== 18) pick.part = "all";
  const again = () => guard(() => showNewRound(pick));

  const date = el("input", { id: "date", type: "date", value: pick.date, onchange: () => { pick.date = date.value; } });
  const photoStatus = p("", { role: "status" });
  // Gemini: start the round from a photo of a filled-in card, then check it on the Scorecard.
  const fromPhoto = course && hasAI() ? btn("Score from a photo", async () => {
    const file = await pickPhoto();   // first, inside the tap: iPhone blocks a picker opened after any other wait
    if (!file || fromPhoto.disabled) return;
    fromPhoto.disabled = true;   // one photo at a time
    const cur = await getInProgressRound();
    if (cur) return showInProgress(cur);
    pick.date = date.value || todayLocal();
    if (!(await checkCourse(course, pick))) { fromPhoto.disabled = false; return; }
    photoStatus.textContent = "Reading the card…";
    pick.date = date.value || todayLocal();
    const shape = { holes: course.holes === 18 && pick.part !== "all" ? 9 : course.holes, startHole: pick.part === "back9" ? 10 : 1 };
    let players;
    try { players = await scanRoundCard(file, shape); }
    catch (e) { photoStatus.textContent = e instanceof AIError ? e.message : "Couldn't read the photo. Try again."; fromPhoto.disabled = false; return; }
    fromPhoto.disabled = false;
    if (!players.length) { photoStatus.textContent = "Couldn't read any scores in that photo. Try again closer, in good light."; return; }
    if (players.length === 1) return guard(() => startFromPhoto(pick, players[0]));
    show(
      el("h1", { textContent: "Which row is yours?" }),
      p("Names are only shown here, never saved."),
      el("div", { className: "stack" }, ...players.map((pl) => {
        const n = pl.scores.filter((v) => v !== null).length;
        return btn(`${pl.name}: ${sum(pl.scores)} over ${plural(n, "hole")}`, () => guard(() => startFromPhoto(pick, pl)));
      })),
      bar(btn("Cancel", () => guard(() => showNewRound(pick)))));
  }) : "";
  const choice = (text, on, set) => btn(text, () => { set(); again(); }, "", { "aria-pressed": String(on) });

  show(
    el("h1", { textContent: "New round" }),
    h2("Course"),
    courses.length ? el("div", { className: "stack" }, ...courses.map((c) =>
      choice(`${c.name} (${c.holes} holes)`, c.id === pick.courseId, () => { pick.courseId = c.id; })))
      : p("No courses yet."),
    el("div", { className: "row" },
      btn("+ New course", () => guard(() => showLookup(pick))),
      course ? btn("Edit course", () => showCourseEditor(course, pick)) : ""),
    course?.holes === 18 ? h2("Holes") : "",
    course?.holes === 18 ? el("div", { className: "row" },
      choice("18", pick.part === "all", () => { pick.part = "all"; }),
      choice("Front 9", pick.part === "front9", () => { pick.part = "front9"; }),
      choice("Back 9", pick.part === "back9", () => { pick.part = "back9"; })) : "",
    el("label", { htmlFor: "date", textContent: "Date" }), date,
    fromPhoto ? p("Score from a photo sends the photo to Google (Gemini) to read it.", { className: "muted" }) : "",
    photoStatus,
    bar(
      btn("Tee off", act(async () => {
        if (teeing) return;
        teeing = true;
        setTimeout(() => { teeing = false; }, 1000);
        pick.date = date.value || todayLocal();
        if (!(await checkCourse(course, pick))) return;
        try {
          const r = await startRound({ courseId: pick.courseId, part: pick.part, date: pick.date });
          await showScorecard(r.id, 0);
        } catch (e) {
          if (e?.code === "in_progress") showInProgress(await getInProgressRound());
          else throw e;
        }
      }), "primary", { disabled: !course }),
      fromPhoto,
      btn("Cancel", showHome)));
}

// Starts the round and writes the photo's scores and putts, then opens the Scorecard at hole 1 to check them.
async function startFromPhoto(pick, pl) {
  let r;
  try { r = await startRound({ courseId: pick.courseId, part: pick.part, date: pick.date }); }
  catch (e) { if (e?.code === "in_progress") return showInProgress(await getInProgressRound()); throw e; }
  for (let i = 0; i < r.holes; i++) {
    if (pl.scores[i] === null) continue;
    r = await setScore(r.id, i, pl.scores[i]);
    if (pl.putts[i] !== null) r = await setPutts(r.id, i, pl.putts[i]);
  }
  const blanks = blankCount(r);
  cardNote = `Filled from the photo${blanks ? `; ${plural(blanks, "hole")} left empty` : ""}. Check each hole.`;
  await showScorecard(r.id, 0, r);
}

// ---------- Course lookup (F6) ----------
async function showLookup(pick) {
  const refs = await loadCourseRefs();
  if (!refs) return showCourseEditor(null, pick);   // file missing or broken: manual entry, no message
  let near = null;
  const q = el("input", { id: "q", type: "search", autocomplete: "off", oninput: () => draw() });
  const status = p("", { role: "status" });
  const list = el("div", { className: "stack" });
  const draw = () => {
    const hits = findCourseRefs(refs, q.value, near);
    list.replaceChildren(...(hits.length ? hits.map(({ entry, miles }) =>
      btn([entry.name, entry.city, miles === null ? "" : `${miles} mi`].filter(Boolean).join(", "), () => pickEntry(entry, pick)))
      : [p("No courses match.")]));
  };
  const nearBtn = hasGeo() ? btn("Nearest to me", async () => {
    nearBtn.disabled = true;
    status.textContent = "Finding your position…";
    try {
      const pos = await new Promise((res, rej) => navigator.geolocation.getCurrentPosition(res, rej, { timeout: 15000, maximumAge: 60000 }));
      near = { lat: pos.coords.latitude, lng: pos.coords.longitude };   // used for sorting only, never stored
      status.textContent = "Nearest first.";
    } catch (e) {
      status.textContent = e?.code === 1 ? "Location is off for this app. Search by name still works." : "Couldn't get your location. Search by name still works.";
    }
    nearBtn.disabled = false;
    draw();
  }) : "";
  draw();
  show(
    el("h1", { textContent: "Find a course" }),
    el("label", { htmlFor: "q", textContent: "Search by name" }), q,
    el("div", { className: "row" }, nearBtn), status, list,
    bar(btn("Enter course manually", () => showCourseEditor(null, pick), "primary"), btn("Cancel", () => guard(() => showNewRound(pick)))));
}

// Unknown hole count (most bundled courses without a scorecard): start at 18; the editor's own 9 / 18 toggle changes it.
function pickEntry(entry, pick) {
  return showCourseEditor(null, pick, entry, entry.holes ?? 18);
}

// ---------- New / edit course (v1 + F3 rating, slope, stroke index; F6 tee choice) ----------
function showCourseEditor(existing, pick, entry = null, entryHoles = null) {
  const draft = entry ? courseDraft(entry, entryHoles) : null;
  const src = existing ?? draft;
  const c = { id: existing?.id, name: src?.name ?? "", holes: src?.holes ?? 18, pars: [...(src?.pars ?? Array(18).fill(null))],
    rating: src?.rating ?? null, slope: src?.slope ?? null, si: [...(src?.strokeIndex ?? Array(18).fill(null))], tee: null };
  const resize = () => { c.pars = Array.from({ length: c.holes }, (_, i) => c.pars[i] ?? null); };
  const name = el("input", { id: "cname", type: "text", autocomplete: "off", value: c.name, oninput: () => { c.name = name.value; } });
  const msg = p("", { role: "alert" });
  const holesRow = el("div", { className: "row" });
  const parsBox = el("div", { className: "pars" });
  const rateBox = el("div");

  const drawHoles = () => holesRow.replaceChildren(...[9, 18].map((n) =>
    btn(`${n} holes`, () => {
      c.holes = n;
      if (n === 9) { c.rating = c.slope = null; c.si = Array(18).fill(null); c.tee = null; }   // F3: 9-hole courses take none
      resize(); drawHoles(); drawPars(); drawRating();
    }, "", { "aria-pressed": String(c.holes === n) })));
  const drawPars = () => {
    resize();
    parsBox.replaceChildren(...c.pars.map((v0, i) => {
      const row = el("div", { className: "row", role: "group", "aria-label": `Hole ${i + 1} par` }, el("span", { className: "hole", textContent: `Hole ${i + 1}` }));
      for (const v of [3, 4, 5, null]) row.append(btn(v ?? "Not sure", () => { c.pars[i] = v; drawPars(); }, "", { "aria-pressed": String(c.pars[i] === v) }));
      return row;
    }));
  };
  const drawRating = () => {
    if (c.holes !== 18) { rateBox.replaceChildren(p("Rating, slope and stroke index are for 18-hole courses only.")); return; }
    const rating = el("input", { id: "rating", type: "text", inputMode: "decimal", autocomplete: "off", value: c.rating ?? "",
      oninput: () => { c.rating = rating.value.trim() === "" ? null : Number(rating.value); c.tee = null; } });
    const slope = el("input", { id: "slope", type: "text", inputMode: "numeric", autocomplete: "off", value: c.slope ?? "",
      oninput: () => { c.slope = slope.value.trim() === "" ? null : Number(slope.value); c.tee = null; } });
    const teeList = entry?.tees ?? photoTees;
    const tees = teeList.length && c.holes === 18 ? el("div", { className: "stack", role: "group", "aria-label": "Tees played" },
      ...teeList.map((t, i) => btn(`${t.name}: ${t.rating} / ${t.slope}`, () => {
        const d = entry?.tees ? courseDraft(entry, 18, i) : t; c.rating = d.rating; c.slope = d.slope; c.tee = i; drawRating();
      }, "", { "aria-pressed": String(c.tee === i) })),
      btn("None", () => { c.rating = c.slope = null; c.tee = null; drawRating(); }, "", { "aria-pressed": String(c.tee === null && c.rating === null) })) : "";
    const used = new Set(c.si.filter((v) => v !== null));
    const siBox = el("div", { className: "si" }, ...c.si.map((v, i) => {
      const s = el("select", { id: `si${i}`, onchange: () => { c.si[i] = s.value === "" ? null : Number(s.value); drawRating(); $(`si${i}`)?.focus(); } },
        el("option", { value: "", textContent: "–" }),
        ...Array.from({ length: 18 }, (_, k) => k + 1).map((n) => el("option", { value: String(n), textContent: String(n), selected: v === n, disabled: v !== n && used.has(n) })));
      return el("div", {}, el("label", { htmlFor: `si${i}`, textContent: `Hole ${i + 1}` }), s);
    }));
    rateBox.replaceChildren(
      h2("Course rating and slope (optional)"),
      tees,
      el("label", { htmlFor: "rating", textContent: "Course rating (e.g. 68.3)" }), rating,
      el("label", { htmlFor: "slope", textContent: "Slope (e.g. 113)" }), slope,
      h2("Stroke index (optional)"),
      siBox);
  };
  // Gemini: fill the form from a photo of the course's printed card; the person checks it, then saves as usual.
  let photoTees = [];
  const photoStatus = p("", { role: "status" });
  const photoBtn = hasAI() ? btn("Fill from a photo", async () => {
    if (photoBtn.disabled) return;
    photoBtn.disabled = true;
    try {
      const file = await pickPhoto();
      if (!file) return;
      photoStatus.textContent = "Reading the card…";
      const got = await scanCourseCard(file);
      if (!got) { photoStatus.textContent = "Couldn't read a scorecard in that photo. Try again closer, in good light."; return; }
      if (!c.name.trim() && got.name) { c.name = got.name; name.value = got.name; }
      c.holes = got.holes;
      c.pars = got.pars.map((v, i) => v ?? c.pars[i] ?? null);
      c.si = got.strokeIndex ? [...got.strokeIndex] : Array(18).fill(null);
      photoTees = got.tees;
      c.rating = c.slope = null; c.tee = null;
      if (photoTees.length === 1) { c.rating = photoTees[0].rating; c.slope = photoTees[0].slope; c.tee = 0; }
      drawHoles(); drawPars(); drawRating();
      const blanks = got.pars.filter((v) => v === null).length;
      photoStatus.textContent = `Filled from the photo${blanks ? `; ${plural(blanks, "par")} couldn't be read` : ""}. Check every hole before saving.`;
    } catch (e) {
      photoStatus.textContent = e instanceof AIError ? e.message : "Couldn't read the photo. Try again.";
    } finally { photoBtn.disabled = false; }
  }) : "";
  drawHoles(); drawPars(); drawRating();

  show(
    el("h1", { textContent: existing ? "Edit course" : "New course" }),
    photoBtn ? el("div", { className: "row" }, photoBtn) : "", photoBtn ? p("Sends the photo to Google (Gemini) to read it.", { className: "muted" }) : "", photoStatus,
    el("label", { htmlFor: "cname", textContent: "Course name" }), name,
    h2("Holes"), holesRow,
    h2("Par"),
    el("div", { className: "row" }, btn("Set all to 4", () => { c.pars = c.pars.map(() => 4); drawPars(); })),
    parsBox, rateBox, msg,
    bar(
      btn("Save course", act(async () => {
        msg.textContent = "";
        const si = c.holes === 18 && c.si.some((v) => v !== null) ? c.si : null;
        let res;
        try {
          res = await saveCourse({ id: c.id, name: c.name, holes: c.holes, pars: c.pars,
            rating: c.holes === 18 ? c.rating : null, slope: c.holes === 18 ? c.slope : null, strokeIndex: si,
            greens: draft ? draft.greens : undefined, drawings: draft ? draft.drawings : undefined });   // only from the bundled list; editing keeps saved ones
        } catch (e) { if (!e?.code && e?.message) msg.textContent = e.message; throw e; }
        if (res.duplicate) {
          if (!(await confirmBox("Use the existing course?", "Yes", "No"))) return;
          pick.courseId = res.duplicate.id;
        } else pick.courseId = res.course.id;
        await guard(() => showNewRound(pick));
      }), "primary"),
      existing ? btn("Delete course", act(async () => {
        if (!(await confirmBox(`Delete "${existing.name}"?`, "Delete", "Keep"))) return;
        if (await deleteCourse(existing.id)) await guard(() => showNewRound(pick));
        else msg.textContent = "This course has rounds, so it can't be deleted.";
      }), "danger") : "",
      btn("Cancel", () => guard(() => showNewRound(pick)))));
}

// ---------- Scorecard ----------
let hist = null;     // F8: { roundId, rounds } loaded once when the Scorecard opens
let showAllPlays = false;
async function showScorecard(roundId, index, r) {
  r ??= await getRound(roundId);
  if (!r) throw new Error("That round no longer exists.");
  if (r.currentHole !== index) r = await setCurrentHole(r.id, index);
  if (hist?.roundId !== r.id) { hist = { roundId: r.id, rounds: await listRounds() }; showAllPlays = false; }
  const key = `card:${r.id}:${index}`;
  if (key !== screenKey) { cancelFix(); gps = null; greenMsg = ""; showAllPlays = false; cardNine = null; }
  redraw = () => guard(() => showScorecard(r.id, index));
  const again = (nr) => showScorecard(r.id, index, nr);
  const move = (to) => act(async () => { cardNine = null; await showScorecard(r.id, to, await setCurrentHole(r.id, to)); });
  const last = index === r.holes - 1;
  const score = r.scores[index], par = r.pars[index];
  const live = r.status === "in_progress";
  const t = tracking(S);

  const note = cardNote;   // shown once, on the first draw after a photo fill
  cardNote = "";
  const nine = cardNine ?? (r.holes === 18 && index >= 9 ? 1 : 0);
  const a = nine * 9, b = Math.min(r.holes, a + 9);
  const putts = r.putts?.[index] ?? null;
  const maxPutts = score === null ? 14 : score - 1;
  const fw = r.fairways?.[index] ?? null;
  const n = scoredCount(r);
  const finish = act(async () => {
    if (r.status === "complete") await guard(() => showSummary(r.id, { edited: true }));
    else if (await finishWithConfirm(r)) await guard(() => showSummary(r.id, { finished: true }));
  });

  const openHole = () => guard(() => showHole(r.id, index, r));

  // The card: this nine, one row per hole; tap a row to go there (the current row opens the hole page).
  const fwText = (i) => (r.pars[i] === 3 ? "–" : r.fairways?.[i] == null ? "" : r.fairways[i] ? "Hit" : "Miss");
  const rowLabel = (i) => [`Hole ${holeLabel(r, i)}`, r.pars[i] == null ? "par unknown" : `par ${r.pars[i]}`,
    r.scores[i] == null ? "no score" : `${r.scores[i]} strokes`,
    t.trackPutts && r.putts?.[i] != null ? plural(r.putts[i], "putt") : "",
    t.trackFairways && r.pars[i] !== 3 && r.fairways?.[i] != null ? (r.fairways[i] ? "fairway hit" : "fairway missed") : ""].filter(Boolean).join(", ");
  const card = el("div", { className: `card${t.trackPutts ? "" : " no-putts"}${t.trackFairways ? "" : " no-fw"}` },
    el("div", { className: "r hd", "aria-hidden": "true" }, el("span", { textContent: "Hole" }), el("span", { textContent: "Par" }), el("span", { textContent: "Score" }),
      t.trackPutts ? el("span", { textContent: "Putts" }) : null, t.trackFairways ? el("span", { textContent: "FW" }) : null),
    ...Array.from({ length: b - a }, (_, k) => a + k).map((i) => el("button", {
      type: "button", className: `r${i === index ? " cur" : ""}`, "aria-label": rowLabel(i) + (i === index ? ", more for this hole" : ""),
      ...(i === index ? { "aria-current": "true" } : {}), onclick: i === index ? openHole : move(i) },
      el("span", { textContent: String(holeLabel(r, i)) }), el("span", { textContent: fmt(r.pars[i]) }), el("span", {}, mark(r.scores[i], r.pars[i])),
      t.trackPutts ? el("span", { textContent: r.putts?.[i] == null ? "" : String(r.putts[i]) }) : null,
      t.trackFairways ? el("span", { className: r.pars[i] === 3 ? "dash" : "", textContent: fwText(i) }) : null)),
    el("div", { className: "r tot" },
      el("span", { textContent: r.holes === 18 ? (nine ? "In" : "Out") : "Total" }),
      el("span", { textContent: r.pars.slice(a, b).includes(null) ? "–" : String(sum(r.pars.slice(a, b))) }),
      el("span", { textContent: String(sum(r.scores.slice(a, b)) || "–") }),
      t.trackPutts ? el("span", { textContent: String(sum((r.putts ?? []).slice(a, b)) || "") }) : null,
      t.trackFairways ? el("span") : null));

  // The tray: this hole's strokes (tap a number), putts and fairway, in the thumb zone.
  const lo = Math.max(1, (par ?? 4) - 2), hi = lo + 7;
  const over = score !== null && score >= hi;
  const strokes = el("div", { className: "seg", role: "group", "aria-label": `Strokes on hole ${holeLabel(r, index)}` },
    ...Array.from({ length: 7 }, (_, k) => lo + k).map((v) => btn(String(v), act(async () => again(await setScore(r.id, index, v))),
      v === par ? "par" : "", { "aria-pressed": String(score === v), ...(v === par ? { "aria-label": `${v}, par` } : {}) })),
    btn(over ? String(score) : `${hi}+`, act(async () => again(await setScore(r.id, index, over ? Math.min(15, score + 1) : hi))), "",
      { "aria-pressed": String(over), "aria-label": !over ? `${hi} or more` : score >= 15 ? `${score} strokes` : `${score} strokes, tap to add one` }));
  const puttVals = [0, 1, 2, 3, ...(putts !== null && putts > 3 ? [putts] : [])];
  const puttsSeg = t.trackPutts ? el("div", { className: "seg putts", role: "group", "aria-label": "Putts" },
    ...puttVals.map((v) => btn(String(v), act(async () => again(await setPutts(r.id, index, putts === v ? null : v))), "",
      { "aria-pressed": String(putts === v), disabled: putts !== v && v > maxPutts }))) : null;
  const fwSeg = t.trackFairways && par !== 3 ? el("div", { className: "seg words-seg", role: "group", "aria-label": "Fairway" },
    btn("Hit", act(async () => again(await setFairway(r.id, index, fw === true ? null : true))), "", { "aria-pressed": String(fw === true) }),
    btn("Miss", act(async () => again(await setFairway(r.id, index, fw === false ? null : false))), "", { "aria-pressed": String(fw === false), "aria-label": "Missed" })) : null;
  const tray = el("div", { className: "tray" },
    el("div", { className: "tray-top" },
      el("button", { type: "button", className: "link", onclick: openHole },
        el("b", { textContent: `Hole ${holeLabel(r, index)}` }), el("span", { textContent: par == null ? "Par ?" : `Par ${par}` }), el("span", { className: "muted", textContent: greenMsg || "More" })),
      last ? btn("Finish", finish, "primary") : btn("Next hole", move(index + 1), score === null ? "" : "primary")),
    strokes,
    puttsSeg || fwSeg ? el("div", { className: "tray-row" }, puttsSeg ? el("span", { className: "lbl", textContent: "Putts" }) : null, puttsSeg, fwSeg) : "");

  nextKey = key;
  show(
    el("div", { className: "sc-head" },
      el("button", { type: "button", className: "ib", "aria-label": "Home (the round is saved)", onclick: showHome }, icon("back")),
      el("div", {},
        el("h1", { textContent: r.courseName }),
        el("p", {}, shortDate(r.date), " ", el("b", { textContent: n ? `${total(r)}, ${plusMinus(r)} thru ${n}` : "No scores yet" }))),
      el("button", { type: "button", className: "ib", "aria-label": "Finish round", onclick: finish }, icon("flag"))),
    r.holes === 18 ? el("div", { className: "words", role: "group", "aria-label": "Nine" },
      ...[0, 1].map((k) => btn(k ? "Back 9" : "Front 9", () => { cardNine = k; again(r); }, "", { "aria-pressed": String(nine === k) }))) : "",
    note ? p(note, { role: "status", className: "muted" }) : "",
    card, tray);
}
let cardNine = null, cardNote = "";   // which nine the card shows (null: the current hole's)

// ---------- Hole page : the hole in cut paper, a shot-by-shot log, and this hole's tools ----------
const LIE_WORD = { hole: "In the hole", green: "Green", fringe: "Fringe", fairway: "Fairway", rough: "Rough", bunker: "Bunker",
  water: "Water +1", out: "Out +1", trees: "Trees" };
const RESULT_WORD = { "-3": "Albatross", "-2": "Eagle", "-1": "Birdie", 0: "Par", 1: "Bogey", 2: "Double bogey", 3: "Triple bogey" };
// Where the next shot is hit from, by where the previous one ended.
const FROM_WORD = { green: "the green", fringe: "the fringe", fairway: "the fairway", rough: "the rough", bunker: "the bunker",
  water: "a drop", out: "a drop", trees: "the trees" };
let openRow = null;   // { key, i }: the shot row open for editing
let nextClub = null;  // { key, club }: the club picked for the next shot (until it's hit)
let spot = null;      // { key, fix }: the spot marked with Mark spot, used by the next Hit on that hole; kept in memory only

async function showHole(roundId, index, r) {
  r ??= await getRound(roundId);
  if (!r) throw new Error("That round no longer exists.");
  if (r.currentHole !== index) r = await setCurrentHole(r.id, index);
  if (hist?.roundId !== r.id) { hist = { roundId: r.id, rounds: await listRounds() }; showAllPlays = false; }
  const key = `card:${r.id}:${index}:hole`;
  if (key !== screenKey) { openRow = nextClub = spot = null; showAllPlays = false; drawMsg = ""; }
  redraw = () => guard(() => showHole(r.id, index));
  const again = (nr) => showHole(r.id, index, nr);
  const go = (to) => act(async () => showHole(r.id, to, await setCurrentHole(r.id, to)));
  const course = await getCourse(r.courseId);
  const holeNo = holeLabel(r, index);
  const drawing = course?.drawings?.[holeNo - 1] ?? null;
  const marks = r.shots?.[index] ?? [];
  const tot = shotLogTotals(marks);
  const dist = new Map(shotDistances(r, index).map((d) => [d.shot, d]));
  const score = r.scores[index], par = r.pars[index];
  const putts = r.putts?.[index] ?? null, maxPutts = score === null ? 14 : score - 1;
  const live = r.status === "in_progress", t = tracking(S), last = index === r.holes - 1;
  const canHit = !tot.done && !tot.pending && marks.length < 20;
  const n = scoredCount(r);
  const visible = clubs().filter((c) => !c.hidden);
  // Chips that save on tap and redraw; `on` is the current value.
  const chips = (cls, items, on, label, pick) => el("div", { className: cls, role: "group", "aria-label": label },
    ...items.map(([v, text]) => btn(text, act(async () => again(await pick(v))), "chip", { "aria-pressed": String(v === on) })));
  const clubChoices = (cur) => [...visible, ...clubs().filter((c) => c.hidden && c.id === cur)].map((c) => [c.id, c.name]);
  const lieChoices = (last) => Object.entries(LIE_WORD).filter(([v]) => last || v !== "hole");

  // The log: one row per shot; tap a row to change its club or where it ended, or delete it. A putt has a dashed number.
  const isPutt = (i) => i > 0 && marks[i - 1].lie === "green";
  const rows = marks.map((m, i) => {
    const d = dist.get(i + 1);
    const yd = d ? (isPutt(i) ? `${Math.round(d.yards * 3)} ft` : `${d.approx ? "≈" : ""}${d.yards}`) : "";
    const what = [clubName(m.club) || `Shot ${i + 1}`, m.lie ? LIE_WORD[m.lie] : m.from ? "In the air" : "GPS mark"];
    const open = openRow?.key === key && openRow.i === i;
    const last = i === marks.length - 1;
    return el("li", { className: open ? "open" : "" },
      el("button", { type: "button", className: "shot-row", "aria-expanded": String(open),
        "aria-label": `Shot ${i + 1}: ${(m.club ? what : what.slice(1)).join(", ")}${yd ? `, ${yd}${d && !isPutt(i) ? " yards" : ""}` : ""}. ${open ? "Close" : "Change"}`,
        onclick: () => { openRow = open ? null : { key, i }; redraw(); } },
        el("span", { className: `n${isPutt(i) ? " p" : ""}`, "aria-hidden": "true", textContent: String(i + 1) }),
        el("span", { "aria-hidden": "true" }, el("b", { textContent: what[0] }), " ", el("span", { className: "muted", textContent: what[1] })),
        el("span", { className: "yd", "aria-hidden": "true", textContent: yd })),
      open ? el("div", { className: "shot-edit" },
        visible.length ? el("p", { className: "lbl", textContent: "Club" }) : "",
        visible.length ? chips("chips", clubChoices(m.club ?? null), m.club ?? null, `Shot ${i + 1} club`,
          (v) => editShot(r.id, index, i, { club: v === (m.club ?? null) ? null : v })) : "",
        m.lie || m.from ? el("p", { className: "lbl", textContent: "Where it ended" }) : "",
        m.lie || m.from ? chips("grid3", lieChoices(last), m.lie ?? null, `Shot ${i + 1} ended`,
          (v) => editShot(r.id, index, i, { lie: v })) : "",
        el("div", { className: "row" }, btn(`Delete shot ${i + 1}`, act(async () => {
          if (!(await confirmBox(`Delete shot ${i + 1}? The shots after it move up.`, "Delete", "Keep"))) return;
          openRow = null;
          again(await deleteShot(r.id, index, i));
        }), "link"))) : "");
  });

  // The next step: say where the last shot ended, or pick a club and hit the next one (its spot is marked first).
  const lastLie = marks.at(-1)?.lie;
  const suggest = lastLie === "green" ? "putter" : !marks.length && par !== 3 ? "driver" : null;
  const picked = nextClub?.key === key ? nextClub.club : visible.find((c) => c.id === suggest)?.id ?? null;
  let step = "";
  if (tot.pending) {
    step = el("div", { className: "step" },
      el("h2", { textContent: `Where did shot ${marks.length} end?` }),
      chips("grid3", lieChoices(true), null, `Shot ${marks.length} ended`, async (v) => {
        const nr = await editShot(r.id, index, marks.length - 1, { lie: v });
        navigator.vibrate?.(10);
        if (v === "hole") { holed = key; scrollTo({ top: 0 }); }
        return nr;
      }));
  } else if (canHit) {
    const useGps = t.trackGps && live && hasGeo();
    const marked = useGps && spot?.key === key ? spot.fix : null;
    const hitBtn = btn(`Hit shot ${marks.length + 1}`, act(async () => {
      if (fixJob) return;
      const nr = await hitShot(r.id, index, { club: picked, fix: marked });
      nextClub = null; gps = null; openRow = null; spot = null;
      navigator.vibrate?.(10);
      await again(nr);
    }), "primary", { disabled: !!fixJob });
    // Mark spot: take the GPS fix where the ball lies before the swing, so Hit saves at once.
    const markBtn = useGps ? btn(marked ? "Mark again" : "Mark spot", () => !fixJob && gpsFlow("", async (fix) => { spot = { key, fix }; }),
      "", { disabled: !!fixJob }) : "";
    step = el("div", { className: "step" },
      el("h2", {}, `Shot ${marks.length + 1}`, el("span", { className: "muted", textContent: ` from ${marks.length ? FROM_WORD[lastLie] ?? "here" : "the tee"}` })),
      visible.length ? el("div", { className: "chips", role: "group", "aria-label": "Club" },
        ...visible.map((c) => btn(c.name, () => { nextClub = { key, club: picked === c.id ? null : c.id }; redraw(); }, "chip", { "aria-pressed": String(picked === c.id) }))) : "",
      marked && !gps ? p(`Spot marked (±${Math.round(marked.accuracy / 0.9144)} yd)`, { role: "status", className: "muted" }) : "",
      gps ? el("div", {}, p(gps.text, { role: "status" }), el("div", { className: "row" }, ...gps.actions.map(([tx, fn]) => btn(tx, fn)))) : "",
      el("div", { className: "step-go" }, markBtn, hitBtn));
  }

  const drop = holed === key;   // play the putt on this draw only
  holed = "";

  // The hole's result once it has a score (from the log or the card's tray).
  let result = "";
  if (score !== null) {
    const word = score === 1 ? "Hole in one" : par === null ? plural(score, "stroke") : RESULT_WORD[score - par] ?? signed(score - par);
    const g = gir(r, index);
    const bits = [t.trackPutts && putts !== null ? plural(putts, "putt") : "",
      t.trackFairways && par !== 3 && r.fairways?.[index] != null ? (r.fairways[index] ? "fairway hit" : "fairway missed") : "",
      t.trackPutts && g !== null ? (g ? "green in regulation" : "missed the green in regulation") : ""].filter(Boolean);
    result = el("div", { className: `result${drop ? " drop" : ""}` }, el("span", { className: "big", "aria-hidden": "true" }, mark(score, par)),
      el("p", {}, el("b", { textContent: word }), el("span", { className: "sr", textContent: `, ${plural(score, "stroke")}` }),
        bits.length ? el("br") : "", bits.length ? el("span", { className: "muted", textContent: bits.join(", ") }) : ""));
  }

  // More for this hole: par, clear, putts, distance to green, the drawing, this hole before.
  const photoBtn = hasAI() && course ? btn(drawing ? "Redraw from a photo" : "Draw from a photo", act(async () => {
    if (photoBtn.disabled) return;
    photoBtn.disabled = true;
    try {
      const file = await pickPhoto();
      if (!file) return;
      drawMsg = "Drawing the hole…"; drawStatus.textContent = drawMsg;
      const d = await drawHoleFromPhoto(file);
      if (!d) { drawMsg = "Couldn't find a hole map in that photo. Try the tee sign or a yardage book page, straight on."; return; }
      await setDrawing(course.id, holeNo, d);
      drawMsg = `Hole ${holeNo} drawn from the photo. It's saved with the course.`;
    } catch (e) { drawMsg = e instanceof AIError ? e.message : "Couldn't read the photo. Try again."; }
    finally { photoBtn.disabled = false; redraw(); }
  })) : null;
  const drawStatus = p(drawMsg, { role: "status" });
  const more = el("details", { className: "more" }, el("summary", { textContent: "More for this hole" }),
    el("p", { className: "lbl", textContent: "Par" }),
    el("div", { className: "row", role: "group", "aria-label": "Set par" },
      ...[3, 4, 5, null].map((v) => btn(v ?? "Not sure", act(async () => again(await setPar(r.id, index, v))), "", { "aria-pressed": String(par === v) }))),
    el("div", { className: "row" }, btn("Clear score", act(async () => again(await clearScore(r.id, index))), "", { disabled: score == null })),
    t.trackPutts ? el("div", { className: "row", role: "group", "aria-label": "Putts" },
      el("span", { className: "hole", textContent: `Putts: ${fmt(putts)}` }),
      btn("−", act(async () => { if (putts !== null && putts > 0) again(await setPutts(r.id, index, putts - 1)); }), "", { "aria-label": "Remove a putt", disabled: putts === null || putts === 0 }),
      btn("+", act(async () => again(await setPutts(r.id, index, putts === null ? Math.min(2, maxPutts) : putts + 1))), "", { "aria-label": "Add a putt", disabled: putts !== null && putts >= maxPutts })) : "",
    t.trackGps ? gpsSection(r, index, live, again) : "",
    photoBtn || drawing ? el("div", { className: "sec" }, h2("Drawing"),
      el("div", { className: "row" }, photoBtn,
        drawing ? btn("Remove drawing", act(async () => {
          if (!(await confirmBox(`Remove the drawing of hole ${holeNo} from this course?`, "Remove", "Keep"))) return;
          await setDrawing(course.id, holeNo, null); drawMsg = ""; redraw();
        })) : ""),
      photoBtn ? p("Draw from a photo sends the photo to Google (Gemini) to trace the hole.", { className: "muted" }) : "", drawStatus) : "",
    historySection(r, index));
  // A redraw of the same hole keeps the section open, so its GPS messages and choices stay in sight.
  if (drawMsg || (key === screenKey && $("app").querySelector("details.more")?.open)) more.open = true;
  // Center the picked club in its row by scrolling the row only (scrollIntoView would also move the page).
  queueMicrotask(() => {
    const chip = $("app").querySelector('.step .chips [aria-pressed="true"]');
    if (chip) chip.parentElement.scrollLeft = chip.offsetLeft - (chip.parentElement.clientWidth - chip.offsetWidth) / 2;
  });

  nextKey = key;
  show(el("div", { className: "hole-page" },
    el("div", { className: "hp-top" },
      el("button", { type: "button", className: "ib", "aria-label": "Back to the card", onclick: () => guard(() => showScorecard(r.id, index)) }, icon("back")),
      el("p", { className: "lbl", textContent: r.courseName }),
      el("button", { type: "button", className: "ib", "aria-label": "Previous hole", disabled: index === 0, onclick: go(index - 1) }, icon("back")),
      el("button", { type: "button", className: "ib", "aria-label": "Next hole", disabled: last, onclick: go(index + 1) }, icon("next"))),
    el("div", { className: "hp-title" }, el("h1", { textContent: `Hole ${holeNo}` }),
      el("p", {}, par == null ? "Par ?" : `Par ${par}`, r.strokeIndex?.[index] ? el("span", { className: "muted", textContent: `Stroke index ${r.strokeIndex[index]}` }) : "")),
    holeArt(drawing, marks, holeNo, par, { drop, under: tot.done && score !== null && par !== null && score < par }),
    el("div", { className: "sheet hp-log" },
    greenMsg ? p(greenMsg, { className: "muted" }) : "",
    rows.length ? el("ul", { className: "log" }, ...rows) : "",
    step,
    result, more),
    el("div", { className: "foot" },
        el("p", {}, !tot.done && tot.shots ? `${plural(tot.strokes, "stroke")} so far ` : "",
          n || !tot.shots || tot.done ? el("span", { className: tot.shots && !tot.done ? "muted" : "", textContent: n ? `${tot.shots && !tot.done ? "Round " : ""}${total(r)}, ${plusMinus(r)} thru ${n}` : "No scores yet" }) : ""),
        last ? btn("Finish", act(async () => {
          if (r.status === "complete") await guard(() => showSummary(r.id, { edited: true }));
          else if (await finishWithConfirm(r)) await guard(() => showSummary(r.id, { finished: true }));
        }), score !== null ? "primary" : "") : btn("Next hole", go(index + 1), score !== null ? "primary" : ""))));
  // The GPS message comes in under the tapped button, where the footer could cover it.
  const sec = gps && more.open && more.querySelector(".gps");
  if (sec && sec.getBoundingClientRect().top < innerHeight) sec.scrollIntoView({ block: "nearest" });
}
let holed = "";     // the hole page whose ball just dropped: its next draw plays the putt once
let drawMsg = "";   // the Draw from a photo status, kept across the redraw that follows

// The hole in cut paper, sunk into the page like a contour map: the course's drawing for this hole, else a plain tee-to-green sketch; logged shots as numbered dots.
// Dots sit where their GPS mark is when the drawing knows the hole's real tee and green (geo, from the map);
// otherwise they're estimated, in order toward the green (shotSpots).
function holeArt(drawing, shots, holeNo, par, { drop = false, under = false } = {}) {
  // A `from` shot's GPS is where it was hit from, so the spot it ended at is the next shot's mark; one in the air has no dot.
  const fix = (m) => (m && "lat" in m ? { lat: m.lat, lng: m.lng } : {});
  const marks = shots.map((m, i) => (m.from ? { lie: m.lie, ...(shots[i + 1]?.from ? fix(shots[i + 1]) : {}) } : m)).filter((m) => m.lie || "lat" in m);
  const d = drawing ?? { tee: [50, 92], pin: [50, 12],
    areas: [...(par === 3 ? [] : [{ kind: "fairway", pts: [[44, 78], [42, 50], [44, 26], [56, 26], [58, 50], [56, 78]] }]),
      { kind: "green", pts: Array.from({ length: 12 }, (_, k) => [50 + 9 * Math.cos(k * Math.PI / 6), 12 + 6 * Math.sin(k * Math.PI / 6)]) }] };
  const [tx, ty] = d.tee, [px, py] = d.pin;
  const pts = shotSpots(d, marks);
  // Corners rounded off: a curve through the middle of each side.
  const smooth = (a) => { const m = (i) => { const [q, w] = [a[i % a.length], a[(i + 1) % a.length]]; return `${(q[0] + w[0]) / 2} ${(q[1] + w[1]) / 2}`; };
    return `M${m(0)}${a.map((_, i) => `Q${a[(i + 1) % a.length].join(" ")} ${m(i + 1)}`).join("")}Z`; };
  const order = ["water", "fairway", "tee", "bunker", "green"];
  const areas = d.areas.filter((a) => a.kind !== "trees").sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  const mean = (a) => [0, 1].map((k) => sum(a.pts.map((q) => q[k])) / a.pts.length);
  // One sunken shape: tee to green through the fairway, plus the sand and water (the tee boxes alone would make a ragged edge).
  const way = areas.filter((a) => a.kind === "fairway").map(mean).sort((a, b) => Math.hypot(a[0] - tx, a[1] - ty) - Math.hypot(b[0] - tx, b[1] - ty));
  const all = areas.filter((a) => a.kind !== "tee").map((a) => smooth(a.pts)).join("") + `M${[d.tee, ...way, d.pin].map((q) => q.join(" ")).join("L")}`;
  // Each step down is the hole's outline drawn fat: lit rim, shadow under the rim, then the sheet.
  const step = (w, cls) => [["rim", w + 0.8, 0], ["shade", w, 0], [cls, w - 0.6, 0.7]].map(([c, sw, dy]) =>
    svg("path", { class: `step ${c}`, d: all, "stroke-width": sw, transform: `translate(0 ${dy})` }));
  // Pines: in the mapped woods if there are any, else along the edges; never on the hole itself.
  const hard = areas.flatMap((a) => a.pts).concat([d.tee, d.pin]), mid = [0.25, 0.5, 0.75].map((f) => [tx + (px - tx) * f, ty + (py - ty) * f]);
  const woods = d.areas.filter((a) => a.kind === "trees").map(mean);
  const pines = [...woods, [4, 34], [96, 30], [92, 84], [8, 82], [98, 60], [2, 58], [86, 92], [14, 92]]
    .filter((q) => q[0] > 1 && q[0] < 99 && [...hard, ...mid].every((o) => Math.hypot(o[0] - q[0], o[1] - q[1]) > 13))
    .filter((q, i, a) => a.findIndex((o) => Math.hypot(o[0] - q[0], o[1] - q[1]) < 7) === i).slice(0, 12).sort((a, b) => a[1] - b[1]);
  const top = py - 15, line = [d.tee, ...pts], from = line.at(-2) ?? d.tee;
  const art = svg("svg", { class: `hole-art${drawing ? "" : " plain"}${drop ? " drop" : ""}`, viewBox: "-2 -12 104 112", preserveAspectRatio: "xMidYMid meet", role: "img",
    "aria-label": `${drawing ? "Drawing" : "Sketch"} of hole ${holeNo}${marks.length ? `, ${plural(marks.length, "shot")} marked` : ""}${drawing ? "" : " (no map of this hole yet)"}` },
    svg("g", { class: "cam" }, ...step(25, "d1"), ...step(12, "d2"),
      ...areas.map((a) => svg("path", { class: `a-${a.kind}`, d: smooth(a.pts) })),
      ...pines.map(([x, y], i) => pine(x, y, 0.2 + (i % 3) * 0.035, i % 2 ? "far" : "")),
      pts.length ? svg("polyline", { class: "line", points: line.map((q) => q.join(",")).join(" ") }) : "",
      svg("circle", { class: "teept", cx: tx, cy: ty, r: 1.4 }),
      svg("ellipse", { class: "cup", cx: px, cy: py, rx: 2, ry: 1.3 }),
      ...pts.map(([x, y], i) => (marks[i].lie === "hole" ? "" : svg("g", { class: "dot" }, svg("circle", { class: "sh", cx: x, cy: y + 0.9, r: 3.7 }), svg("circle", { cx: x, cy: y, r: 3.5 }),
        svg("text", { x, y: y + 1.7, "text-anchor": "middle" }, String(i + 1))))),
      drop ? svg("g", { class: "bx" }, svg("circle", { class: "ball", cx: px, cy: py, r: 1.4 })) : "",
      svg("g", { class: "pin" }, svg("path", { class: "pole", d: `M${px} ${py}V${top}` }),
        svg("g", { transform: `translate(${px + 0.2} ${top}) scale(0.24)` }, svg("path", { class: "cloth", d: CLOTH }))),
      under ? svg("g", { transform: `translate(${px} ${top}) scale(0.27) translate(-230 -44)` }, svg("g", { class: "bird" },
        svg("path", { class: "bird-body", d: "M206 30L214 20C218 14,228 14,233 21L258 27L236 36C226 41,214 38,211 28Z" }), svg("path", { class: "beak", d: "M206 30L212 23L212 29Z" }),
        svg("circle", { class: "eye", cx: 217, cy: 22.5, r: 1.7 }), svg("path", { class: "wing", d: "M222 27L250 20L238 33C231 36,224 34,222 27Z" }),
        svg("path", { class: "legs", d: "M226 37V44M231 37V44" }))) : ""));
  // Where the putt starts and what the camera leans toward (set here: the page allows no style attributes).
  for (const [k, v] of [["--fx", `${from[0] - px}px`], ["--fy", `${from[1] - py}px`], ["--px", `${px}px`], ["--py", `${py}px`]]) art.style.setProperty(k, v);
  return art;
}

// F5 marks, F7 clubs, F12 green distance / This is the green
// Distance to green and This is the green (shots and their GPS marks are logged in the hole page's shot log).
function gpsSection(r, index, live, again) {
  const busy = { disabled: !!fixJob };   // one GPS attempt at a time
  const sec = el("div", { className: "sec gps" }, h2("GPS"));
  if (live && hasGeo()) {
    if (r.greens?.[index]) {
      sec.append(el("div", { className: "row" }, btn("Distance to green", () => !fixJob && gpsFlow("", async (fix, weak) => {
        const yd = greenDistance(r, index, fix);
        greenMsg = yd > 1000 ? "More than 1,000 yd from this green." : `≈ ${yd} yd to green${weak ? ` (GPS weak, ±${Math.round(fix.accuracy / 0.9144)} yd)` : ""}`;
        redraw();
      }), "", busy)));
      if (greenMsg) sec.append(p(greenMsg, { className: "tally" }));
    }
    sec.append(el("div", { className: "row" }, btn("This is the green", act(async () => {
      if (fixJob) return;
      const course = await getCourse(r.courseId);
      const ci = index + r.startHole - 1;
      const has = !!r.greens?.[index] || !!course?.greens?.[ci];
      if (has && !(await confirmBox(`Replace the saved green for hole ${holeLabel(r, index)}?`, "Replace", "No"))) return;
      await gpsFlow("Stand in the middle of the green.", async (fix) => {
        try {
          const nr = await setGreen(r.id, index, { lat: fix.lat, lng: fix.lng });
          gps = { text: `Green saved for hole ${holeLabel(r, index)}.`, actions: [] };
          await again(nr);
        } catch { redraw(); }
      });
    }), "", busy)));
  }
  if (gps) sec.append(p(gps.text, { role: "status" }), el("div", { className: "row" }, ...gps.actions.map(([t, fn]) => btn(t, fn))));
  return sec.childNodes.length > 1 ? sec : "";
}

// F8 per-hole history
function historySection(r, index) {
  const h = holeHistory(hist?.rounds ?? [], r.courseId, holeLabel(r, index), r.id);
  if (!h) return "";
  const line = (pl) => {
    const parts = [shortDate(pl.date), pl.par === null ? String(pl.score) : `${pl.score} (${signed(pl.score - pl.par)})`];
    if (pl.fairway !== null) parts.push(pl.fairway ? "FW hit" : "FW missed");
    const puttTxt = pl.putts === null ? "" : plural(pl.putts, "putt");
    if (pl.shots.length) {
      let s = pl.shots.map((d) => [clubName(d.club), `${d.approx ? "≈" : ""}${d.yards}`].filter(Boolean).join(" ")).join(" → ");
      if (puttTxt) s += " → " + puttTxt;
      parts.push(s);
    } else if (puttTxt) parts.push(puttTxt);
    return parts.join(" · ");
  };
  const plays = showAllPlays ? h.plays : h.plays.slice(0, 5);
  return el("div", { className: "sec" },
    h2("This hole before"),
    p(`Played ${h.played}, average ${h.avg.toFixed(1)}, best ${h.best}${h.puttsAvg === null ? "" : `, putts ${h.puttsAvg.toFixed(1)}`}`),
    el("div", { className: "stack" }, ...plays.map((pl) => btn(line(pl), () => guard(() =>
      showSummary(pl.roundId, { back: () => guard(() => showScorecard(r.id, index)) }))))),
    h.plays.length > 5 && !showAllPlays ? el("div", { className: "row" }, btn("Show all", () => { showAllPlays = true; showScorecard(r.id, index, r); })) : "");
}

// ---------- Round summary / detail ----------
let editBase = null;  // F9: { roundId, keys } of a completed round's milestones when Edit was tapped
const mKey = (m) => `${m.kind}:${m.hole}`;
const mText = (m) => `${m.label}${m.hole ? `, hole ${m.hole}` : ""}`;

// opts: { finished, edited, back }
async function showSummary(id, opts = {}) {
  const [r, rounds] = await Promise.all([getRound(id), listRounds()]);
  if (!r) throw new Error("That round no longer exists.");
  const mine = milestones(rounds).filter((m) => m.roundId === r.id);
  let notice = [];
  if (opts.finished) notice = mine;
  else if (opts.edited && editBase?.roundId === r.id) notice = mine.filter((m) => !editBase.keys.has(mKey(m)));
  if (opts.finished || opts.edited) editBase = null;
  const oi = outIn(r);
  const anyF1 = (r.putts ?? []).some((v) => v !== null) || (r.fairways ?? []).some((v) => v !== null);
  const head = ["Hole", "Par", "Strokes", ...(anyF1 ? ["Putts", "FW", "GIR"] : [])];
  const yn = (v) => (v === null || v === undefined ? "–" : v ? "yes" : "no");
  const rows = r.scores.map((s, i) => el("tr", {}, ...[holeLabel(r, i), fmt(r.pars[i]), s == null ? fmt(s) : mark(s, r.pars[i]),
    ...(anyF1 ? [fmt(r.putts?.[i]), r.pars[i] === 3 ? "–" : yn(r.fairways?.[i]), yn(gir(r, i))] : [])].map((v) => el("td", {}, v))));
  const stat = (k, v, wide) => el("div", wide ? { className: "wide" } : {}, el("span", { className: "lbl", textContent: k }), el("strong", { textContent: v }));
  const totalPutts = (r.putts ?? []).filter((v) => v !== null);
  const shotLines = r.scores.map((_, i) => shotDistances(r, i).map((d) =>
    `Hole ${holeLabel(r, i)}, shot ${d.shot}: ${[clubName(d.club), `${d.approx ? "≈" : ""}${d.yards} yd`].filter(Boolean).join(" ")}`)).flat();
  const hd = handicap(rounds).differentials.find((d) => d.roundId === r.id);
  const saveStatus = p("", { role: "status" });
  const cardBtn = el("button", { type: "button", className: "ib", "aria-label": "Share round card" }, icon("share"));
  cardBtn.onclick = async () => {
    cardBtn.disabled = true;
    try { await saveToPhotos(await roundCard(r, mine), `golf-round-${r.date}.png`); }
    catch { saveStatus.textContent = "Couldn't make the image. Try again."; }
    cardBtn.disabled = false;
  };
  const state = r.status === "in_progress" ? ", in progress" : r.status === "complete" && blankCount(r) ? ", incomplete" : "";
  show(
    el("div", { className: "sc-head" },
      el("button", { type: "button", className: "ib", "aria-label": opts.back ? "Back to the card" : "Rounds",
        onclick: opts.back ?? (() => guard(showHistory)) }, icon("back")),
      el("div", {},
        el("p", { className: "lbl", textContent: `${shortDate(r.date)}, ${holesText(r)}${state}` }),
        el("h1", {}, r.courseName)),
      r.status === "complete" ? cardBtn : "",
      btn("Edit", () => {
        if (r.status === "complete") editBase = { roundId: r.id, keys: new Set(mine.map(mKey)) };
        guard(() => showScorecard(r.id, r.currentHole));
      }, "edit")),
    notice.length ? el("div", { className: "notice", role: "status" }, p("New milestones!"), el("ul", { className: "list" }, ...notice.map((m) => el("li", { textContent: mText(m) })))) : "",
    saveStatus,
    el("div", { className: "sum-top" },
      el("p", { className: "sum-total" }, el("strong", { textContent: String(total(r)) }), " ", el("span", { textContent: plusMinus(r) })),
      el("div", { className: "stats-row" },
        oi ? stat("Out", String(oi.out.total)) : "", oi && r.scores.slice(9).some((v) => v !== null) ? stat("In", String(oi.in.total)) : "",
        totalPutts.length ? stat("Putts", String(totalPutts.reduce((a, b) => a + b, 0))) : "",
        hd ? stat("Adjusted gross", String(hd.adjustedGross), true) : "", hd ? stat("Hcp diff", String(hd.differential)) : "")),
    hd ? "" : p("Not counted for the handicap estimate", { className: "muted sum-note" }),
    el("table", {}, el("thead", {}, el("tr", {}, ...head.map((t) => el("th", { scope: "col", textContent: t })))), el("tbody", {}, ...rows)),
    shotLines.length ? h2("Shots") : "", shotLines.length ? el("ul", { className: "list" }, ...shotLines.map((t) => el("li", { textContent: t }))) : "",
    mine.length ? h2("Milestones") : "", mine.length ? el("ul", { className: "list" }, ...mine.map((m) => el("li", { textContent: mText(m) }))) : "",
    el("div", { className: "sum-del" }, btn("Delete round", act(async () => {
      if (!(await confirmBox("Delete this round? This can't be undone.", "Delete", "Keep"))) return;
      await deleteRound(r.id);
      await guard(showHistory);
    }), "danger")),
    tabBar("rounds"));
}

// F10: the scorecard as a PNG, drawn as canvas text (never HTML). No GPS, clubs, handicap or names.
async function roundCard(r, ms) {
  const W = 1080, pad = 60, rowH = 64, blocks = r.holes === 18 ? 2 : 1;
  const H = 360 + blocks * (rowH * 3 + 60) + 140 + ms.length * 52;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
  g.fillStyle = "#000"; g.textBaseline = "middle";
  const font = (px, w = 600) => { g.font = `${w} ${px}px -apple-system, system-ui, sans-serif`; };
  const fit = (s, max) => {
    if (g.measureText(s).width <= max) return s;
    while (s.length && g.measureText(s + "…").width > max) s = s.slice(0, -1);
    return s + "…";
  };
  font(40); g.fillText("Shot by Shot", pad, 70);
  font(56, 700); g.fillText(fit(r.courseName, W - 2 * pad), pad, 150);
  font(40, 400);
  g.fillText(`${r.date}${r.holes === 9 ? `, holes ${r.startHole}-${r.startHole + 8}` : ""}`, pad, 220);
  let y = 300;
  const colW = (W - 2 * pad - 140) / 10;
  for (let b = 0; b < blocks; b++) {
    const idx = Array.from({ length: 9 }, (_, k) => b * 9 + k);
    const sum = idx.reduce((a, i) => a + (r.scores[i] ?? 0), 0);
    font(34, 700);
    [["Hole", idx.map((i) => holeLabel(r, i)), blocks === 2 ? (b ? "In" : "Out") : "Tot"],
     ["Par", idx.map((i) => fmt(r.pars[i])), ""],
     ["Score", idx.map((i) => fmt(r.scores[i])), String(sum)]].forEach(([label, vals, end], row) => {
      const yy = y + row * rowH;
      font(32, row === 2 ? 700 : 400);
      g.fillText(label, pad, yy);
      vals.forEach((v, k) => g.fillText(String(v), pad + 140 + k * colW, yy));
      g.fillText(end, pad + 140 + 9 * colW, yy);
    });
    y += rowH * 3 + 60;
  }
  font(48, 700); g.fillText(`Total ${tally(r)}`, pad, y + 20);
  font(36, 400);
  ms.forEach((m, i) => g.fillText(fit(mText(m), W - 2 * pad), pad, y + 100 + i * 52));
  return await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("export failed"))), "image/png"));
}

// ---------- Rounds (history) ----------
async function showHistory() {
  const rounds = await listRounds();
  const label = (r) => `${r.status === "in_progress" ? "In progress: " : ""}${r.date}, ${r.courseName}, ${range(r)}, ${tally(r)}${r.status === "complete" && blankCount(r) ? ", incomplete" : ""}`;
  show(
    el("h1", { textContent: "Rounds" }),
    rounds.length ? el("ul", { className: "rounds" }, ...rounds.map((r) => el("li", {},
      el("button", { type: "button", className: r.status === "in_progress" ? "live" : "", "aria-label": label(r), onclick: () => guard(() => showSummary(r.id)) },
        el("span", {}, el("strong", { textContent: r.courseName }), el("br"),
          el("small", { className: "muted", textContent: `${shortDate(r.date)}, ${holesText(r)}${r.status === "in_progress" ? ", in progress" : r.status === "complete" && blankCount(r) ? ", incomplete" : ""}` })),
        el("span", {}, el("span", { className: "num", textContent: String(total(r)) }), " ", el("small", { className: "muted", textContent: plusMinus(r) })))))) 
      : startWindow("No rounds yet"),
    tabBar("rounds"));
}

// ---------- Stats (F2, F3) ----------
let trendSize = null;
async function showStats() {
  const [rounds, courses] = await Promise.all([listRounds(), listCourses()]);
  if (!rounds.length) return show(el("h1", { textContent: "Stats" }),   // no rounds: no table of dashes
    startWindow("No stats yet"),
    el("div", { className: "row" }, btn("Clubs", () => guard(showClubs)), btn("Milestones", () => guard(showMilestones))),
    tabBar("stats"));
  const d = detailStats(rounds), h = handicap(rounds), s = stats(rounds);
  if (trendSize === null || !d[`trend${trendSize}`].length) trendSize = d.trend18.length ? 18 : 9;
  const trend = d[`trend${trendSize}`].slice(-8);
  const pct = (v) => (v === null ? null : v + "%");
  const season = [
    ["Handicap, not official", h.index], ["Average", s[`avg${trendSize}`]], ["Best", s[`best${trendSize}`]],
    ["Fairways hit", pct(d.fairwayPct)], ["Greens in regulation", pct(d.girPct)], ["Putts a round", d[`puttsAvg${trendSize}`]],
    ["Par 3s", d.par3Avg], ["Par 4s", d.par4Avg], ["Par 5s", d.par5Avg]];
  const dist = d.distribution;
  const kinds = [["Birdie or better", dist.eagleOrBetter + dist.birdie], ["Par", dist.par], ["Bogey", dist.bogey], ["Double or worse", dist.doubleOrWorse]];
  const holes = sum(kinds.map((k) => k[1]));
  show(
    el("h1", { textContent: "Stats" }),
    d.trend9.length && d.trend18.length ? el("div", { className: "words", role: "group", "aria-label": "Round size" },
      ...[18, 9].map((n) => btn(`${n} holes`, () => { trendSize = n; guard(showStats); }, "", { "aria-pressed": String(trendSize === n) }))) : "",
    trend.length >= 2 ? h2(`Last ${trend.length} rounds`) : "",
    trend.length >= 2 ? trendChart(trend) : "",
    el("section", { className: "sheet" }, h2("Season"),
      el("dl", { className: "season" }, ...season.map(([k, v]) => el("div", {}, el("dt", { textContent: k }), el("dd", { className: "num", textContent: fmt(v) })))),
      h.index === null ? p(`Handicap: ${plural(3 - h.count, "more rated 18-hole round")} needed.`, { className: "muted" }) : ""),
    el("section", { className: "sheet s2" }, el("h2", {}, "Every hole played ", holes ? el("small", { textContent: String(holes) }) : ""),
      holes ? hillChart(kinds) : p("–")),
    el("section", { className: "sheet s3" },
    h2("Per course"),
    d.courses.length ? el("ul", { className: "list" }, ...d.courses.map((c) => el("li", {
      textContent: `${c.courseName}${c.holes === 9 && c.startHole === 10 ? " Back 9" : c.holes === 9 && c.startHole === 1 && courseIs18(rounds, courses, c.courseId) ? " Front 9" : ""}: ${plural(c.count, "round")}, best ${c.best}, average ${c.avg}` })))
      : p("–"),
    el("div", { className: "row" }, btn("Clubs", () => guard(showClubs)), btn("Milestones", () => guard(showMilestones)))),
    tabBar("stats"));
}
// A 9-hole round starting at hole 1 is "Front 9" only when the course is 18 holes (seen from its 18-hole rounds or the course).
const courseIs18 = (rounds, courses, id) => courses.some((c) => c.id === id && c.holes === 18) || rounds.some((r) => r.courseId === id && (r.holes === 18 || r.startHole === 10));

// The rounds as hills: a high score is a high hill, and the flag stands in the lowest valley.
function trendChart(trend) {
  const vals = trend.map((t) => t.total), lo = Math.min(...vals), span = Math.max(1, Math.max(...vals) - lo);
  const last = vals.length - 1, best = vals.lastIndexOf(lo);
  const x = (i) => 30 + (i * 329) / last, y = (v) => 146 - ((v - lo) * 96) / span;
  const ridge = (dy, k) => {
    const q = [[-30, y(vals[0])], ...vals.map((v, i) => [x(i), y(v)]), [430, y(vals[last])]].map(([a, b]) => [a, 146 + dy - (146 - b) * k]);
    return `M${q[0].join(" ")}${q.slice(1).map(([a, b], i) => { const m = (q[i][0] + a) / 2; return `C${m} ${q[i][1]} ${m} ${b} ${a} ${b}`; }).join("")}V300H-30Z`;
  };
  const flip = best === last && last > 0 ? -1 : 1;   // at the right edge the flag flies left
  return svg("svg", { class: "hills", viewBox: "0 0 390 230", role: "img", "aria-label": `Score trend, last ${vals.length} rounds, oldest first: ${vals.join(", ")}` },
    svg("path", { class: "pole", d: `M${x(best)} 146V74` }), svg("path", { class: "cloth", d: CLOTH, transform: `translate(${x(best) + flip} 74) scale(${flip} 1)` }),
    ...sheetPath(ridge(0, 1), "h1"), ...sheetPath(ridge(34, 0.72), "h2"), ...sheetPath(ridge(60, 0.42), "h3"),
    ...vals.map((v, i) => svg("circle", { class: i === best ? "lamp" : "pt", cx: x(i), cy: y(v), r: 4.5 })),
    ...vals.map((v, i) => svg("text", { class: i === best ? "best" : "", x: x(i), y: i === best ? 178 : y(v) - 14, "text-anchor": "middle" }, String(v))));
}
// Every hole played, one hill per result.
function hillChart(kinds) {
  const most = Math.max(...kinds.map((k) => k[1]), 1);
  return el("div", { className: "kinds" }, svg("svg", { class: "hills", viewBox: "0 0 390 150", "aria-hidden": "true" },
    ...kinds.flatMap(([, n], i) => { const c = 48 + i * 98, h = n ? 8 + (n / most) * 98 : 0;
      return [...(n ? sheetPath(`M${c - 60} 152C${c - 28} 152,${c - 28} ${150 - h},${c} ${150 - h}S${c + 28} 152,${c + 60} 152Z`, `k${i + 1}`) : []),
        svg("text", { x: c, y: 138 - h, "text-anchor": "middle" }, String(n))]; })),
    el("ul", {}, ...kinds.map(([k, n]) => el("li", {}, k, el("span", { className: "sr", textContent: `: ${n}` })))));
}

// ---------- Clubs (F7) ----------
async function showClubs(note = "", fromSettings = false) {
  const rounds = await listRounds();
  const list = clubs().map((c) => ({ ...c }));
  const box = el("div");
  const msg = p(note, { role: "status" });
  const draw = () => box.replaceChildren(...list.map((c, i) => {
    const name = el("input", { type: "text", autocomplete: "off", value: c.name, maxLength: 20, "aria-label": `Club ${i + 1} name`, oninput: () => { c.name = name.value; } });
    return el("div", { className: "row" }, name,
      btn(c.hidden ? "Show" : "Hide", () => { c.hidden = !c.hidden; draw(); }, "", { "aria-label": `${c.hidden ? "Show" : "Hide"} ${c.name}` }),
      c.hidden ? el("span", { textContent: "Hidden" }) : "");
  }));
  draw();
  const st = clubStats(rounds, clubs());
  const left = st.reduce((a, s) => a + s.leftOut, 0);
  show(
    el("h1", { textContent: "Clubs" }),
    h2("Distances"),
    st.length ? el("table", {}, el("thead", {}, el("tr", {}, ...["Club", "Shots", "Avg", "Median", "Middle 50%"].map((t) => el("th", { scope: "col", textContent: t })))),
      el("tbody", {}, ...st.map((s) => el("tr", {}, ...[s.name, s.count || "–", fmt(s.avg), fmt(s.median), s.p25 === null ? "–" : `${s.p25}–${s.p75}`].map((v) => el("td", { textContent: String(v) }))))))
      : p("–"),
    left ? p(`${plural(left, "short shot")} left out`) : "",
    h2("My clubs"),
    box,
    el("div", { className: "row" }, btn("+ Add club", () => { if (list.length < 40) { list.push({ name: "", hidden: false }); draw(); } else msg.textContent = "At most 40 clubs. Hide one you don't use."; })),
    msg,
    bar(btn("Save clubs", act(async () => {
      msg.textContent = "";
      try { await saveClubs(list); S = await getSettings(); await guard(() => showClubs("Saved.", fromSettings)); }
      catch (e) { msg.textContent = e?.message ?? "Couldn't save."; }
    }), "primary"), fromSettings ? btn("Back to Settings", openGolfBackup) : btn("Back to stats", () => guard(showStats))));
}

// ---------- Milestones (F9) ----------
async function showMilestones() {
  const ms = milestones(await listRounds()).reverse();
  show(
    el("h1", { textContent: "Milestones" }),
    ms.length ? el("ul", { className: "list" }, ...ms.map((m) => el("li", { textContent: `${mText(m)}: ${shortDate(m.date)}, ${m.courseName} (${m.value})` })))
      : startWindow("No milestones yet"),
    bar(btn("Back to stats", () => guard(showStats), "primary")));
}

// ---------- Backup screen: What I track (F13) ----------
function renderTrack() {
  const t = tracking(S);
  $("track-putts").checked = t.trackPutts;
  $("track-fairways").checked = t.trackFairways;
  $("track-gps").checked = t.trackGps;
}
async function saveTrackSwitches() {
  try {
    await saveTrack({ trackPutts: $("track-putts").checked, trackFairways: $("track-fairways").checked, trackGps: $("track-gps").checked });
    S = await getSettings();
    $("track-status").textContent = "Saved.";
  } catch { $("track-status").textContent = "Couldn't save. Nothing was changed."; }
  renderTrack();
}
// Light / Dark / Auto: this phone only (theme.js applies it).
function drawThemeChoice() {
  let now = "light";
  try { now = localStorage.getItem(APP_ID + ":theme") ?? "light"; } catch { /* storage blocked: Light */ }
  $("theme-box").replaceChildren(...[["light", "Light"], ["auto", "Auto"], ["dark", "Dark"]].map(([v, t]) =>
    btn(t, () => { try { localStorage.setItem(APP_ID + ":theme", v); } catch { /* still applies for this visit */ } applyTheme(v); drawThemeChoice(); $("theme-box").querySelector('[aria-pressed="true"]')?.focus(); }, "", { "aria-pressed": String(now === v) })));
}
// Settings keeps the bottom tab bar (user, 2026-12-16); a tab tap leaves Settings first.
function settingsTabs(bar) {
  $("backup").querySelector(":scope > .settings-tabs")?.remove();
  bar.classList.add("settings-tabs");
  bar.addEventListener("click", (e) => { if (e.target.closest("button")) closeBackup(); }, true);
  $("backup").append(bar);
}
function openGolfBackup() {
  drawThemeChoice();
  renderTrack();
  $("track-status").textContent = "";
  openBackup();
  settingsTabs(tabBar("settings"));
}

(async () => {
  if (!(await initShell())) return;
  S = await getSettings();
  for (const id of ["track-putts", "track-fairways", "track-gps"]) $(id).onchange = saveTrackSwitches;
  window.addEventListener("shell-data-changed", async () => { S = await getSettings(); renderTrack(); showHome(); });
  $("clubs-btn").onclick = () => { closeBackup(); guard(() => showClubs("", true)); };
  showHome();
})();

// First-open tour (shell's showTour): three cards, then the Gemini key card (gemini.js) if no key is saved.
function tourCards() {
  return [
    { title: "Your scorecard, on your phone", text: "Tap Play to start a round and pick the course. Par fills in when it's known.",
      art: ["M20 20h160v110H20z", "M20 50h160M20 80h160M20 110h160M65 20v110M110 20v110M155 20v110", "!M132 53a12 12 0 1 0 0.1 0"] },
    { title: "Log a hole shot by shot", text: "Tap a hole on the card to open its page. Tap Mark spot where your ball is, pick the club and tap Hit, then tap where it landed. Tap any shot to change it; the score adds itself up.",
      art: ["M70 140c-20-45 10-80 40-105s45-30 38-30", "M150 8v26M150 8l16 6-16 6", "!M96 92a5 5 0 1 0 0.1 0", "!M132 40a5 5 0 1 0 0.1 0"] },
    { title: "See how you're playing", text: "Stats shows your average, putts, fairways and every hole you've played. It all stays on this phone.",
      art: ["M30 130h140", "M45 130V90M75 130V60M105 130V75", "!M135 130V40"] },
    keyTourCard()
  ].filter(Boolean);
}

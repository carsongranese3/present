// Training: what to work on and every day's exercises (showTraining), marking the exercises in a whole drill video
// (showMark), and grading a day's clips one after another (showSession). The sums are in drills.js.

const gradeWord = (g) => g ?? "not graded";
// A clip's mark in the book: filled diamond, red circle, or a dashed diamond while it isn't graded. The shapes are in index.html.
function gradeMark(grade) {
  const NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg"), use = document.createElementNS(NS, "use");
  s.setAttribute("viewBox", "0 0 40 40");
  s.setAttribute("aria-hidden", "true");
  s.setAttribute("class", "gm");
  use.setAttribute("href", grade === "Good" ? "#g-good" : grade === "Work on it" ? "#g-work" : "#g-none");
  s.append(use);
  return s;
}
// Tapping a clip's mark opens it: training clips on their day's page, anything else in the film room.
const openClip = (c, point = null) => guard(() => (SKILLS[c.type] ? showSession(c.date, c.id, point) : showRoom(c.id)));
const markButton = (c, name, grade, point = null) => btn("", () => openClip(c, point), "gmark", { "aria-label": `Open ${name}, ${gradeWord(grade)}` }, gradeMark(grade));

const DAYS_FIRST = 10;
let daysShown = DAYS_FIRST;

async function showTraining() {
  const [clips, media, points, settings] = await Promise.all([getAll("clip"), getAll("media"), loadPoints(), loadSettings()]);
  const filmed = new Set(media.filter((m) => m.video).map((m) => m.id)), days = trainingDays(clips);
  const focuses = focusOf(settings, clips, points), checkins = settings.checkins ?? [];
  const next = [...checkins].sort((a, b) => b.date.localeCompare(a.date)).find((c) => c.next);
  setTab(showTraining, "Training");

  const day = ({ date, clips: list, rows }) => {
    const left = list.filter((c) => !clipGrade(c)).length, clearable = list.filter((c) => filmed.has(c.id) && !c.star), kept = list.filter((c) => filmed.has(c.id) && c.star).length;
    const clear = async () => {
      if (!(await confirmBox(`Delete ${plural(clearable.length, "video")} from ${dayText(date)}? The grades and notes stay.${kept ? ` ${plural(kept, "starred video")} will stay too.` : ""}`, "Clear videos", "Keep them"))) return;
      try { await clearVideos(clearable.map((c) => c.id)); } catch { return reportSaveError(); }
      guard(showTraining);
    };
    return el("section", { className: "day" },
      el("header", {}, el("h2", { textContent: shortWeekday(date) }), el("span", { textContent: plural(list.length, "exercise") }),
        left ? el("span", { className: "left", textContent: `${left} not graded` }) : null,
        clearable.length ? btn("Clear videos", clear, "quiet", { "aria-label": `Clear videos from ${dayText(date)}` }) : null),
      ...rows.map((r) => {
        const graded = r.clips.map((c) => clipGrade(c)).filter(Boolean), good = graded.filter((g) => g === "Good").length;
        return el("div", { className: "skillrow" }, el("h3", { textContent: SKILLS[r.type] }),
          el("div", { className: "marksrow" }, ...r.clips.map((c, i) => markButton(c, `${SKILLS[r.type]} ${i + 1}`, clipGrade(c)))),
          el("span", { className: "sum", textContent: graded.length ? `Good ${good} of ${graded.length}` : "" }));
      }));
  };

  screen({},
    page("", head("Work on",
      clips.length ? btn("Change", () => changeSheet(focuses, { points, settings }), "quiet", { "aria-label": "Change what to work on" }) : null,
      focuses.length || checkins.length ? btn("Check in", () => checkinSheet(focuses, checkins)) : null),
      next ? el("p", { className: "next-time" }, el("strong", { textContent: "Next time " }), el("span", { className: "hand", textContent: next.next })) : null,
      focuses.length ? el("div", { className: "focuses" }, ...focuses.map((f) => focusEntry(f, { clips, points, settings }))) : noFocus(clips)),
    ...(clips.length || checkins.length ? [wire(), page("lower", ...days.slice(0, daysShown).map(day),
      days.length > daysShown ? btn("Earlier days", () => { daysShown += 30; guard(showTraining); }) : null,
      !days.length && clips.length ? emptyView("No exercises yet", addButton()) : null,
      ...drillFigures(clips, points, focuses, media),
      checkinList(checkins))] : []));
  drawTabs("Training");
  showSpace();
}

// ---------- Mark exercises: one long video in, one short clip per exercise out ----------

const PPS = 9;                    // the ruler: points across per second of video
const LEAST = 0.3;                // shorter than this is a slip of the finger
const LANES = 4;
// Lanes for marks that overlap: each goes in the first lane that is free when it starts.
function laneOf(marks) {
  const ends = [], lanes = new Map();
  for (const m of [...marks].sort((a, b) => a.a - b.a)) {
    let i = ends.findIndex((e) => e <= m.a);
    if (i < 0) i = ends.length < LANES ? ends.length : LANES - 1;
    ends[i] = m.b;
    lanes.set(m, i);
  }
  return lanes;
}
// One exercise from where it was started to now, whichever way the video was moved: { a, b, cut } or null if it is too short.
function exerciseSpan(from, to) {
  const a = Math.min(from, to), b = Math.max(from, to);
  return b - a < LEAST ? null : { a, b: Math.min(b, a + MAX_EXERCISE), cut: b - a > MAX_EXERCISE };
}
const clockText = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
// Marks not saved yet, kept in case the iPad closes the app: { "<file size>": [[skill, a, b], ...] }. Only the last few videos.
const DRAFTS = "markDrafts";
function readDraft(size) {
  try {
    const d = JSON.parse(lsGet(DRAFTS) ?? "{}")[size];
    return Array.isArray(d) ? d.filter((m) => Array.isArray(m) && typeof m[0] === "string" && Object.hasOwn(SKILLS, m[0]) && Number.isFinite(m[1]) && Number.isFinite(m[2]) && m[1] >= 0 && m[2] - m[1] >= LEAST && m[2] - m[1] <= MAX_EXERCISE + 1e-6).map(([skill, a, b]) => ({ skill, a, b })) : [];
  } catch { return []; }
}
function writeDraft(size, marks) {
  try {
    const all = JSON.parse(lsGet(DRAFTS) ?? "{}");
    delete all[size];
    const keep = Object.entries(all).slice(-4);
    lsSet(DRAFTS, JSON.stringify({ ...Object.fromEntries(keep), ...(marks.length ? { [size]: marks.map((m) => [m.skill, m.a, m.b]) } : {}) }));
  } catch { /* storage full: the marks are still on screen */ }
}

async function showMark(files) {
  const items = files.map((file) => ({ file, length: 0, error: "", marks: readDraft(file.size), open: new Map() }));   // open: skill -> where it was started
  const tags = { date: localDay(new Date(Math.min(Date.now(), files[0].lastModified || Date.now()))), setting: "practice", angle: null, note: null };
  let cur = items[0], skill = "block", picked = null, busy = false, gone = false, url = null, wanted = null, beat = 0;

  const video = el("video", { playsInline: true, preload: "auto", "aria-label": "The whole video" });
  const status = el("p", { role: "status", className: "status" });
  const at = () => wanted ?? video.currentTime;
  const seek = (t) => { wanted = clamp(t, 0, Math.max(0, cur.length - 0.05)); if (!video.seeking) video.currentTime = wanted; move(); };
  video.addEventListener("seeked", () => { if (wanted !== null && Math.abs(video.currentTime - wanted) > 0.02) video.currentTime = wanted; else wanted = null; move(); });
  video.addEventListener("loadedmetadata", () => { cur.length = Number.isFinite(video.duration) ? video.duration : 0; if (!cur.length) cur.error = "Couldn't read this video."; draw(); });
  video.addEventListener("error", () => { if (video.getAttribute("src")) { cur.error = "Couldn't read this video."; draw(); } });
  for (const n of ["play", "pause", "ended"]) video.addEventListener(n, () => { playBtn.show(!video.paused); cancelAnimationFrame(beat); if (!video.paused) tick(); });
  const tick = () => { move(); for (const [k, a] of cur.open) if (video.currentTime - a >= MAX_EXERCISE) finish(k); beat = requestAnimationFrame(tick); };
  const load = () => {
    if (url) URL.revokeObjectURL(url);
    video.pause();
    wanted = null;
    video.src = url = URL.createObjectURL(cur.file);
    video.load();
  };

  // --- marking ---
  const changed = () => { writeDraft(cur.file.size, cur.marks); draw(); };
  const start = () => { if (busy || cur.open.has(skill) || !cur.length) return; cur.open.set(skill, at()); status.textContent = ""; draw(); };
  const finish = (k = skill) => {
    if (busy || !cur.open.has(k)) return;
    const span = exerciseSpan(cur.open.get(k), at());
    cur.open.delete(k);
    if (!span) { status.textContent = "Too short, not marked."; return draw(); }
    picked = { skill: k, a: span.a, b: span.b, fresh: true };
    cur.marks.push(picked);
    status.textContent = span.cut ? `${SKILLS[k]} ended at 1 minute.` : "";
    changed();
    delete picked.fresh;
  };

  // --- the pieces, built once ---
  const playBtn = playButton(() => { if (video.paused) video.play().catch(() => {}); else video.pause(); });
  const startBtn = btn("Start", start, "mark-start"), endBtn = btn("End", () => finish(), "mark-end");
  const time = el("p", { className: "marktime" }), scrub = el("input", { type: "range", min: 0, step: "any", value: 0, "aria-label": "Whole video", oninput: () => seek(Number(scrub.value)) });
  const dots = el("div", { className: "dots", "aria-hidden": "true" }), strip = el("div", { className: "strip" }), ruler = el("div", { className: "ruler" }, strip, el("i", { className: "head-line" }));
  const skillBox = el("div", { className: "skills", role: "group", "aria-label": "Skill being marked" }), pickedBox = el("div", { className: "pickedmark" });
  const save = btn("Save", () => saveAll(), "primary"), which = el("div");
  let from = null;
  ruler.addEventListener("pointerdown", (e) => { if (e.button || e.target.closest("button")) return; ruler.setPointerCapture(e.pointerId); video.pause(); from = { x: e.clientX, t: at() }; });
  ruler.addEventListener("pointermove", (e) => { if (from) seek(from.t - (e.clientX - from.x) / PPS); });
  for (const n of ["pointerup", "pointercancel"]) ruler.addEventListener(n, () => { from = null; });

  // Every frame while it plays: only what moves.
  function move() {
    const t = at();
    scrub.value = t;
    scrub.setAttribute("aria-valuetext", `${clockText(t)} of ${clockText(cur.length)}`);
    time.replaceChildren(el("b", { textContent: clockText(t) }), ` of ${clockText(cur.length)}`);
    strip.style.transform = `translateX(${-t * PPS}px)`;
    for (const e of strip.querySelectorAll(".open")) { const a = Number(e.dataset.a); e.style.left = `${Math.min(a, t) * PPS}px`; e.style.width = `${Math.abs(t - a) * PPS}px`; }
  }
  function draw() {
    const total = items.reduce((n, it) => n + it.marks.length, 0), open = cur.open.has(skill);
    save.textContent = `Save ${plural(total, "clip")}`;
    save.disabled = busy || !total;
    scrub.max = cur.length || 1;
    scrub.disabled = busy || !cur.length;
    startBtn.disabled = busy || open || !cur.length;
    endBtn.disabled = busy || !open;
    keepFocus(() => {
      fill(which, items.length > 1 ? chips("Video", items.map((it, i) => [i, `Video ${i + 1}${it.marks.length ? ` (${it.marks.length})` : ""}`]), items.indexOf(cur), (i) => { if (items[i] === cur) return; cur = items[i]; picked = null; status.textContent = ""; load(); draw(); }, busy) : null);
      fill(skillBox, ...Object.entries(SKILLS).map(([k, name]) => {
        const n = items.reduce((sum, it) => sum + it.marks.filter((m) => m.skill === k).length, 0);
        return btn("", () => { skill = k; draw(); }, "skill", { "aria-pressed": k === skill, disabled: busy, "aria-label": `${name}, ${n} marked${cur.open.has(k) ? ", started" : ""}` },
          el("b", { textContent: name }), tallySvg(n), cur.open.has(k) ? el("span", { className: "going", textContent: "Started" }) : null, el("em", { textContent: String(n) }));
      }));
      fill(pickedBox, picked && cur.marks.includes(picked) ? el("b", { textContent: SKILLS[picked.skill] }) : null,
        picked && cur.marks.includes(picked) ? el("span", { className: "hand", textContent: `${clockText(picked.a)} to ${clockText(picked.b)}` }) : null,
        picked && cur.marks.includes(picked) ? btn("", () => { cur.marks.splice(cur.marks.indexOf(picked), 1); picked = cur.marks.at(-1) ?? null; changed(); }, "icon", { "aria-label": `Remove ${SKILLS[picked.skill]}, ${clockText(picked.a)}`, disabled: busy }, icon("close")) : null);
    });
    const names = Object.keys(SKILLS);
    fill(dots, ...cur.marks.map((m) => { const i = el("i"); i.style.left = `${(100 * m.a) / (cur.length || 1)}%`; i.style.width = `max(4px, ${(100 * (m.b - m.a)) / (cur.length || 1)}%)`; i.style.top = `${4 + names.indexOf(m.skill) * 9}px`; return i; }));
    const going = [...cur.open].map(([k, a]) => ({ skill: k, a, b: Infinity, open: true })), lanes = laneOf([...cur.marks, ...going]);
    strip.style.width = `${cur.length * PPS}px`;
    fill(strip, el("div", { className: "tape" }, ...Array.from({ length: Math.floor(cur.length / 20) + 1 }, (_, i) => { const b = el("b", { textContent: clockText(i * 20) }); b.style.left = `${i * 20 * PPS}px`; return b; })),
      ...[...lanes].map(([m, lane]) => {
        const text = el("span", { className: "hand", textContent: m.open || (m.b - m.a) * PPS > 85 ? SKILLS[m.skill] : SKILLS[m.skill][0] });   // a short one has room for its first letter only
        const e = m.open ? el("div", { className: "span open" }, text) : btn("", () => { picked = m; draw(); }, "span", { "aria-label": `${SKILLS[m.skill]}, ${clockText(m.a)} to ${clockText(m.b)}`, "aria-pressed": m === picked, disabled: busy }, text);
        e.classList.add(`lane${lane}`);
        if (m.fresh) e.classList.add("fresh");
        if (m.open) e.dataset.a = m.a;
        else { e.style.left = `${m.a * PPS}px`; e.style.width = `${(m.b - m.a) * PPS}px`; }
        return e;
      }));
    if (cur.error) status.textContent = cur.error;
    move();
  }

  async function saveAll() {
    if (busy) return;
    const unended = items.findIndex((it) => it.open.size);
    if (unended >= 0) { status.textContent = `End ${[...items[unended].open.keys()].map((k) => SKILLS[k].toLowerCase()).join(" and ")}${items.length > 1 ? ` in video ${unended + 1}` : ""} first.`; return; }
    busy = true;
    video.pause();
    draw();
    const total = items.reduce((n, it) => n + it.marks.length, 0);
    let done = 0, failed = 0, full = false;
    for (const it of items) {
      for (const m of [...it.marks].sort((a, b) => a.a - b.a)) {
        if (gone || full) break;
        status.textContent = `Saving ${done + failed + 1} of ${total}…`;
        try {
          await importClip(it.file, { start: m.a, end: m.b, speed: null, part: false }, { type: m.skill, ...tags });
          done++;
          it.marks.splice(it.marks.indexOf(m), 1);   // saved ones leave the list, so trying again never saves one twice
          writeDraft(it.file.size, it.marks);
        } catch (e) { if (isFull(e)) full = true; else failed++; }
      }
    }
    busy = false;
    if (gone) return;
    showSpace();
    if (!failed && !full) { daysShown = DAYS_FIRST; return guard(showTraining); }
    picked = null;
    draw();
    status.textContent = `${done} of ${total} saved. ${full ? "The iPad is full. Free some space, then save again." : `${plural(failed, "clip")} couldn't be saved.`}`;
  }
  const left = () => items.reduce((n, it) => n + it.marks.length + it.open.size, 0);   // a started one counts too
  const cancel = async () => {
    if (busy) return;
    if (left()) {
      if (!(await confirmBox(`Leave without saving ${plural(left(), "exercise")}?`, "Leave", "Stay"))) return;
      for (const it of items) writeDraft(it.file.size, []);
    }
    guard(lastTab);
  };

  const date = el("input", { id: "mark-date", type: "date", value: tags.date, max: localDay(), "aria-label": "Date", onchange: () => { if (date.value && date.value <= localDay()) tags.date = date.value; else date.value = tags.date; } });
  const where = el("select", { "aria-label": "Where", onchange: () => { tags.setting = where.value; } }, ...Object.entries(SETTINGS).map(([k, t]) => el("option", { value: k, textContent: t })));
  screen({ tabs: false, split: true, close: () => { gone = true; cancelAnimationFrame(beat); video.pause(); video.removeAttribute("src"); video.load(); if (url) URL.revokeObjectURL(url); } },
    page("upper", el("header", { className: "head" }, backButton(cancel), el("h1", { textContent: "Mark exercises", tabIndex: -1 }), date, where, save),
      el("div", { className: "spread" }, el("div", { className: "photo" }, video), el("div", { className: "box" }, skillBox, pickedBox))),
    wire(),
    page("lower marking", el("div", { className: "transport" }, playBtn, btn("", () => seek(at() - 1), "arrow", { "aria-label": "Back 1 second" }, icon("back")), btn("", () => seek(at() + 1), "arrow", { "aria-label": "Forward 1 second" }, icon("next")), time, el("div", { className: "startend" }, startBtn, endBtn)),
      status, which, el("div", { className: "whole" }, dots, scrub), ruler));
  roomKeys({ " ": () => playBtn.click(), ArrowLeft: (e) => seek(at() - (e.shiftKey ? 10 : 1)), ArrowRight: (e) => seek(at() + (e.shiftKey ? 10 : 1)), s: start, e: () => finish(), ...Object.fromEntries(Object.keys(SKILLS).map((k, i) => [i + 1, () => { skill = k; draw(); }])) });
  load();
  draw();
  for (const it of items) {   // the player and the cutter would disagree about a file like this
    const slowed = await hasSlowedParts(it.file).catch(() => false);
    if (gone) return;
    if (slowed) { it.error = MIXED.replace("clip", "video").replace("it can't be timed", "it can't be cut"); it.length = 0; it.marks = []; if (it === cur) { video.removeAttribute("src"); video.load(); draw(); } }
  }
}
// Pencil tally marks, in fives.
function tallySvg(n) {
  const NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path"), groups = Math.max(1, Math.ceil(n / 5));
  let d = "";
  for (let i = 0; i < n; i++) { const g = Math.floor(i / 5) * 44, k = i % 5; d += k < 4 ? `M${4 + g + k * 8} 4L${3 + g + k * 8} 28` : `M${g - 1} 24L${g + 33} 8`; }
  s.setAttribute("viewBox", `-2 0 ${groups * 44} 32`);
  s.setAttribute("preserveAspectRatio", "xMinYMid meet");
  s.setAttribute("class", "tallies");
  s.setAttribute("aria-hidden", "true");
  p.setAttribute("d", d);
  s.append(p);
  return s;
}

// ---------- Grade one day's clips ----------

// Taking a grade back also takes what was written with it, so that asks first.
const mayUngrade = async (clip, point) => !whyOf(clip, point) || confirmBox(`Remove this grade and "${whyOf(clip, point)}"?`, "Remove", "Keep");

const gradePoint = {};   // skill -> the point being graded, kept from clip to clip and day to day

async function showSession(date, id = null, point = null) {
  const [all, points, settings, medias] = await Promise.all([getAll("clip"), loadPoints(), loadSettings(), getAll("media")]);
  const day = trainingDays(all).find((d) => d.date === date);
  if (!day) return showTraining();
  let clips = day.rows.flatMap((r) => r.clips);   // the order on the page
  const focuses = focusOf(settings, all, points), numbers = new Map(day.rows.flatMap((r) => r.clips.map((c, i) => [c.id, `${SKILLS[r.type]} ${i + 1}`])));
  const byId = new Map(medias.map((m) => [m.id, m]));
  const pointsOf = (c) => { const { listed, gone } = pointNames(points, c.type, [c]); return [...listed, ...gone]; };
  const pointFor = (c) => {
    const names = pointsOf(c);
    if (!names.includes(gradePoint[c.type])) return focuses.find((f) => f.type === c.type && names.includes(f.point))?.point ?? names[0] ?? null;
    return gradePoint[c.type];
  };
  const grade = (c) => { const p = pointFor(c); return p === null ? null : clipGrade(c, p); };
  let cur = clips.find((c) => c.id === id) ?? clips.find((c) => !grade(c)) ?? clips[0], stage = null, opened = false, wantPlay = true;
  if (point && pointsOf(cur).includes(point)) gradePoint[cur.type] = point;

  const title = el("h1", { tabIndex: -1, textContent: shortWeekday(date) }), done = el("span", { className: "muted", role: "status" });
  const photo = el("div", { className: "photo" }), panel = el("div", { className: "box grading" }), rows = el("div", { className: "gradegrid" }), status = el("p", { role: "status", className: "status" });
  const playBtn = playButton(() => stage?.toggle());
  const scrub = el("input", { type: "range", min: 0, max: 1, value: 0, "aria-label": "Position", oninput: () => stage?.seek(Number(scrub.value)) });
  const update = () => {
    if (!opened) return;
    scrub.max = stage.frames.length - 1;
    scrub.value = stage.at;
    scrub.setAttribute("aria-valuetext", `Frame ${stage.at + 1} of ${stage.frames.length}`);
    playBtn.show(stage.playing);
  };

  const buttons = new Map();
  const paint = (c) => {
    const b = buttons.get(c.id), g = grade(c);
    b.replaceChildren(gradeMark(g));
    b.setAttribute("aria-label", `${numbers.get(c.id)}, ${gradeWord(g)}`);
    b.setAttribute("aria-current", c === cur ? "true" : "false");
  };
  const count = () => { done.textContent = `${clips.filter(grade).length} of ${clips.length} graded`; };
  const drawGrid = () => {
    fill(rows, ...day.rows.map((r) => el("div", { className: "skillrow" }, el("h2", { textContent: SKILLS[r.type] }), el("div", { className: "marksrow" }, ...r.clips.map((c) => {
      const b = btn("", () => open(c.id), "gmark");
      buttons.set(c.id, b);
      return b;
    })))));
    clips.forEach(paint);
    count();
  };

  // Everything that was typed or tapped is saved at once, for the clip it was meant for, wherever the page has moved on to.
  const save = async (clip, change) => {
    let out;
    try { out = await updateClip(clip.id, change); } catch { return; }
    if (!out) return;
    clips = clips.map((c) => (c.id === out.id ? out : c));
    all.splice(all.findIndex((c) => c.id === out.id), 1, out);
    if (cur.id === out.id) cur = out;
    if (stage?.clip.id === out.id) stage.clip = out;
    paint(out);
    count();
  };
  // why: left out, what was written stays with the new grade.
  const set = async (value, why = null) => {
    const clip = cur, p = pointFor(clip);
    await save(clip, (c) => setRating(c, p, value, why ?? whyOf(c, p)));
    if (cur.id === clip.id) drawPanel();
  };

  let gradedAt = -Infinity;   // the second half of a double tap doesn't take the grade back
  const choose = async (v) => {
    const clip = cur, p = pointFor(clip);
    if (p === null) return;
    if (clipGrade(clip, p) !== v) { gradedAt = performance.now(); return set(v); }
    if (performance.now() - gradedAt < DOUBLE_TAP || !(await mayUngrade(clip, p))) return;
    if (cur.id === clip.id) set(null);
  };

  function drawPanel() {
    keepFocus(() => {
      const names = pointsOf(cur), p = pointFor(cur), value = p === null ? null : clipGrade(cur, p), name = numbers.get(cur.id);
      const star = btn("", async () => { await save(cur, (c) => { c.star = !c.star; }); drawPanel(); }, "icon star", { "aria-label": "Keep for comparing", title: "Keep for comparing", "aria-pressed": cur.star }, icon(cur.star ? "starred" : "star"));
      const top = el("div", { className: "gradetop" }, el("span", { textContent: name }), star, btn("Film room", () => guard(() => showRoom(cur.id, { go: () => showSession(date, cur.id), name: shortWeekday(date) })), "quiet"));
      if (p === null) return fill(panel, top, el("p", { textContent: `No ${SKILLS[cur.type].toLowerCase()} points.` }), btn("Settings", openSettings));
      const pick = el("select", { className: "pointpick", "aria-label": "Point being graded", onchange: () => { gradePoint[cur.type] = pick.value; clips.forEach(paint); count(); drawPanel(); panel.querySelector(".pointpick").focus(); } }, ...names.map((n) => el("option", { value: n, textContent: cap(n) })));
      pick.value = p;
      const gradeBtn = (v) => btn("", () => choose(v), "grade", { "aria-pressed": value === v }, gradeMark(v), el("span", { textContent: v }));
      const clip = cur, why = el("input", { id: "why", type: "text", className: "pencil", maxLength: MAX_WHY, autocomplete: "off", disabled: !value, value: whyOf(cur, p),
        oninput: () => save(clip, (c) => { const v = ratingOf(c, p); if (v) setRating(c, p, v, why.value); }) });
      const used = usedReasons(all, cur.type, p).filter((r) => (!value || r.value === value) && r.why !== whyOf(cur, p));
      fill(panel, top, pick, el("div", { className: "grades", role: "group", "aria-label": "Grade" }, gradeBtn("Good"), gradeBtn("Work on it")),
        el("div", { className: "why" }, el("label", { htmlFor: "why", textContent: "What you saw" }), why),
        used.length ? el("div", { className: "used", role: "group", "aria-label": "Written before" }, ...used.map((r) => btn("", () => set(r.value, r.why), "reason", { "aria-label": `${r.value}: ${r.why}` }, gradeMark(r.value), el("span", { className: "hand", textContent: r.why })))) : null);
    });
  }

  function open(next) {
    const was = cur;
    cur = clips.find((c) => c.id === next) ?? cur;
    paint(was.id === cur.id ? cur : clips.find((c) => c.id === was.id));
    paint(cur);
    load();
    drawPanel();
  }
  async function load() {
    stage?.close();
    stage = null;
    opened = false;
    status.textContent = "";
    playBtn.show(false);
    const media = byId.get(cur.id), has = !!media?.video;
    for (const x of [playBtn, scrub, ...steps]) x.disabled = !has;
    if (!has) return fill(photo, media?.thumb ? el("img", { src: blobUrl(media.thumb), alt: "" }) : art("catcher"), el("p", { className: "novideo", textContent: "Video cleared" }));
    const mine = stage = makeStage(cur, media, update);
    fill(photo, mine.box);
    try {
      await mine.ready;
      if (stage !== mine) return;
      opened = true;
      update();
      if (wantPlay) mine.play();
    } catch { if (stage === mine) status.textContent = "Couldn't open this video."; }
  }
  const steps = [["Back one frame", "back", -1], ["Forward one frame", "next", 1]].map(([label, symbol, n]) => btn("", () => stage?.step(n), "arrow", { "aria-label": label }, icon(symbol)));
  // On to the next one that isn't graded on its point; once all are, simply the next.
  const next = () => {
    const i = clips.findIndex((c) => c.id === cur.id), after = [...clips.slice(i + 1), ...clips.slice(0, i)];
    open((after.find((c) => !grade(c)) ?? after[0] ?? cur).id);
  };

  screen({ tabs: false, split: true, close: () => stage?.close() },
    page("upper", el("header", { className: "head" }, backButton(() => guard(lastTab)), title, done),
      el("div", { className: "spread" }, el("div", { className: "filmstrip" }, photo, el("div", { className: "transport" }, playBtn, steps[0], scrub, steps[1])), panel)),
    wire(),
    page("lower", status, rows, btn("Next", next, "curl")));
  drawGrid();
  drawPanel();
  roomKeys({ " ": () => stage?.toggle(), ArrowLeft: (e) => stage?.step(e.shiftKey ? -10 : -1), ArrowRight: (e) => stage?.step(e.shiftKey ? 10 : 1), n: next, 1: () => grade(cur) !== "Good" && set("Good"), 2: () => grade(cur) !== "Work on it" && set("Work on it") });
  load();
}

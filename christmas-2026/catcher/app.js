// The app's frame and helpers, adding a throwdown or at-bat video, Throwdowns, Settings. Training is in training.js, the film room in room.js.

function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith("aria-") || k === "role" || k === "list" ? e.setAttribute(k, v) : (e[k] = v);
  e.append(...kids.filter((k) => k !== null && k !== undefined && k !== false));
  return e;
}
const btn = (text, onclick, className = "", props = {}, ...kids) => el("button", { type: "button", textContent: text, onclick, className, ...props }, ...kids);
const fill = (box, ...kids) => box.replaceChildren(...kids.filter((k) => k !== null && k !== undefined && k !== false));
const ICONS = {
  up: "M5 15l7-7 7 7", flat: "M5 12h14", down: "M5 9l7 7 7-7",
  plus: "M12 5v14M5 12h14", minus: "M5 12h14",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5",
  play: "M8 5l11 7-11 7z", pause: "M8 5v14M16 5v14", pin: "M5 5h14v14H5zM9 9h3v3H9z", draw: "M4 20l1-4L16 5l3 3L8 19zM14 7l3 3", compare: "M4 5h7v14H4zM13 5h7v14h-7z",
  back: "M15 5l-7 7 7 7", next: "M9 5l7 7-7 7", close: "M6 6l12 12M18 6L6 18",
  star: "M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z",
  gear: "M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM19 12c0-.5 0-.9-.1-1.3l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2.2-1.3L14 3h-4l-.4 2.4a7 7 0 0 0-2.2 1.3l-2.4-1-2 3.4 2 1.6a7 7 0 0 0 0 2.6l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2.2 1.3L10 21h4l.4-2.4a7 7 0 0 0 2.2-1.3l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.3z"
};
function icon(name) {
  const NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg"), path = document.createElementNS(NS, "path");
  s.setAttribute("viewBox", "0 0 24 24");
  s.setAttribute("aria-hidden", "true");
  path.setAttribute("d", ICONS[name === "starred" ? "star" : name]);
  if (name === "starred") path.setAttribute("fill", "currentColor");
  s.append(path);
  return s;
}
// Pick one: [[value, label], ...].
const chips = (label, options, picked, onPick, disabled = false) => el("div", { className: "chips", role: "group", "aria-label": label },
  ...options.map(([v, text]) => btn(text, () => onPick(v), "chip", { "aria-pressed": v === picked, disabled })));
// Redrawing a panel must not drop the keyboard's place: focus goes back to the button with the same words, or if that one
// is gone, to the first button in the same row, then in the same panel.
function keepFocus(redraw) {
  const key = (b) => b.textContent || b.getAttribute("aria-label"), had = document.activeElement, group = (b) => b.closest("[role=group]")?.getAttribute("aria-label");
  const [k, g] = had?.matches("button") ? [key(had), group(had)] : [], above = [];
  for (let e = had; k && e.parentElement; e = e.parentElement) above.push([e.parentElement, [...e.parentElement.children].indexOf(e)]);
  redraw();
  if (!k || had.isConnected) return;
  const scope = document.querySelector("dialog[open]") ?? document.querySelector("main"), first = (box) => box?.querySelector("button:not(:disabled)");
  const [panel, i] = above.find(([e]) => e.isConnected) ?? [scope, 0];
  ([...scope.querySelectorAll("button")].find((b) => key(b) === k && group(b) === g) ?? first(panel.children[i]) ?? first(panel) ?? scope.querySelector("h1"))?.focus();
}

const cap = (s) => s[0].toUpperCase() + s.slice(1);
const secs = (t, accuracy) => (t === null ? "–" : `${t.toFixed(2)} s ±${accuracy.toFixed(2)}`);
const dayText = (date) => new Date(date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
const clipLabel = (c) => `${TYPES[c.type].name}, ${dayText(c.date)}`;
// The second tap of a double tap can land on whatever a change just slid under the finger. Taps on box right after its
// last change (since() = performance.now() then) do nothing; the keyboard is never held up.
const DOUBLE_TAP = 400;
const calm = (box, since) => { box.addEventListener("click", (e) => { if (e.detail && performance.now() - since() < DOUBLE_TAP) { e.preventDefault(); e.stopPropagation(); } }, true); return box; };
const plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;

// ---------- Screens ----------

let urls = [], closeScreen = null, onKey = null;
let lastTab = null, lastName = "Training";   // the part of the app that Back goes to, and that a new video is for
const setTab = (fn, name) => { lastTab = fn; lastName = name; };
const blobUrl = (b) => { const u = URL.createObjectURL(b); urls.push(u); return u; };
document.addEventListener("keydown", (e) => onKey?.(e));

// A page of the book; wire() is the spiral between two of them.
const page = (cls, ...kids) => el("section", { className: `pg ${cls}`.trim() }, ...kids);
const wire = () => el("div", { className: "wire", "aria-hidden": "true" });

// split: two pages that fill the screen, the lower one scrolling by itself.
function screen({ tabs = true, split = false, close = null } = {}, ...kids) {
  closeScreen?.();
  closeScreen = close;
  onKey = null;
  $("tabs").hidden = !tabs;
  document.body.classList.toggle("with-tabs", tabs);
  document.body.classList.toggle("fitted", split);
  closeBackup();
  fill($("app"), ...kids);
  urls = urls.filter((u) => document.querySelector(`[src="${u}"]`) || URL.revokeObjectURL(u));   // keep only pictures still shown
  scrollTo(0, 0);
  $("app").querySelector("h1")?.focus({ preventScroll: true });
}
async function guard(fn) {
  try { await fn(); } catch { screen({}, page("", head("Something went wrong"), emptyView("Couldn't show this screen", el("div", { className: "row" }, btn("Back to Training", () => guard(showTraining), "primary"), btn("Settings", openSettings))))); drawTabs(lastName); }
}

// keepOpen: it holds typed words, so a tap outside doesn't close it, and leaving with changes asks first.
function sheet(title, body, { keepOpen = false } = {}) {
  const d = el("dialog", { className: "sheet", "aria-label": title });
  const close = () => d.close();
  const typed = () => JSON.stringify([...d.querySelectorAll("input, textarea")].map((i) => (i.type === "checkbox" ? i.checked : i.value)));
  const leave = async () => { if (typed() === before || await confirmBox("Leave without saving?", "Leave", "Keep editing")) close(); };
  d.setAttribute("closedby", keepOpen ? "closerequest" : "any");
  d.append(el("header", { className: "head" }, el("h2", { textContent: title }), btn(keepOpen ? "Cancel" : "Done", keepOpen ? leave : close, "quiet")), ...body(close));
  const before = typed();
  if (keepOpen) d.addEventListener("cancel", (e) => { if (e.target === d) { e.preventDefault(); leave(); } });
  d.addEventListener("click", (e) => { if (e.target === d && !keepOpen) close(); });   // tap outside, where closedby isn't supported
  d.addEventListener("close", () => {
    d.remove();
    // the button that opened it may have been redrawn while it was open
    if (document.activeElement === document.body) [...document.querySelectorAll("main .head button")].find((b) => b.textContent.startsWith(title))?.focus();
  });
  document.body.append(d);
  d.showModal();
}

// The page tabs along the bottom, Add video, and Settings.
// onAdd: what Add video does here, when that isn't starting something new.
function drawTabs(current, onAdd) {
  const tab = (name, fn) => btn(name, () => guard(fn), "tab", { "aria-current": name === current ? "page" : "false" });
  fill($("tabs"), tab("Training", showTraining), tab("Throwdowns", showThrowdowns), tab("At-bats", showAtBats),
    el("span", { className: "tabgap" }), addButton(onAdd),
    btn("", openSettings, "gearbtn", { "aria-label": "Settings", "aria-current": current === "Settings" ? "page" : "false" }, icon("gear")));
}
let addTo = null;   // the at-bat the next video belongs to, when it was asked for from one
const addVideo = (atbatId = null) => { addTo = atbatId; $("film-input").click(); };
const addButton = (onclick = () => addVideo()) => btn("Add video", onclick, "primary");
const head = (title, ...more) => el("header", { className: "head" }, el("h1", { textContent: title, tabIndex: -1 }), ...more);
// Back says where it goes.
const backButton = (onclick, to = lastName) => btn("", onclick, "back", { "aria-label": `Back to ${to}` }, icon("back"), el("span", { textContent: to }));
// An empty screen: the catcher, a line, and the way on.
const emptyView = (title, ...action) => el("div", { className: "empty" }, el("div", { className: "photo small" }, art("catcher")), el("h2", { textContent: title }), ...action);

let spaceDismissed = false;
async function showSpace(line) {
  const s = await space();
  if (line) line.textContent = s?.text ?? "";
  $("low-space").hidden = spaceDismissed || !s?.low;
}

// ---------- Clips ----------

const pitchCount = (n) => `${n} ${n === 1 ? "pitch" : "pitches"}`;
// The one thing a clip's card says in big letters. atbat: the at-bat logged for it, if any.
function clipSummary(c, atbat) {
  if (c.type === "throw" || c.type === "swing") {
    const time = clipTime(c), problem = (c.type === "throw" ? popTimes(c) : swingTime(c)).problem;
    return time ? [secs(time.value, time.accuracy), c.type === "swing" ? "foot down to contact" : ""] : [PROBLEMS[problem] ?? "Marks missing", "", true];
  }
  if (SKILLS[c.type]) {   // what to work on, not a score
    const work = c.ratings.filter((r) => r.value === "Work on it").map((r) => r.point);
    return [work.length ? `Work on ${work[0]}${work.length > 1 ? ` and ${work.length - 1} more` : ""}` : clipGrade(c) ?? "Not graded", "", true];
  }
  if (!atbat) return ["Not logged", "", true];
  return [atbat.pitches.length ? `${pitchCount(atbat.pitches.length)}, ${atbatResult(atbat).toLowerCase()}` : atbatResult(atbat), "", true];
}
function clipCard(c, media, onclick, atbat) {
  const [big, extra, words] = clipSummary(c, atbat), base = c.type === "throw" ? infoOf(c, "base") : null;
  return btn("", onclick, "card", {}, el("span", { className: "shot" }, media?.thumb ? el("img", { src: blobUrl(media.thumb), alt: "", loading: "lazy" }) : art("catcher", "noimg"),
    media?.video ? null : el("span", { className: "gone", textContent: "Video cleared" })),
    el("span", { className: "card-text" }, el("span", { className: "kind", textContent: TYPES[c.type].name + (base ? `, ${base} base` : "") }),
      el("strong", { textContent: big, className: words ? "words" : "" }), extra ? el("span", { textContent: extra }) : null,
      el("span", { className: "meta" }, el("span", { textContent: SETTINGS[c.setting] }), c.speed == null ? null : el("span", { textContent: `${Math.max(1, Math.round(c.duration * c.speed))} s long` }))));
}

// ---------- Tags and speed, shared by Add film and the film room ----------

const ANGLES = ["Behind the catcher", "First-base side", "Third-base side", "Pitcher's view", "Second base"];
// change(fn) is called with a function that edits a clip or the tags object.
function tagFields(c, change, { type: showType = true } = {}) {
  const type = el("select", { id: "tag-type", onchange: () => change((x) => { x.type = type.value; }) }, ...Object.entries(TYPES).map(([k, t]) => el("option", { value: k, textContent: t.name })));
  type.value = c.type;
  const date = el("input", { id: "tag-date", type: "date", value: c.date, required: true, max: localDay(), onchange: () => { if (date.value && date.value <= localDay()) change((x) => { x.date = date.value; }); } });
  const angle = el("input", { id: "tag-angle", type: "text", maxLength: 100, autocomplete: "off", list: "angles", value: c.angle ?? "", oninput: () => change((x) => { x.angle = angle.value.trim() || null; }) });
  const note = el("textarea", { id: "tag-note", rows: 2, maxLength: 5000, value: c.note ?? "", oninput: () => change((x) => { x.note = note.value.trim() || null; }) });
  const where = el("div"), drawWhere = (v) => fill(where, chips("Where", Object.entries(SETTINGS), v, (n) => { change((x) => { x.setting = n; }); keepFocus(() => drawWhere(n)); }));
  drawWhere(c.setting);
  const field = (text, input) => el("div", { className: "field" }, el("label", { htmlFor: input.id, textContent: text }), input);
  return el("div", { className: "fields" }, showType ? field("Type", type) : null, field("Date", date), where, field("Camera angle", angle), el("datalist", { id: "angles" }, ...ANGLES.map((v) => el("option", { value: v }))), field("Note", note));
}

// Real time is never assumed: with no pick the clip has no times. part: the user said only some of it is slowed.
const speedPicker = (speed, part, onPick) => [el("h2", { textContent: "Clip speed" }),
  chips("Clip speed", [...SPEEDS, ["part", "Part is slowed"]], part ? "part" : speed, (v) => (v === "part" ? onPick(null, true) : onPick(v === speed ? null : v, false))),
  // Photos hands over a slowed copy of a slo-mo video, real speed at its ends, and nothing in the file says so (T0).
  part ? el("p", { className: "check", role: "status", textContent: MIXED }) : speed !== 1 ? el("p", { className: "check", textContent: `Slo-mo? ${FIX_SLOWED}` }) : null];

// ---------- Add a throwdown or an at-bat ----------

// type: "throw" | "atbat". atbat: the id of an at-bat already logged that this video is for.
async function showAdd(files, type, atbat = null) {
  const items = files.map((file) => ({ file, frames: null, error: "", speed: null, part: false, start: 0, end: 0 }));
  const tags = { type, date: localDay(new Date(Math.min(Date.now(), files[0].lastModified || Date.now()))), setting: "practice", angle: null, note: null };
  let cur = items[0], busy = false, gone = false, url = null, wanted = null, until = null;

  const video = el("video", { playsInline: true, preload: "auto", "aria-label": "Preview" });
  const list = el("ul", { className: "picked" }), trim = el("div"), speedBox = el("div"), status = el("p", { role: "status", className: "status" });
  const save = btn("Save", () => saveAll(), "primary");
  const seek = (t) => { until = null; video.pause(); wanted = t; if (!video.seeking) { video.currentTime = t; wanted = null; } };
  video.addEventListener("seeked", () => { if (wanted !== null) { video.currentTime = wanted; wanted = null; } });
  video.addEventListener("timeupdate", () => { if (until !== null && video.currentTime >= until) { until = null; video.pause(); } });

  const load = () => {
    if (url) URL.revokeObjectURL(url);
    video.pause();
    wanted = until = null;
    video.src = url = URL.createObjectURL(cur.file);
    video.load();
  };
  const setWindow = (it, start, end, moved) => Object.assign(it, trimWindow(start, end, it.length, maxSeconds(tags.type), moved));

  function drawTrim() {
    if (!cur?.frames) { fill(trim, el("p", { textContent: cur?.error || "Reading…" })); return fill(speedBox); }
    const step = frameGap(cur.frames), kept = el("p", { className: "count" });
    const slider = (label, key) => {
      const out = el("output"), input = el("input", { type: "range", id: `trim-${key}`, min: 0, max: cur.length, step: "any", value: cur[key], disabled: busy, oninput: () => {
        setWindow(cur, key === "start" ? Number(input.value) : cur.start, key === "end" ? Number(input.value) : cur.end, key);
        sync();
        seek(Math.min(cur[key], cur.frames[cur.frames.length - 1]));
      } });
      input.addEventListener("keydown", (e) => {   // arrows: one frame, or ten with Shift
        const n = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
        if (!n) return;
        e.preventDefault();
        input.value = cur[key] + n * step * (e.shiftKey ? 10 : 1);
        input.oninput();
      });
      return { row: el("div", { className: "field" }, el("label", { htmlFor: input.id }, label + " ", out), input), set() { input.value = cur[key]; out.textContent = `${cur[key].toFixed(2)} s`; input.setAttribute("aria-valuetext", out.textContent); } };
    };
    const a = slider("Start", "start"), b = slider("End", "end");
    const sync = () => { a.set(); b.set(); kept.textContent = `${(cur.end - Math.max(0, ...cur.keys.filter((t) => t <= cur.start + 1e-6))).toFixed(1)} s kept`; };
    fill(trim, a.row, b.row, el("div", { className: "row tight" }, btn("Play", () => { video.currentTime = cur.start; until = cur.end; video.play().catch(() => {}); }), kept));
    sync();
    drawSpeed();
  }
  const drawSpeed = () => fill(speedBox, ...(type === "atbat" ? [] : cur.timing.mixed ? [el("p", { className: "check", textContent: MIXED })] : cur.timing.speed ? [] :
    speedPicker(cur.speed, cur.part, (v, part) => { cur.speed = v; cur.part = part; keepFocus(drawSpeed); })));
  function draw() {
    const ready = items.filter((x) => x.frames).length, reading = items.some((x) => !x.frames && !x.error);
    save.textContent = ready > 1 ? `Save ${ready} clips` : "Save clip";
    save.disabled = busy || reading || !ready;
    if (items.length === 1) return fill(list, items[0].error ? el("li", { textContent: items[0].error }) : null);
    fill(list, ...items.map((it, i) => el("li", {}, btn(`Video ${i + 1}`, () => { cur = it; load(); keepFocus(draw); drawTrim(); }, "chip", { "aria-pressed": it === cur, disabled: busy }),
      it.error ? el("span", { textContent: it.error }) : null,
      btn("", () => { items.splice(i, 1); if (cur === it) { cur = items[0]; load(); } draw(); drawTrim(); }, "icon", { "aria-label": `Leave out video ${i + 1}`, disabled: busy }, icon("close")))));
  }
  const setTags = (fn) => fn(tags);

  async function saveAll() {
    if (busy) return;
    busy = true;
    video.pause();
    draw(); drawTrim();
    const todo = items.filter((x) => x.frames), saved = [];
    let full = false;
    for (const it of todo) {
      if (gone) return;
      status.textContent = `Saving ${saved.length + 1} of ${todo.length}…`;
      try {
        saved.push(await importClip(it.file, it, { ...tags }));
        items.splice(items.indexOf(it), 1);
      } catch (e) {
        if (isFull(e)) { full = true; break; }
        it.frames = null;
        it.error = "Couldn't save this video.";
      }
    }
    busy = false;
    if (gone) return;
    showSpace();
    if (!items.length) {
      if (type === "throw") return guard(saved.length === 1 ? () => showRoom(saved[0].id) : showThrowdowns);
      const at = atbat && await get("atbat", atbat);
      if (at) await saveAtBat(setVideo(at, saved[0].id)).catch(reportSaveError);
      return guard(at ? () => showAtBat(atbat) : saved.length === 1 ? () => showAtBat(null, saved[0]) : showAtBats);
    }
    if (!items.includes(cur)) { cur = items[0]; load(); }
    draw(); drawTrim();
    status.textContent = `${saved.length} of ${todo.length} saved.${full ? " The iPad is full. Free some space, then save again." : ""}`;
  }
  const cancel = async () => { if (!busy && await confirmBox(`Leave without saving ${plural(items.length, "video")}?`, "Leave", "Stay")) guard(lastTab); };

  screen({ tabs: false, split: true, close: () => { gone = true; video.pause(); video.removeAttribute("src"); video.load(); if (url) URL.revokeObjectURL(url); } },
    page("upper", el("header", { className: "head" }, backButton(cancel), el("h1", { textContent: type === "throw" ? "Add a throwdown" : "Add an at-bat", tabIndex: -1 }), save),
      el("div", { className: "spread" }, el("div", { className: "photo" }, video), el("div", { className: "box" }, list, trim))),
    wire(),
    page("lower", status, speedBox, tagFields(tags, setTags, { type: false })));
  load(); draw(); drawTrim();

  for (const it of [...items]) {
    try {
      if (await hasSlowedParts(it.file)) it.error = MIXED.replace("clip", "video");
      else {
        const frames = await readFrames(it.file, it.keys = []);
        it.timing = judgeTiming(frames);
        it.length = lengthOf(frames);
        setWindow(it, 0, it.length, "start");
        it.frames = frames;
      }
    } catch { it.error = "Couldn't read this video."; }
    if (gone) return;
    draw();
    if (it === cur) drawTrim();
  }
}

// ---------- Throwdowns ----------

// Transfer and throw as one bar: pencil hatching, then plain ink.
function splitBar(transfer, thrown, scale) {
  const a = el("i", { className: "tr" }), b = el("i", { className: "th" });
  a.style.width = `${(100 * transfer) / scale}%`;
  b.style.width = `${(100 * thrown) / scale}%`;
  return el("span", { className: "split", "aria-hidden": "true" }, a, b);
}

async function showThrowdowns() {
  const [clips, media] = await Promise.all([getAll("clip"), getAll("media")]);
  const byId = new Map(media.map((m) => [m.id, m])), { groups, rest } = popGroups(clips), history = throwHistory(clips);
  const newest = (a, b) => byWhen(b.clip, a.clip);
  const scale = Math.max(2.5, ...groups.flatMap((g) => g.throws.map((x) => x.times.pop)));
  const usuals = new Map(history.map((x) => [x.clip.id, x.usual]));
  // One throw: its pop time, then how each part was from the usual; before there is a usual, the parts themselves.
  const row = ({ clip, times, problem }) => {
    const usual = usuals.get(clip.id);
    const parts = problem ? [el("strong", { textContent: PROBLEMS[problem] })] : [["Transfer", "transfer"], ["Throw", "throw"]].map(([name, k]) => {
      if (!usual) return el("span", { textContent: `${name} ${secs(times[k], times.accuracy)}` });
      const v = versus(times[k], usual[k], times.accuracy);
      return el("span", { className: `vs ${v.word}` }, icon(v.word === "slower" ? "down" : v.word === "quicker" ? "up" : "flat"), el("span", { textContent: versusText(name, v) }));
    });
    return el("li", {}, btn("", () => guard(() => showRoom(clip.id)), "throw", {},
      byId.get(clip.id)?.thumb ? el("img", { src: blobUrl(byId.get(clip.id).thumb), alt: "", loading: "lazy" }) : art("throw", "noimg"),
      el("span", { className: "card-text" }, el("span", { className: "muted", textContent: [shortWeekday(clip.date), infoOf(clip, "result")].filter(Boolean).join(", ") }), ...parts,
        problem || times.transfer < 0 ? null : splitBar(times.transfer, times.throw, scale),
        times.check ? el("span", { className: "check", textContent: "Check the marks" }) : null),
      problem ? null : el("span", { className: "poptime" }, el("b", { className: "hand", textContent: times.pop.toFixed(2) }), el("small", { textContent: `s ±${times.accuracy.toFixed(2)}` }))));
  };
  const numbers = (list) => el("dl", { className: "usual" }, ...list.map(([k, v]) => el("div", {}, el("dt", { textContent: k }), el("dd", { textContent: v }))));
  setTab(showThrowdowns, "Throwdowns");
  const any = groups.length || rest.length;
  screen({},
    page("", head("Throwdowns"),
      any ? el("div", { className: "usuals" }, ...groups.map((g) => {
        const usual = usualOf([...g.throws].sort((a, b) => byWhen(a.clip, b.clip)));
        return el("section", {}, el("h2", { textContent: `${g.base} base, ${SETTINGS[g.setting].toLowerCase()}` }),
          usual ? numbers([["Usual transfer", secs(usual.transfer, g.accuracy)], ["Usual throw", secs(usual.throw, g.accuracy)]])
            : el("p", { className: "muted", textContent: `Usual times after 3 throws. ${g.throws.length} so far.` }));
      })) : null,
      any && !groups.length ? el("p", { className: "muted", textContent: "No timed throws yet." }) : null,
      any ? null : emptyView("No throwdowns yet", addButton())),
    ...(any ? [wire(), page("lower",
      rest.length ? el("section", { className: "popgroup" }, el("h2", { textContent: "Not finished" }), el("ul", { className: "throws" }, ...rest.sort(newest).map(row))) : null,
      ...groups.map((g) => el("section", { className: "popgroup" }, el("h2", { textContent: `${g.base} base, ${SETTINGS[g.setting].toLowerCase()}` }), el("ul", { className: "throws" }, ...g.throws.sort(newest).map(row)))),
      ...throwFigures(clips, media))] : []));
  drawTabs("Throwdowns");
  showSpace();
}

// ---------- Settings ----------

// The checklist points. Old ratings keep the words they were given, whatever happens to the list.
let pointsAt = -DOUBLE_TAP;   // when the points last changed
async function drawPoints(points) {
  points ??= await loadPoints();
  const box = $("points-box"), status = $("points-status");
  const change = async (next, say, undo = null) => {
    let saved;
    try { saved = await savePoints(next); } catch { return; }
    await drawPoints(saved);
    pointsAt = performance.now();
    fill(status, say, undo ? btn("Undo", () => change(undo, "Put back."), "quiet") : null);
    if (document.activeElement === $("set-points")) status.querySelector("button")?.focus({ preventScroll: true });
    if (document.activeElement === document.body) $("set-points").focus({ preventScroll: true });   // Undo had it, and is gone
  };
  const had = document.activeElement?.id;
  fill(box, ...Object.entries(SKILLS).flatMap(([type, skill]) => {
    const mine = points.filter((p) => p.type === type);
    const clean = (input, was) => {
      const name = input.value.trim().slice(0, 100);
      if (name && name !== was && mine.some((p) => p.name === name)) { status.textContent = `"${name}" is already on the ${skill.toLowerCase()} list.`; return null; }
      return name;
    };
    const add = el("input", { type: "text", id: `point-${type}-new`, maxLength: 100, autocomplete: "off", "aria-label": `New ${skill.toLowerCase()} point` });
    const submit = () => {
      const name = clean(add, null);
      if (!name) return add.focus();
      if (mine.length >= MAX_POINTS) { status.textContent = `${MAX_POINTS} points is the most for one skill.`; return; }
      add.value = "";
      add.focus();
      change([...points, { type, name }], `Added "${name}".`);
    };
    add.addEventListener("keydown", (e) => { if (e.key === "Enter") submit(); });
    return [el("h3", { textContent: skill }), el("ul", { className: "points" }, ...mine.map((p, i) => {
      const input = el("input", { type: "text", id: `point-${type}-${i}`, value: p.name, maxLength: 100, autocomplete: "off", "aria-label": `${skill} point ${i + 1}`, onchange: () => {
        const name = clean(input, p.name);
        if (!name) { input.value = p.name; return; }
        if (name !== p.name) change(points.map((x) => (x === p ? { type, name } : x)), `Renamed to "${name}".`, points);
      } });
      return el("li", {}, input, btn("", () => change(points.filter((x) => x !== p), `Removed "${p.name}".`, points), "icon", { "aria-label": `Remove ${p.name}` }, icon("close")));
    })), el("div", { className: "addpoint" }, add, btn("Add", submit, "", { "aria-label": `Add ${skill.toLowerCase()} point` }))];
  }));
  if (had?.startsWith("point-")) ($(had) ?? box.querySelector(`[id^="${had.slice(0, had.lastIndexOf("-"))}"]`))?.focus();
  else if (had === "" && document.activeElement === document.body) $("set-points").focus();
}

// ---------- Ink color ----------

function drawInk() {
  const now = wornInk(), box = $("ink-box");
  if (!box.children.length) box.append(...Object.entries(INKS).map(([id, name]) => {
    const b = btn("", () => { try { localStorage.setItem(APP_ID + ":ink", id); } catch { return reportSaveError(); } applyTheme(); drawInk(); }, "swatch", {}, el("span", { className: "dot", "aria-hidden": "true" }), el("span", { textContent: name }));
    b.dataset.ink = id;
    return b;
  }));
  for (const b of box.children) b.setAttribute("aria-pressed", b.dataset.ink === now);
}

function drawTheme() {
  fill($("theme-box"), ...chips("Look", [["light", "Light"], ["auto", "Auto"], ["dark", "Dark"]], lsGet("theme") ?? "light", (v) => { lsSet("theme", v); applyTheme(v); keepTheme(); }).children);
}
const keepTheme = () => { const i = [...$("theme-box").children].indexOf(document.activeElement); drawTheme(); $("theme-box").children[i]?.focus(); };

let batches = [], batchAt = 0;
async function loadBatches() {   // built before the tap: the share sheet must open straight from it
  const [clips, media] = await Promise.all([getAll("clip"), getAll("media")]);
  batches = clipBatches(clips.sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt)), new Map(media.map((m) => [m.id, m])));
  batchAt = 0;
  drawBatches();
}
function drawBatches() {
  $("clips-save").disabled = !batches.length;
  $("clips-save").textContent = batchAt && batchAt < batches.length ? `Save the next ${plural(batches[batchAt].length, "clip")}` : "Save clips to Files";
}
async function saveBatch() {
  if (batchAt >= batches.length) batchAt = 0;
  const files = batches[batchAt], say = (t) => { $("clips-status").textContent = t; };
  $("clips-save").disabled = true;
  let r;
  try { r = await shareFile(files); } catch { r = "failed"; }
  if (r === "unsupported") {
    for (const f of files) {
      const a = el("a", { href: URL.createObjectURL(f), download: f.name });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      await new Promise((ok) => setTimeout(ok, 250));
    }
  }
  if (r === "failed") say("Couldn't save them. Try again.");
  else if (r === "cancelled") say("");
  else {
    batchAt++;
    say(`${batches.slice(0, batchAt).flat().length} of ${plural(batches.flat().length, "clip")} saved.`);
  }
  drawBatches();
}
async function bringClipsBack(files) {
  const n = { matched: 0, here: 0, unknown: 0, wrong: 0, full: 0, failed: 0 };
  $("clips-back").disabled = true;
  for (const [i, f] of files.entries()) {
    $("clips-status").textContent = `Checking ${i + 1} of ${files.length}…`;
    const r = await bringBack(f).catch(() => "failed");
    n[r]++;
    if (r === "full") break;
  }
  $("clips-status").textContent = [`${plural(n.matched, "clip")} brought back.`, n.here && `${n.here} already here.`, n.unknown && `${n.unknown} didn't match a clip in this app.`,
    n.wrong && `${n.wrong} had the right name but a different video.`, n.failed && `${n.failed} couldn't be read.`, n.full && "The iPad is full; the rest were not brought back."].filter(Boolean).join(" ");
  $("clips-back").disabled = false;
  renderBackupScreen();
  loadBatches();
  refreshUnder();
}

function openSettings() {
  drawTabs("Settings");
  $("clips-status").textContent = "";
  drawTheme();
  drawInk();
  openBackup();
  drawPoints().catch(() => {});
  loadBatches().catch(() => {});
}
// Redraw the screen under Settings without leaving Settings.
async function refreshUnder() {
  const inSettings = !$("backup").hidden;
  if ($("tabs").hidden && !inSettings) return;
  await guard(lastTab);
  if (inSettings) { drawTabs("Settings"); $("app").hidden = true; $("backup").hidden = false; }
}

function tourCards() {
  return [
    { title: "Training", text: "Add a video of a whole drill. Tap Start and End on each exercise, and each one is kept as its own short clip.", art: ["M25 35h150v80H25zM45 35v80M155 35v80", "!M70 75l12 12 22-24M115 75l12 12 22-24"] },
    { title: "Grade it", text: "Tap any mark to open its clip. Say Good or Work on it, and what you saw. What needs work comes to the top.", art: ["M60 75l25-25 25 25-25 25z", "!M130 52c-16 0-22 11-20 23s14 20 27 16 16-22 7-31-17-7-22 0"] },
    { title: "Time a throw", text: "Step to the frame, then mark Catch, Release and Tag to get the pop time. If the app can't tell how fast a video plays, pick its speed first.", art: ["M100 125l-50-50 50-50 50 50z", "!M100 120V35M90 47l10-12 10 12"] },
    { title: "Log an at-bat", text: "After the game, tap what each pitch was while the video plays. Tap a pitch later to jump back to it. No video is fine too.", art: ["M40 40h50v34H40zM110 40h50v34h-50zM40 86h50v34H40z", "!M118 103l12 12 24-26"] },
    { title: "Keep your clips", text: "Everything stays on this iPad, except pictures you send for AI notes. In Settings, Save clips to Files makes copies of the videos.", art: ["M35 45h45l12 14h73v65H35z", "!M100 74v32M86 93l14 14 14-14"] },
    keyTourCard()
  ].filter(Boolean);
}

(async () => {
  if (!(await initShell())) return;
  const picker = el("input", { type: "file", id: "film-input", accept: VIDEO_ACCEPT, multiple: true, hidden: true, onchange: () => {
    const files = [...picker.files];
    picker.value = "";
    const at = addTo;
    addTo = null;
    if (files.length) guard(() => (lastTab === showThrowdowns ? showAdd(files, "throw") : lastTab === showAtBats ? showAdd(files, "atbat", at) : showMark(files)));
  } });
  document.body.append(picker);
  for (const id of ["points-box", "points-status"]) calm($(id), () => pointsAt);
  $("clips-save").onclick = () => saveBatch();
  $("clips-back").onclick = () => $("clips-input").click();
  $("clips-input").onchange = () => { const files = [...$("clips-input").files]; $("clips-input").value = ""; if (files.length) bringClipsBack(files); };
  $("cleared-btn").onclick = () => { openSettings(); $("import-input").click(); };
  $("low-space").querySelector("button").addEventListener("click", () => { spaceDismissed = true; });
  addEventListener("shell-data-changed", () => { refreshUnder(); if (!$("backup").hidden) { loadBatches(); drawPoints().catch(() => {}); } });
  guard(showTraining);
})();

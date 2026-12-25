// Film room: the player (makeStage), the frame wheel, drawings, one clip (showRoom) and two side by side (showCompare).
// Uses the small UI helpers in app.js (el, btn, chips, screen, ...), which are only called once a screen opens.

const WHEEL_PX = 12;   // drag distance per frame
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const nearest = (frames, t) => {   // the frame on screen at time t
  let lo = 0, hi = frames.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (frames[m] <= t + 1e-4) lo = m; else hi = m - 1; }
  return lo;
};

// ---------- Drawings: one list of SVG paths, used on screen and in stills ----------

const px = (p, w, h) => [p[0] * w, p[1] * h];
function drawPaths({ tool, points }, w, h) {
  const [a, b, c] = points.map((p) => px(p, w, h));
  const line = (...ps) => "M" + ps.map((p) => p.map((n) => n.toFixed(1)).join(" ")).join("L");
  if (points.length < 2) return [];
  if (tool === "circle") {
    const r = Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1]));
    return [`M${a[0] - r} ${a[1]}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`];
  }
  if (tool === "arrow") {
    const dir = Math.atan2(b[1] - a[1], b[0] - a[0]), len = Math.max(w, h) / 30;
    const wing = (s) => [b[0] - len * Math.cos(dir + s), b[1] - len * Math.sin(dir + s)];
    return [line(a, b), line(wing(0.5), b, wing(-0.5))];
  }
  return [tool === "angle" && c ? line(a, b, c) : line(a, b)];
}
// Degrees at the middle point, measured on the real picture shape.
function angleOf(points, w, h) {
  const [a, b, c] = points.map((p) => px(p, w, h));
  const d = Math.abs(Math.atan2(a[1] - b[1], a[0] - b[0]) - Math.atan2(c[1] - b[1], c[0] - b[0])) * 180 / Math.PI;
  return Math.round(d > 180 ? 360 - d : d);
}
const DRAW_BACK = "#000", DRAW_INK = "#FFD400";   // yellow over black reads on grass, dirt and gear

function paintDraws(svgBox, draws, w, h) {
  const NS = "http://www.w3.org/2000/svg", out = [], u = Math.max(w, h);
  const add = (tag, attrs, text) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text) e.textContent = text; out.push(e); };
  svgBox.setAttribute("viewBox", `0 0 ${w} ${h}`);
  for (const d of draws) {
    for (const [color, width] of [[DRAW_BACK, u / 110], [DRAW_INK, u / 190]])
      for (const path of drawPaths(d, w, h)) add("path", { d: path, fill: "none", stroke: color, "stroke-width": width, "stroke-linecap": "round", "stroke-linejoin": "round" });
    if (d.points.length < DRAW_POINTS[d.tool]) for (const p of d.points) { const [cx, cy] = px(p, w, h); add("circle", { cx, cy, r: u / 110, fill: DRAW_INK, stroke: DRAW_BACK, "stroke-width": u / 400 }); }
    if (d.tool === "angle" && d.points.length === 3) {
      const [x, y] = px(d.points[1], w, h);
      add("text", { x: x + u / 60, y: y - u / 60, "font-size": u / 28, "font-weight": 700, fill: DRAW_INK, stroke: DRAW_BACK, "stroke-width": u / 220, "paint-order": "stroke" }, `${angleOf(d.points, w, h)}°`);
    }
  }
  svgBox.replaceChildren(...out);
}

async function stillOf(video, draws) {
  const w = video.videoWidth, h = video.videoHeight, c = document.createElement("canvas"), u = Math.max(w, h), g = c.getContext("2d");
  c.width = w; c.height = h;
  g.drawImage(video, 0, 0, w, h);
  g.lineCap = g.lineJoin = "round";
  for (const d of draws) {
    for (const [color, width] of [[DRAW_BACK, u / 110], [DRAW_INK, u / 190]]) {
      g.strokeStyle = color; g.lineWidth = width;
      for (const path of drawPaths(d, w, h)) g.stroke(new Path2D(path));
    }
    if (d.tool === "angle") {
      const [x, y] = px(d.points[1], w, h), at = [`${angleOf(d.points, w, h)}°`, x + u / 60, y - u / 60];
      g.font = `700 ${u / 28}px system-ui, sans-serif`; g.strokeStyle = DRAW_BACK; g.lineWidth = u / 220; g.fillStyle = DRAW_INK;
      g.strokeText(...at); g.fillText(...at);
    }
  }
  return toJpeg(c, 0.92);
}

// ---------- Player ----------

// One clip's picture with exact frame steps, zoom and drawings. onChange runs whenever the frame or play state changes.
function makeStage(clip, media, onChange = () => {}) {
  const video = el("video", { playsInline: true, preload: "auto", disablePictureInPicture: true });
  video.setAttribute("aria-label", clipLabel(clip));
  const over = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  over.setAttribute("aria-hidden", "true");
  const pic = el("div", { className: "pic" }, video, over), box = el("div", { className: "stage" }, pic);
  const url = URL.createObjectURL(media.video), off = new AbortController();
  const s = { box, video, frames: [], at: 0, playing: false, clip, tool: null, draft: null, scale: 1, x: 0, y: 0, onDraw: null, onPoint: null, onLeave: null };
  let seeking = null, dead = false;

  const time = () => s.frames[s.at] ?? 0;
  s.time = time;
  s.drawsHere = () => s.clip.draws.filter((d) => nearest(s.frames, d.t) === s.at);
  s.paint = () => {
    if (video.videoWidth) paintDraws(over, s.playing ? [] : s.drawsHere().concat(s.draft ?? []), video.videoWidth, video.videoHeight);
    pic.style.transform = `translate(${s.x}px, ${s.y}px) scale(${s.scale})`;
  };
  const changed = () => { s.paint(); onChange(s); };

  const showFrame = (i) => new Promise((resolve) => {
    const next = s.frames[i + 1] ?? s.frames[i] + frameGap(s.frames);
    const done = () => { clearTimeout(late); video.removeEventListener("seeked", done); resolve(); };
    const late = setTimeout(done, 2000);
    video.addEventListener("seeked", done);
    video.currentTime = (s.frames[i] + next) / 2;   // the middle of the frame, so rounding can't land on a neighbor
  });
  // While one seek runs, later ones only move the target, so a fast wheel never queues up.
  const chase = async () => { for (let shown = -1; shown !== s.at && !dead;) { shown = s.at; await showFrame(shown); } };
  s.seek = (i) => {
    if (!s.frames.length) return Promise.resolve();
    if (s.playing) stop();
    s.at = clamp(Math.round(i), 0, s.frames.length - 1);
    s.draft = null;
    changed();
    return (seeking ??= chase().finally(() => { seeking = null; }));
  };
  s.step = (n) => s.seek(s.at + n);

  const follow = (_, meta) => {
    if (!s.playing) return;
    s.at = nearest(s.frames, meta?.mediaTime ?? video.currentTime);
    onChange(s);
    watch();
  };
  const watch = () => (video.requestVideoFrameCallback ? video.requestVideoFrameCallback(follow) : requestAnimationFrame(() => follow()));
  const stop = () => { s.playing = false; video.pause(); };
  s.pause = () => (s.playing ? s.seek(s.at) : Promise.resolve());   // seek lands exactly on the frame that was showing
  s.play = async () => {
    if (s.playing || !s.frames.length) return;
    if (s.at >= s.frames.length - 1) await s.seek(0);
    await seeking;
    s.playing = true;
    s.draft = null;
    changed();
    watch();
    try { await video.play(); }
    catch { video.muted = true; try { await video.play(); } catch { if (s.playing) s.pause(); } }   // iOS may refuse sound after a wait
  };
  s.toggle = () => (s.playing ? s.pause() : s.play());
  // Speed is of real life: a clip that plays at a quarter is sped back up for 1. Unknown speed plays as the file does.
  s.setSpeed = (n) => { video.playbackRate = clamp(n / (clip.speed ?? 1), 0.0625, 16); };
  video.addEventListener("ended", () => { if (s.playing) s.seek(s.frames.length - 1); });
  video.addEventListener("pause", () => { if (s.playing && !video.ended) s.pause(); });   // paused by the iPad (a call, another app)

  // The picture box is the video's own shape, so drawings and zoom line up with it.
  const fit = () => {
    const w = video.videoWidth, h = video.videoHeight, W = box.clientWidth, H = box.clientHeight;
    if (!w || !W) return;
    const k = Math.min(W / w, H / h);
    pic.style.width = `${w * k}px`;
    pic.style.height = `${h * k}px`;
    s.zoom(s.scale);
  };
  s.zoom = (scale, cx = 0, cy = 0) => {   // cx, cy: the point to hold still, from the box's center
    const n = clamp(scale, 1, 8), k = n / s.scale;
    s.x = cx - (cx - s.x) * k;
    s.y = cy - (cy - s.y) * k;
    s.scale = n;
    const mx = Math.max(0, (pic.clientWidth * n - box.clientWidth) / 2), my = Math.max(0, (pic.clientHeight * n - box.clientHeight) / 2);
    s.x = clamp(s.x, -mx, mx);
    s.y = clamp(s.y, -my, my);
    changed();
  };
  const sizes = new ResizeObserver(fit);
  sizes.observe(box);
  video.addEventListener("loadedmetadata", fit);

  // One finger pans or draws, two pinch.
  const fingers = new Map();
  const center = (p) => { const r = box.getBoundingClientRect(); return [p[0] - r.left - r.width / 2, p[1] - r.top - r.height / 2]; };
  const spot = (e) => { const r = pic.getBoundingClientRect(); return [clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)]; };
  let pinched = false;
  box.addEventListener("pointerdown", (e) => {
    if (e.button || !s.frames.length) return;
    box.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size > 1) { pinched = true; if (s.tool !== "angle") s.draft = null; return s.paint(); }
    pinched = false;
    if (s.draft?.keys) s.draft = null;   // a finger takes over from the keyboard
    if (s.tool && s.tool !== "angle") { if (s.playing) s.pause(); s.draft = { tool: s.tool, t: time(), points: [spot(e), spot(e)] }; }
  });
  box.addEventListener("pointermove", (e) => {
    const was = fingers.get(e.pointerId), is = [e.clientX, e.clientY];
    if (!was) return;
    if (fingers.size === 2) {
      const other = [...fingers].find(([id]) => id !== e.pointerId)[1], mid = (p) => center([(p[0] + other[0]) / 2, (p[1] + other[1]) / 2]);
      const far = (p) => Math.max(20, Math.hypot(p[0] - other[0], p[1] - other[1])), [a, b] = [mid(was), mid(is)];
      s.x += b[0] - a[0];
      s.y += b[1] - a[1];
      s.zoom(s.scale * far(is) / far(was), ...b);
    } else if (s.draft && s.tool !== "angle") { s.draft.points[1] = spot(e); s.paint(); }
    else if (!s.tool && s.scale > 1) { s.x += is[0] - was[0]; s.y += is[1] - was[1]; s.zoom(s.scale); }
    fingers.set(e.pointerId, is);
  });
  const lift = (e) => {
    if (!fingers.delete(e.pointerId)) return;
    if (pinched || e.type === "pointercancel") { if (s.tool !== "angle") s.draft = null; return s.paint(); }
    if (s.tool === "angle") {
      if (s.playing) s.pause();
      s.draft ??= { tool: "angle", t: time(), points: [] };
      s.draft.points.push(spot(e));
      if (s.draft.points.length < 3) return s.paint();
    }
    const d = s.draft;
    s.draft = null;
    const r = pic.getBoundingClientRect();
    if (d && (d.tool === "angle" || Math.hypot((d.points[1][0] - d.points[0][0]) * r.width, (d.points[1][1] - d.points[0][1]) * r.height) > 8)) s.onDraw?.(d);
    s.paint();
  };
  box.addEventListener("pointerup", lift);
  box.addEventListener("pointercancel", lift);
  box.addEventListener("wheel", (e) => {   // trackpad pinch arrives as ctrl + wheel
    if (!e.ctrlKey) return;
    e.preventDefault();
    s.zoom(s.scale * Math.exp(-e.deltaY / 100), ...center([e.clientX, e.clientY]));
  }, { passive: false });
  document.addEventListener("visibilitychange", () => { if (document.hidden) { s.pause(); video.pause(); } }, { signal: off.signal });

  // Drawing without a finger: arrows move a point (Shift: farther), Enter or Space places it, Escape stops.
  // The draft's last point is the one being moved.
  box.addEventListener("keydown", (e) => {
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], put = e.key === "Enter" || e.key === " ";
    if (!s.tool || !s.frames.length || e.metaKey || e.ctrlKey || e.altKey || !(way || put || e.key === "Escape")) return;
    e.preventDefault();
    e.stopPropagation();   // or the arrows would also change the frame
    if (e.key === "Escape") return s.onLeave?.();
    if (s.playing) s.pause();
    if (!s.draft?.keys) { s.draft = { tool: s.tool, t: time(), points: [[0.5, 0.5]], keys: true }; if (put) return s.paint(); }
    const pts = s.draft.points, last = pts[pts.length - 1], far = e.shiftKey ? 0.05 : 0.01;
    if (way) pts[pts.length - 1] = last.map((n, i) => clamp(n + way[i] * far, 0, 1));
    else if (pts.length > 1 && last.every((n, i) => n === pts[pts.length - 2][i])) return;   // needs to move first
    else {
      const need = DRAW_POINTS[s.tool];
      s.onPoint?.(pts.length, need);
      if (pts.length < need) pts.push([...last]);
      else { const { tool, t, points } = s.draft; s.draft = null; s.onDraw?.({ tool, t, points }); }
    }
    s.paint();
  });

  const opened = videoEvent(video, "loadeddata", 15000);
  video.src = url;
  video.load();
  s.ready = Promise.all([readFrames(media.video), opened]).then(([frames]) => { if (dead) return; s.frames = frames; fit(); return s.seek(0); });
  s.close = () => { dead = true; s.playing = false; off.abort(); sizes.disconnect(); video.pause(); video.removeAttribute("src"); video.load(); URL.revokeObjectURL(url); };
  return s;
}

// A strip that turns under the finger. move(n) steps n frames; state() gives { at, max, text }.
function makeWheel(move, state) {
  const w = el("div", { className: "wheel", tabIndex: 0, role: "slider", "aria-label": "Frame wheel", "aria-valuemin": "1" });
  let from = null, carry = 0;
  const roll = (dx) => { carry += dx; const n = Math.trunc(carry / WHEEL_PX); if (n) { carry -= n * WHEEL_PX; move(n); } };
  w.addEventListener("pointerdown", (e) => { if (e.button) return; w.setPointerCapture(e.pointerId); from = e.clientX; carry = 0; });
  w.addEventListener("pointermove", (e) => { if (from === null) return; roll(from - e.clientX); from = e.clientX; });
  for (const name of ["pointerup", "pointercancel"]) w.addEventListener(name, () => { from = null; });
  w.addEventListener("keydown", (e) => { const n = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (n) { e.preventDefault(); move(n); } });   // left and right are the room's own keys
  w.addEventListener("wheel", (e) => { e.preventDefault(); roll(Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY); }, { passive: false });
  return { el: w, update() {
    const { at, max, text } = state();
    w.style.backgroundPositionX = `calc(50% - ${at * WHEEL_PX}px)`;
    for (const [k, v] of [["valuemax", max], ["valuenow", at + 1], ["valuetext", text]]) w.setAttribute("aria-" + k, v);
  } };
}

const PLAY_SPEEDS = [[1, "1"], [0.5, "1/2"], [0.25, "1/4"], [0.125, "1/8"]];
// Round, dark, with a symbol; its name flips between Play and Pause.
function playButton(onclick) {
  const b = btn("", onclick, "play", { title: "Space" });
  let was;
  b.show = (playing) => { if (playing === was) return; was = playing; b.setAttribute("aria-label", playing ? "Pause" : "Play"); b.replaceChildren(icon(playing ? "pause" : "play")); };
  b.show(false);
  return b;
}
const speedChips = (onPick) => {
  let picked = 1;
  const box = el("div", { className: "seg" });
  const draw = () => box.replaceChildren(chips("Play speed", PLAY_SPEEDS, picked, (n) => { picked = n; onPick(n); keepFocus(draw); }));
  draw();
  return box;
};

// Space, arrows, + and -. Letters and arrows stay with text boxes, lists and open dialogs.
function roomKeys(actions) {
  onKey = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector("dialog[open]") || e.target.matches("input:not([type=range]), select, textarea")) return;
    if (e.key === " " && e.target.closest("button")) return;
    if (e.target.matches("input[type=range]") && /^(Arrow|Home|End|Page)/.test(e.key)) return;
    const fn = actions[e.key];
    if (fn) { e.preventDefault(); fn(e); }
  };
}

const PROBLEMS = { mixed: "Part is slowed down", speed: "Pick the clip speed", order: "Marks are out of order", marks: "Marks missing", base: "Pick a base" };
const FIX_SLOWED = "In Photos, tap Edit, remove the slow part, then add it again.";
const MIXED = `Part of this clip is slowed down, so it can't be timed. ${FIX_SLOWED}`;

// ---------- One clip ----------

// from: { go, name } where Back goes, when that isn't the tab.
async function showRoom(id, from = null) {
  let clip = await get("clip", id);
  if (!clip) return lastTab();
  const leave = () => guard(from?.go ?? lastTab);
  const media = await get("media", id);
  let [points, settings, clips, medias] = await Promise.all([loadPoints(), loadSettings(), getAll("clip"), getAll("media")]);
  const focuses = focusOf(settings, clips, points);   // settled when the clip opens, so rating one never moves the rows
  const filmed = new Set(medias.filter((m) => m.video).map((m) => m.id));
  // made after everything is read: its first frame calls update(), which needs what follows
  const stage = media?.video ? makeStage(clip, media, () => update()) : null;
  let linked = clip.type === "atbat" || clip.type === "swing" ? (await getAll("atbat")).find((a) => a.clipId === id) : null;
  let slowed = false, opened = false, shownFrame = 0, settle, lastTimes = null;   // slowed: the video itself shows that part of it is

  const save = async (change) => {
    try { clip = await updateClip(id, change) ?? clip; } catch { return; }   // the banner says so; the old value stays on screen
    if (stage) stage.clip = clip;
    render();
  };

  const playBtn = playButton(() => stage.toggle());
  const scrub = el("input", { type: "range", min: 0, max: 1, value: 0, className: "scrub", "aria-label": "Position", oninput: () => stage.seek(Number(scrub.value)) });
  const ticks = el("div", { className: "ticks" }), spans = el("div", { className: "spans", "aria-hidden": "true" });
  const count = el("p", { className: "count" }), clock = el("p", { className: "clock", "aria-hidden": "true" });
  const wheel = makeWheel((n) => stage.step(n), () => ({ at: stage.at, max: stage.frames.length, text: `Frame ${stage.at + 1} of ${stage.frames.length}` }));
  const marksBox = el("div"), timesBox = el("section", { className: "times", "aria-label": "Times" }), drawBox = el("div"), infoBox = el("div"), speedBox = el("div"), rateBox = el("div"), aiBox = el("div"), aiRow = el("div"), abRow = el("div");
  // The pop time is written in pencil: it is redrawn only when it changes, and plays only when Tag was just set.
  const written = el("div", { className: "written" }), popRows = el("div");
  let lastTag, lastPop;   // what was last written; undefined before the first draw
  function writePop(times) {
    const tag = markOf(clip, "Tag"), pop = times.pop !== null && times.problem !== "order" ? times.pop.toFixed(2) : "", play = !!pop && opened && lastTag !== undefined && tag !== lastTag;
    if (play || pop !== lastPop) fill(written, throwSketch(infoOf(clip, "base"), !!pop, play), pop ? pencilNumber(pop, play) : null);
    lastPop = pop;
    if (opened) lastTag = tag;
  }
  // One bar per part of a time: pencil hatching for transfer, plain ink for the throw.
  const pull = (label, value, accuracy, cls, of, usual) => {
    const bar = el("i", { className: cls, "aria-hidden": "true" });
    bar.style.width = value === null || !of ? "0" : `${clamp((100 * value) / of, 0, 100)}%`;
    return el("div", { className: "pull" }, el("dt", { textContent: label }), el("dd", { textContent: secs(value, accuracy) }), el("span", { className: "trk", "aria-hidden": "true" }, value === null || !of ? null : bar),
      usual === null || value === null ? null : el("dd", { className: "vs", textContent: versusText(label, versus(value, usual, accuracy)) }));
  };
  const needsSpeed = () => (clip.type === "throw" || clip.type === "swing") && clip.speed == null;
  let topSpeed = needsSpeed();
  const title = el("h1", { tabIndex: -1 }), when = el("span", { className: "muted" });
  const star = btn("", () => save((c) => { c.star = !c.star; }), "icon star", { title: "Keep for comparing" });
  const status = el("p", { role: "status", className: "status" }), said = el("p", { role: "status", className: "sr" });

  function update() {
    if (!opened) return;
    const { at, frames, playing } = stage;
    scrub.max = frames.length - 1;
    scrub.value = at;
    scrub.setAttribute("aria-valuetext", `Frame ${at + 1} of ${frames.length}`);
    count.textContent = `Frame ${at + 1} of ${frames.length}`;
    playBtn.show(playing);
    const t = realSeconds(clip, stage.time());
    clock.textContent = t === null ? "" : `${t.toFixed(2)} s`;
    scrub.style.setProperty("--at", frames.length > 1 ? at / (frames.length - 1) : 0);
    wheel.update();
    // the drawing buttons depend on the frame, so they follow it once it settles
    clearTimeout(settle);
    settle = setTimeout(() => { if (!stage.playing && at !== shownFrame && clip.draws.length) render(); }, 150);
  }

  const setTool = (tool) => {
    const was = stage.tool;
    stage.tool = stage.tool === tool ? null : tool; stage.draft = null; stage.paint();
    stage.box.classList.toggle("drawing", !!stage.tool);
    render();
    if (stage.tool) { stage.box.tabIndex = 0; stage.box.setAttribute("role", "application"); stage.box.setAttribute("aria-label", `Draw ${stage.tool}`); stage.box.focus(); }
    else { for (const a of ["tabindex", "role", "aria-label"]) stage.box.removeAttribute(a); if (document.activeElement === document.body || document.activeElement === stage.box) [...drawBox.querySelectorAll("button")].find((b) => b.textContent.toLowerCase() === was)?.focus(); }
  };

  const backHere = { go: () => showRoom(id, from), name: "Clip" };   // Compare comes back to this clip, which still knows where it was opened from
  const compareGood = (good, point) => btn("Compare with a good one", () => guard(() => showCompare(id, good.id, backHere)), "mini", { "aria-label": `Compare with a good one: ${point}` }, icon("compare"));
  const render = () => keepFocus(draw);
  function draw() {
    clips = clips.map((c) => (c.id === id ? clip : c));   // the sums see what was just changed
    const base = clip.type === "throw" ? infoOf(clip, "base") : null;
    title.textContent = TYPES[clip.type].name + (base ? `, ${base} base` : "");
    when.textContent = dayText(clip.date);
    star.replaceChildren(icon(clip.star ? "starred" : "star"));
    star.setAttribute("aria-label", "Keep for comparing");
    star.setAttribute("aria-pressed", clip.star);

    const names = TYPES[clip.type].marks;
    marksBox.className = `marks n${names.length}`;
    fill(marksBox, ...names.map((name, i) => {
      const t = markOf(clip, name);
      return el("div", { className: "mark" },
        btn(name, () => save((c) => setMark(c, name, stage.time())), name === names.find((n) => markOf(clip, n) === null) ? "big next" : "big", { disabled: !opened, title: `Key ${i + 1}`, "aria-label": t === null ? `Mark ${name}` : `Move ${name} here` },
          t === null || clip.speed == null ? null : el("small", { textContent: realSeconds(clip, t).toFixed(2) })   /* no time until the speed is known (F3) */),
        t === null ? null : el("div", { className: "mark-sub" },
          btn(opened ? `Frame ${nearest(stage.frames, t) + 1}` : "Set", () => stage.seek(nearest(stage.frames, t)), "mini", { disabled: !opened, "aria-label": opened ? `Go to ${name}, frame ${nearest(stage.frames, t) + 1}` : `${name} is set` }),
          btn("", () => save((c) => setMark(c, name, null)), "icon", { disabled: !opened, "aria-label": `Remove ${name}` }, icon("close"))));
    }));

    const timed = clip.type === "throw" || clip.type === "swing";
    if (timed) {
      const pop = clip.type === "throw", times = pop ? popTimes(clip) : swingTime(clip), main = pop ? times.pop : times.time;
      timesBox.classList.toggle("pop", pop);
      const rows = pop ? [["Pop time", times.pop]] : [["Foot down to contact", times.time]];
      const blocked = times.problem === "mixed" || times.problem === "speed", ordered = times.problem !== "order";
      const warn = [times.check ? el("p", { className: "check", textContent: "Check the marks" }) : null, times.problem === "order" ? el("p", { className: "check", textContent: PROBLEMS.order }) : null];
      const headline = blocked ? null : el("dl", { className: "headline" }, el("dt", { textContent: rows[0][0] }), el("dd", { textContent: secs(main, times.accuracy) }));
      if (pop) {
        writePop(times);
        const of = ordered ? Math.max(times.transfer, times.throw, 1.25) : 0;   // under 1.25 s a bar stops short of the end
        const usual = ordered ? throwHistory(clips).find((x) => x.clip.id === id)?.usual ?? null : null;
        // for a transfer being worked on, a throw that was at the usual or quicker
        const good = focuses.some((f) => f.type === "throw")
          ? transferHistory(clips).reverse().find((x) => x.good && x.clip.id !== id && filmed.has(x.clip.id))?.clip : null;
        fill(popRows, headline, blocked ? null : el("dl", {}, pull("Transfer", times.transfer, times.accuracy, "tr", of, usual?.transfer ?? null), pull("Throw", times.throw, times.accuracy, "th", of, usual?.throw ?? null)), ...warn,
          stage && good && !blocked ? compareGood(good, "transfer") : null);
        if (timesBox.firstChild !== written) fill(timesBox, written, popRows);
      } else fill(timesBox, headline, ...warn);
      const heard = main === null ? "" : `${rows[0][0]} ${secs(main, times.accuracy)}${times.check ? ", check the marks" : ""}`;
      if (lastTimes !== null && heard !== lastTimes) said.textContent = heard;
      lastTimes = heard;
    } else { timesBox.replaceChildren(); lastTimes = null; }
    const infos = clip.type === "throw" ? [["Base", "base"], ["Result", "result"]] : clip.type === "swing" ? [["Side", "side"], ["Source", "source"]] : [];
    fill(infoBox, ...infos.flatMap(([label, k]) => [el("h2", { textContent: label }),
      chips(label, INFO[k].map((v) => [v, k === "base" ? v : cap(v)]), infoOf(clip, k), (v) => save((c) => setInfo(c, k, infoOf(c, k) === v ? null : v)))]));

    if (SKILLS[clip.type]) {
      const { listed, gone } = pointNames(points, clip.type, [clip]);
      const focused = focuses.filter((f) => f.type === clip.type).map((f) => f.point);
      const rank = (p) => (focused.includes(p) ? focused.indexOf(p) : focused.length);
      fill(rateBox, listed.length || gone.length ? el("h2", { textContent: "Ratings" }) : null, ...[...listed, ...gone].sort((a, b) => rank(a) - rank(b)).map((p) => {
        // the newest other clip of this skill where the point was Good
        const good = stage && (focused.includes(p) || ratingOf(clip, p) === "Work on it")
          ? pointHistory(clips, clip.type, p).reverse().find((x) => x.good && x.clip.id !== id && filmed.has(x.clip.id))?.clip : null;
        return el("div", { className: focused.includes(p) ? "point focused" : "point" },
          el("h3", {}, cap(p) + (gone.includes(p) ? " (off the list)" : ""), focused.includes(p) ? el("span", { textContent: "Focus" }) : null),
          chips(p, RATINGS.map((v) => [v, v]), ratingOf(clip, p), async (v) => {
            const off = ratingOf(clip, p) === v;
            if (off && !(await mayUngrade(clip, p))) return;
            save((c) => setRating(c, p, off ? null : v, whyOf(c, p)));
          }),
          whyOf(clip, p) ? el("p", { className: "hand", textContent: whyOf(clip, p) }) : null,
          good ? compareGood(good, p) : null);
      }));
    } else rateBox.replaceChildren();

    fill(aiBox, ...(clip.aiNote ? [el("h2", { textContent: "AI notes", tabIndex: -1 }), el("p", { className: "ai-note", textContent: clip.aiNote }),
      el("p", { className: "muted", textContent: "Written by AI. It can be wrong." }),
      el("div", { className: "row tight" }, btn("Add to my note", () => {
        const note = [clip.note, "AI: " + clip.aiNote].filter(Boolean).join("\n\n");
        if (note.length > 5000) { status.textContent = "Your note is too full to add this."; return; }
        save((c) => { c.note = note; c.aiNote = null; }).then(() => { const box = $("tag-note"); if (box) { box.value = clip.note ?? ""; box.focus(); } });
      }), btn("Dismiss", () => save((c) => { c.aiNote = null; }).then(() => title.focus())))] : []));
    fill(aiRow, stage && hasAI() ? btn("AI notes", () => aiSheet(clip, stage, async (text) => {
      await save((c) => { c.aiNote = text; });
      aiBox.querySelector("h2")?.focus();
    }), "wide", { disabled: !opened }) : null);
    aiRow.className = "row";
    spans.replaceChildren();
    if (opened && clip.type === "throw") {
      const at = TYPES.throw.marks.map((n) => markOf(clip, n)).map((t) => (t === null ? null : (100 * nearest(stage.frames, t)) / (stage.frames.length - 1)));
      for (const [a, b, cls] of [[at[0], at[1], "tr"], [at[1], at[2], "th"]]) if (a !== null && b !== null && b > a) {
        const span = el("i", { className: cls });
        span.style.left = `${a}%`;
        span.style.width = `${b - a}%`;
        spans.append(span);
      }
    }
    fill(abRow, clip.type === "atbat" || clip.type === "swing" ? btn(linked ? "Open its at-bat" : "Log this at-bat", () => guard(() => showAtBat(linked?.id, clip))) : null);
    if (needsSpeed()) topSpeed = true;

    // A clip marked as part slowed can only be changed once its own video shows that it isn't.
    fill(speedBox, ...(slowed || (clip.mixed && !opened) ? [el("p", { className: "check", textContent: MIXED })]
      : speedPicker(clip.speed, clip.mixed, (v, part) => save((c) => { c.speed = v; c.mixed = part; }))));

    if (stage) {
      const here = opened ? stage.drawsHere() : [];
      fill(drawBox, el("h2", { textContent: "Draw" }), chips("Draw", [["line", "Line"], ["arrow", "Arrow"], ["circle", "Circle"], ["angle", "Angle"]], stage.tool, setTool, !opened),
        here.length ? el("div", { className: "row tight" }, btn("Undo drawing", () => save((c) => { c.draws.splice(c.draws.findLastIndex((d) => d.t === here[here.length - 1].t), 1); })),
          btn("Clear drawings", () => save((c) => { c.draws = c.draws.filter((d) => !here.some((x) => x.t === d.t)); }))) : null);
      if (opened) {
        const spots = [...names.map((n) => [n, markOf(clip, n)]).filter(([, t]) => t !== null).map(([n, t]) => [n, t, "mark-tick"]),
          ...[...new Set(clip.draws.map((d) => d.t))].map((t) => ["Drawing", t, "draw-tick"])];
        fill(ticks, ...spots.map(([name, t, cls]) => {
          const i = nearest(stage.frames, t), b = btn("", () => stage.seek(i), cls, { "aria-label": `${name}, frame ${i + 1}`, title: name });
          b.style.left = `${(i / (stage.frames.length - 1)) * 100}%`;
          return b;
        }));
      }
      stage.paint();
      shownFrame = stage.at;
      update();
    }
  }

  const saveStill = async () => {
    await stage.pause();
    const still = await stillOf(stage.video, stage.drawsHere());
    await saveToPhotos(still, `${clip.type}-${clip.date}-frame-${stage.at + 1}.jpg`);
  };
  const remove = async () => {
    if (!(await confirmBox("Delete this clip and its video?", "Delete", "Keep"))) return;
    try { await deleteClip(id); } catch { return reportSaveError(); }
    leave();
  };

  const stepBtn = (by, label, key, symbol) => btn("", () => stage.step(by), "arrow", { "aria-label": label, title: key }, icon(symbol));
  const controls = stage ? el("div", { className: "controls" },
    el("div", { className: "transport" }, playBtn, stepBtn(-1, "Back one frame", "Left arrow", "back"), wheel.el, stepBtn(1, "Forward one frame", "Right arrow", "next"), el("div", { className: "readout" }, clock, count)),
    el("div", { className: "track" }, spans, scrub, ticks), marksBox, status, said,
    el("div", { className: "toolrow" }, speedChips((n) => stage.setSpeed(n)),
      el("div", { className: "zooms" }, btn("", () => stage.zoom(stage.scale / 1.5), "arrow", { "aria-label": "Zoom out", title: "-" }, icon("minus")), btn("", () => stage.zoom(stage.scale * 1.5), "arrow", { "aria-label": "Zoom in", title: "+" }, icon("plus"))),
      btn("Compare", () => guard(() => pickCompare(clip, backHere)), "", {}, icon("compare")), btn("Save still", () => saveStill().catch(() => { status.textContent = "Couldn't save the still."; })))) : null;
  drawBox.className = "draw";
  const missing = () => el("div", { className: "stage missing" }, media?.thumb ? el("img", { src: blobUrl(media.thumb), alt: "" }) : art("catcher"), el("p", { className: "novideo", textContent: "Video cleared" }));
  timesBox.tabIndex = -1;

  screen({ tabs: false, split: true, close: () => { clearTimeout(settle); stage?.close(); } },
    page("upper", el("header", { className: "head" }, backButton(leave, from?.name), el("div", { className: "titles" }, title, when), star),
      el("div", { className: "spread" }, el("div", { className: "photo" }, stage ? stage.box : missing()), el("div", { className: "box tools" }, topSpeed ? speedBox : null, timesBox, rateBox, abRow))),
    wire(),
    page("lower room", controls ?? marksBox, infoBox, drawBox, aiRow, aiBox,
      el("h2", { textContent: "Details" }), tagFields(clip, (change) => save(change).then(() => { if (needsSpeed() && !topSpeed) { topSpeed = true; timesBox.before(speedBox); } })), topSpeed ? null : speedBox,
      el("div", { className: "row" }, btn("Delete clip", remove, "danger", {}, icon("trash")))));
  render();
  if (!stage) return;

  roomKeys({ " ": () => stage.toggle(), ArrowLeft: (e) => stage.step(e.shiftKey ? -10 : -1), ArrowRight: (e) => stage.step(e.shiftKey ? 10 : 1),
    Home: () => stage.seek(0), End: () => stage.seek(Infinity), "+": () => stage.zoom(stage.scale * 1.5), "=": () => stage.zoom(stage.scale * 1.5), "-": () => stage.zoom(stage.scale / 1.5),
    ...Object.fromEntries([1, 2, 3, 4].map((n) => [n, () => { const name = TYPES[clip.type].marks[n - 1]; if (opened && name) save((c) => setMark(c, name, stage.time())); }])) });
  stage.onDraw = (d) => save((c) => { c.draws.push(d); });
  stage.onPoint = (n, of) => { said.textContent = n < of ? `Point ${n} of ${of}` : "Drawing added"; };
  stage.onLeave = () => setTool(stage.tool);
  status.textContent = "Opening…";
  try {
    await stage.ready;
    opened = true;
    slowed = judgeTiming(stage.frames).mixed;
    status.textContent = "";
    if (slowed && !clip.mixed) await save((c) => { c.mixed = true; c.speed = null; });
    render();
  } catch { status.textContent = "Couldn't open this video."; }
}

// ---------- Compare ----------

async function pickCompare(clip, from) {
  const [clips, media] = await Promise.all([getAll("clip"), getAll("media")]);
  const byId = new Map(media.map((m) => [m.id, m]));
  const others = clips.filter((c) => c.id !== clip.id && byId.get(c.id)?.video)
    .sort((a, b) => (b.type === clip.type) - (a.type === clip.type) || b.star - a.star || b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  sheet("Compare with", (close) => [others.length ? el("ul", { className: "grid small" }, ...others.map((c) => el("li", {}, clipCard(c, byId.get(c.id), () => { close(); guard(() => showCompare(clip.id, c.id, from)); }))))
    : el("p", { textContent: "No other clips yet." })]);
}

// from: { go, name }, as for showRoom.
async function showCompare(idA, idB, from = null) {
  const [clips, media] = [await Promise.all([get("clip", idA), get("clip", idB)]), await Promise.all([get("media", idA), get("media", idB)])];
  const marks = TYPES[clips[0].type].marks.concat(TYPES[clips[1].type].marks).filter((n, i, a) => a.indexOf(n) === i && clips.every((c) => markOf(c, n) !== null));
  let on = marks[0] ?? "", open = false, playing = false, speed = 1, now = 0;   // now: real seconds from the lined-up moment
  const stages = clips.map((c, i) => makeStage(c, media[i]));
  stages.forEach((s) => { s.video.muted = true; });
  const rate = (c) => c.speed ?? 1;   // unknown speed: lined up as the file plays, and no time is shown
  const zero = (i) => (on ? markOf(clips[i], on) : 0);
  const fileTime = (i, t) => zero(i) + t / rate(clips[i]);
  const range = () => {
    const ends = stages.map((s, i) => [-zero(i) * rate(clips[i]), (s.frames[s.frames.length - 1] - zero(i)) * rate(clips[i])]);
    return [Math.min(...ends.map((e) => e[0])), Math.max(...ends.map((e) => e[1]))];
  };
  const tick = () => Math.min(...stages.map((s, i) => frameGap(s.frames) * rate(clips[i])));   // one frame of the finer clip
  const playBtn = playButton(() => toggle());
  const scrub = el("input", { type: "range", className: "scrub", "aria-label": "Position", oninput: () => move(Number(scrub.value)) });
  const place = () => { const [lo, hi] = range(); const at = Math.round((now - lo) / tick()); return { at, max: Math.round((hi - lo) / tick()) + 1, text: `Step ${at + 1}` }; };
  const wheel = makeWheel((n) => step(n), place);
  const status = el("p", { role: "status", className: "status" });

  const show = () => { if (!open) return; const [lo, hi] = range(); Object.assign(scrub, { min: lo, max: hi, step: tick() / 2 }); scrub.value = now; scrub.setAttribute("aria-valuetext", place().text); playBtn.show(playing); wheel.update(); };
  const move = (t) => {
    if (!open) return;
    halt();
    now = clamp(t, ...range());
    show();
    return Promise.all(stages.map((s, i) => s.seek(nearest(s.frames, fileTime(i, now)))));
  };
  const halt = () => { playing = false; pair.classList.remove("playing"); stages.forEach((s) => s.video.pause()); };
  const step = (n) => move(now + n * tick());
  // One clock drives both: each starts when the clock reaches its first frame, and is pulled back if it drifts.
  async function toggle() {
    if (!open) return;
    if (playing) return move(now);
    const [lo, hi] = range();
    await move(now >= hi - tick() ? lo : now);
    playing = true;
    pair.classList.add("playing");
    let last = performance.now();
    const beat = (at) => {
      if (!playing || !open) return;
      now += Math.min(0.1, Math.max(0, at - last) / 1000) * speed;
      last = at;
      if (now >= hi) return move(hi);
      stages.forEach((s, i) => {
        const want = fileTime(i, now), v = s.video;
        if (want < 0 || want >= s.frames[s.frames.length - 1]) { if (!v.paused) v.pause(); return; }
        if (v.seeking) return;
        const pace = speed / rate(clips[i]), late = (want - v.currentTime) / pace;
        if (Math.abs(late) > 0.25) v.currentTime = want;
        else v.playbackRate = clamp(pace * (1 + clamp(late * 2, -0.3, 0.3)), 0.0625, 16);   // a small nudge, not a jump
        if (v.paused) v.play().catch(() => { if (playing) { halt(); show(); } });
      });
      show();
      requestAnimationFrame(beat);
    };
    stages.forEach((s) => s.setSpeed(speed));
    requestAnimationFrame((at) => { last = at; beat(at); });
  }
  const lineUp = el("select", { "aria-label": "Line up on", onchange: () => { on = lineUp.value; move(0); } },
    ...marks.map((n) => el("option", { value: n, textContent: n })), el("option", { value: "", textContent: "Start of clip" }));

  const pair = el("div", { className: "pair" }, ...stages.map((s, i) => {
    const time = clipTime(clips[i]);
    return el("figure", {}, s.box, el("figcaption", { textContent: clipLabel(clips[i]) + (time ? `, ${secs(time.value, time.accuracy)}` : "") }));
  }));

  screen({ tabs: false, close: () => { open = playing = false; stages.forEach((s) => s.close()); } },
    page("compare",
      el("header", { className: "head" }, backButton(() => guard(from?.go ?? (() => showRoom(idA))), from?.name ?? "Clip"), el("h1", { tabIndex: -1, textContent: "Compare" }),
        el("label", { className: "inline" }, "Line up on", lineUp)),
      pair,
      el("div", { className: "controls" },
        el("div", { className: "transport" }, playBtn, btn("", () => step(-1), "arrow", { "aria-label": "Back one frame", title: "Left arrow" }, icon("back")), wheel.el, btn("", () => step(1), "arrow", { "aria-label": "Forward one frame", title: "Right arrow" }, icon("next"))),
        el("div", { className: "track" }, scrub),
        el("div", { className: "toolrow" }, speedChips((n) => { speed = n; stages.forEach((s) => s.setSpeed(n)); })), status)));
  roomKeys({ " ": () => toggle(), ArrowLeft: (e) => step(e.shiftKey ? -10 : -1), ArrowRight: (e) => step(e.shiftKey ? 10 : 1) });
  status.textContent = "Opening…";
  try {
    await Promise.all(stages.map((s) => s.ready));
    open = true;
    status.textContent = "";
    await move(0);
  } catch { status.textContent = "Couldn't open one of these videos."; }
}

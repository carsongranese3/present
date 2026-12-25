// At-bats: the season's figures, the list, and logging one after the game: its video on top, a tap per pitch below (each
// tap keeps its moment in the video), or just how it ended.

const ZONE_ROWS = ["Above the zone", "Top", "Middle", "Bottom", "Below the zone"];
const ZONE_COLS = ["Far left", "Left", "Middle", "Right", "Far right"];
const SPOTS = [0.1, 0.3, 0.5, 0.7, 0.9];
const spotName = (p) => `${ZONE_ROWS[SPOTS.indexOf(p.y)] ?? "Spot"}, ${(ZONE_COLS[SPOTS.indexOf(p.x)] ?? "").toLowerCase()}, ${inZone(p) ? "in the zone" : "outside"}`;
const pitchWhat = (a, i) => (a.result === HBP && i === a.pitches.length - 1 ? HBP : a.pitches[i].call === "ball" ? "Ball" : a.pitches[i].call === "strike" ? "Called strike" : ACTIONS[a.pitches[i].action]);

// head: column names; rows: arrays of text, the first one naming the row. The box scrolls if the text is very large.
const table = (caption, head, rows) => el("div", { className: "table", tabIndex: 0, role: "region", "aria-label": caption },
  el("table", {}, el("caption", { textContent: caption }),
    el("thead", {}, el("tr", {}, ...head.map((h) => el("th", { scope: "col", textContent: h })))),
    el("tbody", {}, ...rows.map(([name, ...cells]) => el("tr", {}, el("th", { scope: "row", textContent: name }), ...cells.map((c) => el("td", { textContent: c })))))));

// A 5 by 5 map of where pitches were, as a table so it is its own text version.
function zoneMap(caption, text) {
  return el("table", { className: "zonemap" }, el("caption", { textContent: caption }),
    el("thead", { className: "sr" }, el("tr", {}, el("td"), ...ZONE_COLS.map((c) => el("th", { scope: "col", textContent: c })))),
    el("tbody", {}, ...SPOTS.map((y, r) => el("tr", {}, el("th", { scope: "row", className: "sr", textContent: ZONE_ROWS[r] }),
      ...SPOTS.map((x) => el("td", { className: inZone({ x, y }) ? "in" : "", textContent: text((p) => p.x === x && p.y === y) }))))));
}

// A rate as a strap with its buckle. Under 15 it is only the count.
function rateBar(label, [n, of]) {
  const bar = el("i", { className: "tr" });
  bar.style.width = of ? `${(100 * n) / of}%` : "0";
  return el("div", { className: "rate" }, el("dt", { textContent: label }), el("dd", { textContent: of ? rateText(n, of) : "–" }),
    of >= MIN_SAMPLE ? el("span", { className: "trk", "aria-hidden": "true" }, bar) : null);
}
// What needs no location, then what does.
function seasonView(atbats) {
  const a = approach(atbats), { pitched, resultOnly } = a.logged, total = pitched + resultOnly;
  if (!total) return [];
  const split = el("i", { className: "tr" });
  split.style.width = `${(100 * pitched) / total}%`;
  const pips = ([n, of]) => (of && of <= 20 ? el("span", { className: "pips", "aria-hidden": "true" }, ...Array.from({ length: of }, (_, i) => el("i", { className: i < n ? "on" : "" }))) : null);
  return [el("h2", { textContent: "Overall" }),
    el("p", { className: "tally" }, el("b", { textContent: String(total) }), total === 1 ? " at-bat" : " at-bats"),
    el("span", { className: "trk", "aria-hidden": "true" }, split),
    el("p", { className: "between" }, el("span", { textContent: `${pitched} pitch by pitch` }), el("span", { textContent: `${resultOnly} result only` })),
    a.pitches.length ? el("dl", { className: "rates" }, rateBar("Contact", a.contact), rateBar("First-pitch swings", a.first), rateBar("Two-strike contact", a.twoStrike)) : null,
    a.perAtBat.atbats ? el("dl", { className: "rates" }, el("div", { className: "rate" }, el("dt", { textContent: "Pitches per at-bat" }),
      el("dd", { textContent: `${(a.perAtBat.pitches / a.perAtBat.atbats).toFixed(1)} over ${a.perAtBat.atbats}` }))) : null,
    a.byEdge.some((r) => r.hits[1]) ? el("h3", { textContent: "Hits by count" }) : null,
    a.byEdge.some((r) => r.hits[1]) ? el("dl", { className: "edges" }, ...a.byEdge.map((r) => el("div", {}, el("dt", { textContent: r.label }), pips(r.hits), el("dd", { textContent: r.hits[1] ? rateText(...r.hits) : "–" })))) : null,
    a.results.length ? el("h3", { textContent: "Results" }) : null,
    a.results.length ? el("dl", { className: "results" }, ...a.results.map(([r, n]) => el("div", {}, el("dt", { textContent: r }), el("dd", { textContent: String(n) })))) : null];
}
function zoneView(a) {
  if (a.spotted < MIN_SAMPLE) return [];
  const at = (test) => a.pitches.filter(test);
  return [el("h2", { textContent: "By location" }), el("p", { className: "muted", textContent: `From ${a.spotted} pitches with a location` }),
    el("dl", { className: "rates" }, rateBar("Chase rate", a.chase), rateBar("In-zone contact", a.zoneContact)),
    el("div", { className: "maps" },
      zoneMap("Swings, catcher's view", (here) => { const s = at((p) => here(p) && swung(p)).length; return s ? String(s) : ""; }),
      zoneMap("Hits of balls in play", (here) => { const s = at((p) => here(p) && p.action === "in play" && p.result); return s.length ? `${s.filter((p) => p.hit).length} of ${s.length}` : ""; }))];
}

async function showAtBats() {
  const [list, clips, media] = await Promise.all([getAll("atbat"), getAll("clip"), getAll("media")]);
  const atbats = list.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)), linked = new Set(atbats.map((a) => a.clipId));
  const unlogged = clips.filter((c) => c.type === "atbat" && !linked.has(c.id)).sort((a, b) => byWhen(b, a)), byId = new Map(media.map((m) => [m.id, m]));
  setTab(showAtBats, "At-bats");
  const add = () => btn("Log an at-bat", () => guard(() => showAtBat()), "primary");
  const a = approach(atbats), rows = (list) => list.map((r) => [r.label, ...[r.pitches, r.take, r.miss, r.foul, r.inPlay, r.hits].map(String)]);
  const cols = ["Pitches", "Take", "Miss", "Foul", "In play", "Hits"], any = atbats.length || unlogged.length;
  screen({},
    page("", head("At-bats", any ? add() : null),
      atbats.length ? el("div", { className: "season" }, ...seasonView(atbats)) : any ? null : emptyView("No at-bats yet", add())),
    ...(any ? [wire(), page("lower",
      unlogged.length ? el("section", {}, el("h2", { textContent: "Not logged" }), el("ul", { className: "grid" }, ...unlogged.map((c) => el("li", {}, clipCard(c, byId.get(c.id), () => guard(() => showAtBat(null, c))))))) : null,
      atbats.length ? el("section", {}, el("h2", { textContent: "Every at-bat" }), el("ul", { className: "atbatlist" }, ...atbats.map((x) => el("li", {}, btn("", () => guard(() => showAtBat(x.id)), "atbatrow", {},
        el("strong", { className: "hand", textContent: atbatResult(x) }),
        el("span", { textContent: x.pitches.length || !x.result ? pitchCount(x.pitches.length) : "Result only" }),
        el("span", { className: "muted", textContent: shortWeekday(x.date) + (byId.get(x.clipId)?.video ? ", video" : "") })))))) : null,
      ...zoneView(a),
      a.byCount.length ? table("By count", ["Count", ...cols], rows(a.byCount)) : null,
      a.byType.length ? table("By pitch", ["Pitch", ...cols], rows(a.byType)) : null,
      ...atbatFigures(atbats, clips, media))] : []));
  drawTabs("At-bats");
  showSpace();
}

let abMode = "pitch";   // how the last one was entered, for the next one

// id: an at-bat to open. clip: the clip a new one is for. date: a new one's day. Nothing is stored until something is entered.
async function showAtBat(id = null, clip = null, on = null) {
  const [stored, clips] = await Promise.all([id ? get("atbat", id) : null, getAll("clip")]);
  if (id && !stored) return showAtBats();
  const at = now();
  let a = stored ?? { id: crypto.randomUUID(), clipId: clip?.id ?? null, date: on ?? clip?.date ?? localDay(), pitches: [], result: "", note: null, createdAt: at, updatedAt: at };
  const film = clips.find((c) => c.id === a.clipId), media = film ? await get("media", film.id) : null;
  let mode = a.pitches.length ? "pitch" : a.result ? "result" : abMode;
  let picked = null, locating = false, focusSpot = [2, 2], gone = false, saved = !!stored, opened = false;   // picked: an earlier pitch's index, null for the last
  const history = [];   // the pitches and result before each change, for Undo
  let changedAt = performance.now(), writing = Promise.resolve();
  const said = el("p", { role: "status", className: "status" });
  const stage = media?.video ? makeStage(film, media, () => follow()) : null;

  const commit = (next, say = "") => {
    a = next;
    draw();
    if (!stored && !a.pitches.length && !a.result && !a.note) {   // a date or a video alone is not an at-bat yet, nor is one undone back to nothing
      if (saved) writing = writing.then(() => deleteAtBat(a.id)).then(() => { said.textContent = say; }, () => { said.textContent = "Couldn't save."; });
      saved = false;
      return;
    }
    const snapshot = a;
    saved = true;
    writing = writing.then(() => saveAtBat(snapshot)).then(() => { said.textContent = say; }, () => { said.textContent = "Couldn't save."; });
  };
  // A change to the pitches or the result, which Undo can take back.
  const enter = (next, say) => {
    changedAt = performance.now();
    history.push({ pitches: a.pitches, result: a.result });
    commit(next, say);
  };
  const undo = () => {
    changedAt = performance.now();
    picked = null;
    locating = false;
    const was = history.pop();
    commit(was ? { ...a, ...was } : a.pitches.length ? undoPitch(a) : { ...a, result: "" }, "Undone.");
    if (a.pitches.length) mode = "pitch";
    else if (a.result) mode = "result";
    draw();
    if (document.activeElement === document.body) title.focus();
  };

  const record = (action, call = null, hitBatter = false) => {
    const next = addPitch(a, { type: null, x: null, y: null, action, call, t: opened ? stage.time() : null }, hitBatter);
    if (!next) return;
    picked = null;
    locating = false;
    navigator.vibrate?.(10);
    enter(next, `Pitch ${next.pitches.length} added.`);
    if (document.activeElement === document.body) (entry.querySelector("button") ?? title).focus();
  };
  // A change to an earlier pitch moves the later counts, and can end the at-bat sooner.
  const correct = (next, say, lost) => {
    picked = null;
    locating = false;
    enter(next, lost ? `${say} The at-bat now ends at pitch ${next.pitches.length}; ${lost} later ${lost === 1 ? "pitch" : "pitches"} removed.` : say);
    undoBtn.focus();
  };
  // A pitch's moment in the video. Pitches logged without one stay where they are.
  const jump = (n) => { picked = n; locating = false; const t = a.pitches[n].t; if (opened && t !== undefined) stage.seek(nearest(stage.frames, t)); keepFocus(draw); };

  // One Tab stop for the whole drawing; arrows move inside it.
  function zone(i) {
    const p = a.pitches[i];
    if (located(p)) focusSpot = [SPOTS.indexOf(p.y), SPOTS.indexOf(p.x)].map((n) => Math.max(0, n));
    const cells = SPOTS.map((y, r) => SPOTS.map((x, c) => btn("", () => {
      locating = false;
      focusSpot = [r, c];
      enter(setPitch(a, i, { x, y }), `Pitch ${i + 1}: ${spotName({ x, y }).toLowerCase()}.`);
      locate.focus();
    }, "spot" + (inZone({ x, y }) ? " in" : ""), { tabIndex: r === focusSpot[0] && c === focusSpot[1] ? 0 : -1, "aria-label": spotName({ x, y }), "aria-pressed": p.x === x && p.y === y })));
    const grid = el("div", { className: "zone", role: "group", "aria-label": "Where the pitch was, as the catcher sees it" }, ...cells.flat());
    grid.addEventListener("keydown", (e) => {
      const way = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
      if (!way) return;
      e.preventDefault();
      e.stopPropagation();   // or the arrows would also move the video
      cells[focusSpot[0]][focusSpot[1]].tabIndex = -1;
      focusSpot = focusSpot.map((n, k) => clamp(n + way[k], 0, 4));
      const b = cells[focusSpot[0]][focusSpot[1]];
      b.tabIndex = 0;
      b.focus();
    });
    return grid;
  }

  const date = el("input", { id: "ab-date", type: "date", value: a.date, max: localDay(), onchange: () => {
    if (date.value && date.value <= localDay()) commit({ ...a, date: date.value });
    else date.value = a.date;
  } });
  const videos = clips.filter((c) => c.type === "atbat" || c.id === a.clipId).sort((x, y) => byWhen(y, x));
  const link = el("select", { id: "ab-clip", onchange: async () => {   // another video is another set of moments, so the page opens again with it
    if (a.pitches.some((p) => p.t !== undefined) && !(await confirmBox("Change the video? The pitches stay, but not their moments in this one.", "Change", "Keep it"))) { link.value = a.clipId ?? ""; return; }
    commit(setVideo(a, link.value || null));
    await writing;
    if (!gone) guard(saved ? () => showAtBat(a.id) : () => showAtBat(null, clips.find((c) => c.id === a.clipId) ?? null, a.date));
  } }, el("option", { value: "", textContent: "No video" }), ...videos.map((c, i) => el("option", { value: c.id, textContent: `${clipLabel(c)} (${videos.length - i})` })));
  if (a.clipId && !film) link.append(el("option", { value: a.clipId, textContent: "Video was deleted" }));
  link.value = a.clipId ?? "";
  const note = el("textarea", { id: "ab-note", rows: 2, maxLength: 5000, value: a.note ?? "", oninput: () => commit({ ...a, note: note.value.trim() || null }) });
  const field = (text, input) => el("div", { className: "field" }, el("label", { htmlFor: input.id, textContent: text }), input);

  const title = el("h1", { role: "status", tabIndex: -1 }), modes = el("div", { className: "seg" }), score = el("div", { className: "score" });
  const steady = (node) => calm(node, () => changedAt);
  const entry = steady(el("div", { className: "entry" })), list = steady(el("ol", { className: "pitches", "aria-label": "Pitches" })), about = steady(el("div", { className: "about" })), remove = steady(el("div", { className: "row" }));
  entry.addEventListener("keydown", (e) => { if (e.repeat && e.key === "Enter") e.preventDefault(); });   // a held key is one pitch
  const undoBtn = btn("Undo", undo);
  const locate = btn("Add location", () => { locating = !locating; draw(); (locating ? about.querySelector(".zone [tabindex='0']") : locate)?.focus(); }, "", {}, icon("pin"));
  const next = btn("Next at-bat", async () => { await writing; guard(() => showAtBat(null, null, a.date)); }, "curl");

  // The video and its line of pitches.
  const playBtn = playButton(() => stage?.toggle());
  const scrub = el("input", { type: "range", min: 0, max: 1, value: 0, "aria-label": "Position", oninput: () => stage.seek(Number(scrub.value)) }), ticks = el("div", { className: "ticks" }), clock = el("b", { className: "clocknow" });
  function follow() {
    if (!opened) return;
    scrub.max = stage.frames.length - 1;
    scrub.value = stage.at;
    scrub.setAttribute("aria-valuetext", clockText(stage.time()));
    clock.textContent = clockText(stage.time());
    playBtn.show(stage.playing);
  }
  const drawTicks = () => {
    if (!opened) return;
    fill(ticks, ...a.pitches.map((p, n) => {
      if (p.t === undefined) return null;
      const b = btn("", () => jump(n), "mark-tick", { "aria-label": `Pitch ${n + 1}, ${pitchWhat(a, n)}, ${clockText(p.t)}` });
      b.style.left = `${(100 * nearest(stage.frames, p.t)) / (stage.frames.length - 1)}%`;
      return b;
    }));
  };
  const addHere = async () => { await writing; if (!gone) addVideo(saved ? a.id : null); };
  const picture = el("div", { className: "filmstrip" }, el("div", { className: "photo" }, stage ? stage.box : media?.thumb ? el("img", { src: blobUrl(media.thumb), alt: "" }) : art("swing"),
      stage ? null : film ? el("p", { className: "novideo", textContent: "Video cleared" }) : btn("Add video", addHere, "primary novideo")),
    stage ? el("div", { className: "transport" }, playBtn, clock, el("div", { className: "track" }, scrub, ticks)) : null);

  function draw() {
    keepFocus(() => {
      const c = countOf(a.pitches), done = atbatDone(a);
      const text = mode === "result" ? a.result || "At-bat" : done ? `${atbatResult(a)}, ${pitchCount(a.pitches.length)}` : `Count ${c.balls} and ${c.strikes}, pitch ${a.pitches.length + 1}`;
      if (title.textContent !== text) title.textContent = text;
      fill(modes, chips("Way to enter", [["pitch", "Pitch by pitch"], ["result", "Result only"]], mode, (v) => {
        if (v === mode) return;
        mode = abMode = v;
        // result only keeps no pitches, so it can't be picked over pitches already logged; going back clears its result
        if (v === "pitch" && !a.pitches.length && a.result) enter({ ...a, result: "" }, "Result cleared.");
        else draw();
      }));
      modes.querySelectorAll("button")[1].disabled = a.pitches.length > 0;
      const boxes = (name, n, of, cls) => el("div", { className: `boxes ${cls}` }, el("span", { textContent: name }), ...Array.from({ length: of }, (_, i) => el("i", { className: i < n ? "on" : "" })));
      fill(score, mode === "pitch" ? el("div", { className: "counts", "aria-hidden": "true" }, boxes("Balls", c.balls, 3, "b"), boxes("Strikes", c.strikes, 2, "s")) : null,
        diamondSketch(a.result), a.result ? el("p", { className: "hand", textContent: a.result }) : null);

      const resultPads = (label, values) => el("div", { className: "pads results-pads", role: "group", "aria-label": label },
        ...values.map((v) => btn(v, () => enter({ ...a, result: a.result === v ? "" : v }, ""), "pad", { "aria-pressed": a.result === v })));
      const inPlay = c.ended === "in play" && a.result !== HBP;
      fill(entry, mode === "result" ? resultPads("Result", RESULTS) : inPlay ? resultPads("Result", IN_PLAY_RESULTS)
        : done ? el("p", { className: "stamp hand", textContent: atbatResult(a) })
          : el("div", { className: "pads", role: "group", "aria-label": "Pitch" },
            ...[["Ball", "take", "ball"], ["Called strike", "take", "strike"]].map(([v, action, call]) => btn(v, () => record(action, call), "pad")),
            ...["miss", "foul", "in play"].map((k) => btn(ACTIONS[k], () => record(k), "pad")),
            btn(HBP, () => record("take", "ball", true), "pad")));

      const sel = picked !== null && picked < a.pitches.length ? picked : a.pitches.length - 1, p = a.pitches[sel];
      fill(list, ...a.pitches.map((x, n) => {
        const hbp = a.result === HBP && n === a.pitches.length - 1, other = x.call === "ball" ? "strike" : "ball", what = pitchWhat(a, n);
        return el("li", { className: n === sel ? "cur" : "" },
          btn("", () => jump(n), "pick", { "aria-pressed": n === sel, "aria-label": `Pitch ${n + 1}: ${x.balls}-${x.strikes}, ${x.type ?? "type not set"}, ${what.toLowerCase()}${located(x) ? `, ${spotName(x).toLowerCase()}` : ""}${x.t === undefined ? "" : `, at ${clockText(x.t)}`}` },
            el("b", { textContent: String(n + 1) }), el("span", { className: "hand", textContent: x.type ? `${what}, ${x.type.toLowerCase()}` : what }), located(x) ? icon("pin") : null, x.t === undefined ? null : el("span", { className: "when", textContent: clockText(x.t) })),
          n === sel ? el("span", { className: "fix" }, x.call && !hbp ? btn(`Call it a ${other}`, () => { const fixed = setCall(a, n, other); correct(fixed, `Pitch ${n + 1} is now a ${other}.`, a.pitches.length - fixed.pitches.length); }, "mini", { "aria-label": `Call pitch ${n + 1} a ${other}` }) : null,
            btn("", () => { const fixed = removePitch(a, n); correct(fixed, `Pitch ${n + 1} removed.`, a.pitches.length - 1 - fixed.pitches.length); }, "icon", { "aria-label": `Remove pitch ${n + 1}` }, icon("close"))) : null);
      }));
      if (picked === null) list.scrollTop = list.scrollHeight;
      locate.firstChild.textContent = p && located(p) ? "Change location" : "Add location";
      locate.setAttribute("aria-expanded", locating);
      if (!p) locating = false;
      fill(about, p ? el("h2", { textContent: `Pitch ${sel + 1} type` }) : null,
        p ? chips("Pitch type", PITCH_TYPES.map((v) => [v, v]), p.type, (v) => enter(setPitch(a, sel, { type: p.type === v ? null : v }), "")) : null,
        p ? el("div", { className: "row tight" }, locate, located(p) ? btn("Remove location", () => { locating = false; enter(setPitch(a, sel, { x: null, y: null }), "Location removed."); locate.focus(); }) : null) : null,
        p && locating ? zone(sel) : null);
      undoBtn.disabled = !history.length && !a.pitches.length && !a.result;
      next.disabled = !a.pitches.length && !a.result && !a.note;
      fill(remove, film ? btn("Film room", async () => { await writing; guard(() => showRoom(film.id, saved ? { go: () => showAtBat(a.id), name: "At-bat" } : null)); }) : null,
        saved ? btn("Delete at-bat", async () => {
          if (!(await confirmBox("Delete this at-bat?", "Delete", "Keep")) || gone) return;
          await writing;
          try { await deleteAtBat(a.id); } catch { return; }
          guard(showAtBats);
        }, "danger", {}, icon("trash")) : null);
      drawTicks();
    });
  }

  setTab(showAtBats, "At-bats");
  screen({ split: true, close: () => { gone = true; stage?.close(); } },
    page("upper", el("header", { className: "head" }, backButton(() => guard(showAtBats)), title, modes),
      el("div", { className: "spread" }, picture, el("div", { className: "box" }, score))),
    wire(),
    page("lower logging", el("div", { className: "logmain" }, entry, list), el("div", { className: "row acts" }, undoBtn, next), said, about,
      el("div", { className: "fields pair-fields" }, field("Date", date), field("Video", link)), field("Note", note), remove));
  draw();
  drawTabs("At-bats", film ? undefined : addHere);
  if (!stage) return;
  roomKeys({ " ": () => stage.toggle(), ArrowLeft: (e) => stage.step(e.shiftKey ? -10 : -1), ArrowRight: (e) => stage.step(e.shiftKey ? 10 : 1) });
  try { await stage.ready; opened = true; follow(); drawTicks(); } catch { said.textContent = "Couldn't open this video."; }
}

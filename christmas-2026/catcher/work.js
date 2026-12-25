// Work on (F10), the top of Training: up to three focuses, each with its last clips, one drill and whether it is getting
// better; and the practice check-ins. The sums are in drills.js.

const NOUNS = { block: ["block", "blocks"], frame: ["frame", "frames"], transition: ["transition", "transitions"], swing: ["swing", "swings"] };
const skillName = (type) => (type === "throw" ? "Throwdowns" : SKILLS[type]);
const TREND_ICON = { "Getting better": "up", Holding: "flat", Slipping: "down" };
// The word, with a shape beside it so it never rests on color.
const trendMark = (word, where) => (word ? el("p", { className: `trend ${TREND_ICON[word]}` }, icon(TREND_ICON[word]), el("span", { textContent: word }), where ? el("span", { className: "where", textContent: where }) : null) : null);
const throwGroup = ({ base, setting }) => `${base} base, ${SETTINGS[setting].toLowerCase()}`;
const focusKey = (f) => `${f.type}\n${f.point}`;
const pointLabel = (f) => cap(f.point);

async function loadSettings() { return (await get("settings", "settings")) ?? {}; }

// What the page says about one focus.
function focusFacts(f, clips) {
  const history = historyOf(clips, f), lately = history.slice(-WINDOW), [good, of] = goodOf(lately);
  const t = f.type === "throw" ? transferTrend(clips) : trend(history), word = t?.word, where = t?.base ? throwGroup(t) : null;
  const said = !of ? (f.type === "throw" ? "No throws to compare yet" : "Not graded yet")
    : f.type === "throw" ? `At your usual or quicker on ${good} of your last ${plural(of, "throw")}`
      : `Good in ${good} of your last ${of} ${NOUNS[f.type][of === 1 ? 0 : 1]}`;
  return { lately, word, where, said };
}

function focusEntry(f, { clips, points, settings }) {
  const { lately, word, where, said } = focusFacts(f, clips), drill = drillFor(settings, f), id = `focus-${focusKey(f).replace(/\W+/g, "-")}`;
  const edit = btn(drill ? "Change drill" : "Add a drill", () => drillSheet(f, settings), "quiet", { "aria-label": `${drill ? "Change the drill" : "Add a drill"} for ${f.point}` });
  return el("article", { className: "focus", "aria-labelledby": id },
    el("header", {}, el("h2", { id, textContent: pointLabel(f) }), el("span", { textContent: skillName(f.type) + (isListed(points, f) ? "" : " (off the list)") })),
    lately.length ? el("div", { className: "cells" }, ...lately.map((x) => markButton(x.clip, `${TYPES[x.clip.type].name.toLowerCase()} from ${shortDay(x.clip.date)}`, x.good ? "Good" : "Work on it", f.type === "throw" ? null : f.point))) : null,
    el("div", { className: "standing" }, el("p", { textContent: said }), trendMark(word, where)),
    drill ? el("p", { className: "drill hand", textContent: drill }) : null,
    edit);
}

// Earlier check-ins, newest first.
function checkinList(checkins) {
  if (!checkins.length) return null;
  return el("details", { className: "more" }, el("summary", { textContent: "Practice check-ins" }),
    el("ul", { className: "checkins" }, ...[...checkins].sort((a, b) => b.date.localeCompare(a.date)).map((c) => el("li", {},
      el("h3", { textContent: dayText(c.date) }),
      c.worked.length ? el("p", { textContent: `Worked on ${c.worked.map((w) => w.point).join(", ")}` }) : null,
      c.note ? el("p", { textContent: c.note }) : null,
      c.next ? el("p", { textContent: `Next time: ${c.next}` }) : null))));
}

// With nothing to work on yet: the way to a first focus.
function noFocus(clips) {
  if (!clips.length) return emptyView("Start with one drill video", addButton());
  const skilled = clips.filter((c) => SKILLS[c.type]).sort((a, b) => byWhen(b, a));
  if (!skilled.length) return emptyView("Add a drill video to get a focus", addButton());
  const next = skilled.find((c) => !clipGrade(c)) ?? skilled[0];
  return emptyView(skilled.some((c) => clipGrade(c)) ? "Nothing stands out yet. Grade a few more." : "Grade a few clips to get a focus",
    btn(`Grade ${SKILLS[next.type].toLowerCase()}`, () => openClip(next), "primary"));
}

// ---------- Sheets ----------

const tick = (label, value, checked) => el("label", { className: "tick" }, el("input", { type: "checkbox", value, checked }), el("span", { textContent: label }));
const ticked = (box) => [...box.querySelectorAll("input:checked")].map((i) => { const [type, point] = i.value.split("\n"); return { type, point }; });
const keep = async (patch, done) => { try { await saveSettings(patch); } catch { return reportSaveError(); } done(); guard(showTraining); };

function changeSheet(focuses, { points, settings }) {
  sheet("Change", (close) => {
    const chosen = new Set(focuses.map(focusKey));
    const groups = [["throw", [{ type: "throw", point: "transfer" }]], ...Object.keys(SKILLS).map((type) => {
      const listed = points.filter((p) => p.type === type).map((p) => ({ type, point: p.name }));
      return [type, [...listed, ...focuses.filter((f) => f.type === type && !isListed(points, f))]];
    })].filter(([, list]) => list.length);
    const box = el("div", { className: "ticklist" }, ...groups.map(([type, list]) => el("fieldset", {}, el("legend", { textContent: skillName(type) }),
      ...list.map((f) => tick(pointLabel(f), focusKey(f), chosen.has(focusKey(f)))))));
    const count = el("span", { role: "status", className: "muted" });
    const limit = () => {
      const n = ticked(box).length;
      for (const i of box.querySelectorAll("input")) i.disabled = !i.checked && n >= MAX_FOCUS;
      count.textContent = `${n} of ${MAX_FOCUS} picked`;
    };
    box.addEventListener("change", limit);
    limit();
    return [box, el("div", { className: "savebar" }, el("div", { className: "row" },
      btn("Save", () => keep({ focus: ticked(box).length ? ticked(box) : null }, close), "primary"),
      settings.focus?.length ? btn("Use suggested", () => keep({ focus: null }, close)) : null, count))];
  });
}

function drillSheet(f, settings) {
  sheet("Drill", (close) => {
    const own = settings.drills?.some((d) => sameFocus(d, f));
    const text = el("textarea", { id: "drill-text", rows: 4, maxLength: MAX_DRILL, value: drillFor(settings, f) ?? "" });
    const without = (cur) => (cur.drills ?? []).filter((d) => !sameFocus(d, f));
    return [el("div", { className: "field" }, el("label", { htmlFor: "drill-text", textContent: `Drill for ${f.point}` }), text),
      el("div", { className: "row" }, btn("Save", () => {
        const words = text.value.trim();
        keep((cur) => ({ drills: words && words !== DRILLS[focusKey(f)] ? [...without(cur), { type: f.type, point: f.point, text: words }] : without(cur) }), close);
      }, "primary"), own && DRILLS[focusKey(f)] ? btn("Use the built-in drill", () => keep((cur) => ({ drills: without(cur) }), close)) : null)];
  }, { keepOpen: true });
}

// Today's check-in: one a day, and saving again replaces it. An empty one is removed.
function checkinSheet(focuses, checkins) {
  const date = localDay(), today = checkins.find((c) => c.date === date);
  sheet("Check in", (close) => {
    const worked = new Set((today?.worked ?? []).map(focusKey));
    const list = [...focuses, ...(today?.worked ?? []).filter((w) => !focuses.some((f) => sameFocus(f, w)))];
    const box = el("fieldset", {}, el("legend", { textContent: "Worked on today" }), ...list.map((f) => tick(pointLabel(f), focusKey(f), worked.has(focusKey(f)))));
    const note = el("textarea", { id: "check-note", rows: 3, maxLength: MAX_NOTE, value: today?.note ?? "" });
    const next = el("input", { id: "check-next", type: "text", maxLength: MAX_NEXT, autocomplete: "off", value: today?.next ?? "" });
    const field = (label, input) => el("div", { className: "field" }, el("label", { htmlFor: input.id, textContent: label }), input);
    return [list.length ? box : null, field("Note", note), field("Next time", next), el("div", { className: "row" }, btn("Save", () => {
      const rec = { date, worked: ticked(box).slice(0, 10), note: note.value.trim() || null, next: next.value.trim() || null };
      keep((cur) => ({ checkins: [...(cur.checkins ?? []).filter((c) => c.date !== date), ...(rec.worked.length || rec.note || rec.next ? [rec] : [])].slice(-MAX_CHECKINS) }), close);
    }, "primary"))].filter(Boolean);
  }, { keepOpen: true });
}

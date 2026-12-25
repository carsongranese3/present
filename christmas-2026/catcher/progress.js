// The figures each part shows under its own list: drill points in Training, times in Throwdowns, contact and chase in
// At-bats, and the oldest and newest clip. Every time comes from popGroups, so an untimed clip is never here.

const monthText = (m) => new Date(m + "-15T12:00:00").toLocaleDateString("en-US", { month: "short", year: "numeric" });
const shortDay = (d) => new Date(d + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
const shortWeekday = (d) => new Date(d + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", ...(d.slice(0, 4) === localDay().slice(0, 4) ? {} : { year: "numeric" }) });
const more = (title, ...kids) => { const list = kids.flat().filter(Boolean); return list.length ? el("details", { className: "more" }, el("summary", { textContent: title }), ...list) : null; };
const trendGroup = (title, list) => (list.length ? el("section", { className: "trends" }, el("h3", { textContent: title }), el("ul", {}, ...list)) : null);

// By month once there are two, by day until then; the best throw is the dashed line.
function popChart(group) {
  const days = popDays(group), months = [...new Set(group.throws.map((x) => monthOf(x.clip.date)))].sort();
  const rows = months.length > 1 ? months.map((m) => {
    const t = group.throws.filter((x) => monthOf(x.clip.date) === m), avg = (k) => t.reduce((a, x) => a + x.times[k], 0) / t.length;
    return { label: monthText(m), pop: avg("pop"), transfer: avg("transfer"), throw: avg("throw") };
  }) : days.map((d) => ({ ...d, label: shortDay(d.date) }));
  const best = group.best.times.pop, scale = Math.max(...rows.map((r) => r.pop), best) * 1.02;
  const at = (v) => `${(100 * v) / scale}%`;
  return el("div", { className: "bars" }, el("p", { className: "key" }, el("span", { className: "tr", textContent: "Transfer" }), el("span", { className: "th", textContent: "Throw" }), el("span", { className: "best", textContent: `Best ${best.toFixed(2)}` })),
    el("ul", {}, ...rows.map((r) => {
      const bar = splitBar(r.transfer, r.throw, scale), line = el("i", { className: "bestline" });
      line.style.left = at(best);
      bar.append(line);
      return el("li", { "aria-label": `${r.label}: transfer ${r.transfer.toFixed(2)} s, throw ${r.throw.toFixed(2)} s, pop time ${r.pop.toFixed(2)} s` },
        el("span", { textContent: r.label }), bar, el("b", { textContent: r.pop.toFixed(2) }));
    })));
}

// Then and now (F10): a name, a word once there is enough, and the counts or times.
const trendRow = (name, word, said) => el("li", {}, el("h3", { textContent: name }), trendMark(word), el("p", { textContent: said }));
function pointRow(name, type, point, clips) {
  const { now, then, word } = trend(pointHistory(clips, type, point));
  return now[1] ? trendRow(name, word, `Good in ${now[0]} of the last ${now[1]}` + (then[1] ? `, ${then[0]} of ${then[1]} before` : "")) : null;
}
const timeSaid = ({ now, then }) => `${secs(now.avg, now.accuracy)} over ${now.n === 1 ? "1 throw" : `the last ${now.n}`}` + (then.n ? `, ${secs(then.avg, then.accuracy)} over the ${then.n} before` : "");
const throwTrends = (clips) => {
  const throws = throwHistory(clips);
  return popGroups(clips).groups.flatMap(({ base, setting }) => ["transfer", "throw"].map((part) => {
    const t = timeTrend(throws.filter((x) => x.base === base && x.setting === setting), part);
    return trendRow(`${cap(part)}, ${throwGroup({ base, setting })}`, t.word, timeSaid(t));
  }));
};

// Oldest and newest clip of these types, side by side.
function thenViews(clips, media, atbats, types, from) {
  const byId = new Map(media.map((m) => [m.id, m]));
  return firstAndLast(clips.filter((c) => types.includes(c.type)), byId).map((p) => {
    const name = [TYPES[p.type].name, p.base && `${p.base} base`, SETTINGS[p.setting].toLowerCase()].filter(Boolean).join(", ");
    const card = (when, c) => el("li", {}, el("p", { textContent: `${when}: ${dayText(c.date)}` }), clipCard(c, byId.get(c.id), () => guard(() => showRoom(c.id)), atbats.find((a) => a.clipId === c.id)));
    return el("section", { className: "panel", "aria-label": name }, el("h3", { textContent: `First and latest: ${name}` }), el("ul", { className: "then" }, card("First", p.oldest), card("Latest", p.newest)),
      el("div", { className: "row" }, btn("Play side by side", () => guard(() => showCompare(p.oldest.id, p.newest.id, from)), "", { "aria-label": `Play side by side, ${name}` }, icon("compare"))));
  });
}

// Training: every point then and now, then by month.
function drillFigures(clips, points, focuses, media) {
  const trends = Object.entries(SKILLS).map(([type, skill]) => {
    const { listed, gone } = pointNames(points, type, clips.filter((c) => c.type === type));
    return trendGroup(skill, [...listed, ...gone].map((p) => pointRow(cap(p), type, p, clips)).filter(Boolean));
  });
  const months = Object.entries(SKILLS).flatMap(([type, skill]) => Object.entries(SETTINGS).map(([setting, where]) => {
    const { months, rows } = goodByMonth(clips.filter((c) => c.type === type && c.setting === setting), points, type);
    return rows.length ? table(`${skill}, ${where.toLowerCase()}: how often Good`, ["Point", ...months.map(monthText)],
      rows.map((r) => [cap(r.point) + (r.gone ? " (off the list)" : ""), ...r.cells.map(([n, of]) => (of ? rateText(n, of) : "–"))])) : null;
  }));
  return [more("Every point", trends), more("By month", months), more("First and latest", thenViews(clips, media, [], Object.keys(SKILLS), { go: showTraining, name: "Training" }))].filter(Boolean);
}

// Throwdowns: averages and best, then by day.
function throwFigures(clips, media) {
  const groups = popGroups(clips).groups, name = (g) => `${g.base} base, ${SETTINGS[g.setting].toLowerCase()}`;
  return [more("Getting quicker?", trendGroup("Transfer and throw", throwTrends(clips))),
    more("Pop times", groups.map((g) => el("section", { className: "panel" }, el("h3", { textContent: cap(name(g)) }),
      el("dl", { className: "averages" }, ...[["Average pop time", secs(g.pop, g.accuracy)], ["Best pop time", secs(g.best.times.pop, g.best.times.accuracy)], ["Throws", String(g.throws.length)]].map(([k, v]) => el("div", {}, el("dt", { textContent: k }), el("dd", { textContent: v })))),
      popChart(g),
      table(`Averages by day, ${name(g)}`, ["Day", "Pop time", "Transfer", "Throw", "Throws"], popDays(g).map((d) => [dayText(d.date), secs(d.pop, d.accuracy), secs(d.transfer, d.accuracy), secs(d.throw, d.accuracy), String(d.n)]))))),
    more("First and latest", thenViews(clips, media, [], ["throw"], { go: showThrowdowns, name: "Throwdowns" }))].filter(Boolean);
}

// At-bats: contact and chase by month.
function atbatFigures(atbats, clips, media) {
  const byMonth = [...new Set(atbats.map((a) => monthOf(a.date)))].sort().map((m) => [m, approach(atbats.filter((a) => monthOf(a.date) === m))]);
  const contact = byMonth.filter(([, a]) => a.contact[1]), chase = byMonth.filter(([, a]) => a.spotted >= MIN_SAMPLE && a.chase[1]);
  return [more("By month", [contact.length ? el("section", { className: "panel" }, el("h3", { textContent: "Contact" }), el("dl", { className: "rates" }, ...contact.map(([m, a]) => rateBar(monthText(m), a.contact)))) : null,
      chase.length ? table("Chase rate: swings at pitches outside the zone", ["Month", "Chased", "Pitches with a location"], chase.map(([m, a]) => [monthText(m), rateText(...a.chase), String(a.spotted)])) : null]),
    more("First and latest", thenViews(clips, media, atbats, ["atbat"], { go: showAtBats, name: "At-bats" }))].filter(Boolean);
}

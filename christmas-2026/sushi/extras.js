// Passport pages after the stamps: Favorites, Special stamps, Year in Sushi. Worked out in sushi.js, nothing stored
// except edited captions (localStorage).

const num = (r) => Math.round(r * 10) / 10;

function favoritesPage() {
  const kinds = topKinds(S.visits), places = topPlaces(S.visits);
  const entry = (x, name, open, art = null) => el("li", {}, el("button", { type: "button", className: art ? "with-art" : "", onclick: go(open) },
    art, el("strong", { textContent: name }), el("span", { className: "sub" }, stars(num(x.avg)), ` ${plural(x.count, "visit")}`)));
  const list = (items) => el("ol", { className: "visits ranked" }, ...items);
  return { id: "favorites", name: "Favorites", body: kinds.length ? [
    h2("Top 10 sushi"), list(kinds.map((x) => entry(x, label(x.id), () => showKind(x.id), inked(kind(x.id))))),
    places.length ? h2("Top places") : null, places.length ? list(places.map((x) => entry(x, placeName(x.id), () => showPlace(x.id, showPassport)))) : null
  ].filter(some) : [p("No ratings yet", { className: "sub" })] };
}

function specialPage() {
  const all = specials(S.visits, S.places), got = all.filter((s) => s.date);
  const earned = (s) => {
    const look = lookOf(s.id), stamp = stampSvg(look, { art: DRAW.special[s.id], name: s.name, date: shortDate(s.date) });
    stamp.style.rotate = `${look.tilt}deg`;
    return el("li", {}, el("div", { className: "stamp special" }, stamp, el("span", { className: "sr", textContent: `${s.name}, earned ${fmtDate(s.date)}` })));
  };
  const open = (s) => el("li", {}, el("div", { className: "stamp untried special" },
    emptyBox(DRAW.special[s.id], s.name, el("span", { className: "have", textContent: `${s.have} of ${s.need}` })), el("span", { className: "sr", textContent: "not earned yet" })));
  return { id: "special", name: "Special stamps", count: `${got.length} of ${all.length}`, body: [
    got.length ? el("ul", { className: "stamps grand", role: "list" }, ...got.map(earned)) : null,
    got.length < all.length ? el("ul", { className: "stamps", role: "list" }, ...all.filter((s) => !s.date).map(open)) : null
  ].filter(some) };
}

function yearPage() {
  const list = years(S.visits), box = el("div", { className: "year-box" });
  const year = list.includes(ui.year) ? ui.year : list[0];
  return { id: "year", name: "Year in Sushi", count: year,
    body: year ? [list.length > 1 ? row(...list.map((y) => btn(y, go(() => showYear(y)), "choice", { "aria-pressed": String(y === year) }))) : null, box].filter(some)
      : [p("No year with 3 visits yet", { className: "sub" })],
    open: () => { if (year) guard(() => yearView(box, year)); } };
}

// ---- one year ----
const CAPTIONS = (year) => `${LS_PREFIX}captions:${year}`;
// What a card says, names left out. A caption written about other numbers no longer fits.
const cardFact = (c) => [c.value, ...c.lines, c.ref].join("|");   // ref: which top place, as its name is left out
// Only the captions that still fit. One written with restaurant names on shows only while they are on.
function readCaptions(year, stats, names) {
  const facts = new Map(yearCards(stats, false).map((c) => [c.key, cardFact(c)]));
  try {
    const list = JSON.parse(localStorage.getItem(CAPTIONS(year)));
    return new Map(list.filter((c) => typeof c.key === "string" && c.fact === facts.get(c.key) && (names || c.named === false) && typeof c.title === "string" && typeof c.line === "string").map((c) => [c.key, { title: c.title.slice(0, 60), line: c.line.slice(0, 160) }]));
  } catch { return new Map(); }
}

// One card per fact: { key, head, value, lines: [], named: true when it holds restaurant names }
function yearCards(stats, showNames) {
  const cards = [], add = (key, head, value, lines = [], ref = "") => cards.push({ key, head, value: String(value), lines, ref });
  add("visits", "Visits", stats.visits);
  add("kinds", "Kinds of sushi", stats.kinds);
  add("stamps", "New stamps", stats.newStamps.length, stats.newStamps.slice(0, 5).map(label));
  if (stats.topKind) add("topKind", "Top sushi", label(stats.topKind[0]), [plural(stats.topKind[1], "visit")]);
  if (stats.topPlace) add("topPlace", "Top place", showNames ? placeName(stats.topPlace[0]) : "A favorite spot", [plural(stats.topPlace[1], "visit")], stats.topPlace[0]);
  if (stats.cities.length) add("cities", stats.cities.length === 1 ? "City" : "Cities", stats.cities.length, stats.cities.slice(0, 5));
  return cards;
}
// The drawing on each card, and its ink.
const CARD_LOOK = { visits: ["first-visit", "blue"], kinds: ["kinds-25", "violet"], stamps: ["omakase", "green"], topKind: [null, "rust"], topPlace: ["regular", "blue"], cities: ["cities-3", "green"] };
const cardArt = (key, stats) => (key === "topKind" ? kind(stats.topKind[0]).art : DRAW.special[CARD_LOOK[key][0]]);

const showYear = (year) => { ui.year = year; return showPassport("year"); };

async function yearView(box, year) {
  const stats = yearStats(S.visits, S.places, year);
  const mine = (await Promise.all(S.visits.filter((v) => v.date.startsWith(year + "-")).map((v) => photosOf(v.id)))).flat();
  const photos = bestPhotos(mine, S.visits);
  let names = lsGet("shareNames") !== "0", captions = null, shot = null;
  const track = el("div", { className: "year-track", tabIndex: 0, role: "group", "aria-label": `${year} cards` }), at = p("", { role: "status", className: "sub" });
  const status = p("", { role: "status", className: "sub" }), editor = el("div", { className: "captions" });
  let cards = [], i = 0;
  const left = (c) => c.offsetLeft - track.firstElementChild.offsetLeft;
  const turn = (to, say = true) => {
    i = Math.max(0, Math.min(track.children.length - 1, to));
    if (say) track.scrollTo({ left: left(track.children[i]), behavior: still() ? "instant" : "smooth" });
    at.textContent = `Card ${i + 1} of ${track.children.length}`;
    [...track.children].forEach((c, j) => { c.inert = j !== i; });
  };
  let settle;
  track.addEventListener("scroll", () => {
    clearTimeout(settle);
    settle = setTimeout(() => {
      if (!track.isConnected) return;
      const near = [...track.children].map((c) => Math.abs(left(c) - track.scrollLeft));
      const to = near.indexOf(Math.min(...near));
      if (to !== i) turn(to, false);
    }, 120);
  }, { passive: true });
  track.onkeydown = (e) => { if (e.key === "ArrowRight") { e.preventDefault(); turn(i + 1); } if (e.key === "ArrowLeft") { e.preventDefault(); turn(i - 1); } };
  const card = (c) => {
    const said = captions.get(c.key);
    return el("section", { className: `year-card ink-${CARD_LOOK[c.key][1]}` }, artSvg(cardArt(c.key, stats), "big"),
      said?.title ? el("p", { className: "caption", textContent: said.title }) : null, el("h2", { textContent: c.head }),
      el("p", { className: "big", textContent: c.value }), ...c.lines.map((t) => p(t)), said?.line ? p(said.line, { className: "sub" }) : null);
  };
  const draw = () => {
    cards = yearCards(stats, names);
    captions = readCaptions(year, stats, names);
    shot = null;
    fill(track, ...cards.map(card), photos.length ? el("section", { className: "year-card ink-violet" }, el("h2", { textContent: "Best-rated photos" }),
      el("div", { className: "strip" }, ...photos.map((ph) => el("img", { src: blobUrl(ph.thumb ?? ph.blob), alt: ph.kindId ? label(ph.kindId) : "Photo from a visit", width: 120, height: 120 })))) : null);
    turn(i);
  };
  const nameBox = el("input", { type: "checkbox", id: "names", checked: names });
  nameBox.onchange = () => { names = nameBox.checked; lsSet("shareNames", names ? "1" : "0"); draw(); if (editor.childElementCount) editor.replaceChildren(); };
  const share = btn("Share", async () => {
    const release = hold(share);
    status.textContent = "Making the picture…";
    try {
      const blob = shot ?? (shot = await yearPicture(year, cards, captions, photos, stats.topKind && kind(stats.topKind[0]).art));
      status.textContent = "";
      await saveToPhotos(blob, `sushi-${year}.jpg`);
    } catch { status.textContent = "Couldn't make the picture. Try again."; }
    release();
  }, "primary");
  // Gemini's titles come back as editable fields; nothing is kept until Use these is tapped.
  const write = hasAI() ? aiButton("Write captions", status, async () => {
    const named = names, found = await aiCaptions(stats, cards, named, () => editor.isConnected && names === named);
    if (!editor.isConnected || names !== named) return;   // the names choice changed while waiting: ask again
    const facts = yearCards(stats, false).map(cardFact);
    const fields = found.map((c, n) => {
      const title = el("input", { type: "text", value: c.title, maxLength: 60, "aria-label": `Title for ${cards[n].head}` });
      const line = el("input", { type: "text", value: c.line, maxLength: 160, "aria-label": `Line for ${cards[n].head}` });
      return { key: cards[n].key, fact: facts[n], named, title, line };
    });
    fill(editor, h2("Captions"), ...fields.flatMap((f) => [f.title, f.line]), row(
      btn("Use these", () => {
        const list = fields.map((f) => ({ key: f.key, fact: f.fact, named: f.named, title: f.title.value.trim(), line: f.line.value.trim() }));
        lsSet(`captions:${year}`, JSON.stringify(list));
        editor.replaceChildren(); i = 0; draw(); status.textContent = "Captions added."; write.focus();
      }, "primary"),
      btn("Discard", () => { editor.replaceChildren(); write.focus(); })));
    fields[0].title.focus();
  }) : null;
  if (!box.isConnected) return;
  fill(box, track,
    el("div", { className: "turner" }, iconBtn("prev", "Previous card", () => turn(i - 1)), at, iconBtn("next", "Next card", () => turn(i + 1))),
    el("label", { className: "check" }, nameBox, "Show restaurant names"),
    row(share, write), status, editor);
  draw();
}

// One tall picture of every card, drawn on the phone. Restaurant names are already left out of the cards when turned off.
async function yearPicture(year, cards, captions, photos, topArt = null) {
  const W = 1080, pad = 80, c = document.createElement("canvas"), g = c.getContext("2d");
  const serif = (size) => `600 ${size}px Besley, Georgia, serif`, sans = (size, weight = 500) => `${weight} ${size}px ${STAMP_FONT}`;
  await Promise.allSettled([serif(40), sans(40)].map((f) => document.fonts.load(f)));
  const rows = [];   // [text, font, color, gap above, size]
  const add = (text, f, size, color, gap = 0) => {
    g.font = f;
    wrapText(text, 0, 0, W - pad * 2, (t) => g.measureText(t).width).forEach((t, n) => rows.push([t, f, color, n ? 0 : gap, size]));
  };
  const INK = "#1d2746", SOFT = "#4b5272", RUST = "#a3361d";
  add(`${year} in Sushi`, serif(86), 86, INK);
  for (const k of cards) {
    const said = captions.get(k.key);
    add(said?.title || k.head, sans(38, 600), 38, SOFT, 56);
    add(k.value, serif(70), 70, k.key === "topKind" ? RUST : INK, 8);
    if (k.lines.length) add(k.lines.join(", "), sans(36), 36, INK, 6);
    if (said?.line) add(said.line, sans(36), 36, SOFT, 6);
  }
  const textH = rows.reduce((h, r) => h + r[3] + r[4] * 1.2, 0), side = (W - pad * 2 - 20) / 2, photoRows = Math.ceil(photos.length / 2), artH = topArt ? 340 : 0;
  c.width = W;
  c.height = Math.ceil(pad * 2 + artH + textH + (photoRows ? 50 + photoRows * (side + 20) : 0));
  g.fillStyle = "#e5e2ef";
  g.fillRect(0, 0, W, c.height);
  g.strokeStyle = INK;
  g.lineWidth = 3; g.strokeRect(24, 24, W - 48, c.height - 48);
  g.lineWidth = 1.5; g.strokeRect(36, 36, W - 72, c.height - 72);
  g.textBaseline = "top";
  g.textAlign = "center";
  let y = pad;
  rows.forEach(([t, f, color, gap, size], n) => {
    y += gap;
    g.font = f; g.fillStyle = color;
    g.fillText(t, W / 2, y, W - pad * 2);
    y += size * 1.2;
    if (n === 0 && topArt) { drawOnCanvas(g, topArt.big, (W - 520) / 2, y + 12, 520 / 80, RUST, "#e5e2ef"); y += artH; }
  });
  y += 50;
  for (let n = 0; n < photos.length; n++) {
    const bmp = await createImageBitmap(photos[n].blob), cut = Math.min(bmp.width, bmp.height);
    g.drawImage(bmp, (bmp.width - cut) / 2, (bmp.height - cut) / 2, cut, cut, pad + (n % 2) * (side + 20), y + Math.floor(n / 2) * (side + 20), side, side);
    bmp.close();
  }
  return toJpeg(c, 0.9);
}

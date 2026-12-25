// Year in Food (F10): swipeable cards, and one picture for the share sheet.

const yearUi = { year: null, names: true };

// Up to four photos from the year's best meals, one per meal first.
async function bestPhotos(summary) {
  // shortcut: reads the photos of the 12 best meals only, plenty unless most of them have none.
  const ids = [...summary.mealRank].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([id]) => id);
  const sets = await Promise.all(ids.map(photosOf));
  return [...sets.map((s) => s[0]), ...sets.flatMap((s) => s.slice(1))].filter(Boolean).slice(0, 4);
}

// The cards' words, used on screen and in the picture. names off: no restaurant name anywhere.
function yearFacts(y, labels, names) {
  const name = (place) => labels.get(place?.id) ?? "";
  return [
    { title: "Meals", big: String(y.meals), lines: [y.year] },
    { title: "Places", big: String(y.places), lines: [`${y.newPlaces} new this year`] },
    y.top ? { title: "Top place", big: names ? name(y.top.place) : plural(y.top.visits, "visit"), lines: [names ? plural(y.top.visits, "visit") : "To your top place"] } : null,
    y.bests.length ? { title: "Number one", big: "", lines: y.bests.map((b) => `${b.list.name}: ${b.dish.name}${names && b.place ? ` at ${name(b.place)}` : ""}`) } : null,
    { title: "How you ate", big: "", lines: y.ways.map(([, label, n]) => `${label}: ${n}`) }
  ].filter(Boolean);
}

// Breaks text to the width, inside a word only when the word alone is too wide; past `most` lines it ends in an ellipsis.
function wrapText(g, text, width, most = 2) {
  const lines = [""];
  for (const word of String(text).split(" ")) {
    const last = lines.length - 1, joined = lines[last] ? `${lines[last]} ${word}` : word;
    if (g.measureText(joined).width <= width) { lines[last] = joined; continue; }
    if (lines[last]) lines.push("");
    for (const ch of word) {
      if (g.measureText(lines[lines.length - 1] + ch).width > width) lines.push("");
      lines[lines.length - 1] += ch;
    }
  }
  if (lines.length <= most) return lines;
  let end = lines[most - 1];
  while (end && g.measureText(end + "…").width > width) end = end.slice(0, -1);
  return [...lines.slice(0, most - 1), end + "…"];
}

async function yearPicture(y, facts, photos) {
  const W = 1080, pad = 72, width = W - pad * 2;
  await Promise.all(["900 72px Sansita", "800 60px Sansita", "600 36px Asap"].map((f) => document.fonts.load(f))).catch(() => {});
  const c = document.createElement("canvas"), g = c.getContext("2d");
  // Laid out twice: once to learn the height, once to draw.
  const lay = (draw) => {
    let top = pad;
    const text = (value, size, weight, color, most) => {
      g.font = `${weight} ${size}px ${weight >= 800 ? "Sansita, " : ""}Asap, -apple-system, system-ui, sans-serif`;
      for (const line of wrapText(g, value, width, most)) { if (draw) { g.fillStyle = color; g.fillText(line, pad, top + size); } top += size * 1.25; }
    };
    text(`Year in Food ${y.year}`, 72, 900, "#25217a", 2);
    const panel = top + 24;
    top = panel + 12;
    for (const f of facts) {
      top += 36;
      text(f.title, 40, 800, "#ffcb2e", 1);
      if (f.big) text(f.big, 64, 900, "#fff", 2);
      for (const line of f.lines) if (line !== y.year) text(line, 36, 600, "#fff", 2);
    }
    if (!draw) panelHeight = top + 36 - panel;
    return top + 36 + pad;
  };
  let panelHeight = 0;
  const textHeight = lay(false), side = (width - 24) / 2;
  const rows = Math.ceil(photos.length / 2);
  c.width = W;
  c.height = Math.round(textHeight + (rows ? rows * (side + 24) : 0));
  g.fillStyle = "#ffcb2e"; g.fillRect(0, 0, c.width, c.height);
  // The dark carton the words sit on, its top found from the height measured above.
  g.fillStyle = "#25217a"; g.fillRect(pad - 36, textHeight - pad - panelHeight, width + 72, panelHeight);
  lay(true);
  for (const [i, ph] of photos.entries()) {
    const bmp = await createImageBitmap(ph.blob);
    const s = Math.min(bmp.width, bmp.height);
    g.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, pad + (i % 2) * (side + 24), textHeight - pad + 24 + Math.floor(i / 2) * (side + 24), side, side);
    bmp.close();
  }
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("No picture"))), "image/jpeg", 0.9));
}

async function showYear() {
  await refreshStats();
  const data = await loadData(), years = yearsWithEnough(data.meals);
  if (!years.length) return showPlaces();
  if (!years.includes(yearUi.year)) yearUi.year = years[0];
  const y = yearSummary(data, yearUi.year), labels = labelsFor(data.places), photos = await bestPhotos(y).catch(() => []);
  const plain = new Map(data.places.map((x) => [x.id, x.name]));   // for the picture: a twin's label can hold its address
  const status = p("", "small", { role: "status" });
  const track = el("div", { className: "cards", tabIndex: 0, role: "group", "aria-label": `${y.year} cards, swipe or use Previous and Next` });
  const where = p("", "small", { role: "status" });
  let picture = null, made = 0;
  const share = btn("Share", async () => {
    if (!picture || share.disabled) return;
    share.disabled = true;
    try { await saveToPhotos(picture, `food-${y.year}.jpg`); } catch { status.textContent = "Couldn't share. Try again."; }
    share.disabled = false;
  }, "primary", { disabled: true });
  // The picture is made ahead of the tap: the share sheet only opens straight from one.
  const draw = () => {
    const facts = yearFacts(y, labels, yearUi.names), mine = ++made;
    const slide = (title, ...kids) => el("section", { className: "slide" }, el("div", { className: "panel" }, el("h2", { textContent: title }), ...kids));
    const best = y.bests[0];
    const art = (title) => foodArt(title === "Top place" && stats.get(y.top.place.id) ? placeKind(stats.get(y.top.place.id))
      : title === "Number one" ? foodKind(best.dish.name, best.place?.cuisines ?? []) : title === "Meals" ? "burger" : "box");
    const cards = facts.map((f) => slide(f.title, f.big ? el("p", { className: "big", textContent: f.big }) : null, ...f.lines.map((l) => p(l)), art(f.title)));
    if (photos.length) cards.push(slide("Best photos",
      el("div", { className: "thumbs" }, ...photos.map((ph, i) => el("img", { src: blobUrl(ph.thumb ?? ph.blob), alt: `Photo ${i + 1} from ${y.year}` })))));
    fill(track, ...cards);
    share.disabled = true;
    picture = null;
    requestAnimationFrame(place);
    yearPicture(y, yearFacts(y, plain, yearUi.names), photos).then((b) => { if (mine === made) { picture = b; share.disabled = false; status.textContent = ""; } },
      () => { if (mine === made) status.textContent = "Couldn't make the picture."; });
  };
  const index = () => Math.round(track.scrollLeft / (track.clientWidth || 1));
  const place = () => { where.textContent = `${index() + 1} of ${track.children.length}`; };
  const step = (by) => track.scrollTo({ left: (index() + by) * track.clientWidth, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  track.addEventListener("scroll", () => requestAnimationFrame(place), { passive: true });
  const steps = row(btn("Previous", () => step(-1), "quiet"), where, btn("Next", () => step(1), "quiet"));
  steps.classList.add("steps-row");
  const shareRow = row(el("label", { className: "check" }, el("input", { type: "checkbox", checked: yearUi.names, onchange: (e) => { yearUi.names = e.target.checked; draw(); } }), "Restaurant names"), share);
  shareRow.classList.add("share-row");
  show(go(showYear), topBar("Year in Food", go(showPlaces), "year"),
    years.length > 1 ? field("y-year", "Year", select(years.map((v) => [v, v]), yearUi.year, async (v) => { yearUi.year = v; await showYear(); $("y-year").focus(); })) : null,
    track, steps, shareRow, status, tabbar("places"));
  draw();
}

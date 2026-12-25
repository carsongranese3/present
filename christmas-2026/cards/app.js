// Cards UI, V5 "Card shop": a shelf of binders (one per card type), one pocket per player / Pokémon (docs/design.md).
// Calls only the cards.js contract and the shell. User text is only ever set with textContent / value, never innerHTML.
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith("aria-") || k.startsWith("data-") || k === "role" ? e.setAttribute(k, v) : (e[k] = v);
  e.append(...kids.filter((k) => k !== null && k !== undefined && k !== false && k !== ""));
  return e;
}
const btn = (text, onclick, className = "", props = {}) => el("button", { type: "button", textContent: text, onclick, className, ...props });
const fill = (box, ...kids) => box.replaceChildren(...kids.filter((k) => k !== null && k !== undefined && k !== false && k !== ""));
const p = (text, props = {}) => el("p", { textContent: text, ...props });
// Nothing here yet: a window with a drawing and one button; it goes away with the first entry.
const startWindow = (art, title, label = null, fn = null) => el("section", { className: "start panel" }, art, el("h2", { textContent: title }), label ? btn(label, fn, "primary") : null);
const longest = (text) => Math.max(...text.split(/\s+/).map((w) => w.length));
const titlePen = document.createElement("canvas").getContext("2d");
const titleEm = (text) => { titlePen.font = '100px "Bowlby One"'; return Math.max(...text.split(/\s+/).map((w) => titlePen.measureText(w).width / 100)); };
// a title whose longest word fits: `room` letters at full size, and never wider than `em` (wide letters like M and W)
const fitted = (text, room, em = 8.5) => { const h = el("h1", { textContent: text }); h.style.setProperty("--fit", (Math.floor(Math.min(1, room / longest(text), em / titleEm(text)) * 100) / 100)); return h; };
const packArt = (key) => el("div", { className: "pack", "data-binder": key, "aria-hidden": "true" }, el("i", { className: "pi" }), el("i", { className: "pf" }), el("i", { className: "ps" }));
const burstArt = (name) => el("div", { className: "start-burst" }, icon(name));
const tag = (text, className = "") => el("p", { className: "gun " + className, textContent: text });   // a torn price tag
const panel = (...kids) => el("section", { className: "panel" }, ...kids);
const bar = (...kids) => el("div", { className: "bar" }, ...kids);
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const fmtDate = (iso) => {
  const d = new Date(iso);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) });
};
// Readable messages come from our own Error("..."); anything else (storage errors) gets a plain line.
const friendly = (e) => (e?.constructor === Error ? e.message : "Something went wrong. Nothing was changed.");

const TYPES = ["grass", "fire", "water", "lightning", "psychic", "fighting", "darkness", "metal", "fairy", "dragon", "colorless", "trainer", "energy"];
const RARITIES = ["common", "uncommon", "rare", "holo", "special"];
const SPORTS = ["baseball", "basketball", "football", "soccer", "hockey", "other"];

// ---------- state ----------
let D = { cards: [], wants: [], sets: [], S: null };
const ui = { section: "pokemon", binder: "pokemon", query: "", page: {}, filter: {} };   // page and filter: per binder, while the app is open
let current = { refresh: null };
let urls = [];

async function reload() {
  [D.cards, D.wants, D.sets, D.S] = await Promise.all([listCards(), listWants(), listSets(), getSettings()]);
}
const shownSections = () => ["pokemon", "sports"].filter((s) => D.S[s === "pokemon" ? "showPokemon" : "showSports"] !== false);
function setSection(s) { ui.section = s; ui.query = ""; lsSet("section", s); }
function ensureSection() {
  const shown = shownSections();
  if (!shown.includes(ui.section)) {
    const saved = lsGet("section");
    ui.section = shown.includes(saved) ? saved : shown[0];
  }
}
const otherSection = () => (ui.section === "pokemon" ? "sports" : "pokemon");

// Frees photo URLs no longer on screen (only <img src="blob:…"> counts: a blob URL used any other way must manage itself). Runs after the new screen is in, so URLs made while building it survive.
function revokeUrls() {
  const live = new Set([...document.querySelectorAll('img[src^="blob:"]')].map((i) => i.src));
  urls = urls.filter((u) => live.has(u) || (URL.revokeObjectURL(u), false));
}
const blobUrl = (blob) => { const u = URL.createObjectURL(blob); urls.push(u); return u; };

// Replaces the screen. name "home" shows the shell banners; refresh re-draws it after an undo or an import.
function show(name, refresh, ...kids) {
  current = { name, refresh };
  $("banners").classList.toggle("quiet", name !== "home");
  $("app").className = "s-" + name;
  $("app").replaceChildren(...kids.filter(Boolean));
  revokeUrls();
  if ($("backup").hidden) window.scrollTo(0, 0);   // a redraw behind Settings leaves Settings where it is
}
// The section strip at the top of a screen: the card's binder when given, else the section (colored as the binder in view).
// < > on the strip flip Pokémon / Sports and redraw this screen (only when both sections are shown).
const bandKey = (section, binder) => binder ?? (binderSection(ui.binder) === section ? ui.binder : section === "pokemon" ? "pokemon" : "other");
const band = (section) => {
  const strip = el("div", { className: "band", "data-section": section, "data-binder": bandKey(section) }, el("span", { textContent: label("section", section) }));
  if (shownSections().length < 2) return strip;
  const other = section === "pokemon" ? "sports" : "pokemon";
  const flip = () => {
    const b = binderShelf(D.cards, D.S).find((x) => x.section === other);
    if (b) setBinder(b.key); else setSection(other);   // move the binder too, so the shelf doesn't flip it back
    current.refresh();
  };
  const arrow = (name, dir) => el("button", { type: "button", className: "arrow", onclick: flip, "aria-label": `${dir}: ${label("section", other)}` }, icon(name));
  strip.classList.add("switch");
  strip.prepend(arrow("back", "Previous"));
  strip.append(arrow("next", "Next"));
  return strip;
};
// A guarded screen: a failure shows a plain message with a way home.
async function guard(fn) {
  try { await fn(); } catch (e) {
    show("error", null, el("h1", { textContent: "Something went wrong" }), panel(p(friendly(e), { role: "alert" })), bar(btn("Home", showShelf, "primary big")));
  }
}
const topRow = (title) => el("div", { className: "top" }, el("h1", { textContent: title }));

// ---------- picture boxes (lazy thumbnails) ----------
const io = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { io.unobserve(e.target); loadThumb(e.target); }
}, { rootMargin: "300px" });

async function loadThumb(box, now = false) {
  if (!box.dataset.photo) return;
  try {
    const ph = await getPhoto(box.dataset.photo);
    if (!ph) { fill(box, el("span", { className: "sr", textContent: box.dataset.name + ": " }), el("span", { className: "pic-name pic-missing", textContent: "Photo missing" })); return; }
    box.classList.add("has-img");
    fill(box, el("img", { src: blobUrl(ph.thumb ?? ph.blob), alt: box.dataset.name, loading: now ? "eager" : "lazy" }));
    if (now) await box.firstChild.decode();
  } catch { /* the name stays showing */ }
}
// thing: a card or a want (section, name, photoId).
function pic(thing, extra = "") {
  // No photo: a drawn card of its binder with the name on it.
  const box = el("div", { className: "pic " + extra, "data-section": thing.section, "data-binder": thing.sport || thing.section === "pokemon" ? binderOf(thing) : "other", "data-name": thing.name }, el("span", { className: "pic-name", textContent: thing.name }));
  if (thing.photoId) { box.dataset.photo = thing.photoId; io.observe(box); }
  return box;
}
const miniTile = (c, onclick) => el("button", { type: "button", className: "row-btn", onclick },
  pic(c, "mini"), el("span", { className: "row-text", textContent: c.name }));

// ---------- Corner crop: drag four dots onto the card's corners; the photo is straightened into a flat card ----------
// Resolves processPhoto's result, or null when cancelled. "Use whole photo" keeps the photo as taken.
async function cardPhoto(file) {
  let corners = null, note = "";
  if (hasAI()) {
    const wait = busy("Finding the corners…");
    try { corners = cleanScan(await scanCard(file)).corners; } catch (e) { note = aiMessage(e); }
    wait.close();
    if (!corners && !note) note = "Gemini couldn't find the corners. Drag the dots yourself.";
  }
  const picked = await cornerCrop(file, corners, note);
  return picked ? processPhoto(picked, 800, 0.8) : null;
}
const aiMessage = (e) => (e instanceof AIError ? e.message : "Gemini couldn't help this time.");
// A small "working on it" box; close() when done.
function busy(text) {
  const d = el("dialog", { className: "choice busy" }, p(text, { role: "status" }));
  d.addEventListener("cancel", (e) => e.preventDefault());
  document.body.append(d);
  d.showModal();
  return { close: () => { d.close(); d.remove(); } };
}
// + with a Gemini key: take or pick a photo, Gemini reads the card and finds its corners, the form opens filled in.
function pickPhoto() {
  return new Promise((res) => {
    const d = el("dialog", { className: "choice" });
    let out = null;
    const input = (capture) => {
      const i = el("input", { type: "file", accept: "image/*", hidden: true });
      if (capture) i.capture = "environment";
      i.onchange = () => { out = i.files[0] ?? null; d.close(); };
      return i;
    };
    const cam = input(true), lib = input(false);
    d.append(el("div", { className: "vstack" }, el("h2", { textContent: "Add a card" }),
      btn("Take photo", () => cam.click(), "primary big"), btn("Choose from library", () => lib.click(), "big"),
      btn("Type it in instead", () => { out = "type"; d.close(); }), btn("Cancel", () => d.close())), cam, lib);
    d.addEventListener("close", () => { d.remove(); res(out); }, { once: true });
    document.body.append(d);
    d.showModal();
  });
}
async function scanAdd(draft) {
  const base = { sport: sportOf(ui.binder), ...draft };
  const back = current.refresh ?? showShelf;
  const open = (extra = {}, hint = "") => {
    const section = shownSections().includes(extra.section) ? extra.section : ui.section;   // Gemini can read a card of the hidden section
    return showForm({ section, draft: { ...base, ...extra, section }, hint, onCancel: back, onSaved: afterSaved });
  };
  const file = await pickPhoto();
  if (!file) return;
  if (file === "type") return open();
  let scan = { corners: null, draft: {} }, problem = "";
  const wait = busy("Reading your card…");
  try { scan = cleanScan(await scanCard(file)); } catch (e) { problem = aiMessage(e); }
  wait.close();
  let photo;
  try {
    const picked = await cornerCrop(file, scan.corners, problem || (scan.corners ? "" : "Gemini couldn't find the corners. Drag the dots yourself."));
    if (!picked) return;
    photo = await processPhoto(picked, 800, 0.8);
  } catch { return open({}, "Couldn't read that photo. Fill it in yourself, or tap Retake."); }
  // A name the kid started from (a player page) wins over Gemini's reading.
  const extra = { ...scan.draft, ...(draft.name ? { name: draft.name } : {}), photo };
  const filled = Object.keys(scan.draft).some((k) => k !== "section");
  return open(extra, problem ? problem + " Fill it in yourself."
    : filled ? "Gemini filled this in. Check it, then tap Save." : "Gemini couldn't read this card. Fill it in yourself.");
}
async function cornerCrop(file, found = null, note = "") {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const src = el("canvas", { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k), className: "crop-img", role: "img", "aria-label": "Your photo" });
  src.getContext("2d").drawImage(bmp, 0, 0, src.width, src.height);
  bmp.close();
  const warn = p("", { role: "alert", className: "err" });
  const pts = found ? found.map((q) => [...q]) : [[0.12, 0.12], [0.88, 0.12], [0.88, 0.88], [0.12, 0.88]];   // fractions of the photo
  const svg = document.createElementNS(SVGNS, "svg");
  svg.setAttribute("viewBox", "0 0 1 1"); svg.setAttribute("preserveAspectRatio", "none"); svg.setAttribute("aria-hidden", "true");
  const poly = document.createElementNS(SVGNS, "polygon");
  poly.setAttribute("vector-effect", "non-scaling-stroke");
  svg.append(poly);
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const dots = ["Top left", "Top right", "Bottom right", "Bottom left"].map((name, i) => {
    const d = el("button", { type: "button", className: "crop-dot", "aria-label": `${name} corner. Drag, or use the arrow keys.` }, el("span"));
    d.onpointerdown = (e) => { d.setPointerCapture(e.pointerId); e.preventDefault(); };
    d.onpointermove = (e) => {
      if (!d.hasPointerCapture(e.pointerId)) return;
      const r = src.getBoundingClientRect();
      pts[i] = [clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height)];
      place();
    };
    d.onkeydown = (e) => {
      const step = e.shiftKey ? 0.05 : 0.01, mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
      if (!mv) return;
      e.preventDefault(); pts[i] = [clamp(pts[i][0] + mv[0]), clamp(pts[i][1] + mv[1])]; place();
    };
    return d;
  });
  const place = () => {
    dots.forEach((d, i) => { d.style.left = pts[i][0] * 100 + "%"; d.style.top = pts[i][1] * 100 + "%"; });
    poly.setAttribute("points", orderCorners(pts).map((p) => p.join(",")).join(" "));
  };
  place();
  const d = el("dialog", { className: "corners", "aria-label": "Line up the corners" },
    el("h2", { textContent: "Line up the corners" }),
    p(found ? "Gemini found the corners. Drag a dot if it's off." : "Drag each dot onto a corner of the card."),
    note ? p(note, { className: "ai-note", role: "status" }) : null, warn,
    el("div", { className: "crop-wrap" }, el("div", { className: "crop-stage" }, src, svg, ...dots)),
    el("div", { className: "crop-actions" },
      btn("Use corners", () => {
        const q = orderCorners(pts);
        const area = Math.abs(q.reduce((a, p, i) => { const n = q[(i + 1) % 4]; return a + p[0] * n[1] - n[0] * p[1]; }, 0)) / 2;
        if (area < 0.02) { warn.textContent = "The dots are too close together. Spread them onto the card's corners."; return; }
        d.close("crop");
      }, "primary big", { autofocus: true }), btn("Use whole photo", () => d.close("whole")), btn("Cancel", () => d.close("cancel"))));
  document.body.append(d);
  const how = await new Promise((res) => { d.addEventListener("close", () => res(d.returnValue), { once: true }); d.showModal(); });
  d.remove();
  if (how === "whole") return file;
  if (how !== "crop") return null;
  return warpCard(src, pts);
}
// Straightens the quad into a card: 5:7, portrait unless the quad is wider than tall. Bilinear sampling.
function warpCard(src, pts) {
  const q = orderCorners(pts.map(([x, y]) => [x * src.width, y * src.height]));
  const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const wide = len(q[0], q[1]) + len(q[3], q[2]) > len(q[0], q[3]) + len(q[1], q[2]);
  const [ow, oh] = wide ? [800, 572] : [572, 800];
  const map = squareToQuad(q);
  const W = src.width, H = src.height, sd = src.getContext("2d").getImageData(0, 0, W, H).data;
  const out = new ImageData(ow, oh), od = out.data;
  for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) {
    let [sx, sy] = map((x + 0.5) / ow, (y + 0.5) / oh);
    sx = Math.max(0, Math.min(W - 1.001, sx - 0.5)); sy = Math.max(0, Math.min(H - 1.001, sy - 0.5));
    const x0 = sx | 0, y0 = sy | 0, fx = sx - x0, fy = sy - y0, i = (y0 * W + x0) * 4, o = (y * ow + x) * 4;
    for (let c = 0; c < 3; c++) {
      const top = sd[i + c] * (1 - fx) + sd[i + 4 + c] * fx, bot = sd[i + W * 4 + c] * (1 - fx) + sd[i + W * 4 + 4 + c] * fx;
      od[o + c] = top * (1 - fy) + bot * fy;
    }
    od[o + 3] = 255;
  }
  const c = el("canvas", { width: ow, height: oh });
  c.getContext("2d").putImageData(out, 0, 0);
  return toJpeg(c, 0.92);
}

// Ask Gemini about one card. Answers are shown as plain text.
function askCardBox(c, photo) {
  const answer = p("", { className: "ai-answer", "aria-live": "polite" });
  const q = el("input", { type: "text", id: "ask-in", maxLength: 200, autocomplete: "off", enterKeyHint: "send", placeholder: "Type a question…" });
  let asking = false;
  const ask = async (text) => {
    text = String(text).trim();
    if (!text || asking) return;
    asking = true; answer.textContent = "Asking Gemini…";
    try { answer.textContent = await askAboutCard(c, photo, text); } catch (e) { answer.textContent = aiMessage(e); }
    asking = false;
  };
  const form = el("form", { className: "vstack" }, el("label", { htmlFor: "ask-in", textContent: "Or ask your own question" }), q,
    el("button", { type: "submit", className: "primary big", textContent: "Ask" }));
  form.onsubmit = (e) => { e.preventDefault(); ask(q.value); };
  const d = el("dialog", { className: "sheet", "aria-label": `Ask about ${c.name}` },
    el("h2", { textContent: `Ask about ${c.name}` }),
    el("div", { className: "vstack" }, btn("What's special about this card?", () => ask("What's special about this card?")),
      btn(`Tell me a fun fact about ${c.name}`, () => ask(`Tell me a fun fact about ${c.name}.`))),
    form, answer, p("Gemini can be wrong.", { className: "muted" }),
    el("form", { method: "dialog" }, el("button", { textContent: "Close", className: "big" })));
  d.addEventListener("close", () => d.remove(), { once: true });
  document.body.append(d);
  d.showModal();
}

// ---------- dialogs, undo, pop, celebrations ----------
// Big buttons, the first is the safe one. Resolves the index tapped, or -1 when dismissed.
function choiceBox(message, options) {
  const d = el("dialog", { className: "choice" });
  const form = el("form", { method: "dialog" }, p(message));
  options.forEach((o, i) => form.append(el("button", { textContent: o, value: String(i), className: i === 0 ? "primary big" : "" })));
  d.append(form);
  document.body.append(d);
  return new Promise((res) => {
    d.addEventListener("close", () => { const v = d.returnValue; d.remove(); res(v === "" ? -1 : Number(v)); }, { once: true });
    d.showModal();
  });
}

let undoTimer = null;
function showUndo(msg, fn) {
  clearTimeout(undoTimer);
  $("undo-msg").textContent = msg;
  $("undo").hidden = false;
  $("undo-btn").onclick = async () => {
    clearTimeout(undoTimer);
    $("undo").hidden = true;
    try { await fn(); } catch { return; }
    await reload();
    await current.refresh?.();
  };
  undoTimer = setTimeout(() => { $("undo").hidden = true; }, 8000);
}

// A round sticker for a new badge: a leading number is set big.
function sticker(b) {
  const [, n, rest] = /^(\d+)\s+(.*)$/.exec(b.label) ?? [null, null, b.label];
  return el("div", { className: "sticker" }, el("p", {}, n ? el("b", { textContent: n }) : null, el("span", { textContent: rest })));
}
async function celebrate(gained) {
  for (const b of gained ?? []) {
    const d = el("dialog", { className: "celebrate", "aria-label": `New badge: ${b.label}` }, sticker(b),
      el("form", { method: "dialog" }, el("button", { className: "primary big", textContent: "Yay!", autofocus: true })));
    document.body.append(d);
    await new Promise((res) => { d.addEventListener("close", res, { once: true }); d.showModal(); });
    d.remove();
  }
}
// The best moment: a pack flies up, shakes and rips open, the card pops out, spins and drops into its pocket.
// The finished picture is the plain style; .play only adds the motion, so a tap (or reduced motion) just drops .play.
async function ripPack(card, gained = []) {
  await reload();
  const key = binderOf(card), cards = binderSlots(D.cards, key).find((x) => x.key === slotKey(card))?.cards ?? [card];
  const at = Math.max(0, cards.findIndex((c) => c.id === card.id)), from = Math.floor(at / 3) * 3;
  const cell = (c) => el("li", {}, el("div", { className: "pocket" }, pic(c), cardLabel(c)));
  const page = ringPage(cards.slice(from, from + 6).map(cell), 6);
  const target = page.querySelectorAll(".pocket .pic")[at - from];
  target.parentNode.classList.add("landing");
  const face = pic(card);
  const fly = el("div", { className: "fly" }, el("div", { className: "spin" }, el("div", { className: "cf" }, face), el("i", { className: "cb" })));
  const badges = [...gained];
  const seal = el("div", { className: "seal", role: "status" }), yay = btn("Yay!", () => (badges.length ? nextBadge() : d.close()), "primary big");
  const nextBadge = () => { const b = badges.shift(); fill(seal, el("span", { className: "sr", textContent: "New badge: " }), sticker(b)); seal.classList.toggle("again", !d.classList.contains("play")); };
  const pack = packArt(key);
  const d = el("dialog", { className: "rip", "data-binder": key, "aria-label": "Added!" }, el("h2", { textContent: "Added!" }),
    el("div", { className: "open", "data-binder": key }, page), gained.length ? seal : null, gained.length ? yay : null,
    pack, fly, el("div", { className: "bits", "aria-hidden": "true" }, ...Array.from({ length: 10 }, () => el("i"))));
  await Promise.all([loadThumb(face, true), loadThumb(target, true)]);
  document.body.append(d);
  d.showModal();
  const r = target.getBoundingClientRect(), k = pack.getBoundingClientRect();
  for (const [n, v] of [["left", r.left], ["top", r.top], ["width", r.width], ["height", r.height]]) fly.style[n] = v + "px";
  fly.style.setProperty("--dx", k.left + k.width / 2 - r.left - r.width / 2 + "px");
  fly.style.setProperty("--dy", k.top + k.height / 2 - r.top - r.height / 2 + "px");
  fly.style.setProperty("--k", 90 / r.width);
  if (!reduced()) d.classList.add("play");   // after measuring: the motion moves the page
  if (badges.length) nextBadge();
  let timer = null;
  const settle = () => {
    clearTimeout(timer);
    d.classList.remove("play");
    if (!gained.length) timer = setTimeout(() => d.close(), 1100);   // nothing to say yay to: it leaves by itself
  };
  timer = setTimeout(settle, d.classList.contains("play") ? 1800 : 0);
  const shown = performance.now();
  d.onclick = (e) => { if (e.target === yay || performance.now() - shown < 500) return;   // a double tap on Save is not a skip
    if (d.classList.contains("play")) settle(); else if (!gained.length) d.close(); };
  await new Promise((res) => d.addEventListener("close", res, { once: true }));
  clearTimeout(timer);
  d.remove();
}

// ---------- icons (static paths only) ----------
const SVGNS = "http://www.w3.org/2000/svg";
const ICON = {
  gear: "M9.9 5.1L10 1.6L14 1.6L14.1 5.1L15.4 5.6L17.9 3.2L20.8 6.1L18.4 8.6L18.9 9.9L22.4 10L22.4 14L18.9 14.1L18.4 15.4L20.8 17.9L17.9 20.8L15.4 18.4L14.1 18.9L14 22.4L10 22.4L9.9 18.9L8.6 18.4L6.1 20.8L3.2 17.9L5.6 15.4L5.1 14.1L1.6 14L1.6 10L5.1 9.9L5.6 8.6L3.2 6.1L6.1 3.2L8.6 5.6ZM12 8.4a3.6 3.6 0 1 0 0 7.2a3.6 3.6 0 1 0 0-7.2Z",
  stack: "M9 3h8a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM4 7v12a2 2 0 0 0 2 2h9",
  star: "M12 2.8l2.8 5.8 6.3.8-4.6 4.4 1.2 6.3L12 17l-5.7 3.1 1.2-6.3L2.9 9.4l6.300-.8z",
  back: "M15 5l-7 7l7 7", next: "M9 5l7 7l-7 7", minus: "M5 12h14", plus: "M12 5v14M5 12h14",
  search: "M10.500 4a6.500 6.500 0 1 0 0 13a6.500 6.500 0 1 0 0-13M15.500 15.500L20.500 20.500",
  binders: "M5 3h14v18H5zM9 3v18M2.800 8h4M2.800 16h4M12.500 8h3.500",
  wishes: "M12 20C5 15 3 12 3 8.600A4.600 4.600 0 0 1 12 7a4.600 4.600 0 0 1 9 1.600C21 12 19 15 12 20Z",
  badges: "M12 2.800a6.200 6.200 0 1 0 0 12.400a6.200 6.200 0 1 0 0-12.400M8.500 14.500L7 21.500L12 19L17 21.500L15.500 14.500",
  traded: "M4 8h15M15 4l4 4l-4 4M20 16H5M9 12l-4 4l4 4",
  // Badge emblems: Feather "lock" (MIT), Lucide "trophy" (ISC); sparkle and shield drawn here.
  lock: "M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4",
  sparkle: "M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2z",
  shield: "M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z",
  trophy: "M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22M18 2H6v7a6 6 0 0 0 12 0V2z"
};
function icon(name) {
  const s = document.createElementNS(SVGNS, "svg");
  s.setAttribute("viewBox", "0 0 24 24");
  s.setAttribute("aria-hidden", "true");
  s.setAttribute("class", "icon icon-" + name);
  const path = document.createElementNS(SVGNS, "path");
  path.setAttribute("d", ICON[name]);
  s.append(path);
  return s;
}

// The bottom bar on the shelf, binder, player and the list screens: Binders · Wishes · + · Badges · Traded.
// `active` marks the tab whose screen is open; `add` is what + does there (default: a card for the binder in view).
// Settings keeps the bottom tab bar (user, 2026-12-16); a tab tap leaves Settings first.
function settingsTabs(bar) {
  $("backup").querySelector(":scope > .settings-tabs")?.remove();
  bar.classList.add("settings-tabs");
  bar.addEventListener("click", (e) => { if (e.target.closest("button")) closeBackup(); }, true);
  $("backup").append(bar);
}
function openSettings() { openBackup(); settingsTabs(tabbar(null)); }

function tabbar(active, add = () => addCard(), addLabel = "Add card") {
  const tab = (key, label, go) => el("button", { type: "button", className: "tab", onclick: () => guard(go),
    ...(active === key ? { "aria-current": "page" } : {}) }, icon(key), el("span", { textContent: label }));
  return el("nav", { className: "tabbar", "aria-label": "Main" },
    tab("binders", "Binders", showShelf), tab("wishes", "Wishes", showWishes),
    el("button", { type: "button", className: "tab-add", "aria-label": addLabel, onclick: add }, el("i")),
    tab("badges", "Badges", showBadges), tab("traded", "Traded", showTraded));
}

// ---------- Shelf (home): one binder per card type ----------
function setBinder(key) { ui.binder = key; lsSet("binder", key); ui.section = binderSection(key); lsSet("section", ui.section); }
const sportOf = (key) => (binderSection(key) === "sports" && key !== "other" ? key : undefined);
const addCard = (draft = {}) => {
  if (hasAI()) return guard(() => scanAdd(draft));
  const from = current.refresh ?? showShelf;   // Cancel goes back to where Add was tapped
  return guard(() => showForm({ section: ui.section, draft: { sport: sportOf(ui.binder), ...draft }, onCancel: from, onSaved: afterSaved }));
};

async function showShelf() {
  await guard(async () => {
    await reload();
    const shelf = binderShelf(D.cards, D.S);
    if (shelf.length && !shelf.some((b) => b.key === ui.binder)) setBinder((shelf.find((b) => b.section === ui.section) ?? shelf[0]).key);
    ensureSection();
    const t = totals(D.cards, D.S);
    const box = el("div");
    const search = el("input", { id: "search", type: "text", autocomplete: "off", enterKeyHint: "search", value: ui.query, name: "q", placeholder: "Find a player or Pokémon" });
    search.oninput = () => { ui.query = search.value; paint(); };

    function drawShelf() {
      const row = el("div", { className: "shelf" });
      const covers = shelf.map((b) => {
        const cover = el("button", { type: "button", className: "binder-cover", "data-binder": b.key,
          "aria-label": `${b.name} binder, ${plural(b.count, "card")}`, onclick: () => { setBinder(b.key); showBinder(b.key); } },
          coverName(b.key, b.name), el("span", { className: "gun", textContent: plural(b.count, "card") }));
        cover.dataset.key = b.key;
        return cover;
      });
      row.append(...covers);
      // The binder in view decides the section of Sets / Wishes / Badges / Traded and Add card.
      const seen = new IntersectionObserver((entries) => {
        for (const e of entries) if (e.isIntersecting) { setBinder(e.target.dataset.key); }
      }, { root: row, threshold: 0.6 });
      fill(box, tag(plural(t.all.cards, "card"), "total"), row);
      // Scroll to the last binder first, then start watching, so the first report is that binder.
      requestAnimationFrame(() => {
        const target = covers.find((c) => c.dataset.key === ui.binder);
        if (target) row.scrollLeft = target.offsetLeft - parseFloat(getComputedStyle(row).paddingLeft);
        covers.forEach((c) => seen.observe(c));
      });
    }
    function drawResults() {
      const hits = findSlots(D.cards, ui.query, D.S);
      if (hits.length) { fill(box, el("div", { className: "panel found" }, el("ul", { className: "pockets" }, ...hits.map((h) => slotPocket(h.slot, h.binder, true))))); return; }
      fill(box, panel(p("No cards match."), el("div", { className: "nav" }, btn("Clear", () => { ui.query = ""; search.value = ""; paint(); search.focus(); }))));
    }
    const paint = () => { const q = ui.query.trim(); box.className = q ? "" : "store"; q ? drawResults() : drawShelf(); };
    if (shelf.length) paint();
    else { box.className = "store none"; fill(box, startWindow(packArt(ui.section === "pokemon" && shownSections().length < 2 ? "pokemon" : "baseball"), "No cards yet", "Add a card", () => addCard())); }
    show("home", showShelf,
      el("div", { className: "top" }, el("h1", { textContent: "My binders" }),
        el("button", { type: "button", className: "icon-btn", "aria-label": "Settings", onclick: openSettings }, icon("gear"))),
      shelf.length ? el("label", { className: "srch" }, el("span", { className: "sr", textContent: "Find a player or Pokémon" }), icon("search"), search) : null,
      box, el("div", { className: "case", "aria-hidden": "true" }),
      tabbar("binders"));
  });
}
// A binder's name on its cover: bent along the bottom; Pokémon stays plain text on a plate.
function coverName(key, name) {
  const mk = (t, a, ...kids) => { const e = document.createElementNS(SVGNS, t); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); e.append(...kids); return e; };
  if (key === "pokemon") return el("span", { className: "plate", textContent: name });
  const word = (cls) => mk("text", { class: cls, "font-size": Math.min(50, Math.round(330 / name.length)) }, mk("textPath", { href: "#arc-" + key, startOffset: "50%" }, name));
  return mk("svg", { viewBox: "0 0 284 396", class: "arc", "aria-hidden": "true" }, mk("path", { id: "arc-" + key, d: "M44 324Q152 284 262 314", fill: "none" }), word("under"), word("over"));
}
function afterSaved(card) {
  if (card && shownSections().includes(card.section)) { setBinder(binderOf(card)); return showPlayer(binderOf(card), slotKey(card)); }
  showShelf();
}

// The colored header: Back, any buttons on the right, then the title and what comes under it.
function binderHead(key, backText, back, tools, ...kids) {
  return el("header", { className: "bh", "data-binder": key },
    el("div", { className: "bh-bar" }, el("button", { type: "button", className: "back", onclick: back, ...(backText === "Back" ? {} : { "aria-label": "Back to " + backText }) }, icon("back"), backText), ...(tools ?? [])), ...kids);
}
// A binder page: rings down the left, a 3-column grid of pockets; `slots` empty pockets keep the 3×3 shape.
function ringPage(items, slots = 0) {
  const empty = Array.from({ length: Math.max(0, slots - items.length) }, () => el("li", { className: "slot", "aria-hidden": "true" }, el("span", { className: "pocket" })));
  return el("div", { className: "page" },
    el("span", { className: "rings", "aria-hidden": "true" }, ...Array.from({ length: Math.max(1, Math.round((items.length + empty.length) / 3)) }, () => el("span"))),
    el("ul", { className: "pockets" }, ...items, ...empty));
}
const pocketName = (text) => { const s = el("span", { textContent: text }); s.style.setProperty("--em", wordEm(text).toFixed(2)); return s; };
// The line under a card in its pocket: the set on the left, its number on the right.
const cardLabel = (c) => el("span", { className: "pname" }, pocketName(c.set || (c.number ? "" : c.name)), c.number ? el("b", { textContent: c.number }) : null);
// One pocket per player / Pokémon: its cover, name, and how many cards it holds (stacked look when more than one).
function slotPocket(slot, key, withBinder = false) {
  const many = slot.cards.length > 1;
  return el("li", { className: slot.cards.length > 2 ? "stack more" : many ? "stack" : "" },
    el("button", { type: "button", className: "pocket", "data-binder": key,
      "aria-label": `${slot.name}, ${plural(slot.count, "card")}${withBinder ? ", " + binderName(key) : ""}`,
      onclick: () => { setBinder(key); showPlayer(key, slot.key); } },
      pic(slot.cover), el("span", { className: "pname" }, pocketName(slot.name)),
      slot.count > 1 ? el("span", { className: "gun count", textContent: String(slot.count) }) : null));
}

async function showBinder(key) {
  await guard(async () => {
    await reload();
    const all = binderSlots(D.cards, key);
    if (!all.length) return showShelf();
    setBinder(key);
    const sort = POCKET_SORTS[lsGet("pocketSort")] ? lsGet("pocketSort") : "az";
    const groups = filterOptions(D.cards, key);
    // Drop filter values no card has any more (a set traded away).
    const filter = Object.fromEntries(Object.entries(ui.filter[key] ?? {}).filter(([f, v]) => groups.some((g) => g.field === f && g.values.some((x) => x.value === v))));
    ui.filter[key] = filter;
    const nf = Object.keys(filter).length;
    // Filtered pockets show only the matching cards (their own cover and count); the player page still shows them all.
    const slots = sortSlots(nf ? binderSlots(D.cards.filter((c) => matchFilter(c, filter)), key) : all, sort);
    const setRow = filter.set ? setProgress(D.cards, D.sets, binderSection(key)).find((r) => r.key === setKey(binderSection(key), filter.set)) : null;
    const tools = [btn("Sort", () => pickSort(key, sort), "tool", { "aria-haspopup": "dialog", "aria-label": `Sort: ${POCKET_SORTS[sort]}` }),
      btn(nf ? `Filter ${nf}` : "Filter", () => pickFilter(key, groups), nf ? "tool on" : "tool", { "aria-haspopup": "dialog" })];
    const box = el("div");
    if (!slots.length) {
      fill(box, p("No cards match this filter."), el("div", { className: "nav" }, btn("Clear filter", () => { ui.filter[key] = {}; showBinder(key); })));
    }
    const n = Math.ceil(slots.length / 9);
    const draw = (turn = 0) => {
      const i = Math.max(0, Math.min(ui.page[key] ?? 0, n - 1));
      ui.page[key] = i;
      const page = ringPage(slots.slice(i * 9, i * 9 + 9).map((s) => slotPocket(s, key)), 9);
      if (turn && !reduced()) page.classList.add(turn > 0 ? "turn-next" : "turn-prev");
      const go = (d) => { ui.page[key] = i + d; draw(d); };
      let x0 = null;
      let y0 = 0;
      page.ontouchstart = (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; };
      page.ontouchend = (e) => {
        if (x0 === null) return;
        const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
        x0 = null;
        if (Math.abs(dy) > Math.abs(dx)) return;   // a scroll, not a page turn
        if (dx < -60 && i < n - 1) go(1);
        else if (dx > 60 && i > 0) go(-1);
      };
      const turnBtn = (d, text, off) => el("button", { type: "button", className: "turn", disabled: off, onclick: () => go(d), "aria-label": text + " page" }, ...(d < 0 ? [icon("back"), text] : [text, icon("next")]));
      const prev = turnBtn(-1, "Previous", i === 0);
      const next = turnBtn(1, "Next", i === n - 1);
      const status = el("p", { textContent: `Page ${i + 1} of ${n}`, role: "status", tabIndex: -1 });
      fill(box, n > 1 ? el("div", { className: "pager" }, prev, status, next) : null, page);
      // Redrawing drops focus; keep it on the button pressed (or the page line when that button just turned off).
      if (turn) { const b = turn > 0 ? next : prev; (b.disabled ? status : b).focus(); }
    };
    if (slots.length) draw();
    const count = all.reduce((a, s) => a + s.count, 0);
    const kinds = key === "pokemon" ? "Pokémon" : all.length === 1 ? "player" : "players";
    show("binder", () => showBinder(key),
      binderHead(key, "Binders", showShelf, tools, fitted(binderName(key), 8), p(`${plural(count, "card")}, ${all.length} ${kinds}`, { className: "sub" })),
      el("div", { className: "open", "data-binder": key },
        setRow ? el("div", { className: "set-row" }, p(`${setRow.name}: ${setRow.complete ? "complete!" : setLine(setRow)}`, { className: "strong" }),
          btn("Set details", () => guard(() => showSetDetail(setRow.key, () => showBinder(key))))) : null,
        nf ? p(`Showing ${slots.length} of ${all.length}`, { className: "strong" }) : null, box),
      tabbar("binders", () => addCard(), `Add ${binderName(key)} card`));
  });
}

// Sort and Filter sheets for a binder. Sort is remembered on the phone; the filter lasts while the app is open.
function sheet(title, build) {
  const d = el("dialog", { className: "sheet", "aria-label": title });
  const body = el("div");
  const draw = () => fill(body, ...build(draw, () => d.close()));
  draw();
  d.append(el("h2", { textContent: title }), body, el("form", { method: "dialog" }, el("button", { textContent: "Done", className: "primary big" })));
  document.body.append(d);
  d.addEventListener("close", () => d.remove(), { once: true });
  d.showModal();
  return d;
}
const choice = (text, on, onclick) => el("button", { type: "button", className: on ? "pick on" : "pick", "aria-pressed": String(on), onclick },
  on ? "✓ " + text : text);
function pickSort(key, now) {
  sheet("Sort by", (redraw, close) => [el("div", { className: "chips" }, ...Object.entries(POCKET_SORTS).map(([v, t]) =>
    choice(t, v === now, () => { lsSet("pocketSort", v); ui.page[key] = 0; close(); showBinder(key); })))]);
}
function pickFilter(key, groups) {
  if (!groups.length) return choiceBox("Add a set, type or team to your cards to filter by it.", ["OK"]);
  const f = { ...(ui.filter[key] ?? {}) };
  const d = sheet("Filter", (redraw) => [
    ...groups.flatMap((g) => [p(g.name, { className: "group-label" }), el("div", { className: "chips" }, ...g.values.map((x) =>
      choice(x.label, f[g.field] === x.value, () => { if (f[g.field] === x.value) delete f[g.field]; else f[g.field] = x.value; redraw(); })))]),
    Object.keys(f).length ? btn("Clear all", () => { for (const k of Object.keys(f)) delete f[k]; redraw(); }) : null]);
  d.addEventListener("close", () => { ui.filter[key] = f; ui.page[key] = 0; showBinder(key); }, { once: true });
}

// ---------- Player page: every card of one player / Pokémon ----------
async function showPlayer(key, who, flipped = null) {
  await guard(async () => {
    await reload();
    const slot = binderSlots(D.cards, key).find((s) => s.key === who);
    if (!slot) return showBinder(key);
    const here = () => showPlayer(key, who);
    const pockets = slot.cards.map((c) => {
      const isCover = c.favorite && c.id === slot.cover.id, where = [c.set, c.number].filter(Boolean).join(" ");
      return el("li", {}, el("button", { type: "button", className: "pocket", "data-binder": key,
        "aria-label": `${where || c.name}${c.quantity > 1 ? `, ${c.quantity} copies` : ""}`, onclick: () => guard(() => showDetail(c.id, here)) },
        pic(c), cardLabel(c), c.quantity > 1 ? el("span", { className: "gun count left", textContent: `×${c.quantity}` }) : null),
        el("button", { type: "button", className: "sb", "data-id": c.id, "aria-pressed": String(isCover), "aria-label": `Make ${where || c.name} the cover`,
          onclick: () => guard(async () => { await setCover(c.id); await showPlayer(key, who, c.id); }) }));
    });
    const y = scrollY;
    const long = longest(slot.name) > 8, name = fitted(slot.name, long ? 12 : 5.8, long ? 10 : 4);   // beside the card, or above it
    show("player", here,
      binderHead(key, binderName(key), () => showBinder(key), null,
        el("div", { className: long ? "who long" : "who" },
          el("div", { className: "holder" + (flipped ? " flip" : ""), "data-binder": key }, pic(slot.cover), el("i", { className: "acrylic" }), slot.cover.favorite ? el("i", { className: "bigstar" }) : null),
          el("div", { className: "who-name" }, name, tag(plural(slot.count, "card"))))),
      el("div", { className: "open", "data-binder": key }, ringPage(pockets, Math.max(6, Math.ceil(pockets.length / 3) * 3))),
      tabbar("binders", () => addCard({ name: slot.name }), `Add a ${slot.name} card`));
    if (flipped) { window.scrollTo(0, y); document.querySelector(`.sb[data-id="${flipped}"]`)?.focus({ preventScroll: true }); }
  });
}

// ---------- F3: taking a card away ----------
async function askGone(c, back) {
  const r = await choiceBox(`Take away ${c.name}?`, ["Oops, keep it", "Traded it", "Lost it"]);
  if (r < 1) return;
  const reason = r === 1 ? "traded" : "lost";
  let res;
  try { res = await markGone(c.id, reason); } catch { return; }
  showUndo("Moved to Traded.", () => restoreRecords({ card: res.previous }));
  if (reason === "traded") { fu = { id: c.id, who: "", got: null }; await showFollowup(back); } else await back();
  await celebrate(res.gained);
}

let fu = null;   // trade follow-up state { id, who, got }
async function showFollowup(back) {
  await guard(async () => {
    await reload();
    const card = D.cards.find((c) => c.id === fu.id);
    if (card?.goneReason !== "traded") { fu = null; return back(); }   // the trade was undone meanwhile
    const who = el("input", { id: "who", type: "text", autocomplete: "off", maxLength: 60, value: fu.who });
    who.oninput = () => { fu.who = who.value; };
    const got = fu.got && D.cards.find((c) => c.id === fu.got);
    const err = p("", { role: "alert", className: "err" });
    const done = btn("Done", async () => {
      done.disabled = true;
      try { await editTrade(fu.id, { tradedWith: fu.who, gotCardId: fu.got }); fu = null; await back(); }
      catch (e) { err.textContent = friendly(e); done.disabled = false; }
    }, "primary big");
    show("followup", back, topRow("Traded!"), panel(p(card.name, { className: "strong" }),
      el("label", { htmlFor: "who", textContent: "Who did you trade with?" }), who,
      el("h2", { textContent: "What did you get?" }),
      got ? el("ul", { className: "list" }, el("li", {}, miniTile(got, () => {}))) : null,
      el("div", { className: "nav" },
        btn("Add the card I got", () => guard(() => showForm({ section: card.section, trade: { ...fu }, onCancel: () => showFollowup(back), onSaved: (c) => { fu.got = c.id; showFollowup(back); } }))),
        btn("Pick from my cards", () => guard(() => showPicker(back))),
        btn("Skip", () => { fu.got = null; showFollowup(back); })),
      err), bar(done));
  });
}

async function showPicker(back) {
  await reload();
  const query = el("input", { id: "pick-q", type: "text", autocomplete: "off" });
  const list = el("ul", { className: "list" });
  const paintList = () => {
    const q = foldText(query.value);
    const cards = D.cards.filter((c) => c.quantity >= 1 && c.id !== fu.id && (!q || foldText(`${c.name} ${c.set}`).includes(q)))
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    fill(list, ...(cards.length ? cards.map((c) => el("li", {}, miniTile(c, () => { fu.got = c.id; showFollowup(back); })))
      : [el("li", {}, p("No cards match."))]));
  };
  query.oninput = paintList;
  paintList();
  show("picker", null, topRow("Pick a card"), panel(el("label", { htmlFor: "pick-q", textContent: "Find a card" }), query, list),
    bar(btn("Back", () => showFollowup(back))));
}

async function showTraded() {
  await reload();
  const rows = history(D.cards, ui.section);
  const line = (c) => (c.goneReason === "traded" ? `Traded${c.tradedWith ? " with " + c.tradedWith : ""}, ${fmtDate(c.goneAt)}` : `Lost, ${fmtDate(c.goneAt)}`);
  show("traded", showTraded, topRow("Traded"), band(ui.section),
    rows.length ? el("ul", { className: "list panel" }, ...rows.map((c) => {
      const got = c.gotCardId && D.cards.find((x) => x.id === c.gotCardId);
      return el("li", {}, el("button", { type: "button", className: "row-btn", onclick: () => guard(() => showDetail(c.id, showTraded)) },
        pic(c, "mini"), el("span", { className: "row-text" }, c.name, el("small", { textContent: line(c) })),
        got ? pic(got, "mini") : null));
    })) : startWindow(burstArt("traded"), "Nothing traded yet"), tabbar("traded"));
}

const stepper = (n, step) => el("div", { className: "stepper" },
  el("button", { type: "button", "aria-label": "One less", onclick: () => step(-1) }, icon("minus")), n, el("button", { type: "button", "aria-label": "One more", onclick: () => step(1) }, icon("plus")));

// ---------- The half-typed form, kept on the phone ----------
// Only Save and Cancel leave a form, so one draft is enough: after a reload the app opens on it (resumeDraft).
// keep() writes the form when worth() says there is something to lose; close() ends it.
function draftKeeper(meta, f, worth, resume) {
  let open = true, kept = !!resume, written = resume ? f.photo : undefined;
  return {
    keep() {
      if (!open || f.saving) return;
      if (!worth()) { if (kept) clearDraft(); kept = false; written = undefined; return; }
      const { photo, preview, missing, processing, saving, photoError, ...fields } = f;
      const isNew = !!photo && typeof photo === "object";
      kept = true;
      saveDraft({ ...meta, fields, photo: isNew ? "new" : photo === null ? "none" : "same" }, photo === written ? undefined : isNew ? photo : null)
        .then(() => { written = photo; }, reportSaveError);
    },
    close() { open = false; return clearDraft(); }
  };
}
// The kept values over a form's own starting ones.
function takeDraft(f, d) {
  Object.assign(f, d.fields);
  if (d.photo === "same") return;
  f.photo = d.photo === "new" ? d.img : null;
  f.preview = d.img?.thumb ?? null;
  f.missing = false;
}
// The app's first screen: the form left half-typed, else the shelf.
async function resumeDraft() {
  const d = await loadDraft().catch(() => null);
  if (!d) return showShelf();
  if (d.changed) {
    await showShelf();
    const r = await choiceBox(`${(d.card ?? d.want).name} was changed after you started editing it. Keep your unsaved changes?`, ["Keep mine", "Throw away"]);
    if (r === 1) return clearDraft();
  }
  return guard(() => {
    if (shownSections().includes(d.section)) setSection(d.section);
    if (d.kind === "wish") return showWishForm(d.want, d);
    if (d.want) return grantFlow(d.want, d);
    if (d.card) { const back = () => guard(() => showDetail(d.card.id, showShelf)); return showForm({ card: d.card, section: d.section, resume: d, onCancel: back, onSaved: back }); }
    if (d.trade) {
      fu = { ...d.trade };
      const back = () => showFollowup(showShelf);
      return showForm({ section: d.section, trade: d.trade, resume: d, onCancel: back, onSaved: (c) => { fu.got = c.id; back(); } });
    }
    return showForm({ section: d.section, resume: d, onCancel: showShelf, onSaved: afterSaved });
  });
}

// ---------- Add / Edit card ----------
// opts: { card? (edit), draft? (prefill), want? (I got it!), trade? (adding the card a trade brought), resume? (loadDraft), section, onCancel(), onSaved(card) }
async function showForm(opts) {
  await reload();
  const base = opts.card ?? {}, dr = opts.draft ?? {};
  const f = {
    id: base.id, section: base.section ?? dr.section ?? opts.section,
    name: base.name ?? dr.name ?? "", set: base.set ?? dr.set ?? "", number: base.number ?? dr.number ?? "",
    quantity: base.quantity ?? 1, favorite: !!base.favorite, note: base.note ?? "",
    pokemonType: base.pokemonType ?? dr.pokemonType ?? null, rarity: base.rarity ?? dr.rarity ?? null, sport: base.sport ?? dr.sport ?? null,
    team: base.team ?? dr.team ?? "", year: base.year != null ? String(base.year) : dr.year != null ? String(dr.year) : "", rookie: base.rookie ?? dr.rookie ?? null,
    photo: dr.photo ?? undefined, preview: dr.photo?.thumb ?? null, missing: false, processing: false, saving: false
  };
  const data = () => JSON.stringify([f.section, f.name, f.set, f.number, f.quantity, f.favorite, f.note, f.pokemonType, f.rarity, f.sport, f.team, f.year, f.rookie]);
  const photoId = base.photoId ?? (typeof f.photo === "string" ? f.photo : null);
  if (photoId) {
    const ph = await getPhoto(photoId).catch(() => null);
    if (ph) f.preview = ph.thumb ?? ph.blob; else f.missing = true;
  }
  const photoNow = () => (f.photo === undefined ? photoId : f.photo);
  const initial = data(), initialPhoto = photoNow();
  const dirty = () => data() !== initial || photoNow() !== initialPhoto;
  if (opts.resume) takeDraft(f, opts.resume);
  const draft = draftKeeper({ kind: "card", section: f.section, cardId: base.id ?? null, wantId: opts.want?.id ?? null, baseAt: (opts.card ?? opts.want)?.updatedAt ?? null, trade: opts.trade ?? null },
    f, () => dirty() || (!!f.photo && typeof f.photo === "object"), opts.resume);   // a scanned card is worth keeping before anything is typed
  const canSave = () => f.name.trim() !== "" && !f.saving && !f.processing;
  const isNew = !opts.card;
  const sections = ["pokemon", "sports"].filter((s) => s === f.section || shownSections().includes(s));
  let status, saveBtn, photoBox;

  function drawPhoto() {
    const picks = el("div", { className: "row" });
    photoButtons(picks, async (file) => {
      f.processing = true; drawPhoto(); sync();
      try { const pr = await cardPhoto(file); if (pr) { f.photo = pr; f.preview = pr.thumb; f.missing = false; f.photoError = ""; } }
      catch { f.photoError = "Couldn't read that photo. Try another."; }
      f.processing = false; drawPhoto(); sync();
    });
    if (f.preview) picks.querySelector("button").textContent = "Retake";
    fill(photoBox,
      f.preview ? el("img", { src: blobUrl(f.preview), alt: "Card photo preview", className: "preview", width: 148 }) : f.missing ? p("Photo missing") : null, picks,
      f.processing ? p("Processing photo...", { role: "status" }) : null,
      f.photoError ? p(f.photoError, { role: "alert", className: "strong" }) : null);
    if (f.preview) picks.append(btn("Remove photo", () => { f.photo = null; f.preview = null; f.missing = false; drawPhoto(); sync(); }));
  }
  const sync = () => { if (saveBtn) saveBtn.disabled = !canSave(); draft.keep(); };   // runs after every change

  // A row of chips; tapping the selected one clears it.
  function chipGroup(name, options, key) {
    const wrap = el("div", { className: "chips", role: "group", "aria-label": name });
    const paintChips = () => fill(wrap, ...options.map(([v, t]) =>
      btn(t, () => { f[key] = f[key] === v ? null : v; paintChips(); sync(); }, "", { "aria-pressed": f[key] === v })));
    paintChips();
    return el("div", {}, el("p", { className: "group-label", textContent: name }), wrap);
  }
  // A type-in box with suggestions; a typed name only counts once it matches one option.
  function pickBox(name, options, key) {
    const find = (t) => {
      t = t.trim().toLowerCase();
      const starts = t ? options.filter(([, l]) => l.toLowerCase().startsWith(t)) : [];
      return starts.find(([, l]) => l.toLowerCase() === t) ?? (starts.length === 1 ? starts[0] : null);
    };
    const shown = () => options.find(([v]) => v === f[key])?.[1] ?? "";
    const box = el("input", { id: key, type: "text", autocomplete: "off", value: shown(),
      oninput: (e) => { f[key] = find(e.target.value)?.[0] ?? null; sync(); },
      onchange: (e) => { e.target.value = shown(); } }); // on leaving: snap to the full name, or clear a non-match
    box.setAttribute("list", key + "-list");
    return [el("label", { htmlFor: key, textContent: name }), box,
      el("datalist", { id: key + "-list" }, ...options.map(([, l]) => el("option", { value: l })))];
  }
  async function changeSection(v) {
    if (v === f.section) return;
    const hadOther = f.section === "pokemon" ? f.pokemonType || f.rarity : f.sport || f.team || f.year || f.rookie !== null;
    if (hadOther && !(await confirmBox(`Change to ${label("section", v)}? ${label("section", f.section)} details will be cleared.`, "Change", "Keep"))) return;
    Object.assign(f, { section: v, pokemonType: null, rarity: null, sport: null, team: "", year: "", rookie: null });
    draw();
  }

  function draw() {
    const y = scrollY, sp = f.section === "sports";
    const text = (id, key, labelText, props = {}) => [el("label", { htmlFor: id, textContent: labelText }),
      Object.assign(el("input", { id, type: "text", autocomplete: "off", value: f[key], oninput: (e) => { f[key] = e.target.value; sync(); } }), props)];
    const qty = el("span", { className: "n", textContent: String(f.quantity) });
    const setQty = (d) => { f.quantity = Math.max(1, Math.min(999, f.quantity + d)); qty.textContent = String(f.quantity); sync(); };
    const fav = btn("Cover card", () => { f.favorite = !f.favorite; paintFav(); sync(); }, "starred");
    const paintFav = () => fav.setAttribute("aria-pressed", f.favorite);
    paintFav();
    const dl = (id, list) => el("datalist", { id }, ...list.map((v) => el("option", { value: v })));
    status = p("", { role: "alert", className: "err" });
    saveBtn = btn("Save", save, "primary big");
    photoBox = el("div", { className: "photo" });
    drawPhoto();
    const box = (...kids) => el("div", {}, ...kids);
    show("form", null, topRow(opts.want ? "I got it!" : isNew ? "Add a card" : "Edit card"),
      opts.hint ? p(opts.hint, { className: "ai-note", role: "status" }) : null,
      photoBox,
      panel(sections.length > 1 ? el("div", { className: "seg", role: "group", "aria-label": "Section" },
          ...sections.map((s) => btn(label("section", s), () => changeSection(s), "", { "aria-pressed": f.section === s }))) : "",
        ...text("name", "name", sp ? "Player" : "Name", { maxLength: 80, required: true }),
        ...(sp ? pickBox("Sport", SPORTS.map((v) => [v, label("sport", v)]), "sport")
          : [el("div", { className: "two" }, box(...pickBox("Type", TYPES.map((v) => [v, label("pokemonType", v)]), "pokemonType")),
            box(...pickBox("Rarity", RARITIES.map((v) => [v, label("rarity", v)]), "rarity")))]),
        el("div", { className: "two wide-left" }, box(...text("set", "set", "Set", { maxLength: 80 })), box(...text("number", "number", "Number", { maxLength: 20 }))),
        dl("set-list", suggestions(D.cards, f.section, "set")), dl("team-list", suggestions(D.cards, f.section, "team")),
        el("div", { className: "two auto" }, box(el("p", { className: "group-label", textContent: "How many" }), stepper(qty, setQty)),
          sp ? chipGroup("Rookie", [[true, "Yes"], [false, "No"]], "rookie") : null),
        el("details", { open: !!(f.note || f.team || f.year || f.favorite) }, el("summary", {}, "More", icon("next")),
          ...(sp ? [el("div", { className: "two wide-left" }, box(...text("team", "team", "Team", { maxLength: 60 })), box(...text("year", "year", "Year", { inputMode: "numeric", maxLength: 4 })))] : []),
          el("label", { htmlFor: "note", textContent: "Note" }),
          el("textarea", { id: "note", rows: 3, maxLength: 280, value: f.note, oninput: (e) => { f.note = e.target.value; sync(); } }), fav),
        status), bar(btn("Cancel", cancel, "quiet"), saveBtn));
    $("set").setAttribute("list", "set-list");
    if (sp) $("team").setAttribute("list", "team-list");
    sync();
    window.scrollTo(0, y);
  }

  async function cancel() {
    if (dirty() && !(await confirmBox(isNew ? "Throw away this card?" : "Throw away your changes?", "Throw away", "Keep it"))) return;
    await draft.close();
    opts.onCancel();
  }

  async function save() {
    if (!canSave()) return;
    let year = null;
    if (f.section === "sports" && f.year.trim()) {
      year = /^\d{4}$/.test(f.year.trim()) ? Number(f.year.trim()) : NaN;
      if (!(year >= 1860 && year <= 2100)) { status.textContent = "Use a year from 1860 to 2100."; return; }
    }
    f.saving = true; sync(); status.textContent = "";
    const input = { id: f.id, section: f.section, name: f.name, set: f.set, number: f.number, quantity: f.quantity, favorite: f.favorite,
      note: f.note, pokemonType: f.pokemonType, rarity: f.rarity, sport: f.sport, team: f.team, year, rookie: f.rookie, photo: f.photo };
    const run1 = (extra) => (opts.want ? grantWish(opts.want.id, { ...input, ...extra }) : saveCard({ ...input, ...extra }));
    try {
      let res = await run1({});
      if (res.duplicate) {
        const dup = res.duplicate;
        const r = await choiceBox("You already have this card. Add 1 more?", ["Add 1 more", "Save as new", "Keep editing"]);
        if (r === 0) res = opts.want ? await grantWish(opts.want.id, { ...input, addTo: dup.id }) : await addCopies(dup.id, f.quantity);
        else if (r === 1) res = await run1({ force: true });
        else { f.saving = false; sync(); return; }
      }
      await draft.close();
      opts.onSaved(res.card);
      if (isNew) await ripPack(res.card, res.gained); else await celebrate(res.gained);
    } catch (e) {
      f.saving = false; sync();
      status.textContent = friendly(e);   // the form stays filled
    }
  }
  draw();
}

// ---------- Card detail ----------
const inputFromCard = (c) => ({ id: c.id, section: c.section, name: c.name, set: c.set, number: c.number, quantity: c.quantity, favorite: c.favorite,
  note: c.note, pokemonType: c.pokemonType, rarity: c.rarity, sport: c.sport, team: c.team, year: c.year, rookie: c.rookie });

const facts = (rows) => el("dl", { className: "facts" }, ...rows.filter(([, v]) => v !== null && v !== undefined && v !== "").flatMap(([k, v]) => [el("dt", { textContent: k }), el("dd", { textContent: String(v) })]));
const cardFacts = (c) => facts([...(c.section === "pokemon"
  ? [["Type", label("pokemonType", c.pokemonType)], ["Rarity", label("rarity", c.rarity)]]
  : [["Sport", label("sport", c.sport)], ["Team", c.team], ["Year", c.year], ["Rookie", c.rookie === true ? "Yes" : ""]]), ["Set", c.set], ["Number", c.number], ["Note", c.note]]);

function viewPhoto(blob, name) {
  const d = el("dialog", { className: "photo-view" });
  const url = URL.createObjectURL(blob);
  d.append(el("img", { src: url, alt: name }), el("form", { method: "dialog" }, el("button", { textContent: "Close" })));
  d.addEventListener("close", () => { URL.revokeObjectURL(url); d.remove(); });
  document.body.append(d);
  d.showModal();
}

async function showDetail(id, back) {
  await reload();
  const c = D.cards.find((x) => x.id === id);
  if (!c) return back();
  const gone = !!c.goneReason;
  const ph = c.photoId ? await getPhoto(c.photoId) : null;
  const err = p("", { role: "alert", className: "err" });
  const redo = () => guard(() => showDetail(id, back));
  const guarded = (fn) => async () => { try { await fn(); } catch (e) { err.textContent = friendly(e); } };

  const addPhoto = el("input", { type: "file", accept: "image/*", hidden: true });
  addPhoto.onchange = guarded(async () => {
    const f = addPhoto.files[0]; addPhoto.value = "";
    if (!f) return;
    err.textContent = "Processing photo...";
    let pr;
    try { pr = await cardPhoto(f); } catch { err.textContent = "Couldn't read that photo. Try another."; return; }
    if (!pr) { err.textContent = ""; return; }
    await saveCard({ ...inputFromCard(c), photo: pr });
    redo();
  });

  let photoEl;
  if (ph) {
    photoEl = el("button", { type: "button", className: "row-btn", "aria-label": "Show the photo big", onclick: () => viewPhoto(ph.blob, c.name) },
      el("img", { src: blobUrl(ph.blob), alt: c.name, width: ph.width, height: ph.height, className: "detail-photo" }));
  } else {
    photoEl = el("div", {}, pic({ ...c, photoId: null }, "big"), c.photoId ? p("Photo missing", { className: "gun" }) : null,
      btn("Add a photo", () => addPhoto.click()), addPhoto);
  }

  const gotCard = gone && c.gotCardId && D.cards.find((x) => x.id === c.gotCardId);
  const via = tradedFor(D.cards, c.id);
  const del = btn("Delete", guarded(async () => {
    if (!(await confirmBox("Delete this card? This removes it from your collection.", "Delete", "Keep it"))) return;
    const removed = await deleteCard(c.id);
    showUndo("Card deleted.", () => restoreRecords(removed));
    await back();
  }), "danger");

  const step = (d) => guarded(async () => {
    if (d < 0 && c.quantity === 1) return askGone(c, back);
    await stepQuantity(c.id, d); redo();
  })();
  const qtyRow = gone ? null : el("div", { className: "row" }, stepper(el("span", { className: "n", textContent: String(c.quantity), "aria-live": "polite" }), step),
    btn("Cover card", guarded(async () => { await setCover(c.id); redo(); }), "starred", { "aria-pressed": c.favorite }));

  show("detail", redo, binderHead(binderOf(c), "Back", back, null, fitted(c.name, 11)),
    el("div", { className: "open", "data-binder": binderOf(c) }, el("div", { className: "stage" }, photoEl),
    panel(cardFacts(c),
    gone ? p(c.goneReason === "traded" ? `Traded${c.tradedWith ? " with " + c.tradedWith : ""}, ${fmtDate(c.goneAt)}` : `Lost, ${fmtDate(c.goneAt)}`, { className: "strong" }) : null,
    gotCard ? el("div", {}, p("Got in return:", { className: "group-label" }), miniTile(gotCard, () => guard(() => showDetail(gotCard.id, redo)))) : null,
    via.length ? el("div", {}, p("Traded for:", { className: "group-label" }), ...via.map((v) => miniTile(v, () => guard(() => showDetail(v.id, redo))))) : null,
    qtyRow,
    el("div", { className: "nav" },
      hasAI() ? btn("Ask about this card", () => askCardBox(c, ph?.blob ?? null)) : null,
      ph ? btn("Save to Photos", guarded(() => saveToPhotos(ph.blob, `${c.id}.jpg`))) : null,
      gone ? (c.goneReason === "traded" ? btn("Edit trade", () => { fu = { id: c.id, who: c.tradedWith ?? "", got: c.gotCardId ?? null }; showFollowup(redo); }) : null)
        : btn("Edit", () => guard(() => showForm({ card: c, section: c.section, onCancel: redo, onSaved: () => redo() }))),
      gone ? btn("I got it back", guarded(async () => { await bringBack(c.id); await back(); })) : null),
    err, el("div", { className: "nav" }, del))));
}

// ---------- Wishes ----------
async function showWishes() {
  await reload();
  const mine = D.wants.filter((w) => w.section === ui.section);
  const open = mine.filter((w) => !w.grantedAt).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  const done = mine.filter((w) => w.grantedAt).sort((a, b) => (a.grantedAt < b.grantedAt ? 1 : -1));
  show("wishes", showWishes, topRow("Cards I want"), band(ui.section),
    open.length ? el("ul", { className: "list wish-list panel" }, ...open.map((w) => el("li", {},
      el("button", { type: "button", className: "row-btn", onclick: () => guard(() => showWish(w.id)) },
        pic(w, "mini"), el("span", { className: "row-text" }, w.name, el("small", { textContent: [w.set, w.number].filter(Boolean).join(" ") }))),
      el("div", { className: "actions" }, btn("I got it!", () => grantFlow(w), "primary"))))) : startWindow(burstArt("wishes"), "No wishes yet", "Add a wish", () => guard(() => showWishForm(null))),
    open.length ? el("div", { className: "row" }, btn("Add a wish", () => guard(() => showWishForm(null)), "primary")) : null,
    done.length ? el("details", { className: "panel" }, el("summary", {}, `Wishes come true: ${done.length}`, icon("next")),
      el("ul", { className: "list" }, ...done.map((w) => {
        const c = w.cardId && D.cards.find((x) => x.id === w.cardId);
        return el("li", {}, el("button", { type: "button", className: "row-btn", disabled: !c, onclick: () => guard(() => showDetail(c.id, showWishes)) },
          el("span", { className: "row-text" }, w.name, el("small", { textContent: fmtDate(w.grantedAt) }))));
      }))) : null, tabbar("wishes"));
}

function grantFlow(w, resume) {
  return guard(() => showForm({ want: w, resume, draft: grantDraft(w), section: w.section, onCancel: showWishes,
    onSaved: () => { setSection(w.section); showWishes(); } }));
}

async function showWish(id) {
  await reload();
  const w = D.wants.find((x) => x.id === id);
  if (!w || w.grantedAt) return showWishes();
  const ph = w.photoId ? await getPhoto(w.photoId) : null;
  const err = p("", { role: "alert", className: "err" });
  show("wish", () => showWish(id), binderHead(w.section === "pokemon" ? "pokemon" : "other", "Back", showWishes, null, fitted(w.name, 11)),
    el("div", { className: "open", "data-binder": w.section === "pokemon" ? "pokemon" : "other" }, el("div", { className: "stage" }, ph ? el("img", { src: blobUrl(ph.blob), alt: w.name, width: ph.width, height: ph.height, className: "detail-photo" }) : pic({ ...w, photoId: null }, "big")),
    panel(facts([["Set", w.set], ["Number", w.number]]),
    el("div", { className: "nav" }, btn("I got it!", () => grantFlow(w), "primary big"), btn("Edit", () => guard(() => showWishForm(w)))),
    err,
    el("div", { className: "nav" }, btn("Delete", async () => {
      if (!(await confirmBox("Delete this wish?", "Delete", "Keep it"))) return;
      try {
        const removed = await deleteWant(w.id);
        showUndo("Wish deleted.", () => restoreRecords(removed));
        await showWishes();
      } catch (e) { err.textContent = friendly(e); }
    }, "danger")))));
}

async function showWishForm(w, resume) {
  await reload();
  const f = { name: w?.name ?? "", set: w?.set ?? "", number: w?.number ?? "", photo: undefined, preview: null, processing: false, saving: false };
  if (w?.photoId) f.preview = (await getPhoto(w.photoId).catch(() => null))?.thumb ?? null;
  const section = w?.section ?? resume?.section ?? ui.section;
  const data = () => JSON.stringify([f.name, f.set, f.number]), initial = data();
  const dirty = () => data() !== initial || (f.photo !== undefined && f.photo !== (w?.photoId ?? null));
  if (resume) takeDraft(f, resume);
  const draft = draftKeeper({ kind: "wish", section, cardId: null, wantId: w?.id ?? null, baseAt: w?.updatedAt ?? null, trade: null }, f, dirty, resume);
  const status = p("", { role: "alert", className: "err" });
  const save = btn("Save", async () => {
    f.saving = true; sync();
    try { await saveWant({ id: w?.id, section, name: f.name, set: f.set, number: f.number, photo: f.photo }); await draft.close(); await showWishes(); }
    catch (e) { f.saving = false; sync(); status.textContent = friendly(e); }
  }, "primary big");
  const sync = () => { save.disabled = !f.name.trim() || f.saving || f.processing; draft.keep(); };
  const photoBox = el("div", { className: "photo" });
  const drawPhoto = () => {
    const picks = el("div", { className: "row" });
    photoButtons(picks, async (file) => {
      f.processing = true; drawPhoto(); sync();
      try { const pr = await cardPhoto(file); if (pr) { f.photo = pr; f.preview = pr.thumb; } } catch { status.textContent = "Couldn't read that photo. Try another."; }
      f.processing = false; drawPhoto(); sync();
    });
    fill(photoBox, f.preview ? el("img", { src: blobUrl(f.preview), alt: "Photo preview", className: "preview", width: 148 }) : null, picks,
      f.processing ? p("Processing photo...", { role: "status" }) : null);
    if (f.preview) picks.append(btn("Remove photo", () => { f.photo = null; f.preview = null; drawPhoto(); sync(); }));
  };
  const field = (id, key, text, props = {}) => [el("label", { htmlFor: id, textContent: text }),
    el("input", { id, type: "text", autocomplete: "off", value: f[key], oninput: (e) => { f[key] = e.target.value; sync(); }, ...props })];
  drawPhoto();
  show("wishform", null, topRow(w ? "Edit wish" : "Add a wish"), photoBox, panel(
    ...field("w-name", "name", section === "sports" ? "Player" : "Name", { maxLength: 80 }),
    el("div", { className: "two wide-left" }, el("div", {}, ...field("w-set", "set", "Set", { maxLength: 80 })), el("div", {}, ...field("w-number", "number", "Number", { maxLength: 20 }))),
    status),
    bar(btn("Cancel", async () => {
      if (dirty() && !(await confirmBox("Throw away this wish?", "Throw away", "Keep it"))) return;
      await draft.close();
      showWishes();
    }, "quiet"), save));
  sync();
}

// ---------- Sets ----------
const setLine = (r) => (r.total === null ? plural(r.count, "card") : `${r.have} of ${r.total}`);

// Dialog for a total. Resolves { total: n | null } (null = clear) or undefined when cancelled.
function askTotal(name, current) {
  const d = el("dialog", { className: "choice" });
  const input = el("input", { type: "text", inputMode: "numeric", autocomplete: "off", id: "total-in", value: current ?? "" });
  const err = p("", { role: "alert", className: "err" });
  const form = el("form", { method: "dialog" }, el("label", { htmlFor: "total-in", textContent: `How many cards are in ${name}?` }), input,
    err);
  d.append(form);
  document.body.append(d);
  let result;
  const ok = el("button", { type: "button", className: "primary big", textContent: "Save", onclick: () => {
    const t = input.value.trim();
    if (!/^\d{1,3}$/.test(t) || Number(t) < 1 || Number(t) > 999) { err.textContent = "Use a number from 1 to 999."; return; }
    result = { total: Number(t) };
    d.close();
  } });
  form.append(ok);
  if (current !== null) form.append(el("button", { type: "button", textContent: "Clear total", onclick: () => { result = { total: null }; d.close(); } }));
  form.append(el("button", { type: "button", textContent: "Cancel", onclick: () => d.close() }));
  form.onsubmit = (e) => { e.preventDefault(); ok.click(); };
  return new Promise((res) => {
    d.addEventListener("close", () => { d.remove(); res(result); }, { once: true });
    d.showModal();
  });
}

async function geminiTotal(r, cards) {
  const wait = busy(`Asking Gemini about ${r.name}…`);
  let n = null, problem = "";
  try { n = await suggestSetTotal(ui.section, r.name, cards.map((c) => c.number).filter(Boolean)); } catch (e) { problem = aiMessage(e); }
  wait.close();
  if (n === null) return choiceBox(problem || `Gemini doesn't know how many cards are in ${r.name}. Tap Add total to type it.`, ["OK"]);
  if ((await choiceBox(`Gemini thinks ${r.name} has ${n} cards. It can be wrong. Use ${n}?`, [`Use ${n}`, "Cancel"])) !== 0) return;
  try { await setTotal(ui.section, r.name, n); } catch { return; }
  await current.refresh();
}

async function editTotal(r) {
  const res = await askTotal(r.name, r.total);
  if (!res) return;
  try { await setTotal(ui.section, r.name, res.total); } catch { return; }
  await current.refresh();
}

// A set: progress, missing numbers, its cards. Opened from a binder filtered by that set.
async function showSetDetail(key, back = showShelf) {
  await reload();
  const r = setProgress(D.cards, D.sets, ui.section).find((x) => x.key === key);
  if (!r) return back();
  const cards = D.cards.filter((c) => c.section === ui.section && c.quantity >= 1 && setKey(c.section, c.set) === key).sort(cardComparer("number"));
  show("setdetail", () => showSetDetail(key, back), binderHead(bandKey(ui.section), "Back", back, null, fitted(r.name, 11)),
    el("div", { className: "open", "data-binder": bandKey(ui.section) }, panel(
    p(r.complete ? `${setLine(r)}, complete!` : setLine(r), { className: "strong" }),
    r.total !== null ? el("progress", { max: r.total, value: r.have, "aria-label": setLine(r) }) : null,
    r.extra ? p(`+${r.extra} extra`) : null, r.noNumber ? p(`+${r.noNumber} without a number`) : null,
    r.missing ? el("div", {}, p("Missing", { className: "group-label" }), p(r.missing.length ? formatRanges(r.missing, 200) : "Nothing missing!")) : null,
    el("div", { className: "nav" }, btn(r.total === null ? "Add total" : "Change total", () => editTotal(r)),
      hasAI() ? btn("Ask Gemini for the total", () => geminiTotal(r, cards)) : null),
    cards.length ? el("ul", { className: "list" }, ...cards.map((c) => el("li", {}, miniTile(c, () => guard(() => showDetail(c.id, () => showSetDetail(key, back))))))): p("No cards in this set right now."))));
}

// ---------- Badges ----------
// Every badge as a little card: earned ones first in their own colors, then locked ones in grey with how to get them.
const EMBLEM = { first_rare: "star", first_holo: "star", first_special: "sparkle", first_rookie: "shield", first_trade: "traded",
  first_wish: "wishes", set10: "stack", setdone: "trophy" };
function badgeCard(b, locked) {
  const look = b.kind.split(":")[0];
  const emblem = look.startsWith("count_") ? el("span", { className: "bnum", textContent: look.slice(6) })
    : look === "first_rookie" ? el("span", { className: "rc" }, icon("shield"), el("b", { textContent: "RC" })) : icon(EMBLEM[look]);
  const c = !locked && b.cardId && D.cards.find((x) => x.id === b.cardId);
  const kids = [locked ? el("span", { className: "block" }, icon("lock")) : null, el("span", { className: "emblem", "aria-hidden": "true" }, emblem),
    el("span", { className: "bplate" }, el("span", { className: "btitle", textContent: b.label }),
      el("small", {}, locked ? el("span", { className: "sr", textContent: "Locked. " }) : null, locked ? b.hint : fmtDate(b.earnedAt)))];
  const props = { className: "badge" + (locked ? " locked" : ""), "data-look": look };
  return el("li", {}, c ? el("button", { type: "button", ...props, onclick: () => guard(() => showDetail(c.id, showBadges)) }, ...kids)
    : el("div", props, ...kids));
}
async function showBadges() {
  await reload();
  const got = badges(D.cards, D.wants, D.sets, ui.section);
  const locked = lockedBadges(D.cards, D.wants, D.sets, ui.section);
  show("badges", showBadges, topRow("Badges"), band(ui.section),
    tag(`${got.length} earned, ${locked.length} to go`, "total"),
    el("ul", { className: "badges" }, ...got.map((b) => badgeCard(b, false)), ...locked.map((b) => badgeCard(b, true))), tabbar("badges"));
}

// ---------- Settings (the shell's page plus cards' parts) ----------
const mb = (bytes) => (bytes < 1e6 ? "less than 1 MB" : `about ${Math.round(bytes / 1e6)} MB`);

function drawSectionToggles() {
  const keys = { pokemon: "showPokemon", sports: "showSports" };
  $("sections-box").replaceChildren(...["pokemon", "sports"].map((s) => {
    const on = D.S[keys[s]] !== false, other = D.S[keys[s === "pokemon" ? "sports" : "pokemon"]] !== false;
    const cb = el("input", { type: "checkbox", id: "show-" + s, checked: on, disabled: on && !other });
    cb.onchange = async () => {
      try { D.S = await saveSettings({ [keys[s]]: cb.checked }); } catch { cb.checked = !cb.checked; }
      await reload();
      ensureSection();
      drawSectionToggles();
    };
    cb.setAttribute("role", "switch");
    const note = !on ? `${label("section", s)} cards are kept, just hidden.` : !other ? "At least one binder has to stay on." : "";
    return el("div", {}, el("label", { className: "switch" }, cb, "Show " + label("section", s)), note ? el("small", { className: "set-hint", textContent: note }) : null);
  }));
}

// Light / Dark / Auto: this phone only (theme.js applies it).
function drawThemeChoice() {
  const now = lsGet("theme") ?? "light";
  $("theme-box").replaceChildren(...[["light", "Light"], ["auto", "Auto"], ["dark", "Dark"]].map(([v, t]) =>
    btn(t, () => { lsSet("theme", v); applyTheme(v); drawThemeChoice(); }, "", { "aria-pressed": now === v })));
}

// Gemini key: saved only after a test call works; never shown again in full.
function drawAIBox() {
  const box = $("ai-box");
  const status = p("", { role: "status" });
  const input = el("input", { type: "password", id: "ai-key", name: "gemini-key", autocomplete: "off", spellcheck: false, autocapitalize: "off", placeholder: "Paste your key" });
  const save = btn("Save key", async () => {
    const k = input.value.trim();
    if (!validKeyShape(k)) { status.textContent = "That doesn't look like a Gemini key. Copy the whole key from Google AI Studio."; return; }
    save.disabled = true; status.textContent = "Checking the key…";
    try { await gemini([{ text: "Reply with the word OK." }], { key: k, timeout: 15000 }); }
    catch (e) { status.textContent = aiMessage(e); save.disabled = false; return; }
    lsSet("geminiKey", k); drawAIBox();
  }, "primary");
  const help = el("details", {}, el("summary", { textContent: "How to get a key" }),
    el("ol", {}, ...["Open Google AI Studio (the link above) and sign in with a Google account.",
      "Tap Get API key, then Create API key.", "Copy the whole key and paste it here, then tap Save key.",
      "Free keys may let Google use what's sent to improve its products. A paid key with a budget limit doesn't, and the limit keeps costs small.",
      "In Google AI Studio or Google Cloud, limit the key to the Gemini API and set a budget alert, so a lost phone can't run up costs."]
      .map((t) => el("li", { textContent: t }))));
  const k = aiKey();
  fill(box, p("When you use Gemini, the card photo or question is sent to Google."),
    k ? p(`Key saved, ending in …${k.slice(-4)}. Gemini helpers are on.`, { className: "strong" }) : null,
    k ? el("div", { className: "row" }, btn("Remove key", async () => {
      if ((await choiceBox("Remove the Gemini key? The Gemini helpers turn off on this phone.", ["Keep it", "Remove key"])) !== 1) return;
      localStorage.removeItem(LS_PREFIX + "geminiKey"); drawAIBox();
    })) : null,
    k ? null : el("p", {}, el("a", { href: "https://aistudio.google.com/apikey", target: "_blank", rel: "noopener noreferrer", textContent: "Get a free key from Google AI Studio" })),
    k ? null : el("label", { htmlFor: "ai-key", textContent: "Gemini key" }), k ? null : input,
    k ? null : el("div", { className: "row" }, save), status, help);
}

// Last card of the first-open tour (shell's showTour): the Settings key box moves into the card and goes
// back when the tour closes, so there is one key form (same checks, same ids and styles). No card once a key is saved.
function keyTourCard() {
  const box = document.getElementById("ai-box");
  if (!box || hasAI()) return null;
  drawAIBox();
  const parent = box.parentNode, next = box.nextSibling;
  const body = document.createElement("div");
  body.append(box);
  return {
    title: "Turn on Gemini helpers",
    text: "For a grown-up, and optional. Not now? Tap Done, and add a key any time in Settings (the gear on the shelf).",
    body,
    onClose: () => parent.insertBefore(box, next?.parentNode === parent ? next : null)
  };
}

// First-open tour: three cards for the collector, then the key card.
function tourCards() {
  return [
    { title: "Your binders", text: "Each kind of card has its own binder on the shelf. Swipe between them and tap one to open it.",
      art: ["M30 25h40v100H30zM80 25h40v100H80z", "!M130 25h40v100h-40z"] },
    { title: "Add a card", text: "Tap + and take a photo of the card. With a Gemini key it fills itself in; without one, type it in.",
      art: ["M60 20h80v110H60z", "M75 40h50v45H75z", "!M100 98v20M90 108h20"] },
    { title: "Find any card", text: "Search for a player or Pokémon by name, and pick a favorite card as each one's cover.",
      art: ["M85 70a30 30 0 1 0 0.1 0", "M107 92l30 30", "!M75 70l7 7 14-15"] },
    keyTourCard()
  ].filter(Boolean);
}

async function renderCardsBackup() {
  if (!$("sections-box")) return;
  drawThemeChoice();
  drawAIBox();
  await reload();
  drawSectionToggles();
  try {
    const { bytes, cards } = await backupSizeEstimate();
    $("backup-size").textContent = `The file for a new phone: ${mb(bytes)} (${plural(cards, "card")} with photos)`;
    const w = $("backup-warning");
    w.hidden = bytes < 160e6;
    w.className = bytes >= 200e6 ? "strong" : "";
    w.textContent = bytes >= 200e6 ? "The file is too big to bring back in. Files over 200 MB can't be brought in by this app yet. Ask for an app update."
      : "The file is getting big. Files over 200 MB can't be brought in by this app yet. Ask for an app update.";
  } catch { $("backup-size").textContent = ""; }
  try {
    const v = /CACHE_VERSION = (\d+)/.exec(await (await fetch("sw.js")).text())?.[1];
    $("about").textContent = `Card Collection${v ? ", version " + v : ""}`;
  } catch { $("about").textContent = "Card Collection"; }
}

(async () => {
  if (!(await initShell())) return;
  $("backup-close").onclick = () => { closeBackup(); showShelf(); };
  const shellRender = renderBackupScreen;
  renderBackupScreen = async () => { await shellRender(); await renderCardsBackup(); };
  window.addEventListener("shell-data-changed", async () => {
    await reload();
    ensureSection();
    renderCardsBackup();
    current.refresh?.();
  });
  const saved = lsGet("section"), savedBinder = lsGet("binder");
  if (saved === "pokemon" || saved === "sports") ui.section = saved;
  if (BINDERS.includes(savedBinder)) ui.binder = savedBinder;
  try { await reload(); ensureSection(); } catch { /* showShelf reports it */ }
  resumeDraft();
})();

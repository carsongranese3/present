// The postcard rack's drawings: large-letter cards, wire baskets, pockets, the card that flips and the rack that spins.
// The scenes are pictures in art/ (tools/build_art.py); words are drawn here, over them.
const CARDS = {   // list (without "list-") -> the word on its card, the card's ground, the letters' edge, another list's scene if it has none of its own
  "mlb": ["BALLPARKS", "#F9BE2E", "#0C5560"], "nfl": ["FOOTBALL", "#A9D98A", "#7A1C16"], "nba": ["HOOPS", "#F3A6A0", "#3B2A66"], "nhl": ["HOCKEY", "#8CCBE8", "#0B3F6B"],
  "mls": ["SOCCER", "#FBD36B", "#0F4B37"], "college-football": ["COLLEGE", "#8CCBE8", "#7A1C16"], "halls-of-fame": ["FAME", "#F3A6A0", "#0C5560"], "big-events": ["EVENTS", "#FBD36B", "#3B2A66"],
  "us-art": ["ART", "#8CCBE8", "#3B2A66"], "us-history": ["HISTORY", "#FBD36B", "#7A1C16"], "us-science": ["SPACE", "#F3A6A0", "#0B1F4A"], "us-more-museums": ["ODDITIES", "#A9D98A", "#3B2A66"], "world-museums": ["MUSEUMS", "#F9BE2E", "#0B3F6B"],
  "national-parks": ["PARKS", "#8CCBE8", "#C9372C"], "hikes": ["HIKES", "#FBD36B", "#0F4B37"], "beaches": ["BEACHES", "#F3A6A0", "#0B3F6B"], "natural-wonders": ["WONDERS", "#A9D98A", "#7A1C16"],
  "states": ["STATES", "#F3A6A0", "#0C5560"], "capitols": ["CAPITOLS", "#8CCBE8", "#7A1C16"], "us-cities": ["CITIES", "#F9BE2E", "#0B3F6B"], "world-cities": ["ABROAD", "#A9D98A", "#3B2A66"], "countries": ["COUNTRIES", "#FBD36B", "#7A1C16"],
  "world-landmarks": ["LANDMARKS", "#8CCBE8", "#7A1C16"], "us-landmarks": ["ICONS", "#F9BE2E", "#0C5560"], "castles": ["CASTLES", "#F3A6A0", "#3B2A66"],
  "theme-parks": ["RIDES", "#8CCBE8", "#7A1C16"], "zoos": ["ZOOS", "#A9D98A", "#0C5560"], "drives": ["DRIVES", "#FBD36B", "#0B3F6B"],
  "adventures": ["ADVENTURE", "#F9BE2E", "#7A1C16"], "learn": ["LEARN", "#8CCBE8", "#0F4B37"], "fitness": ["RACES", "#A9D98A", "#7A1C16"], "food": ["FOOD", "#A9D98A", "#7A1C16"], "together": ["FAMILY", "#F3A6A0", "#0C5560"], "giving": ["GIVING", "#8CCBE8", "#7A1C16"],
  "islands": ["ISLANDS", "#F9BE2E", "#0B3F6B"], "lakes": ["LAKES", "#8CCBE8", "#7A1C16"], "lighthouses": ["LIGHTS", "#F3A6A0", "#0C5560"], "small-towns": ["TOWNS", "#A9D98A", "#3B2A66"], "coasters": ["COASTERS", "#F9BE2E", "#7A1C16", "theme-parks"],
  "water-parks": ["SPLASH", "#8CCBE8", "#0C5560"], "wildlife-places": ["WILDLIFE", "#F3A6A0", "#3B2A66"], "animal-moments": ["CRITTERS", "#A9D98A", "#0B3F6B", "zoos"], "roadside": ["ROADSIDE", "#F9BE2E", "#0C5560"], "trains": ["TRAINS", "#8CCBE8", "#3B2A66"],
  "ski": ["SKI", "#F3A6A0", "#0B3F6B"], "adventure-places": ["THRILLS", "#A9D98A", "#7A1C16", "adventures"], "restaurants": ["DINERS", "#F9BE2E", "#3B2A66"], "food-markets": ["MARKETS", "#8CCBE8", "#0B3F6B"], "sweets": ["SWEETS", "#F3A6A0", "#7A1C16"],
  "music-venues": ["LIVE", "#A9D98A", "#0C5560"], "music-festivals": ["FESTIVALS", "#F9BE2E", "#0B3F6B", "big-events"], "theaters": ["THEATER", "#8CCBE8", "#7A1C16"], "shows": ["SHOWS", "#F3A6A0", "#0C5560", "theaters"], "movies": ["MOVIES", "#A9D98A", "#3B2A66"],
  "books": ["BOOKS", "#F9BE2E", "#7A1C16"], "film-places": ["ON SET", "#8CCBE8", "#0C5560", "movies"], "bookstores-libraries": ["LIBRARY", "#F3A6A0", "#3B2A66", "books"], "us-festivals": ["FAIRS", "#A9D98A", "#0B3F6B"], "world-festivals": ["CARNIVAL", "#F9BE2E", "#0C5560", "us-festivals"],
  "christmas-places": ["CHRISTMAS", "#8CCBE8", "#3B2A66"], "holiday-traditions": ["HOLIDAYS", "#F3A6A0", "#0B3F6B"], "races": ["MARATHON", "#A9D98A", "#7A1C16", "fitness"], "golf-courses": ["GOLF", "#F9BE2E", "#3B2A66"], "gym-goals": ["GOALS", "#8CCBE8", "#0B3F6B", "fitness"],
  "make": ["MAKE IT", "#F3A6A0", "#7A1C16"], "know-how": ["KNOW-HOW", "#A9D98A", "#0C5560", "make"], "dates": ["DATES", "#F9BE2E", "#0B3F6B"], "with-kids": ["KIDS", "#8CCBE8", "#7A1C16", "yours"], "game-nights": ["GAMES", "#F3A6A0", "#0C5560"],
  "small-kindness": ["KINDNESS", "#A9D98A", "#3B2A66", "giving"], "volunteer": ["VOLUNTEER", "#F9BE2E", "#7A1C16", "giving"], "just-once": ["ONCE", "#8CCBE8", "#0C5560"], "silly": ["LAUGHS", "#F3A6A0", "#3B2A66", "just-once"], "strange-places": ["STRANGE", "#A9D98A", "#0B3F6B"],
  "sky-events": ["SKY", "#F9BE2E", "#0C5560"], "sky-places": ["STARS", "#8CCBE8", "#3B2A66", "us-science"], "everyday": ["FIRSTS", "#F3A6A0", "#0B3F6B", "small-towns"]
};
const GROUP_CARDS = {   // in the order of tools/catalog/0-categories.txt, so neighbors differ in color
  "sports": ["SPORTS", "mlb"], "museums": ["MUSEUMS", "us-history"], "outdoors": ["OUTDOORS", "national-parks"], "water": ["WATER", "islands"], "us-places": ["USA", "states"], "world": ["WORLD", "countries"], "landmarks": ["LANDMARKS", "us-landmarks"],
  "theme-parks": ["RIDES", "theme-parks"], "animals": ["ANIMALS", "zoos"], "trips": ["ROAD TRIP", "drives"], "adventure": ["ADVENTURE", "adventures"], "food": ["FOOD", "food"], "music": ["MUSIC", "music-venues"], "books-movies": ["STORIES", "books"],
  "holidays": ["HOLIDAYS", "christmas-places"], "fitness": ["FITNESS", "fitness"], "learn": ["LEARN", "learn"], "family": ["FAMILY", "together"], "giving": ["GIVING", "giving"], "wild-cards": ["WILD CARDS", "just-once"], "yours": ["YOURS", "yours"]
};
const OWN_CARD = { "item-fenway-park": "fenway-park", "item-wrigley-field": "wrigley-field", "item-oracle-park": "oracle-park", "item-pnc-park": "pnc-park", "item-coors-field": "coors-field", "item-oriole-park-at-camden-yards": "camden-yards" };
const INKS = ["#2C9AD1", "#C9372C", "#F9BE2E", "#4A9A3F", "#E8773A", "#0C5560"];
const YOUR_GROUNDS = [["#FBD36B", "#0B3F6B"], ["#8CCBE8", "#7A1C16"], ["#F3A6A0", "#0C5560"], ["#A9D98A", "#3B2A66"]];
const pickBy = (id, n) => [...id].reduce((h, ch) => (h * 31 + ch.codePointAt(0)) >>> 0, 7) % n;   // the same id always gets the same one

function sv(tag, props = {}, ...kids) {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(props)) e.setAttribute(k, v);
  e.append(...real(kids));
  return e;
}
const artUrl = (scene) => `art/${scene}.svg`;
// A list you made: its longest word goes on the card.
function wordOf(name) {
  const word = name.split(/[^\p{L}\p{N}'&]+/u).reduce((a, b) => ([...b].length > [...a].length ? b : a), "") || name;
  return [...word.toLocaleUpperCase()].slice(0, 12).join("");
}
function cardOf(l) {
  const c = CARDS[l.id.replace(/^list-/, "")];
  if (c) return { word: c[0], ground: c[1], edge: c[2], scene: c[3] ?? l.id.slice(5) };
  const [ground, edge] = YOUR_GROUNDS[pickBy(l.id, 4)];
  return { word: wordOf(l.name), ground, edge, scene: "yours" };
}
let nextClip = 0;
// Large letters with the scene (or one plain color) inside them, w wide and size tall, centered on (x, y).
function letters({ word, edge, scene, plain }, x, y, w, size, deep) {
  const id = "clip" + ++nextClip, n = [...word].length, at = { x, y, "font-size": size, "text-anchor": "middle", class: "letters", ...(n * size * 0.78 > w ? { textLength: w, lengthAdjust: "spacingAndGlyphs" } : {}) };
  const t = (extra) => { const e = sv("text", { ...at, ...extra }); e.textContent = word; return e; };
  const clip = sv("clipPath", { id }, t({})), box = { x: x - w / 2 - size, width: w + size * 2, y: y - size };
  return [clip, ...Array.from({ length: deep }, (_, i) => t({ x: x + deep - i, y: y + deep - i, fill: edge, stroke: edge, "stroke-width": size / 16 })),
    t({ fill: edge, stroke: edge, "stroke-width": size / 7.4, "stroke-linejoin": "round" }), t({ fill: "#fff", stroke: "#fff", "stroke-width": size / 14, "stroke-linejoin": "round" }),
    sv("g", { "clip-path": `url(#${id})` }, sv("rect", { ...box, height: size * 1.4, fill: plain ?? "#2C9AD1" }), plain ? null : sv("image", { href: artUrl(scene), x: x - w / 2 - 4, width: w + 8, y: y - size * 0.45 - (w + 8) * 0.31, height: (w + 8) * 0.572, preserveAspectRatio: "xMidYMid slice" }))];
}
// A wire basket: the large-letter card in front, and behind it one card for each thing done.
function basket(l, done, total) {
  const c = cardOf(l), W = 236, H = 70, X = 4, Y = 17, slots = Math.min(Math.max(total, 1), 36), full = done >= total ? (total ? slots : 0) : Math.min(slots - 1, Math.ceil((done / total) * slots));
  const dx = 106 / slots, dy = 13 / slots, wires = [], cards = [];
  for (let k = 1; k <= full; k++) {
    const a = X + k * dx, b = Y - k * dy, q = X + W + (k - 1) * dx;
    cards.push(sv("path", { d: `M${a} ${b}h${W}v${H}h${-dx}V${b + dy}H${a}Z`, fill: INKS[(k * 5 + (k >> 2)) % 6], stroke: "#fff", "stroke-width": 0.5 }));
  }
  const step = Math.max(1, Math.round(4 / dx));
  for (let k = full + step; k < slots; k += step) wires.push(`M${X + W + k * dx} ${Y - k * dy}v${H}`);
  return sv("svg", { viewBox: "0 0 354 87", class: "basket-art", "aria-hidden": "true" },
    sv("path", { class: "wire-line", d: `M${X + W} ${Y}l106 -13v${H}l-106 13M${X} ${Y}l106 -13h${W}` }), sv("path", { class: "wire-line thin", d: wires.join("") }), ...cards,
    sv("g", { class: "front-card" }, sv("rect", { x: X, y: Y, width: W, height: H + 12, fill: "#FBFDFC", stroke: "#08323B", "stroke-opacity": 0.35 }), sv("rect", { x: X + 4, y: Y + 4, width: W - 8, height: H - 6, fill: c.ground }),
      sv("path", { d: `M${X + 4} ${Y + H - 2}V${Y + 44}L${X + W - 4} ${Y + 26}V${Y + H - 2}Z`, fill: "#fff", "fill-opacity": 0.28 }), sv("g", { transform: "rotate(-2 122 52)" }, ...letters(c, X + W / 2 - 2, Y + 53, 206, 48, 5))),
    sv("path", { class: "wire-front", d: "M2 79H242L350 66" }));
}
// A big box in Explore: the group's own large-letter card.
function groupCard(id) {
  const [word, scene] = GROUP_CARDS[id], [ground, edge] = YOUR_GROUNDS[Object.keys(GROUP_CARDS).indexOf(id) % 4];
  return sv("svg", { viewBox: "0 0 168 92", "aria-hidden": "true" }, sv("rect", { width: 168, height: 92, fill: "#FBFDFC" }), sv("rect", { x: 4, y: 4, width: 160, height: 84, fill: ground }), sv("path", { d: "M4 88V60L164 38V88Z", fill: "#fff", "fill-opacity": 0.28 }),
    sv("g", { transform: "rotate(-3 84 46)" }, ...letters({ word, scene, edge }, 82, 64, 142, 50, 4)));
}

// ---------- Pictures of things ----------
const sceneOf = (i) => OWN_CARD[i.id] ?? cardOf([...listsWith(ix, i.id)].find((l) => !l.custom) ?? { id: "my-", name: "x" }).scene;
const creditOf = (i) => (Object.hasOwn(credits, i.id.slice(5)) ? credits[i.id.slice(5)] : null);
const photoUrl = (i) => `photos/${i.id.slice(5)}.webp`;
// Your photo, or else the ready-made one, or else (your own things, or offline and never seen) its list's scene under one of four skies.
function picture(i, photo, className = "") {
  const img = el("img", { alt: "", loading: "lazy" }), scene = () => { img.onerror = null; img.className = "scene"; img.src = artUrl(sceneOf(i)); };
  if (photo) img.src = blobUrl(photo.thumb ?? photo.blob);
  else if (creditOf(i)) { img.onerror = scene; img.src = photoUrl(i); }
  else scene();
  return el("span", { className: `postcard sky${pickBy(i.id, 4)} ${className}` }, img);
}
// The licenses ask for the photographer's name, the license and a link beside the photo.
function creditLine(i) {
  const c = creditOf(i);
  return c && el("p", { className: "credit" }, el("a", { href: "https://commons.wikimedia.org/wiki/File:" + encodeURIComponent(c[0].replaceAll(" ", "_")), target: "_blank", rel: "noopener noreferrer", textContent: `Photo: ${c[1]}, ${c[2]}` }));
}
// Photos are saved as they are seen (sw.js). This fetches My List's too, so it has them offline.
async function savePhotos() {
  if (!navigator.serviceWorker?.controller) return;
  for (const i of [...ix.items.values()].filter((i) => creditOf(i) && isPicked(ix, i.id))) {
    try { await fetch(photoUrl(i)); } catch { return; }   // offline: next time
  }
}
const mesh = (className = "") => el("span", { className: `mesh ${className}`, "aria-hidden": "true" });

// ---------- Stamps ----------
const SCALLOP = "M0 0" + "h3a2.5 2.5 0 0 0 5 0".repeat(7) + "V0" + "v2.5a2.5 2.5 0 0 0 0 5".repeat(8) + "h-3a2.5 2.5 0 0 0-5 0".repeat(7) + "v-2.5a2.5 2.5 0 0 0 0-5".repeat(8) + "Z";
const STAR = "M28 14l5 11 12 1.300-9 8.200 2.500 12L28 40.500 17.500 46.500 20 34.500l-9-8.200 12-1.300z";
const addStamp = () => sv("svg", { viewBox: "0 0 56 60", "aria-hidden": "true" }, sv("path", { d: SCALLOP, class: "paper" }), sv("rect", { x: 7, y: 7, width: 42, height: 46, class: "ink" }), sv("path", { d: "M28 18v24M16 30h24", stroke: "#fff", "stroke-width": 5 }));
function stamps(rating) {
  const box = sv("svg", { viewBox: "0 0 290 60", class: "stamps", "aria-hidden": "true" });
  for (let n = 0; n < 5; n++) {
    const part = Math.max(0, Math.min(1, rating - n));
    box.append(sv("g", { transform: `translate(${n * 58} 0)` }, sv("path", { d: SCALLOP, fill: "#fff", stroke: "#6E8A90" }), sv("rect", { x: 7, y: 7, width: 42, height: 46, fill: "none", stroke: "#C9372C", "stroke-width": 1.5 }),
      sv("rect", { x: 7, y: 7, width: 42 * part, height: 46, fill: "#C9372C" }), sv("path", { d: STAR, fill: part === 1 ? "#F9BE2E" : "none", stroke: part ? "#F9BE2E" : "#C9372C", "stroke-width": 1.5 })));
  }
  return box;
}

// ---------- The two moments ----------
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
// Checked off: the card comes up out of its pocket, turns to its written back, and drops home picture side out. A tap, Enter or Escape skips it. A dialog, so nothing under it can be pressed.
async function playCard(i, date) {
  if (calm()) return;
  const card = el("div", { className: "flip" }, el("div", { className: "face" }, picture(i, pictures.get(i.id))),
    el("div", { className: "face back-face" }, el("p", {}, el("span", { className: i.name.length > 30 ? "long" : "", textContent: i.name }), date ? dayText(date) : ""), el("div", { className: "address" }, addStamp())));
  const box = el("dialog", { className: "moment", "aria-label": `${i.name} is done` }, el("div", { className: "slot" }, el("div", { className: "slot-in" }, mesh(), card, el("i", { className: "wire" })), el("div", { className: "strip" }, el("strong", { textContent: i.name }))));
  document.body.append(box);
  box.showModal();
  await Promise.race([card.getAnimations()[0]?.finished.catch(() => {}), new Promise((r) => { box.onclick = box.onclose = r; box.onkeydown = (e) => { if (e.key === "Enter" && !e.repeat) r(); }; }), new Promise((r) => setTimeout(r, 2600))]);
  box.close();
  box.remove();
}
// A finished list: the rack turns round once and shows the whole set as one big card.
function rackSpin(l) {
  const c = cardOf(l), s = listState(ix, l), some = s.ids.slice(0, 6).map((id) => ix.items.get(id));
  const poster = sv("svg", { viewBox: "0 0 300 330", class: "poster", "aria-hidden": "true" }, sv("rect", { width: 300, height: 330, fill: "#FBFDFC" }), sv("rect", { x: 7, y: 7, width: 286, height: 316, fill: c.ground }),
    sv("svg", { x: 7, y: 7, width: 286, height: 316 }, sv("rect", { width: 286, height: 170, fill: "#2C9AD1" }), sv("image", { href: artUrl(c.scene), x: -140, y: 0, width: 566, height: 316, preserveAspectRatio: "xMidYMid slice" })),
    sv("g", { transform: "rotate(-5 150 165)" }, ...letters({ ...c, plain: "#F9BE2E" }, 148, 190, 246, 74, 9)), sv("path", { d: "M100 0V330M200 0V330M0 66H300M0 132H300M0 198H300M0 264H300", stroke: "#FBFDFC", "stroke-width": 5 }), sv("path", { d: "M100 0V330M200 0V330M0 66H300M0 132H300M0 198H300M0 264H300", stroke: "#4C6870", "stroke-width": 1.5 }));
  return el("div", { className: "stage" }, el("div", { className: "spin" }, el("div", { className: "side front", "aria-hidden": "true" }, ...some.map((i) => picture(i, pictures.get(i.id)))), el("div", { className: "side rear" }, poster), el("div", { className: "side edge right" }), el("div", { className: "side edge left" })),
    el("div", { className: "strip" }, el("strong", { textContent: l.name }), el("span", { textContent: `${s.done} of ${s.total}` })));
}

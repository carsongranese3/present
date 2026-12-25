// How things are drawn: the engravings (art.js) and the rubber stamps made from them. No app state in here.

const SVG_NS = "http://www.w3.org/2000/svg";
function sv(tag, attrs = {}, ...kids) {
  const e = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...kids);
  return e;
}

// [d, strokeWidth, fill]: 0 none, 1 ink, 2 paper (class pf), 3 paper-colored line (class ps).
const shapeEls = (shapes) => shapes.map(([d, w, f]) => sv("path", { d, class: f === 2 ? "pf" : f === 3 ? "ps" : "", fill: f === 1 ? "currentColor" : "none",
  stroke: w ? "currentColor" : "none", "stroke-width": w }));

// A drawing on its own. art: a kind's { ink, line, big, letter? }, or a list of shapes (a special stamp's motif).
function artSvg(art, variant = "ink") {
  const s = sv("svg", { viewBox: "0 0 80 46", class: "art", "aria-hidden": "true", focusable: "false" }, ...shapeEls(Array.isArray(art) ? art : art[variant]));
  if (art.letter) {
    const t = sv("text", { x: 40, y: 29, "text-anchor": "middle", class: "letter" });
    t.textContent = art.letter;
    s.append(t);
  }
  return s;
}

// ---------- the look of a kind's stamp: fixed by its id, so a page never shifts ----------

const INKS = ["rust", "blue", "green", "violet"];
const STAMP_SHAPES = ["circle", "rect", "hex", "ellipse", "triangle", "ticket", "serrated", "octagon"];
const LOOKS = {   // the ones the approved pages show
  "nigiri-salmon": ["circle", "rust"], "nigiri-tuna": ["rect", "blue"], "nigiri-yellowtail": ["hex", "green"], "nigiri-freshwater-eel": ["ellipse", "violet"],
  "nigiri-cooked-shrimp": ["triangle", "blue"], "nigiri-egg": ["ticket", "rust"], "nigiri-scallop": ["serrated", "green"], "nigiri-otoro": ["ellipse", "violet"],
  "roll-california": ["octagon", "green"], "roll-spicy-tuna": ["ellipse", "rust"], "roll-shrimp-tempura": ["circle", "blue"],
  "first-visit": ["arch", "rust"], omakase: ["rect", "blue"], "kinds-10": ["serrated", "green"], regular: ["hex", "violet"]
};
function lookOf(id) {
  let i = CATALOG.findIndex((k) => k.id === id);
  if (i < 0) i = [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 0) % 9973;   // custom kinds, special stamps
  const [shape, ink] = LOOKS[id] ?? [STAMP_SHAPES[(i * 5 + 2) % 8], INKS[(i * 3 + 1) % 4]];
  return { shape, ink, tilt: stampAngle(id) };
}

// ---------- text that always fits ----------

// What a person sees as one letter, so a family emoji or a flag is never split.
const letters = (text) => [...new Intl.Segmenter().segment(text)].map((s) => s.segment);
const STAMP_FONT = '"Sofia Sans Semi Condensed", system-ui, sans-serif';
let measurer = null;
function textWidth(text, size, weight) {
  measurer ??= document.createElement("canvas").getContext("2d");
  measurer.font = `${weight} ${size}px ${STAMP_FONT}`;
  return measurer.measureText(text).width;
}
// Wraps at spaces, and inside a word only when that word alone is too wide. Nothing is ever cut off.
function wrapText(text, size, weight, max, measure = textWidth) {
  const lines = [""];
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const last = lines[lines.length - 1];
    if (measure(last ? `${last} ${word}` : word, size, weight) <= max) { lines[lines.length - 1] = last ? `${last} ${word}` : word; continue; }
    if (last) lines.push("");
    for (const ch of letters(word)) {
      const now = lines[lines.length - 1];
      if (now && measure(now + ch, size, weight) > max) lines.push(ch); else lines[lines.length - 1] = now + ch;
    }
  }
  return lines;
}

// ---------- the stamp: a frame of the kind's shape around the drawing, name, date and place ----------

const W = 140;
const oval = (rx, ry, h) => `M${70 - rx} ${h / 2}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`;
function teeth(h) {
  const pts = [];
  for (let i = 0; i < 72; i++) {
    const a = (i * Math.PI) / 36, rx = i % 2 ? 68 : 63.5, ry = h / 2 - (i % 2 ? 2 : 6.5);
    pts.push(`${(70 + rx * Math.cos(a)).toFixed(1)} ${(h / 2 + ry * Math.sin(a)).toFixed(1)}`);
  }
  return "M" + pts.join("L") + "Z";
}
// A rounded box, inset i from the edge of a stamp h high: for words that outgrow a curved or pointed shape.
const box = (h, i, r) => `M${i + r} ${i}H${140 - i - r}A${r} ${r} 0 0 1 ${140 - i} ${i + r}V${h - i - r}A${r} ${r} 0 0 1 ${140 - i - r} ${h - i}H${i + r}A${r} ${r} 0 0 1 ${i} ${h - i - r}V${i + r}A${r} ${r} 0 0 1 ${i + r} ${i}Z`;
// min: least height. top/bottom: room the frame needs. max: widest line (maxName: the name's, higher up a triangle). art: drawing width. order: what goes where.
// frame(h) → [[path, strokeWidth, dash?], ...], the first one is the outline.
const FRAMES = {
  circle: { min: 138, top: 14, bottom: 14, max: 100, art: 92, arc: true, order: ["place", "art", "name", "date"], frame: (h) => [[oval(66, h / 2 - 4, h), 3], [oval(61.5, h / 2 - 8.5, h), 1]] },
  ellipse: { min: 126, top: 12, bottom: 12, max: 100, art: 86, arc: true, order: ["place", "art", "name", "date"], frame: (h) => [[oval(68, h / 2 - 3, h), 1.4], [oval(63.5, h / 2 - 7.5, h), 2.8]] },
  rect: { min: 104, top: 8, bottom: 8, max: 120, art: 90, order: ["name", "rule", "art", "rule", "place", "date"], frame: (h) => [[`M3 3H137V${h - 3}H3Z`, 3.4]] },
  hex: { min: 128, top: 10, bottom: 10, max: 100, art: 92, order: ["place", "art", "name", "date"], frame: (h) => [[`M30 3H110L137 ${h / 2}L110 ${h - 3}H30L3 ${h / 2}Z`, 3], [`M33 8.5H107L131.5 ${h / 2}L107 ${h - 8.5}H33L8.500 ${h / 2}Z`, 1]] },
  triangle: { min: 138, top: 32, bottom: 8, max: 96, maxName: 78, art: 62, order: ["art", "name", "date", "place"],
    frame: (h) => [[`M63 7Q70 -2 77 7L134 ${h - 16}Q140 ${h - 3} 127 ${h - 3}H13Q0 ${h - 3} 6 ${h - 16}Z`, 3.2]] },
  ticket: { min: 114, top: 9, bottom: 9, max: 112, art: 90, order: ["name", "rule", "art", "place", "date"], frame: (h) => [[`M14 3H126A11 11 0 0 0 137 14V${h - 14}A11 11 0 0 0 126 ${h - 3}H14A11 11 0 0 0 3 ${h - 14}V14A11 11 0 0 0 14 3Z`, 3]] },
  serrated: { min: 138, top: 18, bottom: 18, max: 94, art: 84, arc: true, order: ["place", "art", "rule", "name", "date"], frame: (h) => [[teeth(h), 1.8], [oval(57, h / 2 - 12, h), 1.6]] },
  octagon: { min: 118, top: 10, bottom: 10, max: 114, art: 94, order: ["place", "art", "name", "date"], frame: (h) => [[`M18 3H122L137 18V${h - 18}L122 ${h - 3}H18L3 ${h - 18}V18Z`, 3.2], [`M20 8H120L132 20V${h - 20}L120 ${h - 8}H20L8 ${h - 20}V20Z`, 1]] },
  arch: { min: 142, top: 26, bottom: 9, max: 112, art: 104, order: ["date", "art", "name", "place"], frame: (h) => [[`M5 ${h - 4}V60C5 22 34 4 70 4S135 22 135 60V${h - 4}Z`, 3.4], [`M10.5 ${h - 9}V61C10.5 28 38 10 70 10S129.500 28 129.500 61V${h - 9}Z`, 1]] }
};
const SIZES = { name: [18, 600], date: [15, 500], place: [15, 600] };   // at least 13px once a 140-unit stamp is in a phone column
let stampCount = 0;

// data: { art, name, date?, place? }. Returns an <svg> 140 units wide, as tall as its words need.
function stampSvg(look, { art, name, date, place }, measure = textWidth) {
  const f = FRAMES[look.shape], text = { name, date, place };
  // A round stamp carries a short place name along its rim; anything longer goes in the body like the rest.
  const onRim = !!f.arc && !!place && measure(place, 15, 600) <= (look.shape === "serrated" ? 112 : 128);
  const wide = !!f.maxName && name.split(/\s+/).some((w) => measure(w, ...SIZES.name) > f.maxName);   // a word too long for the triangle gets the box, not a break
  const rows = [];
  for (const part of f.order) {
    if (part === "art") rows.push({ h: (f.art * 46) / 80 + 5, part });
    else if (part === "rule") rows.push({ h: 6, part });
    else if (text[part] && !(part === "place" && onRim)) {
      const [size, weight] = SIZES[part];
      const all = wrapText(text[part], size, weight, (part === "name" && !wide && f.maxName) || f.max, measure), lines = all.slice(0, 3);
      if (all.length > 3) lines[2] = letters(lines[2]).slice(0, -1).join("").trimEnd() + "…";   // a very long name would outgrow the page
      for (const line of lines) rows.push({ h: size * 1.14, part, line, size });
    }
  }
  const top = onRim ? 27 : f.top, used = rows.reduce((h, r) => h + r.h, 0) + top + f.bottom;
  const h = Math.max(f.min, Math.ceil(used));
  const tall = (wide || used > f.min + 6) && !["rect", "ticket", "octagon"].includes(look.shape);
  const shapes = tall ? [[box(h, 3, 30), 3], [box(h, 7.5, 26), 1]] : f.frame(h);
  const g = sv("g", {});
  let y = top + (h - used) / 2;
  for (const r of rows) {
    if (r.part === "art") {
      const a = artSvg(art, "ink");
      for (const [k, v] of Object.entries({ x: 70 - f.art / 2, y: y + 1, width: f.art, height: (f.art * 46) / 80 })) a.setAttribute(k, v);
      g.append(a);
    } else if (r.part === "rule") {
      const inset = look.shape === "serrated" ? 24 : 4;
      g.append(sv("path", { d: `M${inset} ${y + 3}H${W - inset}`, class: "rule", "stroke-dasharray": look.shape === "ticket" ? "5 3" : "none" }));
    } else {
      const t = sv("text", { x: 70, y: y + r.size * 0.88, "font-size": r.size, class: r.part });
      t.textContent = r.line;
      g.append(t);
    }
    y += r.h;
  }
  if (onRim) {
    const id = "rim" + ++stampCount, inner = look.shape === "serrated" ? 5 : 0, rx = 49 - inner, ry = h / 2 - 20 - inner;
    const t = sv("text", { "font-size": 15, class: "place" }, sv("textPath", { href: "#" + id, startOffset: "50%" }));
    t.firstChild.textContent = place;
    g.append(sv("path", { id, d: `M${70 - rx} ${h / 2}A${rx} ${ry} 0 0 1 ${70 + rx} ${h / 2}`, class: "none" }), t);
  }
  return sv("svg", { viewBox: `0 0 ${W} ${h}`, class: `stamp-art ink-${look.ink}`, "aria-hidden": "true", focusable: "false" },
    sv("path", { d: shapes[0][0], class: "bed" }),
    ...shapes.map(([d, w]) => sv("path", { d, class: "frame", "stroke-width": w })), g);
}

// A drawing on a canvas (map pins, the Year picture): top left at (x, y), `scale` pixels per unit.
function drawOnCanvas(g, shapes, x, y, scale, ink, paper) {
  g.save();
  g.translate(x, y);
  g.scale(scale, scale);
  g.lineCap = g.lineJoin = "round";
  for (const [d, w, f] of shapes) {
    const path = new Path2D(d);
    if (f === 1 || f === 2) { g.fillStyle = f === 1 ? ink : paper; g.fill(path); }
    if (w) { g.strokeStyle = f === 3 ? paper : ink; g.lineWidth = w; g.stroke(path); }
  }
  g.restore();
}

// The look's building blocks: number plates, the five emblems and fitted names. No game rules here.

// Each game's emblem, drawn on 40 x 40. Constants from this file, never data; colors are set in style.css.
const EMBLEMS = {
  center: '<path class="e-pet" d="M3 24h34v11H3z"/><path class="e-rule" d="M14 24v11M26 24v11"/><path class="e-arc" d="M4 19C9 8 17 5 24 8"/><circle class="e-ball" cx="29" cy="12" r="6.5"/>',
  track: '<path class="e-ivy" d="M3 9h34v20H3z"/><path class="e-red" d="M3 29h34v6H3z"/><path class="e-top" d="M3 9h34"/><path class="e-ball" d="M13 13h14v12H13z"/><circle class="e-ink" cx="20" cy="19" r="2.5"/>',
  magic: '<path class="e-red" d="M6 5h28v30H6z"/><path class="e-plus" d="M20 12v16M12 20h16"/>',
  lineups: '<path class="e-ink" d="M4 4h15v15H4zM21 4h15v15H21zM4 21h15v15H4zM21 21h15v15H21z"/><path class="e-cr" d="M11.5 7.5a4 4 0 1 1-.1 0zM28.5 7 33 15.5h-9zM8 25h7v7H8zM28.5 23.5l5 5-5 5-5-5z"/>',
  order: '<path class="e-lines" d="M4 8h16M4 16h13M4 24h10M4 32h7"/><path class="e-bat" d="M35 3c3 2 2 6 0 9L21 33l-2 4-3-2 2-4L28 7c2-4 4-5 7-4z"/>'
};
function drawing(markup, cls, box = "0 0 40 40") {
  const t = document.createElement("span");
  t.innerHTML = `<svg class="${cls}" viewBox="${box}" aria-hidden="true" focusable="false">${markup}</svg>`;
  return t.firstChild;
}
const emblem = (game, cls = "em") => drawing(EMBLEMS[game], cls);

const span = (className, ...kids) => { const e = document.createElement("span"); e.className = className; e.append(...kids); return e; };
const plate = (text, cls = "") => span("slot", span(`pl ${cls}`, text));
// A number as hand-hung plates, one a digit. Read out as plain text.
const TILT = ["t1", "b t3", "t2", "", "b t2", "t1"];
function nums(value, cls = "") {
  let k = 0;
  const plates = [...String(value)].map((c) => (/\d/.test(c) ? plate(c, TILT[k++ % TILT.length]) : span("cm", c)));
  for (const p of plates) p.setAttribute("aria-hidden", "true");
  return span(`nums ${cls}`, span("vh", String(value)), ...plates);
}

// "Elly De La Cruz" is a small "Elly" over a big "De La Cruz".
const PARTICLES = new Set(["de", "del", "della", "den", "der", "di", "da", "du", "la", "las", "le", "los", "san", "santa", "st.", "van", "von"]);
function splitName(name) {
  const w = name.split(" ");
  if (w.length < 2) return ["", name];
  let i = w.length - 1;
  if (i > 1 && /^(jr\.?|sr\.?|ii|iii|iv)$/i.test(w[i])) i--;
  while (i > 1 && PARTICLES.has(w[i - 1].toLowerCase())) i--;
  return [w.slice(0, i).join(" "), w.slice(i).join(" ")];
}

// The size at which text this wide at size max fits the room, never under min.
const fitSize = (width, room, min, max) => (width <= room ? max : Math.max(min, Math.floor((2 * max * room) / width) / 2));

// Every .fit is one line, 15 to 23 px (data-min / data-max say otherwise), more when the phone's text is larger.
// Still too wide at the smallest: it wraps, never cut. The Lineups plates drop to two, then one, a row first.
function fitOne(el, scale) {
  const min = (Number(el.dataset.min) || 15) * scale, max = (Number(el.dataset.max) || 23) * scale;
  el.classList.remove("wrap");
  el.style.fontSize = `${max}px`;
  if (!el.clientWidth) return true;
  let size = fitSize(el.scrollWidth, el.clientWidth, min, max);
  el.style.fontSize = `${size}px`;
  while (size > min && el.scrollWidth > el.clientWidth) el.style.fontSize = `${(size -= 0.5)}px`;
  return el.scrollWidth <= el.clientWidth;
}
function fitNames(root) {
  const scale = Math.max(1, parseFloat(getComputedStyle(document.documentElement).fontSize) / 17);
  for (const rack of root.querySelectorAll(".tiles")) {
    for (const cols of [3, 2, 1]) {
      rack.dataset.cols = cols;
      if ([...rack.querySelectorAll(".fit")].every((el) => fitOne(el, scale))) break;
    }
  }
  for (const el of root.querySelectorAll(".fit")) if (!fitOne(el, scale)) el.classList.add("wrap");
}

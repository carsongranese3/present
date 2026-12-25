// The drawings from the locked mockup (design/catcher-scorebook.dc.html), and everything written in pencil. Fixed, trusted
// markup with no style attributes (the page's CSP would drop them).
const FIELD = `<rect width="160" height="90" fill="#C5D8E4"/><path d="M0 22Q20 12 42 19T86 15T128 18T160 13V36H0Z" fill="#6F947F"/><rect y="29" width="160" height="8" fill="#465594"/><rect y="37" width="160" height="53" fill="#97B884"/><path d="M0 45H160V52H0Z" fill="#A6C492"/><path d="M0 66Q80 48 160 66V90H0Z" fill="#D3AA80"/>`;
const ART = {
  catcher: FIELD + `<g><path d="M20 90L34 68H58L52 90M140 90L126 68H102L108 90" fill="none" stroke="#fff" stroke-width="1.4"/><path d="M73 70H87L90 74L80 79L70 74Z" fill="#fff"/></g><g><g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M74 66L52 59M86 66L108 59" stroke="#F1F3F5" stroke-width="13"/><path d="M51 61L58 79M109 61L102 79" stroke="#252C5C" stroke-width="10"/><path d="M53 83H61M99 83H107" stroke="#1d2142" stroke-width="6"/><path d="M67 44L54 53L47 43" stroke="#4453AC" stroke-width="8"/><path d="M93 44L102 56L93 66" stroke="#4453AC" stroke-width="8"/></g><path d="M64 42Q80 33 96 42L93 69Q80 76 67 69Z" fill="#4453AC"/><path d="M68 42L90 66M92 42L70 66" stroke="#252C5C" stroke-width="3"/><ellipse cx="45" cy="38" rx="9" ry="10" fill="#8A5436"/><path d="M41 32L45 45M46 30L48 44" stroke="#5e3521" stroke-width="1.2"/><path d="M69 27Q69 14 80 14T91 27V34Q80 40 69 34Z" fill="#252C5C"/><path d="M69 28H91M80 28V37" stroke="#8FA0CF" stroke-width="2.2"/></g>`,
  swing: FIELD + `<g><path d="M20 90L34 68H58L52 90M140 90L126 68H102L108 90" fill="none" stroke="#fff" stroke-width="1.4"/><path d="M73 70H87L90 74L80 79L70 74Z" fill="#fff"/></g><g><path d="M94 42L128 25" stroke="#E2BC84" stroke-width="4.5" stroke-linecap="round"/><g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M72 53L60 67L56 82M75 53L88 66L94 82" stroke="#F1F3F5" stroke-width="11"/><path d="M53 85H61M93 85H101" stroke="#1d2142" stroke-width="5"/><path d="M73 51L74 33" stroke="#4453AC" stroke-width="18"/><path d="M71 34L84 45L94 42M80 32L94 41" stroke="#5666C2" stroke-width="7"/></g><path d="M67 18Q67 8 77 8T87 18H93V21H86V26H72Q67 25 67 18Z" fill="#252C5C"/></g>`,
  throw: FIELD + `<g><g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M70 52L58 66L54 82" stroke="#F1F3F5" stroke-width="11"/><path d="M72 52L90 64L94 82" stroke="#F1F3F5" stroke-width="11"/><path d="M57 69L54 82M91 67L94 82" stroke="#252C5C" stroke-width="9"/><path d="M52 85H60M93 85H101" stroke="#1d2142" stroke-width="5"/><path d="M77 33L94 37L106 32" stroke="#4453AC" stroke-width="7"/><path d="M71 50L75 32" stroke="#4453AC" stroke-width="18"/><path d="M80 36L77 50" stroke="#252C5C" stroke-width="7"/><path d="M71 31L56 29L55 14" stroke="#5666C2" stroke-width="7"/></g><ellipse cx="110" cy="31" rx="7" ry="8" fill="#8A5436"/><circle cx="55" cy="8" r="3.4" fill="#fff"/><path d="M70 17Q70 7 80 7T90 16V24H76Q70 23 70 17Z" fill="#252C5C"/><path d="M85 15H92V25H83" fill="none" stroke="#8FA0CF" stroke-width="1.8"/></g>`
};
const svgOf = (box, body, className) => {
  const doc = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${body}</svg>`, "image/svg+xml");
  const svg = document.importNode(doc.documentElement, true);
  svg.setAttribute("class", className);
  svg.setAttribute("aria-hidden", "true");
  return svg;
};
function art(name, className = "") {
  const svg = svgOf("0 0 160 90", ART[name], `art ${className}`.trim());
  svg.setAttribute("preserveAspectRatio", "xMidYMid slice");
  return svg;
}

// ---------- Pencil ----------

// One pencil stroke per path, each in a box 40 wide and 78 high.
const DIGITS = { 0: ["M24 6C6 8 4 68 22 69C44 68 44 8 23 7"], 1: ["M10 19L24 6L22 71"], 2: ["M6 22C8 3 38 1 37 22C36 42 14 54 4 70C16 63 28 73 43 66"],
  3: ["M8 14C14 2 36 4 34 20C33 31 22 35 17 36C30 35 40 43 37 56C33 72 12 73 5 61"], 4: ["M26 6L8 46L42 43", "M34 25L31 73"], 5: ["M12 8L9 34C20 26 38 32 37 50C36 70 14 75 5 62", "M12 8L37 6"],
  6: ["M32 6C14 16 5 36 7 54C9 74 36 74 37 54C37 38 14 37 8 52"], 7: ["M6 10L38 8C28 28 20 48 17 72"], 8: ["M34 16C28 2 8 6 10 20C12 34 38 38 36 56C34 74 6 74 8 56C9 42 32 32 34 16"],
  9: ["M34 22C32 4 8 4 8 22C8 38 30 38 34 22C35 40 32 58 24 72"], ".": ["M3 68L5 71"] };
// text: digits and a point. play: written stroke by stroke (the delays are classes in style.css), otherwise already there.
function pencilNumber(text, play) {
  let x = 0, n = 0, body = "";
  for (const ch of text) {
    for (const d of DIGITS[ch] ?? []) body += `<path class="w w${Math.min(n++, 7)}" pathLength="1" transform="translate(${x} 0)" d="${d}"/>`;
    x += ch === "." ? 14 : 48;
  }
  return svgOf(`-4 0 ${x + 4} 80`, body, `pencilnum${play ? " play" : ""}`);
}
const DIAMOND = `<g class="lines"><path d="M50 92L10 52L50 12L90 52Z"/><path class="bag" d="M50 9l4 4-4 4-4-4zM10 48l4 4-4 4-4-4zM90 48l4 4-4 4-4-4zM46.5 88h7v4l-3.5 3.500-3.500-3.500z"/></g>`;
// The runner's way round for a result. Anything else (a walk, a strikeout) has its own or none.
const RUNS = { Single: "M52 90L87 54", Double: "M52 90L88 53L52 15", Triple: "M52 90L88 53L50 14L13 50", "Home run": "M52 90L88 53L50 14L12 52L48 90", Out: "M52 90L70 72M66 66L76 76", "Reached on error": "M52 90L87 54",
  Sacrifice: "M52 90L60 82M64 78L72 70M76 66L84 58", Walk: "M52 90L87 54", "Hit by pitch": "M52 90L87 54" };
const diamondSketch = (result) => svgOf("0 0 100 100", DIAMOND + (RUNS[result] ? `<path class="w run" pathLength="1" d="${RUNS[result]}"/>` : ""), "diamond play");
// The throw from home to its base.
const throwSketch = (base, thrown, play) => svgOf("0 0 100 100", DIAMOND + (thrown ? `<path class="w run" pathLength="1" d="${base === "3rd" ? "M48 87Q26 74 14 56M14 63L14 55L22 57" : "M49 86Q46 54 50 21M45 27L50 20L55 27"}"/>` : ""), `diamond${play ? " play late" : ""}`);

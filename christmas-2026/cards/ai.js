"use strict";
// Gemini helpers: on only when a grown-up saves a key in Backup & settings.
// The key stays in this phone's localStorage (never in a backup). A photo or question goes to Google
// only when a Gemini button runs; everything Gemini returns is checked (cleanScan, cleanTotal) before use.

// Tried in order. Each model has its own capacity and its own free daily limit, so when one is slow, overloaded (503),
// out of quota (429) or retired (404) the next is asked straight away (the cookbook project's approach).
const GEMINI_MODELS = ["gemini-3.1-flash-lite", "gemini-3.5-flash", "gemini-3-flash-preview", "gemini-2.5-flash", "gemini-2.5-flash-lite"];
const GEMINI_API = "https://generativelanguage.googleapis.com/v1beta/models";
const aiKey = () => lsGet("geminiKey") || "";
const hasAI = () => aiKey() !== "";
const validKeyShape = (k) => /^[A-Za-z0-9_.-]{20,200}$/.test(k);

class AIError extends Error {}   // message is safe to show a kid

// timeout: per model; the whole call stops at 2.5 x timeout.
async function gemini(parts, { schema, system, key = aiKey(), timeout = 20000 } = {}) {
  if (!navigator.onLine) throw new AIError("You're offline. Try again with internet.");
  const deadline = Date.now() + timeout * 2.5;
  let res = null;
  for (const model of GEMINI_MODELS) {
    const left = deadline - Date.now();
    if (left < 2000) break;
    try {
      res = await fetch(`${GEMINI_API}/${model}:generateContent`, {
        method: "POST", signal: AbortSignal.timeout(Math.min(timeout, left)), referrerPolicy: "no-referrer",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [{ parts }],
          ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
          ...(schema ? { generationConfig: { responseMimeType: "application/json", responseSchema: schema } } : {})
        })
      });
    } catch (e) {
      if (e.name !== "TimeoutError") throw new AIError("Couldn't reach Gemini. Check the internet.");
      res = null;   // this model was too slow: next model
      continue;
    }
    if (!(res.status >= 500 || res.status === 429 || res.status === 404)) break;   // busy, out of quota, retired: next model
  }
  if (!res) throw new AIError("Gemini took too long. Try again.");
  if (!res.ok) {
    if (res.status === 404) throw new AIError("This app's Gemini model is no longer available. Ask for an app update.");
    throw new AIError([400, 401, 403].includes(res.status) ? "The Gemini key didn't work. Ask a grown-up to check it in Settings."
      : res.status === 429 ? "Gemini is busy, or the key's limit is used up. Try again later."
      : res.status >= 500 ? "Google's Gemini servers are busy right now. Try again in a minute." : "Gemini had a problem. Try again.");
  }
  const body = await res.json().catch(() => null);
  const text = (body?.candidates?.[0]?.content?.parts ?? []).map((x) => (typeof x.text === "string" ? x.text : "")).join("");
  if (!text) throw new AIError("Gemini didn't answer. Try again.");
  if (!schema) return text;
  try { return JSON.parse(text); } catch { throw new AIError("Gemini's answer didn't make sense. Try again."); }
}

// A photo as a Gemini part: at most 1024px, JPEG, no metadata.
async function imagePart(blob) {
  const bmp = await createImageBitmap(blob, { imageOrientation: "from-image" });
  let jpg;
  try { jpg = (await drawJpeg(bmp, 1024, 0.85)).blob; } finally { bmp.close(); }
  const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(jpg); });
  return { inline_data: { mime_type: "image/jpeg", data: String(url).split(",")[1] } };
}

// ---- Scan a card: corners + what's printed on it ----
const AI_TYPES = ["grass", "fire", "water", "lightning", "psychic", "fighting", "darkness", "metal", "fairy", "dragon", "colorless", "trainer", "energy"];
const AI_RARITIES = ["common", "uncommon", "rare", "holo", "special"];
const AI_SPORTS = ["baseball", "basketball", "football", "soccer", "hockey", "other"];
const S = (description, extra = {}) => ({ type: "STRING", description, ...extra });
const SCAN_SCHEMA = {
  type: "OBJECT",
  properties: {
    found: { type: "BOOLEAN", description: "true if the photo shows a trading card" },
    corners: { type: "ARRAY", description: "the card's 4 corners as [y, x] normalized 0-1000: top-left, top-right, bottom-right, bottom-left of the card",
      items: { type: "ARRAY", items: { type: "INTEGER" } } },
    section: S("pokemon or sports", { enum: ["pokemon", "sports"] }),
    name: S("the Pokémon or player name as printed; empty if unreadable"),
    set: S("the set or series name; empty if unsure"),
    number: S("the card number as printed, like 4/102 or 45; empty if none"),
    pokemonType: S("Pokémon only, else empty", { enum: [...AI_TYPES, ""] }),
    rarity: S("Pokémon only, else empty", { enum: [...AI_RARITIES, ""] }),
    sport: S("sports cards only, else empty", { enum: [...AI_SPORTS, ""] }),
    team: S("sports cards only: the team as printed; else empty"),
    year: { type: "INTEGER", description: "sports cards only: the card's year; 0 if unknown" },
    rookie: { type: "BOOLEAN", description: "true only if the card is marked rookie or RC" }
  },
  required: ["found", "corners", "section", "name"]
};
const SCAN_PROMPT = "This photo should show one trading card (Pokémon or a sports card). Read only what is printed on the card. " +
  "Use an empty string for anything you can't read; never guess a name.";

async function scanCard(file) {
  return gemini([{ text: SCAN_PROMPT }, await imagePart(file)], { schema: SCAN_SCHEMA, timeout: 40000 });
}

// Checks Gemini's scan: only known values, trimmed and cut to the form's limits. corners: fractions [x, y] TL,TR,BR,BL, or null.
function cleanScan(raw) {
  const str = (v, max) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
  const one = (v, list) => (list.includes(v) ? v : null);
  if (!raw || typeof raw !== "object" || raw.found === false) return { corners: null, draft: {} };
  let corners = null;
  const c = raw.corners;
  if (Array.isArray(c) && c.length === 4 && c.every((p) => Array.isArray(p) && p.length === 2 && p.every((n) => Number.isFinite(n) && n >= 0 && n <= 1000))) {
    const pts = orderCorners(c.map(([y, x]) => [x / 1000, y / 1000]));
    // Shoelace area: drop a squashed or tiny quad (under 2% of the photo).
    const area = Math.abs(pts.reduce((a, p, i) => { const q = pts[(i + 1) % 4]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
    if (area >= 0.02) corners = pts;
  }
  const section = one(raw.section, ["pokemon", "sports"]);
  const draft = {};
  if (section) draft.section = section;
  for (const [k, max] of [["name", 80], ["set", 80], ["number", 20]]) { const v = str(raw[k], max); if (v) draft[k] = v; }
  if (section === "pokemon") {
    const t = one(raw.pokemonType, AI_TYPES), r = one(raw.rarity, AI_RARITIES);
    if (t) draft.pokemonType = t;
    if (r) draft.rarity = r;
  }
  if (section === "sports") {
    const sp = one(raw.sport, AI_SPORTS), team = str(raw.team, 60);
    if (sp) draft.sport = sp;
    if (team) draft.team = team;
    if (Number.isInteger(raw.year) && raw.year >= 1860 && raw.year <= 2100) draft.year = raw.year;
    if (raw.rookie === true) draft.rookie = true;
  }
  return { corners, draft };
}

// ---- Ask about a card ----
const ASK_SYSTEM = "You answer a kid (about 10 years old) asking about one of their own trading cards. " +
  "Answer in 2 to 4 short, friendly sentences with simple words. If you aren't sure, say so. " +
  "Never state a price as fact: if asked about value, say prices change and a grown-up can look up recent sales. No links.";
async function askAboutCard(card, photoBlob, question) {
  const facts = [["Name", card.name], ["Kind", card.section === "pokemon" ? "Pokémon card" : `${card.sport ?? ""} sports card`],
    ["Set", card.set], ["Number", card.number], ["Type", card.pokemonType], ["Rarity", card.rarity], ["Team", card.team], ["Year", card.year],
    ["Rookie", card.rookie ? "yes" : ""]].filter(([, v]) => v !== null && v !== undefined && v !== "").map(([k, v]) => `${k}: ${v}`).join("\n");
  const parts = [{ text: `My card:\n${facts}` }];
  if (photoBlob) parts.push(await imagePart(photoBlob));
  parts.push({ text: `My question: ${String(question).slice(0, 200)}` });
  const text = await gemini(parts, { system: ASK_SYSTEM });
  return text.trim().slice(0, 1200);
}

// ---- Set totals ----
async function suggestSetTotal(section, setName, numbers) {
  const raw = await gemini([{ text: `How many cards are in the ${section === "pokemon" ? "Pokémon" : "sports"} trading card set "${String(setName).slice(0, 80)}"? ` +
    `Count the main numbered set (a card numbered 4/102 means 102). Card numbers I have from it: ${numbers.slice(0, 20).join(", ") || "none"}. ` +
    "Answer 0 if you don't know." }],
  { schema: { type: "OBJECT", properties: { total: { type: "INTEGER" } }, required: ["total"] } });
  return cleanTotal(raw);
}
const cleanTotal = (raw) => (Number.isInteger(raw?.total) && raw.total >= 1 && raw.total <= 999 ? raw.total : null);

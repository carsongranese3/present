// The one place this gift sets its id and settings. Everything else derives names from APP_ID.
const APP_ID = "christmas-2026-cards";              // "<event>-<app>", e.g. "christmas-2026-golf"
const DB_VERSION = 2;                // 2 added draft; a store added after release needs a bump and optional: true
const STORES = [                     // IndexedDB object stores, all keyPath "id"
  // fields: every field except id, with its type: "string" | "number" | "boolean" | "blob" (image) | "array" (any JSON array),
  // "?" suffix = may be null or absent. Import rejects the whole file on any other field or type.
  // optional: true = a backup file with no key for this store imports as if the key were [] (use when a later version adds a store).
  // exportOmit: [field, ...] = left out of every exported record (each must be declared "?"); not applied to snapshots.
  //   Listing "thumb" also makes import rebuild a missing thumb from the store's first other blob field.
  { name: "cards", indexes: [], backup: true, fields: {
      section: "string", name: "string", photoId: "string?", set: "string", number: "string",
      quantity: "number", favorite: "boolean", note: "string",
      pokemonType: "string?", rarity: "string?",
      sport: "string?", team: "string?", year: "number?", rookie: "boolean?",
      goneReason: "string?", goneAt: "string?", tradedWith: "string?", gotCardId: "string?",
      createdAt: "string", updatedAt: "string" } },
  { name: "photos", indexes: [], backup: true, exportOmit: ["thumb"],
    fields: { blob: "blob", thumb: "blob?", width: "number", height: "number", createdAt: "string" } },
  { name: "wants", indexes: [], backup: true, fields: {
      section: "string", name: "string", photoId: "string?", set: "string", number: "string",
      grantedAt: "string?", cardId: "string?", createdAt: "string", updatedAt: "string" } },
  { name: "sets", indexes: [], backup: true, fields: {
      section: "string", name: "string", total: "number", createdAt: "string", updatedAt: "string" } },
  { name: "settings", indexes: [], backup: true, fields: {
      showPokemon: "boolean?", showSports: "boolean?", sort: "string?",
      welcome: "string?", welcomeShownAt: "string?", updatedAt: "string" } },
  { name: "draft", indexes: [], backup: false },                   // the half-typed form and its photo
  { name: "snapshots", indexes: [], backup: false }                // automatic copies; never in a backup file
];
const BACKUP_FORMAT = 1;

// Extra checks beyond the field types (specs/christmas-2026-cards.md, validateRecord). Ids are already
// limited to 1-64 chars of A-Z a-z 0-9 _ - by the shell. Unknown store -> false.
function validateRecord(storeName, r) {
  if (!r || typeof r !== "object") return false;
  const nn = (v) => v === null || v === undefined;
  const iso = (v) => typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(v) && !isNaN(Date.parse(v));
  const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const idOk = (v) => nn(v) || (typeof v === "string" && /^[\w-]{1,64}$/.test(v));
  const text = (v, lo, hi) => typeof v === "string" && v.trim().length >= lo && v.trim().length <= hi;
  const sec = (v) => v === "pokemon" || v === "sports";
  const inList = (v, list) => nn(v) || list.includes(v);
  if (storeName === "cards") {
    const poke = r.section === "pokemon", sports = r.section === "sports";
    const gone = r.quantity === 0;
    const traded = r.goneReason === "traded";
    return sec(r.section) && text(r.name, 1, 80) && text(r.set ?? "", 0, 80) && String(r.number).length <= 20 &&
      String(r.note).length <= 280 && idOk(r.photoId) && idOk(r.gotCardId) && int(r.quantity, 0, 999) &&
      inList(r.pokemonType, ["grass", "fire", "water", "lightning", "psychic", "fighting", "darkness", "metal", "fairy", "dragon", "colorless", "trainer", "energy"]) &&
      inList(r.rarity, ["common", "uncommon", "rare", "holo", "special"]) &&
      (poke || (nn(r.pokemonType) && nn(r.rarity))) &&
      inList(r.sport, ["baseball", "basketball", "football", "soccer", "hockey", "other"]) &&
      (nn(r.team) || text(r.team, 1, 60)) && (nn(r.year) || int(r.year, 1860, 2100)) &&
      (nn(r.rookie) || typeof r.rookie === "boolean") &&
      (sports || (nn(r.sport) && nn(r.team) && nn(r.year) && nn(r.rookie))) &&
      (gone ? (r.goneReason === "traded" || r.goneReason === "lost") && iso(r.goneAt) : nn(r.goneReason) && nn(r.goneAt)) &&
      (traded ? (nn(r.tradedWith) || text(r.tradedWith, 1, 60)) : nn(r.tradedWith) && nn(r.gotCardId)) &&
      r.gotCardId !== r.id && iso(r.createdAt) && iso(r.updatedAt);
  }
  if (storeName === "photos") {
    return r.blob instanceof Blob && int(r.width, 1, 8192) && int(r.height, 1, 8192) && iso(r.createdAt);
  }
  if (storeName === "wants") {
    return sec(r.section) && text(r.name, 1, 80) && text(r.set ?? "", 0, 80) && String(r.number).length <= 20 &&
      idOk(r.photoId) && idOk(r.cardId) && (nn(r.grantedAt) || iso(r.grantedAt)) && iso(r.createdAt) && iso(r.updatedAt);
  }
  if (storeName === "sets") {
    return sec(r.section) && text(r.name, 1, 80) && int(r.total, 1, 999) && iso(r.createdAt) && iso(r.updatedAt);
  }
  if (storeName === "settings") {
    const w = r.welcome;
    return r.id === "settings" && iso(r.updatedAt) &&
      !(r.showPokemon === false && r.showSports === false) &&
      inList(r.sort, ["newest", "name", "number"]) &&
      (w == null || (typeof w === "string" && w === w.trim() && w.length >= 1 && w.length <= 2000)) &&
      (r.welcomeShownAt == null || iso(r.welcomeShownAt));
  }
  return false;
}

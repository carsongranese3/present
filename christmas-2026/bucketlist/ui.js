// Small building blocks for the screens (from the food gift). Text always goes in as textContent, never as HTML.
const real = (kids) => kids.flat(Infinity).filter((k) => k !== null && k !== undefined && k !== false && k !== "");
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith("aria-") || k === "role" || k === "list" ? e.setAttribute(k, v) : (e[k] = v);
  e.append(...real(kids));
  return e;
}
const btn = (text, onclick, className = "", props = {}) => el("button", { type: "button", textContent: text, onclick, className, ...props });
const row = (...kids) => el("div", { className: "row" }, ...kids);
const p = (text, className = "", props = {}) => el("p", { textContent: text, className, ...props });
const h2 = (text) => el("h2", { textContent: text });
const fill = (box, ...kids) => box.replaceChildren(...real(kids));
const friendly = (e) => (e?.constructor === Error || e instanceof AIError ? e.message : "Couldn't save. What you entered is still here.");
const field = (id, label, input) => el("div", { className: "field" }, el("label", { htmlFor: id, textContent: label }), Object.assign(input, { id }));
const textBox = (value, maxLength, oninput, props = {}) => el("input", { type: "text", autocomplete: "off", value: value ?? "", maxLength, oninput, ...props });
const textArea = (value, maxLength, oninput, rows = 3) => el("textarea", { rows, value: value ?? "", maxLength, oninput });
const select = (list, value, onPick) => {
  const s = el("select", {}, ...list.map(([v, text]) => el("option", { value: v ?? "", textContent: text })));
  s.value = value ?? "";
  s.onchange = () => onPick(list[s.selectedIndex][0]);
  return s;
};
const onEnter = (input, fn) => { input.enterKeyHint = "done"; input.onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); fn(); } }; return input; };
// One of a few choices as buttons.
function segment(label, options, value, onPick) {
  const box = el("div", { className: "seg", role: "group", "aria-label": label });
  const draw = () => [...box.children].forEach((b, i) => b.setAttribute("aria-pressed", String(options[i][0] === value)));
  box.append(...options.map(([v, text]) => btn(text, () => { value = v; draw(); onPick(v); })));
  draw();
  box.set = (v) => { value = v; draw(); };
  return box;
}
function sheet(title, ...kids) {
  const d = el("dialog", { className: "sheet", "aria-label": title }, h2(title), ...kids, el("form", { method: "dialog" }, el("button", { textContent: "Done", className: "primary" })));
  document.body.append(d);
  d.addEventListener("close", () => d.remove());
  d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
  d.showModal();
  return d;
}

const ICONS = {
  mine: "M4 6l2 2 3-4M4 13l2 2 3-4M4 20l2 2 3-4M13 6h8M13 13h8M13 20h8",
  explore: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM16 8l-2.5 5.5L8 16l2.5-5.5z",
  plus: "M12 5v14M5 12h14", map: "M9 4L3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14",
  memories: "M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15.5 9.5h.01",
  back: "M15 5l-7 7 7 7", check: "M5 12.5l4.5 4.5L19 7.5", up: "M12 19V5M6 11l6-6 6 6", down: "M12 5v14M6 13l6 6 6-6", remove: "M6 6l12 12M18 6L6 18", minus: "M5 12h14",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5",
  // Feather "settings" icon (MIT)
  gear: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
};
function icon(name) {
  const NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg"), path = document.createElementNS(NS, "path");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true");
  path.setAttribute("d", ICONS[name]);
  s.append(path);
  return s;
}
const iconBtn = (name, label, onclick, className = "", props = {}) => el("button", { type: "button", className: `icon-btn ${className}`.trim(), "aria-label": label, onclick, ...props }, icon(name));

// ---------- Moving between screens ----------
let ix = null;           // buildIndex() of everything saved, fresh for every screen
let pictures = new Map(); // item id -> its main photo
// A screen's own photo links are made after its refresh() and before its show(), so only the ones from before are let go there.
const refresh = async () => { oldUrls.push(...urls); urls = []; [ix, pictures] = await Promise.all([loadIndex(), mainPhotos()]); };
const ui = { here: null, sort: "name", show: "all", person: null, query: "", mapLists: null, mapPerson: null };
let urls = [], oldUrls = [], shown, current = () => showMine(), notice = "", maps = [], token = 0;
const dropMaps = () => { maps.forEach((m) => m.destroy()); maps = []; };
const say = (text) => { $("say").textContent = ""; setTimeout(() => { $("say").textContent = text; }, 50); };
const blobUrl = (b) => { const u = URL.createObjectURL(b); urls.push(u); return u; };
function show(again, ...kids) {
  // Drawing the same screen again (a check, a pick) keeps the place on the page and the control that was used.
  const same = again.key !== undefined && again.key === shown, y = scrollY, had = same ? document.activeElement?.dataset?.key : null;
  current = again;
  shown = again.key;
  token++;
  dropMaps();
  oldUrls.forEach((u) => URL.revokeObjectURL(u));
  oldUrls = [];
  fill($("app"), notice ? p(notice, "notice") : null, ...kids);
  if (notice) say(notice);
  notice = "";
  if ($("backup").hidden) scrollTo({ top: same ? y : 0, behavior: "instant" });
  const back = had && [...$("app").querySelectorAll("[data-key]")].find((e) => e.dataset.key === had);
  (back || $("app").querySelector("h1"))?.focus({ preventScroll: true });
}
async function guard(fn) {
  try { await fn(); } catch (e) {
    console.warn(e);
    show(() => guard(showMine), el("h1", { textContent: "Something went wrong", tabIndex: -1 }), p("Nothing was changed.", "", { role: "alert" }), row(btn("Try again", () => guard(showMine), "primary")));
  }
}
// Back from a form: asks before throwing away what was typed. now() gives the form's content.
function leaveForm(back, now) {
  const start = JSON.stringify(now());
  return async () => { if (JSON.stringify(now()) === start || await confirmBox("Discard your changes?", "Discard", "Keep editing")) return back(); };
}
const go = (fn, ...args) => () => guard(() => fn(...args));
const again = () => guard(current);
// A change that can fail: the save-error banner or the message says so, and the screen is drawn again either way.
async function change(fn) {
  try { return await fn(); } catch (e) { if (e?.constructor === Error) notice = e.message; return undefined; } finally { await again(); }
}
const screen = (key, fn) => Object.assign(fn, { key });

// ---------- Location (asked for only when it's needed) ----------
async function findHere() {
  if (ui.here && Date.now() - ui.here.at < 600000) return null;
  try { ui.here = { ...(await MapCore.locate()), at: Date.now() }; return null; }
  catch (e) { ui.here = null; return e?.code === 1 ? "Location is off" : "Couldn't find where you are"; }
}
const isDark = () => (document.documentElement.dataset.theme ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark";
// The souvenir map's inks.
const MAP_COLORS = { light: { land: "#FBE9B8", water: "#2C8FC4", road: "#FFFFFF", major: "#F0917F", edge: "#D9C58A", text: "#08323B", halo: "#FBFDFC", cluster: "#FBFDFC", clusterText: "#08323B", done: "#C9372C", ring: "#08323B", trip: "#08323B" },
  dark: { land: "#1D3857", water: "#0A182C", road: "#3B5D80", major: "#8C6F3A", edge: "#14263F", text: "#F1E3C6", halo: "#14263F", cluster: "#F1E3C6", clusterText: "#14263F", done: "#D0483C", ring: "#0B1930", trip: "#F0BE4A" } };
function makeMap(box, options) {
  try {
    const dark = isDark(), m = MapCore.create(box, { dark, colors: MAP_COLORS[dark ? "dark" : "light"], ...options });
    maps.push(m);
    return m;
  } catch {
    box.classList.remove("mapbox");
    fill(box, p("The map can't be drawn on this phone."));
    return null;
  }
}

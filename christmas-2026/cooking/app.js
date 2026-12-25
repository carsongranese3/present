// Cooking UI: the fridge door (design/cooking-fridge.dc.html, docs/design.md):
// recipe book, detail, add/edit (+ Paste a list, saved draft), import from a video or caption,
// cook mode (wake lock, timers, sound), cooking log, Gemini key. Calls only cooking.js, gemini.js, pantry.js, art.js and the shell.
// User and model text is only ever set with textContent / value, never innerHTML.
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith("aria-") || k.startsWith("data-") || k === "role" || k === "for" ? e.setAttribute(k, v) : (e[k] = v);
  e.append(...keep(kids));
  return e;
}
const keep = (kids) => kids.flat().filter((k) => k !== null && k !== undefined && k !== false && k !== "");
const btn = (text, onclick, className = "", props = {}) => el("button", { type: "button", textContent: text, onclick, className, ...props });
const p = (text, props = {}) => el("p", { textContent: text, ...props });
// Nothing here yet: a snapshot on the door with one button; it goes away with the first entry.
const startWindow = (mag, cover, title, label, fn) => el("div", { className: "shelfdoor" }, el("span", { className: "handle", "aria-hidden": "true" }),
  el("section", { className: "start" }, magnet(mag), standIn(cover), el("h2", { textContent: title }), btn(label, fn, "primary")));
const bar = (...kids) => el("div", { className: "bar" }, ...kids);
const field = (id, label, input) => [el("label", { htmlFor: id, textContent: label }), Object.assign(input, { id })];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const fmtDate = (iso) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const fmtTimer = (sec) => {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return [h ? `${h} h` : "", m ? `${m} min` : "", s ? `${s} s` : ""].filter(Boolean).join(" ");
};
const fmtClock = (sec) => {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return (h ? `${h}:${String(m).padStart(2, "0")}` : String(m)) + ":" + String(s).padStart(2, "0");
};
// Line icons (stroke = currentColor, sized by CSS). Decorative: the button around one carries the name.
const ICONS = {
  gear: '<path class="solid" fill-rule="evenodd" d="M19.32,9.97L22.64,10.17L22.64,13.83L19.32,14.03L18.61,15.75L20.82,18.23L18.23,20.82L15.75,18.61L14.03,19.32L13.83,22.64L10.17,22.64L9.97,19.32L8.25,18.61L5.77,20.82L3.18,18.23L5.39,15.75L4.68,14.03L1.36,13.83L1.36,10.17L4.68,9.97L5.39,8.25L3.18,5.77L5.77,3.18L8.25,5.39L9.97,4.68L10.17,1.36L13.83,1.36L14.03,4.68L15.75,5.39L18.23,3.18L20.82,5.77L18.61,8.25ZM12,8.4A3.6,3.6 0 1 0 12.01,8.4Z"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  sort: '<path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4"/>',
  filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  recipes: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  log: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>'
};
function drawing(markup, box, cls = "") {
  const t = document.createElement("template");
  t.innerHTML = `<svg viewBox="${box}" aria-hidden="true" class="${cls}">${markup}</svg>`;   // our constants only, never user text
  return t.content.firstChild;
}
const icon = (name) => drawing(ICONS[name], "0 0 24 24");
// The fridge: a fruit magnet per recipe (always the same one), and a stand-in cover for a recipe with no photo.
const FRUIT = ["tomato", "banana", "avocado", "eggplant", "lemon", "strawberry"];
const magnet = (name, cls = "magnet") => drawing(MAGNET_ART[name], "0 0 68 68", cls);
const fruitFor = (id) => FRUIT[nameHash(id) % FRUIT.length];
const standIn = (category) => { const s = drawing(COVER_ART[category] ?? COVER_ART.other, "0 0 300 210", "cover-art"); s.setAttribute("preserveAspectRatio", "xMidYMid slice"); return s; };
// One ingredient's drawing (pantry.js picks it); a container gets its color and a short word on the label.
function foodArt(name) {
  const a = pantryArt(name);
  if (a.food) return drawing(FOOD_ART[a.food], "0 0 110 93", "food");
  const svg = drawing(BOX_ART[a.box], "0 0 110 93", "food");
  svg.style.color = a.tint;
  const at = BOX_LABEL[a.box];
  if (a.label && at) {
    const t = document.createElementNS("http://www.w3.org/2000/svg", "text");
    t.setAttribute("x", at[0]); t.setAttribute("y", at[1]); t.setAttribute("class", "box-word");
    t.setAttribute("font-size", Math.min(15, at[2] / (a.label.length * 0.56)).toFixed(1));
    t.textContent = a.label;
    svg.append(t);
  }
  return svg;
}
const iconBtn = (name, label, onclick, props = {}) => { const b = btn("", onclick, "ib", { "aria-label": label, ...props }); b.append(icon(name)); return b; };
// A main screen's title row: the title, and the Settings gear on the right.
const head = (title) => el("div", { className: "head" }, el("h1", { tabIndex: -1, "aria-label": title }, letters(title)), iconBtn("gear", "Settings", leave(openSettings)));
// Alphabet magnets: one colored letter each (the h1's label carries the word).
const letters = (word) => el("span", { className: "letters", "aria-hidden": "true" }, ...[...word].map((c) => el("span", { textContent: c })));
const CHECK = '<circle cx="19" cy="21" r="16" fill="#14602B"/><circle cx="19" cy="18" r="16" fill="#1F8F41"/><path d="M12,18.5l5,5 9.5-10" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>';
const stars = (n) => "★".repeat(n) + "☆".repeat(5 - n);
const starsEl = (n) => el("span", { textContent: stars(n), role: "img", "aria-label": `${n} of 5 stars` });
// Our own errors carry a readable message; anything else (storage) gets a plain line.
const friendly = (e) => (e?.code && e.message ? e.message : "Something went wrong. Nothing was changed.");

const ui = { q: "", fav: false, cat: "all", sort: lsGet("sort") || "newest" };
let urls = [];
let current = () => showList();
let cleanup = null;    // the screen being left (cook mode releases the wake lock, an import aborts)
let guard = null;      // async () => may we leave? (a form with unsaved changes asks first)
// Every way off a screen that isn't the screen's own buttons (nav tabs, Show step) goes through here.
const leave = (fn) => async (...a) => { if (guard && !(await guard())) return; fn(...a); };
const freeUrls = () => { urls.forEach(URL.revokeObjectURL); urls = []; };
async function photoUrl(id, thumb) {
  const ph = id ? await getPhoto(id) : null;
  if (!ph) return null;
  const u = URL.createObjectURL(thumb ? ph.thumb ?? ph.blob : ph.blob);
  urls.push(u);
  return u;
}
// tab: which nav button is current ("recipes" | "log" | "add" | null).
function screen(render, tab, ...kids) {
  cleanup?.(); cleanup = null; guard = null;
  current = render;
  closeBackup();
  document.body.classList.toggle("cooking", tab === "cook");
  document.body.classList.toggle("door", tab === "cook" || kids.some((k) => k?.classList?.contains("on-door")));   // the enamel door; forms and Settings sit inside the fridge
  document.body.classList.toggle("tabbed", [showList, showLog, showAdd].includes(render));   // tab bar on the main screens only
  for (const b of document.querySelectorAll("#nav [data-tab]")) b.dataset.tab === tab ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current");
  $("app").replaceChildren(...keep(kids));
  scrollTo(0, 0);
  $("app").querySelector("h1")?.focus();
}

// ---------- undo ----------
let undoTimer = null;
function showUndo(msg, fn) {
  clearTimeout(undoTimer);
  $("undo-msg").textContent = msg;
  $("undo").hidden = false;
  $("undo-btn").onclick = async () => {
    clearTimeout(undoTimer);
    $("undo").hidden = true;
    try { await fn(); } catch { /* save-error banner already shown */ }
    if (!guard) current();   // a form being filled in stays as it is
  };
  undoTimer = setTimeout(() => { $("undo").hidden = true; }, 8000);
}

// ---------- recipes (home) — F1 ----------
const SORTS = [["newest", "Newest"], ["az", "A to Z"], ["made", "Most made"], ["last", "Last made"]];
// A bottom sheet (dialog): tapping the dimmed backdrop closes it, as Escape does.
function sheet(id, title, ...kids) {
  const d = el("dialog", { className: "sheet", "aria-labelledby": id + "-t" }, el("h2", { id: id + "-t", textContent: title }), ...kids);
  d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
  return d;
}
const radio = (name, value, text, checked, onchange) =>
  el("label", { className: "opt" }, el("input", { type: "radio", name, value, checked, onchange }), el("span", { textContent: text }));

async function showList() {
  freeUrls();
  const all = await listRecipes();
  const used = CATEGORIES.filter((c) => all.some((t) => t.category === c));
  if (!used.includes(ui.cat)) ui.cat = "all";

  const search = el("input", { type: "search", value: ui.q, autocomplete: "off", placeholder: "Search recipes or ingredients" });
  search.oninput = async () => { ui.q = search.value; await drawTiles(); };
  const list = el("ul", { className: "tiles" });
  const count = el("span", { className: "count", role: "status" });

  const sortBtn = btn("", () => sortSheet.showModal(), "tool", { "aria-haspopup": "dialog" });
  const sortSheet = sheet("sort", "Sort by",
    el("fieldset", {}, el("legend", { className: "vh", textContent: "Sort by" }),
      ...SORTS.map(([v, t]) => radio("sort", v, t, ui.sort === v, () => {
        ui.sort = v; lsSet("sort", v); drawTools(); drawTiles(); sortSheet.close();
      }))));

  const favBox = el("input", { type: "checkbox", role: "switch", checked: ui.fav, onchange: () => { ui.fav = favBox.checked; applyFilter(); } });
  const catBox = el("fieldset", {}, el("legend", { className: "sheet-label", textContent: "Category" }),
    ...[["all", "Any"], ...used.map((c) => [c, cap(c)])].map(([v, t]) => radio("cat", v, t, ui.cat === v, () => { ui.cat = v; applyFilter(); })));
  const showBtn = btn("", () => filterSheet.close(), "primary");
  const filterSheet = sheet("filter", "Filter",
    el("label", { className: "opt" }, el("span", { textContent: "Favorites only" }), favBox),
    used.length ? catBox : null,
    el("div", { className: "pair" }, btn("Clear", () => {
      ui.fav = false; ui.cat = "all"; favBox.checked = false; catBox.querySelector('[value="all"]').checked = true; applyFilter();
    }), showBtn));
  const filterBtn = btn("", () => filterSheet.showModal(), "tool", { "aria-haspopup": "dialog" });

  function drawTools() {
    const label = SORTS.find(([v]) => v === ui.sort)?.[1] ?? "Newest";
    sortBtn.replaceChildren(icon("sort"), label);
    sortBtn.setAttribute("aria-label", `Sort, ${label}`);
    const on = Number(ui.fav) + Number(ui.cat !== "all");
    filterBtn.replaceChildren(...keep([icon("filter"), "Filter", on ? el("span", { className: "badge", textContent: on, "aria-hidden": "true" }) : null]));
    filterBtn.setAttribute("aria-label", on ? `Filter, ${on} on` : "Filter");
    filterBtn.classList.toggle("on", !!on);
  }
  async function applyFilter() {
    drawTools();
    const n = await drawTiles();
    showBtn.textContent = n ? `Show ${n} recipe${n > 1 ? "s" : ""}` : "No recipes match";
  }
  async function drawTiles() {
    freeUrls();
    const shown = await listRecipes(ui);
    const lis = await Promise.all(shown.map(async (t) => tile(t, await photoUrl(t.photoId, true))));
    list.replaceChildren(...lis);
    count.textContent = !all.length ? "" : shown.length === all.length ? `${all.length} recipe${all.length > 1 ? "s" : ""}` : `${shown.length} of ${all.length}`;
    empty.textContent = all.length && !shown.length ? "No recipes match." : "";
    return shown.length;
  }
  const empty = p("", { className: "meta" });
  function tile(t, src) {
    const b = btn("", () => showRecipe(t.id), "card");
    b.append(...keep([
      magnet(fruitFor(t.id)),
      src ? el("img", { src, alt: "", width: 160, height: 110 }) : t.photoId ? el("span", { className: "nophoto", textContent: "Photo missing" }) : standIn(t.category),
      t.fromVideo ? el("span", { className: "tag", textContent: "Imported" }) : null,
      el("strong", { textContent: t.title }),
      el("span", { className: "tile-meta", textContent: [t.minutes ? fmtTimer(t.minutes * 60) : "", t.times ? `made ${t.times}×` : ""].filter(Boolean).join(", ") }),
      t.favorite ? magnet("heart", "heart") : null
    ]));
    if (t.favorite) b.setAttribute("aria-label", `${t.title}, favorite`);
    return el("li", {}, b);
  }
  drawTools();
  showBtn.textContent = "Show recipes";
  screen(showList, "recipes",
    // Nothing stored: no search box, just the empty block.
    el("div", { className: "freezer on-door" }, head("Recipes"),
      all.length ? [el("label", { htmlFor: "search", className: "vh", textContent: "Search recipes" }), Object.assign(search, { id: "search" }),
        el("div", { className: "tools" }, sortBtn, filterBtn, count)] : null),
    all.length ? null : startWindow("strawberry", "dinner", "No recipes yet", "Add a recipe", showAdd),
    empty,
    all.length ? el("div", { className: "shelfdoor" }, el("span", { className: "handle", "aria-hidden": "true" }), list) : null,
    sortSheet, filterSheet);
  await applyFilter();
}

// ---------- recipe detail — F2 ----------
async function showRecipe(id, status = "") {
  freeUrls();
  const got = await getRecipe(id);
  if (!got) return showList();
  const { recipe: r, cooks, stats } = got;
  const src = await photoUrl(r.photoId, false);
  const cover = src ? await getPhoto(r.photoId) : null;
  const meta = [r.minutes ? fmtTimer(r.minutes * 60) : "", r.servings ? `serves ${r.servings}` : "", r.category ? cap(r.category) : "", r.cuisine].filter(Boolean).join(", ");
  const lightOn = !$("app").querySelector(".recipe");   // the light comes on when the recipe opens, not on every redraw
  const alertLine = p("", { role: "alert", className: "err" });
  const fav = iconBtn("heart", "Favorite", async () => {
    try { await toggleFavorite(r.id); showRecipe(r.id); } catch (e) { alertLine.textContent = friendly(e); }
  }, { "aria-pressed": String(r.favorite) });
  const link = r.sourceUrl ? el("a", { href: r.sourceUrl, textContent: "Open the original post", target: "_blank", rel: "noopener noreferrer" }) : null;
  // Crossing off is for shopping or prepping only; it isn't saved.
  const ingredients = el("ul", { className: "shelves" + (r.ingredients.length > 9 ? " tight" : "") }, ...r.ingredients.map((i) => {
    const b = btn("", () => b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true")), "check", { "aria-pressed": "false" });
    b.append(foodArt(i.name), drawing(CHECK, "0 0 38 38", "tick"), el("span", { className: "tag" }, el("span", {}, i.qty ? el("b", { textContent: i.qty }) : null, i.qty ? " " : null, i.name)));
    return el("li", {}, b);
  }));
  const history = await Promise.all(cooks.map(async (c) => {
    const csrc = await photoUrl(c.photoId, true);
    return el("li", {},
      csrc ? el("img", { src: csrc, alt: "", width: 64, height: 64 }) : null,
      el("div", {},
        el("strong", { textContent: fmtDate(c.cookedAt) }), " ", c.rating ? starsEl(c.rating) : null,
        c.note ? p(c.note, { className: "message" }) : null,
        c.nextTime ? p("Next time: " + c.nextTime, { className: "message" }) : null),
      cookDelete(c, () => showRecipe(r.id), alertLine));
  }));

  screen(() => showRecipe(id), "recipes",
    el("div", { className: "recipe on-door" },
      iconBtn("back", "Back to recipes", showList), fav,
      el("article", { className: "print" }, magnet(fruitFor(r.id)),
        src ? el("img", { src, alt: "", width: cover.width, height: cover.height }) : r.photoId ? el("span", { className: "nophoto", textContent: "Photo missing" }) : standIn(r.category),
        el("h1", { textContent: r.title, tabIndex: -1 }),
        meta ? p(meta, { className: "meta" }) : null,
        r.importedAt ? p("Imported from a video or caption", { className: "meta" }) : null,
        r.description ? p(r.description) : null),
      status ? p(status, { role: "status" }) : null,
      stats.lastNextTime ? el("section", { className: "lasttime" }, magnet("lemon"), el("h2", { textContent: "Last time" }), p(stats.lastNextTime, { className: "message" })) : null,
      el("section", { className: "inside" + (lightOn ? " light-on" : "") },
        el("h2", { textContent: "Ingredients" }),
        r.ingredients.length ? ingredients : p("No ingredients yet.")),
      el("section", { className: "paper" },
        el("h2", { textContent: "Steps" }),
        r.steps.length ? el("ol", { className: "steps" }, ...r.steps.map((s) => el("li", { className: "message" }, el("span", {}, s.text, s.timer ? el("span", { className: "timer-tag", textContent: ` ${fmtTimer(s.timer)}` }) : null)))) : p("No steps yet."),
        link ? el("p", {}, link) : null,
        r.sourceCaption ? el("details", {}, el("summary", { textContent: "Caption" }), p(r.sourceCaption, { className: "message" })) : null),
      el("section", { className: "paper" },
        el("h2", { textContent: "Cooking history" }),
        stats.times ? p(`Made ${stats.times}×` + (stats.avgRating ? `, ${stats.avgRating} stars on average` : "") + `, last made ${fmtDate(stats.lastAt)}`) : p("Not made yet."),
        history.length ? el("ul", { className: "history" }, ...history) : null),
      el("div", { className: "row" },
        btn("Edit", () => showForm(r)),
        btn("Delete", async () => {
          if (!(await confirmBox(`Delete "${r.title}"? Its cooking log stays.`, "Delete", "Keep"))) return;
          try {
            const undo = await deleteRecipe(r.id);
            showList();
            showUndo("Recipe deleted.", undo);
          } catch (e) { alertLine.textContent = friendly(e); }
        }, "danger", { "aria-label": `Delete ${r.title}` })),
      alertLine),
    bar(
      r.steps.length ? btn("Start cooking", () => showCook(r.id), "primary wide") : null,
      btn("I made this", () => showMadeThis(r.id))));
}

// ---------- add menu ----------
function showAdd() {
  const key = !!getKey(), online = navigator.onLine;
  const why = !key ? "Importing needs your own free Gemini key." : !online ? "Importing needs an internet connection." : "";
  screen(showAdd, "add",
    el("h1", { textContent: "Add a recipe", tabIndex: -1, className: "on-door" }),
    el("div", { className: "stack" },
      btn("Type it in", () => showForm(), "primary"),
      btn("From a video", () => startImport("video"), "", { disabled: !!why }),
      btn("From a caption", () => startImport("caption"), "", { disabled: !!why })),
    why ? p(why) : null,
    !key ? el("div", { className: "row" }, btn("Set up Gemini key", () => showKey(showAdd))) : null);
}

// ---------- add / edit — F3 ----------
// Draft kept in localStorage so an app kill mid-edit loses nothing: { target: recipe id | "new", data, importedAt, from }.
const readDraft = () => { try { const d = JSON.parse(lsGet("formDraft") || "null"); return d && typeof d === "object" && d.data ? d : null; } catch { return null; } };
const clearDraft = () => localStorage.removeItem(LS_PREFIX + "formDraft");

function rowList(kind, items, make, onChange) {
  const ul = el("ul", { className: "rows" });
  const renumber = () => {
    [...ul.children].forEach((li, n) => {
      li.querySelectorAll("[data-label]").forEach((x) => x.setAttribute("aria-label", `${cap(kind)} ${n + 1} ${x.dataset.label}`.trim()));
      li.querySelector(".up").disabled = n === 0;
      li.querySelector(".down").disabled = n === ul.children.length - 1;
    });
    onChange();
  };
  const add = (item) => {
    const li = el("li", {}, ...make(item), el("div", { className: "row-tools" },
      btn("↑", () => { li.previousElementSibling?.before(li); renumber(); li.querySelector(".up").focus(); }, "up", { "data-label": "move up" }),
      btn("↓", () => { li.nextElementSibling?.after(li); renumber(); li.querySelector(".down").focus(); }, "down", { "data-label": "move down" }),
      btn("✕", () => { li.remove(); renumber(); }, "", { "data-label": "remove" })));
    ul.append(li);
    renumber();
    return li;
  };
  items.forEach(add);
  return { ul, add, renumber };
}

function pasteBox(label, split, rows, blank, isBlank) {
  const box = el("div", { className: "paste", hidden: true });
  const ta = el("textarea", { rows: 5, placeholder: "One per line" });
  const open = btn("Paste a list", () => { box.hidden = false; ta.focus(); });
  box.append(...field(`paste-${label}`, `Paste ${label} (one per line)`, ta), el("div", { className: "row" },
    btn("Add these", () => {
      const got = split(ta.value);
      if (!got.length) { ta.focus(); return; }
      [...rows.ul.children].filter(isBlank).forEach((li) => li.remove());
      got.forEach(rows.add);
      rows.renumber();
      ta.value = ""; box.hidden = true; open.focus();
    }, "primary"),
    btn("Cancel", () => { ta.value = ""; box.hidden = true; open.focus(); })));
  return [el("div", { className: "row" }, btn(`Add ${label === "ingredients" ? "ingredient" : "step"}`, () => {
    const li = rows.add(blank());
    li.querySelector("input, textarea").focus();
  }), open), box];
}

// r: the recipe to edit, or null. opts.draft: an import draft to review; opts.cover: its cover frame (Blob).
function showForm(r = null, { draft = null, cover = null, from = null } = {}) {
  freeUrls();
  const target = r?.id ?? "new";
  const saved = !draft ? readDraft() : null;
  const restored = saved?.target === target ? saved : null;
  const importedAt = draft ? new Date().toISOString() : restored?.importedAt ?? null;
  from = from ?? restored?.from ?? null;
  const d = draft ?? restored?.data ?? r ?? {};
  let ready = false;   // rows call keepDraft while being built; nothing is stored until the form is complete

  const title = el("input", { type: "text", value: d.title ?? "", autocomplete: "off", maxLength: 120 });
  const description = el("textarea", { rows: 2, value: d.description ?? "", maxLength: 400 });
  const category = el("select", {}, el("option", { value: "", textContent: "None" }),
    ...CATEGORIES.map((c) => el("option", { value: c, textContent: cap(c), selected: d.category === c })));
  const cuisine = el("input", { type: "text", value: d.cuisine ?? "", autocomplete: "off", maxLength: 40 });
  const minutes = el("input", { type: "number", inputMode: "numeric", min: 1, max: 2880, value: d.minutes ?? "" });
  const servings = el("input", { type: "number", inputMode: "numeric", min: 1, max: 100, value: d.servings ?? "" });
  const url = el("input", { type: "url", value: d.sourceUrl ?? "", autocomplete: "off", placeholder: "https://" });
  const caption = el("textarea", { rows: 3, value: d.sourceCaption ?? "", maxLength: 6000 });

  const ingredients = rowList("ingredient", d.ingredients?.length ? d.ingredients : [{ name: "", qty: "" }], (i) => [
    el("input", { type: "text", className: "qty", value: i.qty, placeholder: "Amount", "data-label": "amount", autocomplete: "off" }),
    el("input", { type: "text", className: "name", value: i.name, placeholder: "Ingredient", "data-label": "name", autocomplete: "off" })], () => keepDraft());
  const minutesOf = (sec) => Math.max(1, Math.round(sec / 60));
  const steps = rowList("step", d.steps?.length ? d.steps : [{ text: "", timer: null }], (s) => [
    el("textarea", { rows: 2, value: s.text, placeholder: "Step", "data-label": "" }),
    el("input", { type: "number", className: "timer", inputMode: "numeric", min: 1, max: 1440, value: s.timer ? minutesOf(s.timer) : "", "data-sec": s.timer ?? "", placeholder: "min", "data-label": "timer in minutes" })], () => keepDraft());

  // An untouched timer keeps its exact seconds (e.g. 90 s shows as "2" but must not save as 120 s).
  const secondsOf = (inp) => (inp.value === "" ? null : inp.dataset.sec && inp.value === String(minutesOf(inp.dataset.sec)) ? Number(inp.dataset.sec) : Number(inp.value) * 60);
  const collect = () => ({
    title: title.value, description: description.value, category: category.value || null, cuisine: cuisine.value,
    minutes: minutes.value, servings: servings.value, sourceUrl: url.value, sourceCaption: caption.value,
    ingredients: [...ingredients.ul.children].map((li) => ({ qty: li.querySelector(".qty").value, name: li.querySelector(".name").value })),
    steps: [...steps.ul.children].map((li) => ({ text: li.querySelector("textarea").value, timer: secondsOf(li.querySelector(".timer")) }))
  });
  const initial = JSON.stringify(collect());
  ready = true;
  function keepDraft() {
    if (!ready) return;
    if (!dirty()) return clearDraft();   // nothing to lose yet
    try { lsSet("formDraft", JSON.stringify({ target, data: collect(), importedAt, from })); } catch { /* storage full: the form itself still works */ }
  }
  const dirty = () => JSON.stringify(collect()) !== initial || !!draft || !!restored;

  let coverFile = cover, removeCover = false;
  const coverNote = p(cover ? `Cover set from the video. Replace it below if you like.` : r?.photoId ? "This recipe has a cover photo." : "No cover photo.", { role: "status" });
  const picks = el("div", { className: "row" });
  photoButtons(picks, (f) => { coverFile = f; removeCover = false; coverNote.textContent = "New cover photo picked."; });
  if (r?.photoId || cover) picks.append(btn("Remove cover", () => { coverFile = null; removeCover = true; coverNote.textContent = "Cover will be removed."; }));

  const error = p("", { role: "alert", className: "err" });
  const save = btn("Save recipe", async () => {
    save.disabled = true;
    error.textContent = "";
    try {
      const rec = await saveRecipe({ id: r?.id, favorite: r?.favorite, importedAt, ...collect() }, { coverFile, removeCover });
      clearDraft();
      showRecipe(rec.id, r ? "Saved." : "Recipe saved.");
    } catch (e) {
      error.textContent = friendly(e);
      save.disabled = false;
      const f = { title, description, cuisine, minutes, servings, sourceUrl: url, sourceCaption: caption }[e?.field] ??
        (e?.field === "ingredients" ? ingredients.ul.querySelector("input") : e?.field === "steps" ? steps.ul.querySelector("textarea") : null);
      f?.focus();
    }
  }, "primary");
  const mayLeave = async () => {
    if (dirty() && !(await confirmBox("Discard your changes?", "Discard", "Keep editing"))) return false;
    clearDraft();
    return true;
  };
  const cancel = async () => { if (await mayLeave()) r ? showRecipe(r.id) : draft ? showAdd() : showList(); };

  const form = el("div", { className: "form" },
    ...field("f-title", "Name", title),
    ...field("f-desc", "Description", description),
    ...field("f-cat", "Category", category),
    ...field("f-cuisine", "Cuisine", cuisine),
    ...field("f-min", "Total time (minutes)", minutes),
    ...field("f-serv", "Servings", servings),
    el("h2", { textContent: "Ingredients" }), ingredients.ul,
    ...pasteBox("ingredients", splitIngredients, ingredients, () => ({ name: "", qty: "" }), (li) => ![...li.querySelectorAll("input")].some((x) => x.value.trim())),
    el("h2", { textContent: "Steps" }), steps.ul,
    ...pasteBox("steps", splitSteps, steps, () => ({ text: "", timer: null }), (li) => !li.querySelector("textarea").value.trim()),
    el("h2", { textContent: "Cover photo" }), coverNote, picks,
    ...field("f-url", "Link to the original (optional)", url),
    ...field("f-cap", "Caption (optional)", caption));
  form.addEventListener("input", keepDraft);
  form.addEventListener("change", keepDraft);

  screen(() => showForm(r, { draft, cover, from }), r ? "recipes" : "add",
    el("h1", { textContent: r ? "Edit recipe" : from ? "Check the recipe" : "Add recipe", tabIndex: -1 }),
    from ? p(`${from === "caption" ? "From a caption" : "From a video"} — check the amounts before saving.`, { className: "note" }) : null,
    draft?.cut ? p("Some of it was too long and was cut. Check the end of the lists.", { className: "note" }) : null,
    restored ? p("Draft restored.", { role: "status" }) : null,
    form,
    error,
    bar(save, btn("Cancel", cancel)));
  guard = mayLeave;
  keepDraft();
}

// ---------- import from a video or caption — F6 ----------
async function startImport(mode) {
  if (!getKey()) return showKey(showAdd);
  if (!(await importNoticeSeen())) return showNotice(mode);
  showImport(mode);
}

function showNotice(mode) {
  screen(() => showNotice(mode), "add",
    el("h1", { textContent: "Before your first import", tabIndex: -1 }),
    p("The video and caption are sent to Google's Gemini using your own key. On Gemini's free tier, Google may use what you send to improve its products. Don't send videos with things you want kept private."),
    bar(btn("Continue", async () => {
      try { await markImportNoticeSeen(); } catch { return; }
      showImport(mode);
    }, "primary"), btn("Not now", showAdd)));
}

// kept: what was already filled in, when coming back from the key screen.
function showImport(mode, kept = {}) {
  const video = mode === "video";
  let file = kept.file ?? null;
  const picker = el("input", { type: "file", accept: "video/*", hidden: true });
  const picked = p("No video picked yet.", { role: "status" });
  const pick = btn("Pick a video", () => picker.click(), "primary");
  const showPicked = () => {
    picked.textContent = `Picked: ${file.name || "video"} (${Math.max(1, Math.round(file.size / 1e6))} MB).`;
    pick.textContent = "Pick a different video";
  };
  if (file) showPicked();
  picker.onchange = () => {
    const f = picker.files[0];
    picker.value = "";
    if (!f) return;
    if (f.size > MAX_VIDEO_MB * 1e6) { file = null; picked.textContent = GEMINI_MESSAGES.too_big; return; }
    file = f;
    showPicked();
  };
  const caption = el("textarea", { rows: video ? 4 : 8, maxLength: 6000, value: kept.caption ?? "" });
  const url = el("input", { type: "url", value: kept.url ?? "", autocomplete: "off", placeholder: "https://" });
  const progress = el("ol", { className: "progress", hidden: true });
  const status = p("", { role: "status" });
  const error = p("", { role: "alert", className: "err" });
  let ctrl = null;
  const again = () => showImport(mode, { file, caption: caption.value, url: url.value });
  const stages = video ? [["upload", "Uploading…"], ["read", "Reading the video…"], ["write", "Writing the recipe…"]] : [["write", "Writing the recipe…"]];
  const go = btn(video ? "Make the recipe" : "Make the recipe", async () => {
    error.textContent = "";
    if (video && !file) { error.textContent = "Pick a video first."; pick.focus(); return; }
    if (!video && !caption.value.trim()) { error.textContent = "Paste the caption first."; caption.focus(); return; }
    const link = url.value.trim();
    if (link && (link.length > 500 || !/^https?:\/\/\S+$/i.test(link))) { error.textContent = "The link must start with https://"; url.focus(); return; }
    if (!navigator.onLine) { error.textContent = GEMINI_MESSAGES.offline; return; }
    ctrl = new AbortController();
    go.hidden = true; cancel.hidden = false; progress.hidden = false;
    progress.replaceChildren(...stages.map(([k, t]) => el("li", { textContent: t, "data-stage": k })));
    try {
      const { draft, heroSeconds } = await extractRecipe(video ? file : null, {
        caption: caption.value, url: link, signal: ctrl.signal,
        onStage: (s) => {
          status.textContent = stages.find(([k]) => k === s)?.[1] ?? "";
          let past = true;
          for (const li of progress.children) { const now = li.dataset.stage === s; li.className = now ? "now" : past ? "done" : ""; if (now) past = false; }
        }
      });
      if (current !== here) return;
      draft.sourceCaption = caption.value;
      draft.sourceUrl = link;
      let cover = null;
      if (video) { status.textContent = "Getting the cover picture…"; cover = await grabFrame(file, heroSeconds); }
      if (current !== here) return;   // left the screen meanwhile: drop the result
      showForm(null, { draft, cover, from: mode });
    } catch (e) {
      if (current !== here) return;
      error.textContent = e?.message || GEMINI_MESSAGES.failed;
      status.textContent = "";
      if (e?.code === "bad_key") error.append(" ", btn("Open key settings", () => showKey(again)));
    } finally {
      ctrl = null;
      go.hidden = false; cancel.hidden = true; progress.hidden = true;
    }
  }, "primary");
  const cancel = btn("Cancel", () => ctrl?.abort(), "", { hidden: true });

  screen(again, "add",
    el("h1", { textContent: video ? "From a video" : "From a caption", tabIndex: -1 }),
    video ? el("section", {},
      el("h2", { textContent: "1. Get the video onto this phone" }),
      el("ul", {},
        el("li", { textContent: "TikTok: tap Share, then Save video." }),
        el("li", { textContent: "Instagram: screen record the Reel (Control Center → Screen Recording)." })),
      el("h2", { textContent: "2. Pick it" }),
      p("Up to " + MAX_VIDEO_MB + " MB."),
      el("div", { className: "row" }, pick, picker), picked) : null,
    video ? el("h2", { textContent: "3. Add the caption and link (optional)" }) : null,
    ...field("i-cap", video ? "Caption (often has the full recipe)" : "Caption (paste the post's text)", caption),
    ...field("i-url", "Link to the post (optional, never opened by the app)", url),
    progress, status, error,
    bar(go, cancel, btn("Back", showAdd)));
  const here = current;
  cleanup = () => ctrl?.abort();
}

// ---------- cook mode — F4 ----------
let wakeLock = null;
async function lockScreen() {
  try { wakeLock = await navigator.wakeLock?.request("screen"); } catch { /* screen may dim; nothing to show */ }
}

async function showCook(id, at = 0) {
  freeUrls();
  const got = await getRecipe(id);
  if (!got || !got.recipe.steps.length) return got ? showRecipe(id) : showList();
  const r = got.recipe;
  let i = Math.min(Math.max(0, at), r.steps.length - 1);
  const head = el("h1", { tabIndex: -1 });
  const text = p("", { className: "step-text message" });
  const timerRow = el("div", { className: "card-timer" });
  const prev = btn("Back", () => go(i - 1, -1), "big", { "aria-label": "Previous step" });
  const next = btn("Next step", () => (i === r.steps.length - 1 ? finish() : go(i + 1, 1)), "big primary wide");
  const segs = el("div", { className: "segs", "aria-hidden": "true" }, ...r.steps.map(() => el("span")));
  const ingSheet = sheet("ing", "Ingredients",
    r.ingredients.length ? el("ul", {}, ...r.ingredients.map((x) => el("li", { textContent: [x.qty, x.name].filter(Boolean).join(" ") }))) : p("No ingredients listed."),
    btn("Close", () => ingSheet.close(), "primary"));
  const doneBox = el("section", { className: "paper", hidden: true },
    p("All done. Nice work!", { className: "step-text" }),
    el("div", { className: "stack" }, btn("I made this", () => showMadeThis(r.id), "primary"), btn("Not now", () => showRecipe(r.id))));
  const card = el("article", { className: "note-card" }, text);
  const mag = magnet(fruitFor(r.id), "magnet big-magnet");
  const stepBox = el("div", { className: "deck" }, el("span", { className: "under u2" }), el("span", { className: "under u1" }), card, mag);
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  // The step's timer: a round kitchen-timer dial whose red wedge is the time (one turn = 60 min). After Change it
  // spins (drag, or arrow keys) to set the time before Start, or the time left while it runs; spun to 0, it stops.
  // Set locks it again; Reset puts it back to the step's own time. Locked otherwise, so a brush of the screen can't move it.
  // drawTimers() calls showTimer every second, so the buttons are rebuilt only when something changes (keeps focus).
  let shownId, wedge, knob, timeText, dialEl, btnRow, pending, running = null, changing = false, drawn = 0, tween = 0;
  // Time set or paused on a step, kept while cook mode is open (so going to another step and back keeps it).
  // shortcut: a paused time lives only in this screen, not in stored timers; store it if pauses must survive leaving cook mode.
  const held = {}, paused = new Set();
  function showTimer(t) {
    const s = r.steps[i];
    running = t || null;
    if (t && t.id === shownId) { if (!dialEl.classList.contains("spinning") && !tween) setDial(t.left); return; }
    if (!t && shownId === null) return;   // idle and already drawn: another step's timer ticking must not undo Change
    shownId = t?.id ?? null;
    pending ??= s.timer || 0;   // a step without its own time starts at 0: Change, spin, Start
    changing = false;
    const hadFocus = timerRow.contains(document.activeElement);   // Start / Pause / Resume, or the dial spun to 0
    const d = dial();
    timeText = el("span", { className: "t-left", ...(t ? { role: "timer" } : {}) });
    btnRow = el("div", { className: "row" });
    timerRow.replaceChildren(d, el("div", { className: "t-side" }, timeText, btnRow));
    timerRow.hidden = false;
    setDial(t ? t.left : pending);
    drawButtons();
    if (hadFocus) btnRow.querySelector("button").focus();
  }
  function drawButtons() {
    const s = r.steps[i], change = (on) => { changing = on; drawButtons(); (on ? dialEl : btnRow.querySelector(".change")).focus(); };
    dialEl.classList.toggle("changing", changing);
    dialEl.setAttribute("tabindex", changing ? 0 : -1);
    btnRow.replaceChildren(...(changing ? [
      btn("Set", () => change(false), "start change"),
      btn("Reset", () => { paused.delete(i); delete held[i]; spinTo(s.timer || 0, true); if (changing) { drawButtons(); btnRow.lastChild.focus(); } }, "", { "aria-label": `Reset to ${fmtClock(s.timer || 0)}` })
    ] : [
      running
        ? btn("Pause", () => { pending = held[i] = running.left; paused.add(i); cancelTimer(running.id); drawTimers(); }, "", { "aria-label": "Pause this step's timer" })
        : btn(paused.has(i) ? "Resume" : "Start", () => { if (pending > 0) { paused.delete(i); delete held[i]; startTimer(r.id, i, pending, r.title); drawTimers(); } }, "start", { disabled: !(pending > 0) }),
      btn("Change", () => change(true), "change", { "aria-label": "Change the time" })
    ]));
  }
  // The wedge jumps on a tick or a spin, and turns smoothly (0.35 s, ease-out) to a new time on Reset.
  function setDial(secs, smooth = false) {
    timeText.textContent = fmtClock(secs);
    dialEl.setAttribute("aria-valuenow", Math.round(secs / 60));
    dialEl.setAttribute("aria-valuemax", cap() / 60);
    dialEl.setAttribute("aria-valuetext", fmtClock(secs));
    cancelAnimationFrame(tween); tween = 0;
    if (!smooth || calm.matches) return drawWedge(secs);
    const from = drawn, t0 = performance.now();
    const frame = (now) => {
      const p = Math.min(1, (now - t0) / 350);
      drawWedge(from + (secs - from) * (1 - (1 - p) ** 3));
      tween = p < 1 ? requestAnimationFrame(frame) : 0;
    };
    tween = requestAnimationFrame(frame);
  }
  function drawWedge(secs) {
    drawn = secs;
    const f = Math.min(1, secs / 3600), a = f * 2 * Math.PI, x = 100 + 54 * Math.sin(a), y = 100 - 54 * Math.cos(a);
    wedge.setAttribute("d", f >= 1 ? "M100 46A54 54 0 1 1 99.99 46Z" : f <= 0 ? "M100 100Z"
      : `M100 100L100 46A54 54 0 ${f > 0.5 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)}Z`);
    knob.setAttribute("transform", `rotate(${(f * 360).toFixed(2)} 100 100)`);
  }
  const cap = () => Math.max(3600, r.steps[i].timer || 0);   // one turn, or the step's own time if longer
  // Set the dial to `secs` (whole minutes, 0–60): the pending time, or the running timer's time left.
  function spinTo(secs, smooth = false) {
    secs = Math.max(0, Math.min(cap(), secs));
    if (running) {
      if (!secs) { cancelTimer(running.id); drawTimers(); return; }
      extendTimer(running.id, secs - running.left);
      running = { ...running, left: secs };
    } else { pending = secs; if (paused.has(i)) held[i] = secs; }
    setDial(secs, smooth);
  }
  function spinDial(svg) {
    const minutesAt = (e) => {
      const b = svg.getBoundingClientRect(), dx = e.clientX - (b.left + b.width / 2), dy = (b.top + b.height / 2) - e.clientY;
      if (Math.hypot(dx, dy) < b.width * 0.12) return null;   // on the hub: no direction to read
      return Math.round(((Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360) / 6);   // 0–59
    };
    let last = null;
    svg.addEventListener("pointerdown", (e) => {
      if (!changing) return;
      svg.setPointerCapture(e.pointerId); svg.classList.add("spinning");
      last = Math.round((running ? running.left : pending) / 60);
      move(e);
    });
    const move = (e) => {
      if (last === null) return;
      let m = minutesAt(e);
      if (m === null) return;
      if (last >= 45 && m < 15) m = 60;        // past the top from 59: stay full, don't jump to 0
      else if (last <= 15 && m > 45) m = 0;    // past the top from 1: stay empty
      if (m !== last) { last = m; spinTo(m * 60); }
    };
    svg.addEventListener("pointermove", move);
    const end = () => { last = null; svg.classList.remove("spinning"); };
    svg.addEventListener("pointerup", end);
    svg.addEventListener("pointercancel", end);
    svg.addEventListener("keydown", (e) => {
      const k = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
      if (!k || !changing) return;
      e.preventDefault();
      spinTo((Math.round((running ? running.left : pending) / 60) + k) * 60);
    });
  }
  function dial() {
    const ns = "http://www.w3.org/2000/svg";
    const make = (tag, attrs) => { const n = document.createElementNS(ns, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
    const svg = make("svg", { viewBox: "0 0 200 200", class: "dial", role: "slider", tabindex: -1, "aria-label": "Timer minutes",
      "aria-valuemin": 0, "aria-valuemax": 60 });
    wedge = make("path", { class: "dial-wedge" });
    svg.append(make("circle", { cx: 100, cy: 100, r: 97, class: "dial-rim" }), make("circle", { cx: 100, cy: 100, r: 86, class: "dial-face" }), make("circle", { cx: 100, cy: 100, r: 54, class: "dial-well" }), wedge);
    for (let m = 0; m < 60; m++) {
      const a = m * Math.PI / 30, big = m % 5 === 0, p = (r) => [100 + r * Math.sin(a), 100 - r * Math.cos(a)];
      const [x1, y1] = p(big ? 64 : 62), [x2, y2] = p(57);
      svg.append(make("line", { x1, y1, x2, y2, class: big ? "dial-tick big" : "dial-tick" }));
      if (big) { const [x, y] = p(75); const n = make("text", { x, y, class: "dial-num" }); n.textContent = m; svg.append(n); }
    }
    knob = make("g", {});   // the pointer you turn
    knob.append(make("circle", { cx: 100, cy: 100, r: 22, class: "dial-hub" }), make("path", { d: "M92 60Q100 49 108 60L110 124Q100 131 90 124Z", class: "dial-knob" }), make("path", { d: "M100 63V80", class: "dial-mark" }));
    svg.append(knob);
    dialEl = svg;
    spinDial(svg);
    return svg;
  }

  function go(n, from = 0) {
    const old = from && !calm.matches ? card.cloneNode(true) : null;
    i = Math.min(Math.max(0, n), r.steps.length - 1);
    head.textContent = `Step ${i + 1} of ${r.steps.length}`;
    text.textContent = r.steps[i].text;
    prev.disabled = i === 0;
    next.textContent = i === r.steps.length - 1 ? "Done" : "Next step";
    [...segs.children].forEach((x, k) => x.classList.toggle("done", k <= i));
    stepBox.dataset.left = Math.min(2, r.steps.length - 1 - i);   // cards stacked under this one
    shownId = undefined; pending = held[i];
    cookAt = { recipeId: r.id, step: i, show: showTimer };
    drawTimers();   // shows this step's timer on the card
    stepBox.hidden = false; doneBox.hidden = true; prev.hidden = next.hidden = false;
    if (old) swap(old, from);
    head.focus();
  }
  // The magnet slides aside and clicks back. Next: the old note drops off the door and the new one snaps up.
  // Back: the earlier note flies up from below. A quick second tap just starts over from the step now shown.
  function swap(old, from) {
    stepBox.querySelectorAll(".leaving").forEach((x) => x.remove());
    for (const x of [card, mag]) x.getAnimations().forEach((a) => a.cancel());
    const ease = "cubic-bezier(.3, 1.2, .5, 1)";
    mag.animate([{ transform: "none", easing: ease }, { transform: "translate(92px, -6px) rotate(16deg) scale(1.13)", offset: 0.3 }, { transform: "translate(92px, -6px) rotate(16deg) scale(1.13)", offset: 0.62, easing: ease }, { transform: "none" }], 500);
    if (from < 0) return card.animate([{ transform: "translateY(100dvh) rotate(-11deg)" }, { transform: "none" }], { duration: 360, delay: 40, fill: "backwards", easing: "cubic-bezier(.15, .55, .45, 1)" });
    old.classList.add("leaving");
    old.setAttribute("aria-hidden", "true");
    card.after(old);
    old.animate([{ transform: "none" }, { transform: "translateY(100dvh) rotate(-11deg)" }], { duration: 360, delay: 80, fill: "both", easing: "cubic-bezier(.55, 0, .85, .45)" }).finished.then(() => old.remove(), () => old.remove());
    card.animate([{ transform: "translateY(13px) rotate(1.3deg) scale(.975)" }, { transform: "none" }], { duration: 240, delay: 120, fill: "backwards", easing: "cubic-bezier(.3, 1.7, .5, 1)" });
  }
  function finish() {
    stepBox.hidden = true; timerRow.hidden = true; doneBox.hidden = false;
    head.textContent = "All done";
    prev.hidden = next.hidden = true;   // the done box has its own buttons
    [...segs.children].forEach((x) => x.classList.add("done"));
    cookAt = null; drawTimers();
    doneBox.querySelector("button").focus();
  }

  const main = el("div", { className: "cook" },
    el("div", { className: "cook-head" }, iconBtn("close", "Leave cook mode", () => showRecipe(r.id)), head, iconBtn("list", "Ingredients", () => ingSheet.showModal())),
    segs, stepBox, timerRow, doneBox);
  // Swipe left/right between steps.
  let sx = null, sy = null;
  main.addEventListener("touchstart", (e) => { if (e.target.closest(".dial.changing")) { sx = null; return; } sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  main.addEventListener("touchend", (e) => {
    if (sx === null || !doneBox.hidden) return;
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    sx = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) dx < 0 ? (i === r.steps.length - 1 ? finish() : go(i + 1, 1)) : go(i - 1, -1);
  }, { passive: true });

  screen(() => showCook(id, i), "cook",
    main,
    ingSheet,
    bar(prev, next));
  go(i);
  const relock = () => { if (document.visibilityState === "visible") lockScreen(); };
  lockScreen();
  document.addEventListener("visibilitychange", relock);
  cleanup = () => {
    document.removeEventListener("visibilitychange", relock);
    cookAt = null; drawTimers();
    wakeLock?.release().catch(() => {});
    wakeLock = null;
  };
}

// ---------- timers (global: they run across recipes and screens) ----------
let audio = null;
// Called on a tap and when the app is shown again. "playback" stops the phone's music, so only in cook mode or with a timer going.
function unlockAudio() {
  if (!document.body.classList.contains("cooking") && !listTimers().length) return;
  try {
    if (navigator.audioSession) navigator.audioSession.type = "playback"; // iPhone: sound even with the silent switch on
    audio ??= new AudioContext();
    if (audio.state !== "running") audio.resume().catch(() => {});   // also "interrupted": iPhone, after a lock or a call
  } catch { /* no sound on this phone; the banner still shows */ }
}
function beep() {
  if (!audio) return;
  if (audio.state !== "running") return unlockAudio();   // the next beep sounds
  const t0 = audio.currentTime;
  for (let k = 0; k < 3; k++) {
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, t0 + k * 0.35);
    g.gain.exponentialRampToValueAtTime(0.5, t0 + k * 0.35 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + k * 0.35 + 0.25);
    o.connect(g).connect(audio.destination);
    o.start(t0 + k * 0.35); o.stop(t0 + k * 0.35 + 0.3);
  }
}

let tick = null, shownDone = null;
const rang = new Map();   // ended timer's id -> when it began ringing
let cookAt = null;   // cook mode's open step: its running timer shows on the card, not in the band
function drawTimers() {
  const all = listTimers();
  const onCard = cookAt && all.find((t) => !t.done && t.recipeId === cookAt.recipeId && t.step === cookAt.step);
  const running = all.filter((t) => !t.done && t !== onCard), done = all.filter((t) => t.done);
  cookAt?.show(onCard);
  const label = (t) => `Step ${t.step + 1}${t.title ? ", " + t.title : ""}`;
  $("timers").hidden = !running.length;
  $("timers").replaceChildren(...running.map((t) => el("li", {},
    el("span", { className: "t-label", textContent: label(t) }),
    el("span", { className: "t-left", textContent: fmtClock(t.left) }),
    btn("Cancel", () => { cancelTimer(t.id); drawTimers(); }, "", { "aria-label": `Cancel the timer for ${label(t)}` }))));
  const first = done.at(-1);   // the one that ended last: its step is what needs doing now
  $("timer-done").hidden = !first;
  if (first) {
    if (shownDone !== first.id) {
      shownDone = first.id;
      $("timer-done-msg").textContent = `Time's up: ${label(first)}`;
      $("timer-stop").onclick = () => { cancelTimer(first.id); drawTimers(); };
      $("timer-show").onclick = leave(() => { cancelTimer(first.id); drawTimers(); showCook(first.recipeId, first.step); });
    }
    // Each rings every 2 s for up to 2 minutes, then stays quiet until stopped.
    const now = Date.now();
    for (const t of done) if (!rang.has(t.id)) rang.set(t.id, now);
    const since = Math.max(...done.map((t) => rang.get(t.id)));
    if (now - since < 120000 && (now - since) % 2000 < 1000) beep();
  } else { shownDone = null; rang.clear(); }
  if (all.length && !tick) tick = setInterval(drawTimers, 1000);
  if (!all.length && tick) { clearInterval(tick); tick = null; }
}

// ---------- I made this — F5 ----------
function localNow() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}
async function showMadeThis(recipeId) {
  freeUrls();
  const got = await getRecipe(recipeId);
  if (!got) return showList();
  const r = got.recipe;
  const when = el("input", { type: "datetime-local", value: localNow(), max: localNow() });
  const starBox = el("fieldset", { className: "stars" }, el("legend", { textContent: "Stars (optional)" }),
    ...[0, 1, 2, 3, 4, 5].map((n) => el("label", {},
      el("input", { type: "radio", name: "stars", value: n || "", checked: n === 0 }),
      n ? el("span", { textContent: stars(n), "aria-label": `${n} of 5` }) : el("span", { textContent: "No rating" }))));
  const note = el("textarea", { rows: 4, maxLength: 1000 });
  const nextTime = el("input", { type: "text", autocomplete: "off", maxLength: 500 });
  let photoFile = null;
  const photoNote = p("No photo.", { role: "status" });
  const picks = el("div", { className: "row" });
  photoButtons(picks, (f) => { photoFile = f; photoNote.textContent = "Photo picked."; });
  const error = p("", { role: "alert", className: "err" });
  const save = btn("Save", async () => {
    save.disabled = true;
    error.textContent = "";
    try {
      await logCook({ recipeId, cookedAt: when.value || null, rating: starBox.querySelector("input:checked")?.value ?? "", note: note.value, nextTime: nextTime.value }, { photoFile });
      showRecipe(recipeId, "Added to your cooking log.");
    } catch (e) {
      error.textContent = friendly(e);
      save.disabled = false;
      ({ cookedAt: when, note, nextTime })[e?.field]?.focus();
    }
  }, "primary");
  const filled = () => JSON.stringify([when.value, starBox.querySelector("input:checked")?.value, note.value, nextTime.value, !!photoFile]);
  const initial = filled();
  const mayLeave = async () => filled() === initial || confirmBox("Discard your changes?", "Discard", "Keep editing");
  screen(() => showMadeThis(recipeId), "recipes",
    el("h1", { textContent: "I made this", tabIndex: -1 }),
    p(r.title, { className: "meta" }),
    ...field("m-when", "When", when),
    starBox,
    ...field("m-note", "How did it go?", note),
    ...field("m-next", "Next time…", nextTime),
    el("h2", { textContent: "Photo (optional)" }), photoNote, picks,
    error,
    bar(save, btn("Cancel", leave(() => showRecipe(recipeId)))));
  guard = mayLeave;
}

// ---------- cooking log — F5 ----------
const cookDelete = (c, after, alertLine) => btn("Delete", async () => {
  if (!(await confirmBox(`Delete the ${fmtDate(c.cookedAt)} entry?`, "Delete", "Keep"))) return;
  try { const undo = await deleteCook(c.id); after(); showUndo("Entry deleted.", undo); }
  catch (e) { alertLine.textContent = friendly(e); }
}, "danger", { "aria-label": `Delete the ${fmtDate(c.cookedAt)} entry` });
async function showLog() {
  freeUrls();
  const [groups, all] = await Promise.all([listCooks(), listRecipes()]);
  const recipes = new Map(all.map((t) => [t.id, t]));
  const alertLine = p("", { role: "alert", className: "err" });
  const monthName = (m) => new Date(Number(m.slice(0, 4)), Number(m.slice(5)) - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const item = async (c) => {
    const r = recipes.get(c.recipeId), d = new Date(c.cookedAt);
    const src = await photoUrl(c.photoId, true) ?? await photoUrl(r?.photoId, true);
    const kids = keep([
      el("span", { className: "day" }, el("span", { textContent: d.toLocaleDateString(undefined, { month: "short" }) }), " ", el("b", { textContent: d.getDate() })),
      el("span", { className: "log-text" },
        el("strong", { textContent: c.title }),
        c.recipeExists ? null : el("span", { className: "meta-line", textContent: "Recipe deleted" }),
        c.rating ? starsEl(c.rating) : null,
        c.note ? el("span", { className: "meta-line message", textContent: c.note }) : null),
      src ? el("img", { src, alt: "", width: 78, height: 66 }) : standIn(r?.category)
    ]);
    const box = c.recipeExists ? btn("", () => showRecipe(c.recipeId), "log-item") : el("div", { className: "log-item" });
    box.append(...kids);
    return el("li", {}, box, c.recipeExists ? null : cookDelete(c, showLog, alertLine));   // the others are deleted from their recipe
  };
  const sections = await Promise.all(groups.map(async (g) => el("section", { className: "month" },
    el("h2", { textContent: monthName(g.month) }), magnet(FRUIT[Number(g.month.slice(5)) % FRUIT.length]),
    el("ul", { className: "log" }, ...await Promise.all(g.cooks.map(item))))));
  screen(showLog, "log",
    el("div", { className: "freezer on-door" }, head("Log")),
    groups.length ? null : startWindow("lemon", "dessert", "Nothing cooked yet", ...(all.length ? ["Pick a recipe", showList] : ["Add a recipe", showAdd])),
    alertLine,
    ...sections);
}

// ---------- Gemini key — F7 ----------
// One key form for Settings and the first-open tour, as in cards: the key is saved only after a test call works.
function keyForm(id, onSaved) {
  const input = el("input", { type: "password", autocomplete: "off", spellcheck: false, autocapitalize: "off", placeholder: "Paste your key" });
  const status = p("", { role: "status" });
  const save = btn("Save key", async () => {
    const k = input.value.trim();
    if (!KEY_RE.test(k)) { status.textContent = "That doesn't look like a Gemini key. Copy the whole key from Google AI Studio."; return; }
    save.disabled = true; status.textContent = "Checking the key…";
    const code = await testKey(k);
    if (code !== "ok") {
      status.textContent = code === "bad_key" ? "That key didn't work. Copy the whole key from Google AI Studio." : GEMINI_MESSAGES[code] ?? GEMINI_MESSAGES.failed;
      save.disabled = false; return;
    }
    setKey(k); input.value = ""; onSaved();
  }, "primary");
  return [el("p", {}, el("a", { href: "https://aistudio.google.com/apikey", textContent: "Get a free key from Google AI Studio", target: "_blank", rel: "noopener noreferrer" })),
    ...field(id, "Gemini key", input), el("div", { className: "row" }, save), status];
}
const keySaved = () => `Key saved, ending in ${maskKey(getKey())}. Turning a video or caption into a recipe is on.`;

// back: where Back goes (Settings by default; the Add menu when opened from there); backLabel: its text; closeOnSave: Save key goes on to back (first open).
function showKey(back = openSettings, backLabel = "Back", closeOnSave = false) {
  freeUrls();
  const key = getKey();
  const steps = el("ol", {},
    el("li", { textContent: "Open Google AI Studio (link below) and sign in with a Google account." }),
    el("li", { textContent: "Tap Get API key, then Create API key." }),
    el("li", { textContent: "Copy the whole key, paste it here, then tap Save key." }));

  screen(() => showKey(back, backLabel, closeOnSave), null,
    el("h1", { textContent: "Gemini key", tabIndex: -1 }),
    ...(key ? [p(keySaved(), { className: "strong" })]
      : [steps, ...keyForm("key-input", () => (closeOnSave ? back() : showKey(back, backLabel)))]),
    p("The key stays on this phone. It is never in a backup. Anyone with this phone unlocked can use it from the app."),
    bar(key ? btn("Remove key", async () => {
        if (!(await confirmBox("Remove the Gemini key? Turning a video or caption into a recipe turns off on this phone.", "Remove key", "Keep it"))) return;
        clearKey(); showKey(back, backLabel);
      }, "danger") : null,
      btn(backLabel, back)));
}

// Light / Dark / Auto: this phone only (theme.js applies it).
function drawThemeChoice() {
  let now = "light";
  try { now = localStorage.getItem(APP_ID + ":theme") ?? "light"; } catch { /* storage blocked: Light */ }
  $("theme-box").replaceChildren(...[["light", "Light"], ["auto", "Auto"], ["dark", "Dark"]].map(([v, t]) =>
    btn(t, () => { try { localStorage.setItem(APP_ID + ":theme", v); } catch { /* still applies for this visit */ } applyTheme(v); drawThemeChoice(); $("theme-box").querySelector('[aria-pressed="true"]')?.focus(); }, "", { "aria-pressed": String(now === v) })));
}

function openSettings() {
  cleanup?.(); cleanup = null; guard = null;
  document.body.classList.remove("cooking", "door");
  document.body.classList.add("tabbed");   // Settings keeps the bottom tab bar (user, 2026-12-16)
  for (const b of document.querySelectorAll("#nav [data-tab]")) b.removeAttribute("aria-current");
  drawThemeChoice();
  const k = getKey();
  $("key-state").textContent = k ? keySaved() : "No key yet.";
  $("key-btn").textContent = k ? "Change or remove key" : "Add a key";
  openBackup();
}

// First-open tour (shell's showTour): three cards, then a Gemini key card if no key is saved.
function tourCards() {
  return [
    { title: "Your recipes, all in one place", text: "Tap Add to type a recipe in, or bring one in from a cooking video or its caption.",
      art: ["M50 15h100v120H50z", "M70 45h60M70 70h60M70 95h40", "!M150 110l20 20M160 110v20h-20"] },
    { title: "Cook it, step by step", text: "Open a recipe and tap Start cooking. Big steps one at a time, timers when a step needs one, and the screen stays on.",
      art: ["M30 20h110v110H30z", "M50 50h70M50 75h70M50 100h45", "!M160 95a25 25 0 1 0 0.1 0M160 82v14l8 6"] },
    { title: "Remember how it went", text: "Log keeps each time you cooked something, with a photo and notes for next time. It all stays on this phone.",
      art: ["M40 20h120v110H40z", "M60 45h80M60 70h80M60 95h50", "!M135 92l8 8 16-18"] },
    keyTourCard()
  ].filter(Boolean);
}

function keyTourCard() {
  if (getKey()) return null;
  const body = el("div", { className: "tour-key" });
  body.append(...keyForm("tour-key", () => body.replaceChildren(p(keySaved() + " Tap Done to start.", { role: "status", className: "strong" }))));
  return {
    title: "Turn on Gemini helpers",
    text: "Optional. Turning a cooking video or caption into a recipe uses Google's Gemini with your own free key. Not now? Tap Done, and add it any time in Settings.",
    body
  };
}

(async () => {
  if (!(await initShell())) return;
  $("nav-recipes").onclick = leave(showList);
  $("nav-log").onclick = leave(showLog);
  $("nav-add").onclick = leave(showAdd);
  $("key-btn").onclick = () => showKey();   // not showKey(event): its first argument is where Back goes
  $("backup-close").onclick = showList;
  for (const type of ["touchend", "click"]) document.addEventListener(type, unlockAudio);   // iPhone allows sound from these, not from pointerdown
  $("cleared-btn").onclick = leave(() => { openSettings(); $("import-input").click(); });
  addEventListener("online", () => current === showAdd && showAdd());
  addEventListener("offline", () => current === showAdd && showAdd());
  // After Bring in or Go back: stay in Settings with the message on screen (every way out draws its screen anew).
  // Left Settings meanwhile: re-render, except mid-edit or mid-cook, where it would lose the user's place.
  window.addEventListener("shell-data-changed", () => {
    if (!$("backup").hidden) { renderSnapshots(); $("backup-status").scrollIntoView({ block: "center" }); }
    else if (!guard && !document.body.classList.contains("cooking")) current();
  });
  drawTimers();
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { if (audio) unlockAudio(); drawTimers(); } });
  // An app kill mid-edit reopens the form with its draft.
  const d = readDraft();
  if (d) {
    const r = d.target === "new" ? null : (await getRecipe(d.target))?.recipe;
    if (d.target === "new" || r) return showForm(r ?? null);
    clearDraft();
  }
  showList();
})();

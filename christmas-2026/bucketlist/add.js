// Adding things: the + form (one thing, or a whole list), the AI drafts, and the pin for a custom item.
const BLANK = { kind: "one", name: "", city: "", address: "", about: "", note: "", listId: null, newList: "", fromAI: false, listName: "", lines: "", rows: null };
const hasContent = (d) => ["name", "city", "address", "note", "listName", "lines"].some((k) => d[k]?.trim()) || !!d.rows?.length;
const draftOffer = (d) => el("section", { className: "offer", "aria-label": "Unfinished" }, p(`Unfinished: ${clean(d.kind === "one" ? d.name : d.listName) || "something new"}`),
  row(btn("Continue", go(showAdd, d, () => showMine()), "primary"), btn("Discard", async () => { await dropDraft(); again(); })));
const keepDraft = (d) => run("draft", "readwrite", (t) => { hasContent(d) ? t.objectStore("draft").put({ ...d, id: "draft" }) : t.objectStore("draft").delete("draft"); }).catch(() => {});
const dropDraft = () => run("draft", "readwrite", (t) => { t.objectStore("draft").clear(); }).catch(() => {});

// listId: the list it was started from. name: already typed, from a search.
async function startAdd(listId = null, name = "") {
  const back = current, old = await get("draft", "draft");
  if (old && hasContent(old)) {
    if (!listId && !name) return showAdd(old, back);
    if (!(await confirmBox(`You have an unfinished "${clean(old.kind === "one" ? old.name : old.listName) || "entry"}". Discard it?`, "Discard it", "Continue it"))) return showAdd(old, back);
  }
  return showAdd({ ...BLANK, listId, name }, back);
}

async function showAdd(draft, back) {
  await refresh();
  const d = { ...BLANK, ...draft }, err = p("", "error", { role: "alert" }), status = p("", "small", { role: "status" }), body = el("div");
  if (d.listId && !ix.lists.has(d.listId)) d.listId = null;
  let timer = null, open = true, saving = false;
  const mine = token + 1, alive = () => open && token === mine;
  const later = () => { err.textContent = ""; clearTimeout(timer); timer = setTimeout(() => alive() && !saving && keepDraft(d), 300); };
  keepNow = () => { if (alive() && !saving) keepDraft(d); };
  const set = (k) => (e) => { d[k] = e.target.value; later(); };
  const box = (id, label, k, most, props) => field(id, label, textBox(d[k], most, set(k), props));
  const save = btn("Save", async () => {
    if (saving) return;
    saving = true; save.disabled = true; clearTimeout(timer);
    try {
      let to;
      if (d.kind === "one") { const id = await addItem(d, d.listId === "new" ? null : d.listId, d.listId === "new" ? clean(d.newList) || fail("Name the new list.") : ""); to = () => showItem(id, back); }
      else {
        const rows = d.rows ? d.rows.filter((r) => r.on && clean(r.name)).map(({ name, city, about }) => ({ name, city, about, fromAI: true })) : d.lines.split("\n").map((name) => ({ name }));
        const id = await addList(d.listName, rows);
        to = () => showList(id, false, back);
      }
      open = false;
      guard(to);
    } catch (e) { err.textContent = friendly(e); err.scrollIntoView({ block: "nearest" }); saving = false; save.disabled = false; }
  }, "primary");
  const ask = (button, fn) => async () => {
    button.disabled = true; status.textContent = "Asking Gemini...";
    try { await fn(); if (!alive()) return; status.textContent = ""; later(); draw(); }
    catch (e) { if (alive()) status.textContent = e instanceof AIError ? e.message : NONSENSE; }
    button.disabled = false;
  };

  function drawOne() {
    const matches = el("ul", { className: "items" }), name = textBox(d.name, LIMITS.item, (e) => { d.name = e.target.value; later(); match(); });
    const match = () => fill(matches, ...(clean(d.name).length < 3 ? [] : search(ix, d.name, 4).items).map((i) => itemRow(i, { more: pickBtn(i, listsWith(ix, i.id)[0]?.id ?? null) })));
    const newList = field("a-new", "New list", textBox(d.newList, LIMITS.list, set("newList")));
    newList.hidden = d.listId !== "new";
    const lists = [...ix.lists.values()].sort((a, b) => b.custom - a.custom || byName(a, b));
    const more = el("details", { className: "more" }, el("summary", { textContent: "More" }), box("a-city", "City", "city", LIMITS.city), box("a-address", "Address", "address", LIMITS.address), box("a-about", "About", "about", LIMITS.about), field("a-note", "Note", textArea(d.note, LIMITS.note, set("note"))));
    more.open = !!(d.city || d.address || d.about || d.note);
    const fillIn = btn("Fill it in", null);
    fillIn.onclick = () => { if (!clean(d.name)) { status.textContent = "Type a few words first."; return; } ask(fillIn, async () => {
      const got = await aiFill(ix, clean(d.name), alive);
      if (alive()) Object.assign(d, { name: got.name, city: got.city, about: got.about, listId: d.listId ?? got.listId, fromAI: true });
    })(); };
    fill(body, field("a-name", "What do you want to do?", name), hasAI() ? row(fillIn) : null, status, d.fromAI ? p("Check before you go", "small strong") : null, matches,
      field("a-list", "List", select([[null, "None"], ["new", "New list"], ...lists.map((l) => [l.id, l.name])], d.listId, (v) => { d.listId = v; newList.hidden = v !== "new"; later(); })), newList, more);
    match();
  }
  function drawMany() {
    const words = textBox(d.words ?? "", 200, (e) => { d.words = e.target.value; }), make = btn("Make a list", null);
    make.onclick = () => { if (!clean(d.words)) { status.textContent = "Say what the list is about first."; return; } ask(make, async () => { const got = await aiList(clean(d.words), alive); if (alive()) Object.assign(d, { listName: clean(d.listName) || got.name, rows: got.rows.map((r) => ({ ...r, on: true })) }); })(); };
    fill(body, hasAI() ? [field("a-words", "What's the list about?", words), row(make)] : null, status, box("a-listname", "List name", "listName", LIMITS.list),
      d.rows ? [p("Check before you go", "small strong"), draftRows(d.rows, later), row(btn("Start over", () => { d.rows = null; later(); draw(); }))] : field("a-lines", "One thing per line", textArea(d.lines, 20000, set("lines"), 8)));
  }
  const draw = () => (d.kind === "one" ? drawOne() : drawMany());
  const leave = async () => { open = false; clearTimeout(timer); await keepDraft(d); return back(); };
  show(() => showAdd(d, back), topBar("Add", leave), segment("Add", [["one", "One thing"], ["many", "A whole list"]], d.kind, (v) => { d.kind = v; status.textContent = err.textContent = ""; later(); draw(); }), body, err, el("div", { className: "bar" }, save));
  draw();
}
// The app going to the background keeps the last keystrokes too.
let keepNow = null;
document.addEventListener("visibilitychange", () => { if (document.hidden) keepNow?.(); });
const fail = (message) => { throw new Error(message); };
// Gemini's rows: untick or reword each before saving.
const draftRows = (rows, changed = () => {}) => el("ul", { className: "items drafts" }, ...rows.map((r) => el("li", { className: "item" },
  el("input", { type: "checkbox", checked: r.on, "aria-label": `Keep ${r.name}`, onchange: (e) => { r.on = e.target.checked; changed(); } }),
  el("span", {}, textBox(r.name, LIMITS.item, (e) => { r.name = e.target.value; changed(); }, { "aria-label": "Name" }), el("small", { textContent: [r.city, r.about].filter(Boolean).join(". ") })))));

// More like these: up to 10 for the list on screen.
function moreSheet(l) {
  const out = el("div"), status = p("Asking Gemini...", "small", { role: "status" }), d = sheet(`More like ${l.name}`, status, out);
  aiMore(ix, l, () => d.open).then((found) => {
    if (!d.open) return;
    const rows = found.map((r) => ({ ...r, on: false }));
    status.textContent = "";
    const save = btn("Add these", async () => {
      const keep = rows.filter((r) => r.on && clean(r.name));
      if (!keep.length) { status.textContent = "Tick the ones you want."; return; }
      save.disabled = true;
      try { await addToList(l.id, keep.map(({ name, city, about }) => ({ name, city, about, fromAI: true }))); d.close(); notice = `${keep.length} added.`; again(); }
      catch (e) { status.textContent = friendly(e); save.disabled = false; }
    }, "primary");
    fill(out, p("Check before you go", "small strong"), draftRows(rows), save);
  }, (e) => { status.textContent = e instanceof AIError ? e.message : NONSENSE; });
}
// Give me ideas: five things; one that's already in the catalog is used as it is.
function ideasSheet() {
  const out = el("ul", { className: "items" }), status = p("", "small", { role: "status" }), words = textBox("", 200, () => {});
  const askIt = btn("Get ideas", async () => {
    if (!clean(words.value)) { status.textContent = "Say what you're in the mood for first."; return; }
    askIt.disabled = true; status.textContent = "Asking Gemini..."; fill(out);
    try {
      const rows = await aiIdeas(ix, clean(words.value), () => d.open);
      if (!d.open) return;
      status.textContent = "Check before you go";
      fill(out, ...rows.map((r) => {
        const known = knownItem(ix, r), add = iconBtn("plus", `Add ${r.name} to My List`, async () => {
          add.disabled = true;
          try { await (known ? pickItem(known.id, listsWith(ix, known.id)[0]?.id ?? null) : addItem({ ...r, fromAI: true })); add.replaceWith(el("strong", { textContent: "Added" })); }
          catch (e) { status.textContent = friendly(e); add.disabled = false; }
        }, "pick");
        return el("li", { className: "item" }, el("span", { className: "what" }, el("span", {}, el("strong", { textContent: r.name }), el("small", { textContent: [r.city, r.about].filter(Boolean).join(". ") }))), known && isPicked(ix, known.id) ? el("small", { textContent: "On My List" }) : add);
      }));
    } catch (e) { status.textContent = e instanceof AIError ? e.message : NONSENSE; }
    askIt.disabled = false;
  }, "primary");
  const d = sheet("Give me ideas", field("i-words", "What are you in the mood for?", onEnter(words, () => askIt.click())), askIt, status, out);
  d.addEventListener("close", again);
}

// ---------- A custom item's pin ----------
// Opening it looks the place up once (its address, else its name and city). The pin is shown and can be moved before saving.
async function showPin(id, back) {
  await refresh();
  const i = ix.items.get(id);
  if (!i?.custom) return back();
  let at = hasPlace(i) ? { lat: i.lat, lng: i.lng } : null;
  const status = p("", "small", { role: "status" }), box = el("div", { className: "mapbox" });
  const save = btn("Save the pin", async () => { try { await editItem(id, { lat: at.lat, lng: at.lng }); guard(back); } catch (e) { status.textContent = friendly(e); } }, "primary");
  show(() => showPin(id, back), topBar(i.name, back), status, box, row(hasPlace(i) ? btn("Take off the map", async () => { try { await editItem(id, { lat: null, lng: null }); guard(back); } catch { /* the banner shows */ } }) : null), el("div", { className: "bar" }, save));
  const mine = token, map = makeMap(box, { points: [], view: at ? { ...at, zoom: 14 } : { lat: 38.5, lng: -96, zoom: 3 }, label: "Map. Tap it to move the pin." });
  if (!map) { save.disabled = true; return; }
  const had = at;
  let placed = !!had;
  save.disabled = !placed;
  // dropPin reports where it starts straight away; with nothing found yet that is only the middle of the map, not a place.
  const drop = (where) => { let first = !where; map.dropPin(where, (q) => { at = q; if (!first) { placed = true; save.disabled = false; } first = false; }); };
  drop(had);
  if (had) return;
  status.textContent = "Looking it up...";
  let hit = null, problem = "Couldn't find it. Tap the map to place the pin.";
  try { hit = await MapCore.lookupAddress([i.address || i.name, i.city].filter(Boolean).join(", ")); } catch { problem = "Couldn't look it up. Tap the map to place the pin."; }
  if (token !== mine || placed) { if (token === mine) status.textContent = ""; return; }   // left, or placed by hand meanwhile
  status.textContent = hit ? `Found: ${hit.label}` : problem;
  if (hit) { map.flyTo(hit, 14); drop(hit); }
}

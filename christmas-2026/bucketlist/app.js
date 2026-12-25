// Bucket List's main screens: My List, a list, an item, Explore, Memories, Settings. Rules and storage are in bucket.js.

const dayText = (day) => new Date(day + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const milesText = (n) => (n < 0.1 ? "Right here" : `${n < 10 ? n.toFixed(1) : Math.round(n)} mi`);
const RATINGS = [[null, "None"], ...[5, 4.5, 4, 3.5, 3, 2.5, 2, 1.5, 1].map((n) => [n, `${n} out of 5`])];
const mapsLink = (i) => `https://maps.apple.com/?ll=${i.lat},${i.lng}&q=${encodeURIComponent(i.name.toWellFormed?.() ?? i.name)}`;

function topBar(title, back = null, ...more) {
  return el("header", { className: "top" }, back ? el("button", { type: "button", className: "back", onclick: () => guard(back), "aria-label": "Back" }, icon("back")) : null,
    el("h1", { textContent: title, tabIndex: -1, className: title.length > 34 ? "tiny" : title.length > 16 ? "mid" : "" }), back ? null : iconBtn("gear", "Settings", openSettings), ...more);
}
function tabbar(active, listId = null) {
  const tab = (key, label, fn) => el("button", { type: "button", className: "tab", onclick: go(fn), ...(active === key ? { "aria-current": "page" } : {}) }, el("span", { className: "tile" }, icon(key)), el("span", { className: "word", textContent: label }));
  return el("nav", { className: "tabbar", "aria-label": "Main" }, tab("mine", "My List", () => showMine()), tab("explore", "Explore", () => showExplore()),
    el("button", { type: "button", className: "tab-add", "aria-label": "Add something", onclick: go(startAdd, listId) }, addStamp()), tab("map", "Map", () => showMap()), tab("memories", "Memories", () => showMemories()));
}
const empty = (text, ...buttons) => el("section", { className: "empty" }, el("span", { className: "pocket" }, el("span", { className: "postcard sky0" }, el("img", { src: artUrl("yours"), alt: "", className: "scene" })), mesh()), el("strong", { textContent: text }), buttons.length ? row(...buttons) : null);

// ---------- Checking off ----------
async function checkOff(id) {
  if (isDone(ix, id)) return;   // a double tap
  let finished = null;
  await change(async () => { finished = await markDone([id]); });
  if (!finished) return;
  await playCard(ix.items.get(id), ix.dones.get(id)?.date);
  memorySheet(id, finished);
}
async function tryUncheck(id) {
  const d = ix.dones.get(id), lost = [d.note && "note", d.rating != null && "rating"].filter(Boolean).join(" and ");
  if (lost && !(await confirmBox(`Uncheck ${ix.items.get(id).name}? Its ${lost} will be deleted.`, "Uncheck", "Keep"))) return;
  await change(() => uncheck(id));
}
const checkBtn = (item) => {
  const done = isDone(ix, item.id);
  return iconBtn("check", done ? `${item.name} is done. Uncheck` : `Check off ${item.name}`, () => (done ? tryUncheck(item.id) : checkOff(item.id)), done ? "box on" : "box");
};

// One thing in a list: its photo in the pocket. more: controls at the end. card: as a big postcard.
function itemRow(item, { line = "", more = null, extra = "", card = false } = {}) {
  const from = current, done = ix.dones.get(item.id), pic = pictures.get(item.id), check = checkBtn(item);
  check.dataset.key = "c" + item.id;
  return el("li", { className: `item${done ? " done" : ""}${card ? " big-card" : ""}` },
    el("button", { type: "button", className: "what", onclick: go(showItem, item.id, from) }, picture(item, pic),
      el("span", { className: "about" }, el("strong", { textContent: item.name }), el("small", { textContent: [done ? (done.date ? dayText(done.date) : "Done") : "", item.city, line, extra].filter(Boolean).join(", ") }))), card ? null : more, check);
}
// Pockets still to fill as rows, then the cards that are home, two across. opts(item): itemRow's options.
function pockets(items, opts = () => ({}), doneFirst = false) {
  const todo = items.filter((i) => !isDone(ix, i.id)), done = items.filter((i) => isDone(ix, i.id));
  const parts = [todo.length ? el("ul", { className: "items" }, ...todo.map((i) => itemRow(i, opts(i)))) : null, done.length ? el("ul", { className: "items rack-cards" }, ...done.map((i) => itemRow(i, { ...opts(i), card: true }))) : null];
  return doneFirst ? parts.reverse() : parts;
}
const pickBtn = (item, listId) => {
  const on = isPicked(ix, item.id), b = iconBtn(on ? "minus" : "plus", on ? `Take ${item.name} off My List` : `Add ${item.name} to My List`, () => change(() => (on ? unpickItem(item.id) : pickItem(item.id, listId))), on ? "pick on" : "pick");
  b.dataset.key = "p" + item.id;
  return b;
};

// What a check-off can hold, all optional. Every change saves by itself, so closing it any way loses nothing.
function memorySheet(id, finished = []) {
  const item = ix.items.get(id), d = ix.dones.get(id), err = p("", "error", { role: "alert" });
  if (!d) return;
  const save = (fields) => saveMemory(id, fields).then(() => { err.textContent = ""; }, (e) => { err.textContent = friendly(e); });
  const date = el("input", { type: "date", value: d.date ?? "", max: today(), onchange: () => save({ date: date.value || null }) });
  const note = textArea(d.note, LIMITS.note, null);
  note.onchange = () => save({ note: textOrNull(note.value) });
  const s = sheet(item.name, photoEditor(id), field("m-date", "Date", date), field("m-rating", "Rating", select(RATINGS, d.rating ?? null, (rating) => save({ rating }))),
    field("m-note", "Note", note), peopleEditor(id, "m-"), err);
  s.addEventListener("close", async () => {
    if ((d.note ?? "") !== note.value.trim()) await save({ note: textOrNull(note.value) });   // closed with the keyboard still up
    if (err.textContent) notice = err.textContent;
    await again();
    if (finished.length) finishMoment(finished);
  });
}
function finishMoment(lists) {
  sheet("You finished it!", ...lists.map(rackSpin)).classList.add("finish");
}

// ---------- Photos and who with, on any item ----------
function photoEditor(id, changed = () => {}) {
  const box = el("section", { className: "photos", "aria-label": "Photos" }), status = p("", "small", { role: "status" });
  let busy = false;
  async function draw() {
    const photos = await photosOf(id), picks = el("div", { className: "row" });
    if (photos.length < LIMITS.photos) photoButtons(picks, async (file) => {
      if (busy) return;
      busy = true;
      picks.inert = true;
      status.textContent = "Saving the photo...";
      try { await addPhoto(id, await processPhoto(file, 1024, 0.8)); status.textContent = "Photo saved."; changed(); }
      catch (e) { status.textContent = e?.constructor === Error ? e.message : "Couldn't save that photo. Try another."; }
      busy = false;
      await draw();
    });
    fill(box, photos.length ? el("div", { className: "thumbs" }, ...photos.map((ph, n) => el("button", { type: "button", className: "thumb", "aria-label": `Photo ${n + 1} of ${photos.length}`, onclick: () => view(ph, n) }, el("img", { src: blobUrl(ph.thumb ?? ph.blob), alt: "" })))) : null, picks, status);
  }
  function view(ph, n) {
    const url = URL.createObjectURL(ph.blob), name = ix.items.get(id).name;
    const d = sheet(name, el("img", { src: url, alt: `${name}, photo ${n + 1}`, className: "full" }),
      row(n ? btn("Make it the main photo", async () => { await makeMain(ph).catch(() => {}); d.close(); }) : null, btn("Save to Photos", () => saveToPhotos(ph.blob, `bucket-list-${n + 1}.jpg`)),
        btn("Delete", async () => {
          if (!(await confirmBox("Delete this photo? It can't be brought back.", "Delete", "Keep"))) return;
          await deletePhoto(ph.id).catch(() => {});
          d.close();
        }, "danger")));
    d.addEventListener("close", () => { URL.revokeObjectURL(url); draw(); changed(); });
  }
  draw().catch(() => { status.textContent = "Couldn't load the photos."; box.append(status); });
  return box;
}
// id: an item or a list. Names on a list cover what's in it, so they show here too, under the list's name.
function peopleEditor(id, place = "") {   // place: tells the memory sheet's box from the item page's behind it
  const box = el("section", { className: "people", "aria-label": "Who with" }), err = p("", "error", { role: "alert" });
  let mine = [...(ix.people.get(id)?.names ?? [])];
  const input = onEnter(textBox("", LIMITS.person, () => { err.textContent = ""; }, { list: "people-names", autocapitalize: "words" }), () => add());
  async function save(next) {
    try { await savePeople(id, next); mine = next; input.value = ""; err.textContent = ""; } catch (e) { err.textContent = friendly(e); }
    draw();
  }
  const add = () => { const n = clean(input.value); if (n && !mine.some((m) => sameName(m, n))) save([...mine, n]); else input.value = ""; };
  input.onchange = add;   // leaving the box keeps the name
  function draw() {
    const from = ix.items.has(id) ? listsWith(ix, id).filter((l) => ix.people.has(l.id)) : [];
    fill(chips, ...mine.map((n) => el("span", { className: "chip" }, n, iconBtn("remove", `Remove ${n}`, () => save(mine.filter((m) => m !== n))))),
      ...from.map((l) => p(`${ix.people.get(l.id).names.join(", ")} (${l.name})`, "small")));
  }
  const chips = el("div", { className: "chips" });
  box.append(field(`who-${place}${id}`, "Who with", input), el("datalist", { id: "people-names" }, ...allPeople(ix).map((n) => el("option", { value: n }))), chips, err);
  draw();
  return box;
}

// ---------- My List ----------
async function showMine() {
  const [, draft] = await Promise.all([refresh(), get("draft", "draft")]);
  const { lists, loose } = myList(ix), names = allPeople(ix), me = screen("mine", showMine);
  current = me;
  show(me, topBar("My List"), draft ? draftOffer(draft) : null,
    lists.length || loose.length ? null : empty("Nothing on your list yet", btn("Explore", go(showExplore), "primary")),
    names.length ? row(btn("Who with", () => peopleSheet(showMine))) : null,
    lists.length ? el("ul", { className: "cards" }, ...lists.map((l) => listCard(l, true))) : null,
    loose.length ? [h2("On their own"), el("ul", { className: "items" }, ...arrange(ix, loose).map((i) => itemRow(i, { more: pickBtn(i, null) })))] : null,
    tabbar("mine"));
}
function listCard(l, mine = false) {
  const from = current, s = listState(ix, l), all = listItems(ix, l), done = all.filter((id) => isDone(ix, id)).length, on = s.total > 0;
  const text = mine || s.whole ? `${s.done} of ${s.total}` : done ? `${done} of ${all.length} done` : plural(all.length, "thing");
  return el("li", {}, el("button", { type: "button", className: "basket", onclick: go(openList, l.id, mine && !s.whole, from) }, mine || s.whole ? basket(l, s.done, s.total) : basket(l, done, all.length),
    el("span", { className: "strip" }, el("strong", { textContent: l.name }), el("span", { textContent: [text, !mine && on ? "On My List" : ""].filter(Boolean).join(", ") }))));
}
function peopleSheet(from) {
  const d = sheet("Who with", el("div", { className: "stack" }, ...allPeople(ix).map((n) => btn(n, () => { d.close(); guard(() => showPerson(n, from)); }))));
}
async function showPerson(name, back) {
  await refresh();
  const me = screen("person" + name, () => showPerson(name, back));
  current = me;
  const ids = [...ix.items.keys()].filter((id) => (isPicked(ix, id) || isDone(ix, id) || ix.people.has(id)) && isWith(ix, id, name)), part = (show) => arrange(ix, ids, { show, sort: show === "done" ? "date" : "name" });
  const section = (title, rows) => (rows.length ? [h2(title), pockets(rows)] : null);
  show(me, topBar(`With ${name}`, back), ids.length ? null : p("Nothing with them right now."), section("To do", part("todo")), section("Done", part("done")), tabbar(null));
}

// ---------- A list ----------
const openList = (id, onlyPicked, back) => { ui.show = "all"; ui.person = null; if (ui.sort === "nearest" && !ui.here) ui.sort = "name"; return showList(id, onlyPicked, back); };
// onlyPicked: just the single items picked from it, as My List counts them.
async function showList(id, onlyPicked = false, back = () => showExplore(), choosing = null) {
  await refresh();
  const l = ix.lists.get(id);
  if (!l) return back();
  const s = listState(ix, l);
  if (onlyPicked && (s.whole || !s.total)) onlyPicked = false;
  const me = screen("list" + id + onlyPicked, () => showList(id, onlyPicked, back, choosing));
  current = me;
  const ids = onlyPicked ? s.ids : listItems(ix, l), done = ids.filter((x) => isDone(ix, x)).length;
  const names = [...new Set(ids.flatMap((x) => peopleOf(ix, x)))];
  if (!names.includes(ui.person)) ui.person = null;   // the name was taken off since
  const rows = arrange(ix, ids, ui), filters = (ui.show !== "all") + !!ui.person;
  const redraw = () => guard(me);
  const SORTS = [["name", "Name"], ["nearest", "Nearest"], ["date", "Date done"]];
  const sortBtn = btn(`Sort: ${SORTS.find(([k]) => k === ui.sort)[1]}`, () => {
    const note = p("", "small", { role: "status" });
    const seg = segment("Sort", SORTS, ui.sort, async (v) => {
      if (v === "nearest") {
        note.textContent = "Finding where you are...";
        const problem = await findHere();
        if (problem) { note.textContent = `${problem}.`; seg.set(ui.sort); return; }
      }
      ui.sort = v;
      d.close();
      redraw();
    });
    const d = sheet("Sort", seg, note);
  });
  const filterBtn = btn(filters ? `Filter (${filters})` : "Filter", () => {
    const d = sheet("Filter", segment("Show", [["all", "All"], ["todo", "To do"], ["done", "Done"]], ui.show, (v) => { ui.show = v; }),
      names.length ? field("f-who", "Who with", select([[null, "Anyone"], ...names.map((n) => [n, n])], ui.person, (v) => { ui.person = v; })) : null);
    d.addEventListener("close", redraw);
  });
  const far = (i) => (ui.sort === "nearest" && ui.here && hasPlace(i) ? milesText(milesBetween(ui.here, i)) : "");

  if (choosing) {   // Already done: tick many, no date, no memory
    const left = arrange(ix, ids, { show: "todo", sort: ui.sort, here: ui.here }), save = btn("", async () => {
      let finished = [];
      choosing = null;
      const n = picked.size, sent = [...picked];
      try { finished = await markDone(sent, null); notice = `${n} checked off.`; } catch { /* the banner shows */ }
      await showList(id, onlyPicked, back);
      if (finished.length) finishMoment(finished);
    }, "primary");
    const picked = choosing, count = () => { save.textContent = picked.size ? `Check off ${picked.size}` : "Check off"; save.disabled = !picked.size; };
    count();
    return show(me, topBar("Already done", () => showList(id, onlyPicked, back)), el("ul", { className: "items" }, ...left.map((i) => el("li", { className: "item" }, el("label", { className: "tick" },
      el("input", { type: "checkbox", checked: picked.has(i.id), onchange: (e) => { e.target.checked ? picked.add(i.id) : picked.delete(i.id); count(); } }), el("span", {}, el("strong", { textContent: i.name }), el("small", { textContent: i.city ?? "" })))))),
      el("div", { className: "bar" }, save));
  }
  show(me, topBar(l.name, back), el("div", { className: "progress" }, basket(l, done, ids.length), el("div", { className: "strip" }, p(`${done} of ${ids.length}`, "big"))),
    row(s.whole ? btn("Take off My List", () => change(() => unpickList(id))) : onlyPicked ? btn("See the whole list", go(showList, id, false, back)) : ids.length ? btn(s.total ? "Add the rest" : "Add all", () => change(() => pickList(id)), "primary") : null,
      done < ids.length ? btn("Already done", go(showList, id, onlyPicked, back, new Set())) : null, hasAI() ? btn("More like these", () => moreSheet(l)) : null, btn("Who with", () => { const d = sheet("Who with", peopleEditor(id)); d.addEventListener("close", redraw); })),
    ids.length ? row(sortBtn, filterBtn) : null,
    ids.length ? (rows.length ? pockets(rows, (i) => ({ line: far(i), more: pickBtn(i, id) }), ui.sort === "date") : p("Nothing fits the filter.")) : empty("Nothing in this list yet", btn("Add something", go(startAdd, id), "primary")),
    l.custom ? row(btn("Rename", () => renameSheet(l)), btn("Delete list", () => removeList(l, back), "danger")) : null, tabbar(null, id));
}
function renameSheet(l) {
  const err = p("", "error", { role: "alert" }), name = textBox(l.name, LIMITS.list, () => { err.textContent = ""; });
  const save = async () => { try { await renameList(l.id, name.value); d.close(); again(); } catch (e) { err.textContent = friendly(e); } };
  const d = sheet("Rename", field("l-name", "Name", onEnter(name, save)), err, btn("Save name", save, "primary"));
}
async function removeList(l, back) {
  const n = (await goesWithList(ix, l.id)).length;
  if (!(await confirmBox(`Delete ${l.name}?${n ? ` ${plural(n, "thing")} you added only here will go too.` : ""}`, "Delete", "Keep"))) return;
  try { await deleteList(l.id); notice = "List deleted."; } catch { return again(); }
  guard(back);
}

// ---------- An item ----------
async function showItem(id, back = () => showMine()) {
  await refresh();
  const i = ix.items.get(id);
  if (!i) return back();
  const me = screen("item" + id, () => showItem(id, back)), d = ix.dones.get(id), on = isPicked(ix, id), pic = pictures.get(id);
  current = me;
  const lists = listsWith(ix, id), top = el("div"), hero = (ph) => fill(top, ...(ph ? [el("img", { className: "hero", src: blobUrl(ph.blob), alt: "" })] : [picture(i, null, "wide"), creditLine(i)]));
  hero(pic);
  // Only the picture on top changes with the photos: a full redraw would drop the "Photo saved." message and the place on the page.
  const photos = photoEditor(id, async () => {
    pictures = await mainPhotos();
    if (!top.isConnected) return;
    hero(pictures.get(id));
    const y = photos.getBoundingClientRect().top;
    await top.firstChild?.decode?.().catch(() => {});
    scrollBy({ top: photos.getBoundingClientRect().top - y, behavior: "instant" });
  });
  show(me, topBar(i.name, back), top,
    i.city && !d ? p(i.city, "strong") : null, i.about ? p(i.about) : null, i.closed ? p("Closed") : null, i.address && i.address !== i.city ? p(i.address, "small") : null, i.note ? p(i.note, "pre") : null,
    d ? el("section", { className: "memory" }, el("div", { className: d.note ? "written" : "written bare" }, d.note ? p(d.note, "hand") : null, el("div", { className: "facts" }, d.rating != null ? [stamps(d.rating), p(`${d.rating} out of 5`)] : null, p(d.date ? `Done ${dayText(d.date)}` : "Done", "strong"), i.city ? p(i.city) : null, peopleOf(ix, id).length ? p(`with ${peopleOf(ix, id).join(", ")}`) : null)),
      row(btn("Edit memory", () => memorySheet(id), "primary"), btn("Uncheck", () => tryUncheck(id)))) : null,
    row(d ? null : btn("Check off", () => checkOff(id), "primary"), btn(on ? "Take off My List" : "Add to My List", () => change(() => (on ? unpickItem(id) : pickItem(id, lists[0]?.id ?? null))))),
    h2("Photos"), photos, peopleEditor(id),
    h2("Lists"), lists.length ? el("ul", { className: "plain" }, ...lists.map((l) => el("li", {}, btn(l.name, go(openList, l.id, false, me), "link"), l.added.has(id) ? iconBtn("remove", `Take it out of ${l.name}`, () => change(() => takeOutOfList(l.id, id))) : null))) : null,
    row(btn("Add to a list", () => listSheet(i))),
    row(hasPlace(i) ? el("a", { className: "button", href: mapsLink(i), target: "_blank", rel: "noopener noreferrer", textContent: "Open in Maps" }) : null,
      i.custom ? btn(hasPlace(i) ? "Move its pin" : "Put on the map", go(showPin, id, me)) : null),
    i.custom ? row(btn("Edit", go(showEdit, id, me)), btn("Delete", async () => {
      if (!(await confirmBox(`Delete ${i.name}? Its photos can't be brought back.`, "Delete", "Keep"))) return;
      try { await deleteItem(id); notice = "Deleted."; } catch { return again(); }
      guard(back);
    }, "danger")) : null, tabbar(null));
}
function listSheet(i) {
  const err = p("", "error", { role: "alert" }), name = textBox("", LIMITS.list, () => { err.textContent = ""; }), mine = new Set(listsWith(ix, i.id).map((l) => l.id));
  let busy = false;
  const put = async (fn) => { if (busy) return; busy = true; try { await fn(); d.close(); again(); } catch (e) { err.textContent = friendly(e); } busy = false; };
  const others = [...ix.lists.values()].filter((l) => !mine.has(l.id)).sort((a, b) => b.custom - a.custom || byName(a, b));
  let to = null;
  const d = sheet("Add to a list", field("to-list", "List", select([[null, "Choose a list"], ...others.map((l) => [l.id, l.name])], null, (v) => { to = v; })), btn("Add to this list", () => to && put(() => addToList(to, [{ id: i.id }]))),
    field("new-list", "Or a new list", name), btn("Make the list", () => put(() => addList(name.value, [{ id: i.id }]))), err);
}
async function showEdit(id, back) {
  await refresh();
  const i = ix.items.get(id), err = p("", "error", { role: "alert" }), quiet = () => { err.textContent = ""; };
  if (!i?.custom) return back();
  const name = textBox(i.name, LIMITS.item, quiet), city = textBox(i.city, LIMITS.city, quiet), address = textBox(i.address, LIMITS.address, quiet), about = textBox(i.about, LIMITS.about, quiet), note = textArea(i.note, LIMITS.note, quiet);
  const save = btn("Save", async () => {
    save.disabled = true;
    try { await editItem(id, { name: name.value, city: textOrNull(city.value), address: textOrNull(address.value), about: textOrNull(about.value), note: textOrNull(note.value) }); guard(back); }
    catch (e) { err.textContent = friendly(e); save.disabled = false; }
  }, "primary");
  show(() => showEdit(id, back), topBar("Edit", leaveForm(back, () => [name, city, address, about, note].map((x) => x.value))), field("e-name", "Name", name), field("e-city", "City", city), field("e-address", "Address", address), field("e-about", "About", about), field("e-note", "Note", note), err, el("div", { className: "bar" }, save));
}

// ---------- Explore ----------
async function showExplore() {
  await refresh();
  const me = screen("explore", showExplore), out = el("div", { role: "group", "aria-label": "Results" }), boxes = el("ul", { className: "boxes" });
  current = me;
  const count = (g) => { const n = [...ix.lists.values()].filter((l) => l.group === g.id).length, loose = g === OWN_GROUP ? looseOwn().length : 0; return [n && plural(n, "list"), loose && plural(loose, "thing")].filter(Boolean).join(", "); };
  fill(boxes, ...[...ix.groups, ...(count(OWN_GROUP) ? [OWN_GROUP] : [])].map((g) => el("li", {}, el("button", { type: "button", className: "group-box", onclick: go(showGroup, g.id) }, groupCard(g.id), el("span", { className: "strip" }, el("strong", { textContent: g.name }), el("span", { textContent: count(g) }))))));
  const draw = () => {
    const q = clean(ui.query), r = search(ix, q);
    boxes.hidden = !!q;
    fill(out, !q ? null : !r.lists.length && !r.items.length ? empty(`Nothing called "${q}"`, btn("Add it", go(startAdd, null, q), "primary")) :
      [r.lists.length ? el("ul", { className: "cards" }, ...r.lists.map((l) => listCard(l))) : null, el("ul", { className: "items" }, ...r.items.map((i) => itemRow(i, { more: pickBtn(i, listsWith(ix, i.id)[0]?.id ?? null) }))), r.more ? p(`${r.more} more. Keep typing.`, "small") : null]);
  };
  const box = el("input", { type: "search", id: "search", value: ui.query, autocomplete: "off", placeholder: "Search", "aria-label": "Search lists and things to do", oninput: () => { ui.query = box.value; draw(); } });
  box.dataset.key = "search";
  show(me, topBar("Explore"), box, hasAI() ? row(btn("Give me ideas", ideasSheet)) : null, boxes, out, tabbar("explore"));
  draw();
}
const looseOwn = () => [...ix.items.values()].filter((i) => i.custom && !listsWith(ix, i.id).length);
async function showGroup(id) {
  await refresh();
  const g = [...ix.groups, OWN_GROUP].find((x) => x.id === id), me = screen("group" + id, () => showGroup(id));
  current = me;
  const lists = [...ix.lists.values()].filter((l) => l.group === id), loose = id === OWN_GROUP.id ? looseOwn() : [];
  if (!lists.length && !loose.length) return showExplore();
  show(me, topBar(g.name, () => showExplore()), el("ul", { className: "cards" }, ...lists.map((l) => listCard(l))),
    loose.length ? [h2("On their own"), el("ul", { className: "items" }, ...arrange(ix, loose.map((i) => i.id)).map((i) => itemRow(i, { more: pickBtn(i, null) })))] : null, tabbar("explore"));
}

// ---------- Memories ----------
async function showMemories(person = null) {
  await refresh();
  const me = screen("memories", () => showMemories(person)), all = memories(ix).filter((d) => !person || isWith(ix, d.id, person)), years = new Map();
  current = me;
  for (const d of all) { const y = d.date?.slice(0, 4) ?? "No date"; years.has(y) ? years.get(y).push(d) : years.set(y, [d]); }
  const names = allPeople(ix);
  show(me, topBar("Memories"), names.length && ix.dones.size ? row(btn(person ? `Filter: ${person}` : "Filter", () => {
    const d = sheet("Filter", field("mem-who", "Who with", select([[null, "Anyone"], ...names.map((n) => [n, n])], person, (v) => { d.close(); guard(() => showMemories(v)); })));
  })) : null,
    all.length ? [...years].map(([y, ds]) => [h2(y), el("ul", { className: "items rack-cards" }, ...ds.map((d) => itemRow(ix.items.get(d.id), { line: d.rating != null ? `${d.rating} out of 5` : "", card: true })))])
      : person ? p("Nothing with them yet.") : empty("No memories yet", btn("My List", go(showMine), "primary")), tabbar("memories"));
}

// ---------- Settings ----------
function drawTheme() {
  let now = "light";
  try { now = lsGet("theme") ?? "light"; } catch { /* storage blocked: Light */ }
  fill($("theme-box"), segment("Look", [["light", "Light"], ["auto", "Auto"], ["dark", "Dark"]], now, (v) => {
    try { lsSet("theme", v); } catch { /* still applies for this visit */ }
    applyTheme(v);
  }));
}
async function drawSize() {
  const warn = $("size-warning");
  try {
    const { bytes, photos } = await backupSize();
    $("photo-size").textContent = `${plural(photos, "photo")}, ${bytes < 1e6 ? "less than 1 MB" : `about ${Math.round(bytes / 1e6)} MB`} to save for a new phone`;
    warn.hidden = bytes < 160e6;
    warn.textContent = bytes >= MAX_IMPORT_BYTES ? "This is too big to bring in on a new phone. The most is 200 MB. Delete some photos first." : "Photos are getting close to the most a new phone can bring in, 200 MB.";
  } catch { $("photo-size").textContent = ""; warn.hidden = true; }
}
function openSettings() {
  drawTheme();
  openBackup();
  drawSize();
  $("backup").querySelector(".tabbar")?.remove();
  const nav = tabbar(null);   // the tabs are the way out of Settings
  nav.addEventListener("click", (e) => { if (e.target.closest("button")) closeBackup(); }, true);
  $("backup").append(nav);
}
// First-open tour (shell's showTour); Settings can show it again.
function tourCards() {
  // The map's required credit, shown once at the start so the map itself stays clear; Settings, About has it for good.
  const credit = el("p", { className: "set-hint" }, "Map: OpenFreeMap © OpenMapTiles, data from ", el("a", { href: "https://www.openstreetmap.org/copyright", target: "_blank", rel: "noopener noreferrer", textContent: "OpenStreetMap" }));
  return [
    { title: "Fill your list", text: "Explore has every ballpark, national park, museum and more. Add a whole list, or only the things you want.", body: credit, art: ["M40 25h120v100H40z", "!M60 55l8 8 14-16M60 90l8 8 14-16", "M95 55h45M95 92h45"] },
    { title: "Check it off", text: "Tap the box when you've done it. Add photos, who you were with and how it was, if you like.", art: ["M55 30h90v90H55z", "!M75 75l20 20 35-42"] },
    { title: "Plan a trip", text: "On the Map, make a trip with one city or many. It shows what's near each stop and along the way.", art: ["M40 110a8 8 0 1 0 .1 0M160 30a8 8 0 1 0 .1 0", "!M48 112c40 0 20-40 52-42s20-32 52-32"] },
    keyTourCard()
  ].filter(Boolean);
}
document.addEventListener("ai-key-changed", () => { if ($("backup").hidden) return; current && Promise.resolve().then(again); });

// ---------- Start ----------
(async () => {
  if (!(await initShell())) return;
  $("cleared-btn").onclick = () => { openSettings(); $("import-input").click(); };
  window.addEventListener("shell-data-changed", async () => {
    await Promise.all([drawSize(), again()]);
    $("backup-status").scrollIntoView({ block: "center", behavior: "instant" });
  });
  await guard(showMine);
  savePhotos();
})();

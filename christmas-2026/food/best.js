// Best of lists and Head to head (F4). Rules and writes are in food.js; el, btn, show and the rest are in app.js.

const STARTERS = ["Best burger", "Best tacos", "Best pizza", "Best dessert"];
const byIdOf = (records) => new Map(records.map((r) => [r.id, r]));
let placeById = new Map();   // for the icon of a ranked dish: its place's cuisines
// "Dish at Place", with the place told apart from a twin.
const dishLine = (dish, places) => ({ name: dish.name, at: places.get(dish.placeId) ?? "" });

const LIST_COLORS = ["k4", "k3", "k5", "k2", "k1"];   // by place on the shelf, so neighbors differ

// Every list in shelf order with what its box and page show. ids: only dishes that exist.
async function readLists() {
  const d = await loadData(), places = labelsFor(d.places), dishes = byIdOf(d.dishes), names = labelsFor(d.lists), shorts = shortNames(names);
  placeById = byIdOf(d.places);
  const lists = [...d.lists].sort((a, b) => a.name.localeCompare(b.name) || a.createdAt.localeCompare(b.createdAt)).map((list, i) => {
    const ids = list.dishIds.filter((id) => dishes.has(id)), title = names.get(list.id);
    return { list, ids, title, short: shorts.get(list.id), color: LIST_COLORS[i % LIST_COLORS.length], art: kindOf(title) ?? (ids.length ? dishKind(dishes.get(ids[0])) : "box") };
  });
  return { d, places, dishes, lists };
}
const dishKind = (dish) => foodKind(dish.name, placeById.get(dish.placeId)?.cuisines ?? []);

// The shelf: a closed box per list with its number one.
async function showBest(from = null) {
  const { d, dishes, lists } = await readLists();
  const add = () => listSheet(d.lists, (list) => guard(() => showList(list.id)));
  show(() => showBest(), topBar("Best of", null, "best"),
    lists.length ? el("ul", { className: "shelf" },
      ...lists.map((l) => {
        const box = el("button", { type: "button", className: `box shelf-box ${l.color}`, onclick: go(showList, l.list.id) }, foodArt(l.art), el("strong", { textContent: l.short }),
          el("span", { textContent: l.ids.length ? dishes.get(l.ids[0]).name : "Nothing ranked yet" }));
        box.dataset.list = l.list.id;
        return el("li", {}, box);
      }),
      el("li", {}, el("button", { type: "button", className: "shelf-box new", onclick: add }, icon("plus"), el("strong", { textContent: "Add a list" })))) : empty("No lists yet", "pizza", btn("Add a list", add, "primary")),
    tabbar("best"));
  if (from) $("app").querySelector(`.shelf-box[data-list="${CSS.escape(from)}"]`)?.focus();
}

// One list: the winner big on its box, the rest under it. picked: the dish whose buttons are out. side: the way it slides in.
async function showList(listId, { picked = null, side = "" } = {}) {
  const { places, dishes, lists } = await readLists(), at = lists.findIndex((l) => l.list.id === listId);
  if (at < 0) return showBest();
  const { list, ids, title, short, color, art } = lists[at], again = () => showList(listId);
  const turn = (to, focus) => go(async () => {
    await showList(lists[to].list.id, { side: to > at ? "from-right" : "from-left" });
    $("app").querySelector(focus)?.focus({ preventScroll: true });
  });
  const strip = el("div", { className: "strip k3", role: "group", "aria-label": "Your lists" }, ...lists.map((l, i) =>
    el("button", { type: "button", "aria-label": l.short, "aria-pressed": String(i === at), onclick: turn(i, '.strip [aria-pressed="true"]') }, foodArt(l.art))));
  const arrow = (name, to, label, cls) => { const b = btn("", turn(to, `.${cls}`), `icon-btn ${cls}`, { "aria-label": label }); b.append(icon(name)); return b; };
  const parts = ids.map((id, i) => rankedDish(id, i, { list, ids, title, dishes, places, open: id === picked }));
  const top = topBar("Best of", go(showBest, listId), "best");
  top.classList.add("slim");
  show(again, top, strip,
    el("section", { className: `winner-page ${side}`, "aria-label": title },
      el("div", { className: `list-top ${color}` }, h2(short),
        lists.length > 1 ? [arrow("back", (at + lists.length - 1) % lists.length, "Previous list", "prev"), arrow("next", (at + 1) % lists.length, "Next list", "next")] : null,
        parts.length ? parts[0] : [foodArt(art, "food big"), p("Nothing ranked yet.")]),
      parts.length > 1 ? el("ol", { className: "ranked", start: 2 }, ...parts.slice(1)) : null,
      row(btn("Add a dish", () => dishPicker(list, title), "primary", { "aria-label": `Add a dish to ${title}` }),
        btn("Edit list", () => editListSheet(list, title), "quiet", { "aria-label": `Edit ${title}` }))),
    tabbar("best"));
  const on = strip.querySelector('[aria-pressed="true"]');
  strip.scrollLeft = on.offsetLeft - (strip.clientWidth - on.offsetWidth) / 2;
}

// A dish on its list: tapping it brings out its buttons. Number one is the big one on the box, the rest are rows.
function rankedDish(id, i, { list, ids, title, dishes, places, open }) {
  const dish = dishes.get(id), { name, at } = dishLine(dish, places), first = i === 0;
  // Redraws the screen and puts focus back on the control used, so a second move needs no hunting.
  const move = async (to, control) => {
    if (to < 0 || to >= ids.length) return;
    try { await moveInList(list.id, id, list.dishIds.indexOf(ids[to])); } catch { return; }
    const y = scrollY;
    await showList(list.id, { picked: id });
    scrollTo({ top: y, behavior: "instant" });
    const box = $("app").querySelector(`[data-dish="${CSS.escape(id)}"]`);
    const again = box?.querySelector(`[data-control="${control}"]:not(:disabled)`) ?? box?.querySelector(".dish");
    again?.focus({ preventScroll: true });
    again?.scrollIntoView({ block: "nearest" });
    say(`${name} is now number ${to + 1} on ${title}.`);
  };
  const act = (icn, onclick, label, extra = {}) => { const b = btn("", onclick, "icon-btn", { "aria-label": label, ...extra }); b.append(icon(icn)); return b; };
  const step = (to, control, label) => { const b = act(control, () => move(to, control), label, { disabled: to < 0 || to >= ids.length }); b.dataset.control = control; return b; };
  let grip = null;
  if (!first && ids.length > 2) {
    grip = btn("≡", null, "grip", { "aria-label": `Drag ${name} at ${at}, number ${i + 1}. Arrow keys move it.` });
    grip.dataset.control = "grip";
    grip.onkeydown = (e) => {
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      e.preventDefault();
      move(i + (e.key === "ArrowUp" ? -1 : 1), "grip");
    };
  }
  const moves = el("div", { className: "moves", hidden: !open },
    step(i - 1, "up", `Move ${name} at ${at} up`), step(i + 1, "down", `Move ${name} at ${at} down`),
    act("again", go(startRank, id, list.id, () => showList(list.id)), `Rank ${name} at ${at} again`), grip,
    act("remove", async () => {
      try { await removeFromList(list.id, id); } catch { return; }
      notice = `${name} taken off ${title}.`;
      guard(() => showList(list.id));
    }, `Remove ${name} at ${at} from ${title}`));
  const tap = el("button", { type: "button", className: "dish", "aria-expanded": String(open), onclick: () => {
    const opening = moves.hidden;
    for (const b of $("app").querySelectorAll(".dish")) { b.setAttribute("aria-expanded", "false"); b.nextElementSibling.hidden = true; }
    moves.hidden = !opening;
    tap.setAttribute("aria-expanded", String(opening));
    if (opening) moves.scrollIntoView({ block: "nearest" });
  } }, el("span", { className: "rank", textContent: `${i + 1}` }), foodArt(dishKind(dish), first ? "food big" : "food"),
    el("span", { className: "what" }, el("strong", { textContent: name }), el("span", { textContent: at })));
  const box = el(first ? "div" : "li", { className: first ? "champ" : "k3" }, tap, moves);
  box.dataset.dish = id;
  grip?.addEventListener("pointerdown", (e) => dragRow(e, box, (to) => move(to + 1, "grip")));   // the rows start at number 2
  return box;
}

// Drag by the handle: a copy follows the finger, the row itself marks where it will land, and the page scrolls near its edges.
function dragRow(down, li, drop) {
  if (down.button > 0) return;
  down.preventDefault();
  const ol = li.parentNode, from = [...ol.children].indexOf(li), box = li.getBoundingClientRect(), offset = down.clientY - box.top;
  const ghost = li.cloneNode(true);
  ghost.classList.add("ghost");
  ghost.setAttribute("aria-hidden", "true");
  Object.assign(ghost.style, { width: box.width + "px", left: box.left + "px", top: box.top + "px" });
  const holder = el("ol", { className: "ranked drag-layer" }, ghost);
  document.body.append(holder);
  li.classList.add("dragging");
  let y = down.clientY, frame = 0;
  const settle = () => {
    ghost.style.top = y - offset + "px";
    const next = [...ol.children].find((c) => c !== li && y < c.getBoundingClientRect().top + c.getBoundingClientRect().height / 2) ?? null;
    if (next !== li.nextElementSibling) ol.insertBefore(li, next);
  };
  const scroll = () => {
    const edge = 90, speed = y < edge ? -(edge - y) / 6 : y > innerHeight - edge - 70 ? (y - (innerHeight - edge - 70)) / 6 : 0;
    if (speed) { scrollBy({ top: speed, behavior: "instant" }); settle(); }
    frame = requestAnimationFrame(scroll);
  };
  const onMove = (e) => { if (e.pointerId !== down.pointerId) return; y = e.clientY; settle(); };
  const end = (e) => {
    if (e.pointerId !== undefined && e.pointerId !== down.pointerId) return;
    cancelAnimationFrame(frame);
    for (const [type, fn] of listeners) removeEventListener(type, fn);
    holder.remove();
    li.classList.remove("dragging");
    const to = [...ol.children].indexOf(li);
    if (e.type === "pointerup" && to !== from) return drop(to);
    ol.insertBefore(li, ol.children[from + (to < from ? 1 : 0)] ?? null);   // cancelled: back where it was
  };
  const onKey = (e) => { if (e.key === "Escape") end(e); };
  const listeners = [["pointermove", onMove], ["pointerup", end], ["pointercancel", end], ["keydown", onKey]];
  for (const [type, fn] of listeners) addEventListener(type, fn);
  frame = requestAnimationFrame(scroll);
}

// A sheet to name a new list, with the starter names not in use. done(list) runs after it is added.
function listSheet(lists, done, title = "Add a list", extra = []) {
  const err = p("", "error", { role: "alert" });
  let busy = false;
  const add = async (name) => {
    if (busy) return;
    busy = true;
    try { const list = await saveList(null, name); d.close(); done(list); }
    catch (e) { err.textContent = friendly(e); }
    busy = false;
  };
  const free = STARTERS.filter((n) => !lists.some((l) => sameName(l.name, n)));
  const input = onEnter(textBox("", MAX.listName, () => { err.textContent = ""; }), () => add(input.value));
  const d = sheet(title, ...extra, free.length ? el("div", { className: "seg", role: "group", "aria-label": "Starter lists" }, ...free.map((n) => btn(n, () => add(n)))) : null,
    field("list-name", "New list name", input), err, row(btn("Add list", () => add(input.value))));
  return d;
}

function editListSheet(list, title) {
  const err = p("", "error", { role: "alert" });
  let changed = false, saving = Promise.resolve();
  const name = textBox(list.name, MAX.listName, () => { err.textContent = ""; });
  name.onchange = () => { saving = saveList(list.id, name.value).then(() => { changed = true; err.textContent = ""; }, (e) => { err.textContent = friendly(e); }); };
  const d = sheet("Edit list", field("list-rename", "Name", name), err, btn("Delete list", async () => {
    if (!(await confirmBox(`Delete ${title}? The dishes stay at their places.`, "Delete", "Keep"))) return;
    try { await deleteList(list.id); } catch { return; }
    changed = true;
    notice = `${title} deleted.`;
    d.close();
  }, "quiet danger"));
  d.addEventListener("close", async () => {
    await saving;
    if (err.textContent) notice = err.textContent;
    if (changed || notice) guard(() => showList(list.id));   // deleted: back to the shelf
  });
}

// Every dish not already on this list; choosing one starts Head to head.
async function dishPicker(list, title) {
  const d = await loadData(), places = labelsFor(d.places);
  if (document.querySelector("dialog[open]")) return;   // a double tap opens one
  const onList = new Map(d.lists.flatMap((l) => l.dishIds.map((id) => [id, l.name])));
  const all = d.dishes.filter((x) => !list.dishIds.includes(x.id)).sort((a, b) => a.name.localeCompare(b.name) || (places.get(a.placeId) ?? "").localeCompare(places.get(b.placeId) ?? ""));
  const found = el("ul", { className: "list" }), count = p("", "small", { role: "status" });
  const draw = () => {
    const q = fold(search.value), hits = all.filter((x) => !q || fold(x.name).includes(q) || fold(places.get(x.placeId)).includes(q));
    count.textContent = all.length === 0 ? "No dishes to add. Log a meal with a dish first." : hits.length === 0 ? "No dishes found." : hits.length > 30 ? `Showing 30 of ${hits.length} dishes. Search to narrow them.` : plural(hits.length, "dish", "dishes");
    fill(found, ...hits.slice(0, 30).map((x) => el("li", {}, el("button", { type: "button", className: "item", onclick: () => { dlg.close(); guard(() => startRank(x.id, list.id, () => showList(list.id))); } },
      el("strong", { textContent: x.name }),
      el("span", { className: "small", textContent: places.get(x.placeId) ?? "" }),
      onList.has(x.id) ? el("span", { className: "small", textContent: `Moves here from ${onList.get(x.id)}` }) : null))));
  };
  const search = el("input", { type: "search", autocomplete: "off", "aria-label": "Search dishes", placeholder: "Search dishes", oninput: draw });
  const dlg = sheet(`Add to ${title}`, all.length ? search : null, count, found,
    all.length ? null : row(btn("Log a meal", () => { dlg.close(); guard(startMeal); }, "primary")));
  draw();
}

// "Rank it": which list, then Head to head. back(): where Cancel goes.
async function rankIt(dishId, back = showBest) {
  const d = await loadData(), dish = d.dishes.find((x) => x.id === dishId);
  if (!dish) return;
  const mine = d.lists.find((l) => l.dishIds.includes(dishId)), names = labelsFor(d.lists);
  if (mine) return startRank(dishId, mine.id, back);
  const sorted = [...d.lists].sort((a, b) => a.name.localeCompare(b.name));
  const buttons = sorted.length ? el("div", { className: "seg", role: "group", "aria-label": "Your lists" },
    ...sorted.map((l) => btn(names.get(l.id), () => { dlg.close(); guard(() => startRank(dishId, l.id, back)); }))) : null;
  const dlg = listSheet(d.lists, (list) => guard(() => startRank(dishId, list.id, back)), `Rank ${dish.name}`, [buttons]);
}

// Only dishes that exist: a damaged file can leave a list naming one that doesn't.
const startIn = (list, dishes, dishId) => h2hStart(list.dishIds.filter((id) => dishes.has(id)), dishId);
async function startRank(dishId, listId, back = showBest) {
  const d = await loadData(), list = d.lists.find((l) => l.id === listId);
  if (!list) return showBest();
  await showHeadToHead({ dishId, listId, back, h: startIn(list, byIdOf(d.dishes), dishId), asked: 0 });
}

// Nothing is written until the last answer, so leaving halfway leaves the lists as they were.
async function showHeadToHead(game) {
  const d = await loadData(), dishes = byIdOf(d.dishes), places = labelsFor(d.places), list = d.lists.find((l) => l.id === game.listId), dish = dishes.get(game.dishId);
  if (!list || !dish) return showBest();
  const rivalId = h2hRival(game.h);
  if (rivalId !== null && !dishes.has(rivalId)) return showHeadToHead({ ...game, h: startIn(list, dishes, game.dishId), asked: 0 });
  const title = labelsFor(d.lists).get(list.id);
  if (rivalId === null) {
    try { await placeInList(list.id, dish.id, game.h.ids[game.h.lo] ?? null); } catch (e) { notice = friendly(e); return showBest(); }
    const now = (await loadData()).lists.find((l) => l.id === list.id);
    notice = `${dish.name} is number ${now.dishIds.filter((id) => dishes.has(id)).indexOf(dish.id) + 1} on ${title}.`;
    return guard(game.back);
  }
  let answered = false;
  const shownAt = Date.now();
  const answer = (better) => (e) => {
    if (answered || (e.detail && Date.now() - shownAt < 350)) return;   // a double tap answers once
    answered = true;
    guard(() => showHeadToHead({ ...game, h: h2hAnswer(game.h, better), asked: game.asked + 1 }));
  };
  const rival = dishes.get(rivalId);
  const cuisines = byIdOf(d.places);
  const card = (x, onclick, side) => {
    const { name, at } = dishLine(x, places);
    return el("button", { type: "button", className: `boat duel ${boxColor(x.placeId)}`, onclick },
      foodArt(foodKind(x.name, cuisines.get(x.placeId)?.cuisines ?? [])), boatTray(side), el("strong", { textContent: name }), el("span", { textContent: at }));
  };
  show(() => guard(() => showHeadToHead(game)), topBar(title, go(game.back), "best"),
    p(`Which is better? Question ${game.asked + 1}`, "asks"),
    el("div", { className: "boats" }, card(dish, answer(true), 0), card(rival, answer(false), 1)),
    tabbar("best"));
  if (game.asked) say(`Question ${game.asked + 1}. ${dish.name}, or ${rival.name}?`);
}

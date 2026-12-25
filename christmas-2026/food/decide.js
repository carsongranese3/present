// This or that (F6) and Group pick (F7). The pool is Pick for me's, with the choices made on Decide.

// The places that may be picked right now, or null when the screen was left while finding the phone.
// Only the latest tap counts, and only while its screen is still up.
let asks = 0;
async function decidePool() {
  const mine = ++asks, screen = $("app").firstElementChild, gone = () => mine !== asks || !screen.isConnected;
  if (ui.choices.miles !== null) {
    const problem = await findHere();
    if (gone()) return null;
    if (problem) { ui.choices.miles = null; notice = `${problem}, so distance isn't used.`; }
  }
  await refreshStats();
  return gone() ? null : pickPool(stats, ui.choices, { day: today(), here: ui.here });
}
const placeFacts = (x) => [x.s.place.price ? "$".repeat(x.s.place.price) : "", x.miles != null ? milesText(x.miles) : "", x.s.place.cuisines.join(", "),
  x.unknown.length ? `Not saved: ${x.unknown.join(", ")}` : ""].filter(Boolean).join(", ");
const allLabels = () => labelsFor([...stats.values()].map((s) => s.place));
const nothingFits = () => {
  const chosen = Object.values(ui.choices).some((v) => v !== null);
  return [p(chosen ? "No saved place fits." : "Nowhere to pick right now."),
    row(chosen ? btn("Clear choices", go(() => { ui.choices = { ...NO_CHOICES }; return showDecide(); })) : null, btn("Back to Decide", go(showDecide), "primary"))];
};
const shellParts = (x, ...front) => [el("span", { className: "shell-lid", "aria-hidden": "true" }, foodArt(placeKind(x.s))), el("span", { className: "shell-front" }, ...front)];
const winnerCard = (x, labels) => el("article", { className: `winner shell come ${boxColor(x.s.place.id)}` },
  ...shellParts(x, el("h2", { textContent: labels.get(x.s.place.id), tabIndex: -1 }), p(placeFacts(x)), btn("Going here", go(showPlace, x.s.place.id), "primary")));

// ---------- This or that ----------
async function startDuel() {
  const pool = await decidePool();
  if (pool) showDuel(duelStart(mixPool(pool)), allLabels());
}
function showDuel(game, labels, said = "", focus = null) {
  const { pair, winner } = game;
  let answered = false;
  const choose = (side) => () => {
    if (answered) return;
    answered = true;
    const next = duelChoose(game, side);
    const message = side === null ? "Both dropped." : next.pair.length ? `${labels.get(pair[side].s.place.id)} stays.` : "";
    const gone = [...$("app").querySelectorAll(".duel")].filter((_, i) => i !== side);
    gone.forEach((node) => fly(node, "lose"));
    showDuel(next, labels, message, side === null ? 0 : side);
  };
  const shownAt = Date.now(), guardTap = (side) => { const fn = choose(side); return (e) => { if (e.detail && Date.now() - shownAt < 350) return; fn(); }; };   // a double tap counts once
  const clam = (x, side) => el("button", { type: "button", className: `shell duel ${boxColor(x.s.place.id)}${said && focus !== side ? " come" : ""}`, onclick: guardTap(side) },
    ...shellParts(x, el("strong", { textContent: labels.get(x.s.place.id) }), el("span", { textContent: placeFacts(x) })));
  const neither = btn("Neither", guardTap(null), "quiet"), over = row(btn("Play again", go(startDuel), "quiet"));
  const centered = (node) => { node.classList.add("center"); return node; };
  show(() => showDuel(game, labels), topBar("This or that", go(showDecide), "decide"),
    said ? p(said, "small") : null,
    pair.length ? [p("Which sounds better?", "asks"), el("div", { className: "pairs" }, clam(pair[0], 0), clam(pair[1], 1)), centered(row(neither))]
      : winner ? [p("Your pick", "asks"), winnerCard(winner, labels), centered(over)]
      : said ? [empty("None of those, then."), centered(row(btn("Start over", go(startDuel), "primary"), btn("Back to Decide", go(showDecide))))]
      : nothingFits(),
    tabbar("decide"));
  if (said) say(`${said} ${pair.length ? pair.map((x) => labels.get(x.s.place.id)).join(" or ") : winner ? `Your pick: ${labels.get(winner.s.place.id)}` : "None left."}`);
  // Keep the keyboard where it was; a new screen starts at its heading (show does that).
  if (focus !== null) ($("app").querySelectorAll(".duel")[focus] ?? $("app").querySelector(".winner h2, .primary"))?.focus({ preventScroll: true });
}

// ---------- Group pick ----------
let deciding = 3;   // how many; no names are asked for or kept, and nothing about the round is saved
async function startGroup() {
  const pool = await decidePool();
  if (!pool) return;
  const labels = allLabels(), mixed = mixPool(pool);
  showGroupSetup(mixed, labels);
}
function showGroupSetup(mixed, labels) {
  const note = p("", "notice", { role: "status" });
  const plan = () => groupPlan(mixed.length, deciding);
  const draw = () => {
    const g = plan();
    note.textContent = !g ? "" : g.vetoers < deciding ? `Only ${plural(mixed.length, "place")} to pick from: ${g.vetoers} of ${deciding} get a veto.` : `${g.shown} places, one veto each.`;
  };
  const enough = !!plan();
  show(() => showGroupSetup(mixed, labels), topBar("Group pick", go(showDecide), "decide"),
    enough ? [h2("How many are deciding?"), segment("How many are deciding", [2, 3, 4, 5, 6].map((n) => [n, String(n)]), deciding, (n) => { deciding = n; draw(); }, false), note,
      row(btn("Start", () => {
        const g = plan();
        showGroupTurn({ items: mixed.slice(0, g.shown), vetoers: g.vetoers, turn: 0, vetoed: new Set(), winner: null }, labels);
      }, "primary wide"))]
      : [empty(`Group pick needs at least ${GROUP_MIN} places. ${mixed.length ? `${plural(mixed.length, "place")} can be picked right now.` : "None can be picked right now."}`),
        row(btn("Add a place to try", go(showPlaceForm), "primary"), btn("Back to Decide", go(showDecide)))],
    tabbar("decide"));
  if (enough) draw();
}

// Everyone sees the same full list, so nobody's veto shows to anyone else; two people may veto the same place.
function showGroupTurn(game, labels, ready = true) {
  const again = () => showGroupTurn(game, labels, ready);
  if (game.winner) {
    const over = row(btn("Start over", go(startGroup), "quiet"));
    over.classList.add("center");
    return show(again, topBar("Group pick", go(showDecide), "decide"), p("The group's pick", "asks"), winnerCard(game.winner, labels),
      over, tabbar("decide")), say(`The group's pick: ${labels.get(game.winner.s.place.id)}`);
  }
  const who = `Person ${game.turn + 1} of ${game.vetoers}`;
  if (!ready) {
    const shownAt = Date.now();
    return show(again, topBar("Pass the phone", go(showDecide), "pass"), el("div", { className: "pass drop" }, p(who), foodArt("box"),
      btn("I have the phone", (e) => { if (!e.detail || Date.now() - shownAt >= 350) showGroupTurn(game, labels, true); }, "primary")), tabbar("decide"));
  }
  let answered = false;
  const shownAt = Date.now();
  const veto = (x) => el("button", { type: "button", className: `item duel box ${boxColor(x.s.place.id)}`, "aria-label": `Veto ${labels.get(x.s.place.id)}. ${placeFacts(x)}`, onclick: (e) => {
      if (answered || (e.detail && Date.now() - shownAt < 350)) return;
      answered = true;
      const crushed = e.currentTarget;
      crushed.querySelector(".bub").classList.add("in");
      fly(crushed, "crush");
      game.vetoed.add(x.s.place.id);
      game.turn++;
      if (game.turn >= game.vetoers) game.winner = groupWinner(game.items, game.vetoed);
      showGroupTurn(game, labels, !!game.winner);
    } }, foodArt(placeKind(x.s)), el("span", { className: "what" }, el("strong", { textContent: labels.get(x.s.place.id) }), el("span", { className: "small", textContent: placeFacts(x) })),
    el("span", { className: "bub no", "aria-hidden": "true" }));
  show(again, topBar("Group pick", go(showDecide), "decide"), p(`${who}: veto one place`, "asks"),
    el("ul", { className: "list boxes veto" }, ...game.items.map((x) => el("li", {}, veto(x)))),
    tabbar("decide"));
}

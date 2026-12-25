// The drawings: one simple icon per kind of food, which one a place or dish gets, its box color, and the printed
// pieces (bag, carton, clamshell, cookie). All markup here is constant; nothing typed by anyone goes into it.

// 48 x 48, filled with the current color.
const FOOD_ART = {
  box: '<path d="M4 12h40v8H4zM7 23h12v5q0 3 3 3h4q3 0 3-3v-5h12l-3 18H10z"/>',
  burger: '<path d="M6 21Q8 8 24 8t18 13z"/><rect x="5" y="24" width="38" height="5" rx="2.5"/><path d="M6 32h36q0 9-8 9H14q-8 0-8-9z"/>',
  pizza: '<path fill-rule="evenodd" d="M5 13Q24 2 43 13l-2 5Q24 9 7 18zM9 20q15-7 30 0L24 45zM21 21a4 4 0 1 0 .1 0zM29 25a3 3 0 1 0 .1 0zM23 32a3 3 0 1 0 .1 0z"/>',
  chicken: '<path d="M28 5c10 0 16 8 15 17-1 10-11 14-19 13l-9 8a4.5 4.5 0 1 1-6-1 4.5 4.5 0 1 1-1-6l8-8C14 17 19 5 28 5z"/>',
  taco: '<path d="M4 37C4 22 13 13 24 13s20 9 20 24q0 2-2 2H6q-2 0-2-2z"/><path d="M8 17q1-6 6-5 3-6 8-3 5-4 9 1 6-1 7 5-6-5-14-5T8 17z"/>',
  burrito: '<path d="M7 33 29 9q7-5 12 1t0 12L19 43q-6 4-11-1t-1-9z" /><path d="m27 8 6-3 2 5 6-2 1 6 4 3-5 4-4-7z"/><path d="m14 25 9 10M10 30l9 10" stroke="#fff" stroke-opacity=".65" stroke-width="2.5"/>',
  noodles: '<path d="M4 24h40q-1 12-11 17H15Q5 36 4 24z"/><path d="M12 20q0-9 5-9t4 9M23 20q-1-12 5-12t4 12" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/>',
  rice: '<path d="M4 25h40q-1 11-11 16H15Q5 36 4 25zM8 22q1-6 7-6 2-6 9-6t9 6q6 0 7 6z"/>',
  sushi: '<path d="M5 26q0-13 19-13t19 13l-3 3q-16-7-32 0z"/><path d="M8 31q16-6 32 0v3q0 6-8 6H16q-8 0-8-6z"/>',
  dumpling: '<path d="M3 36q2-21 21-21t21 21q0 3-4 3H7q-4 0-4-3z"/><path d="m13 24 4 6M22 18l2 9M33 21l-4 8" stroke="#fff" stroke-opacity=".7" stroke-width="2.5" stroke-linecap="round"/>',
  curry: '<path d="M4 27h34q-1 13-17 13T4 27zM36 29l9-9 3 3-10 10z"/><path d="M13 22q-5-6 0-11M23 22q-5-6 0-11" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/>',
  soup: '<path fill-rule="evenodd" d="M7 20h34l-4 21q-1 4-5 4H16q-4 0-5-4zM9 27h30l-2 9H11z"/><ellipse cx="24" cy="16" rx="19" ry="6"/><path d="M18 8q-3-3 0-6M28 8q-3-3 0-6" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  salad: '<path d="M4 26h40q-1 12-11 16H15Q5 38 4 26z"/><path d="M8 23q-3-9 7-10 2-9 12-6 9-4 11 5 8 2 3 11z"/>',
  sandwich: '<path d="M6 17q0-11 18-11t18 11q0 3-4 5v18q0 3-3 3H13q-3 0-3-3V22q-4-2-4-5z"/><path d="M13 18q0-6 11-6t11 6l-3 2v17H16V20z" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="2.5"/>',
  hotdog: '<rect x="3" y="14" width="42" height="12" rx="6"/><path d="M6 29h36q1 11-9 11H15q-10 0-9-11z"/><path d="m10 20 5-3 6 6 6-6 6 6 5-3" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="2.5"/>',
  fries: '<path d="M9 22h30l-4 22H13z"/><path d="m11 19-3-13 6-1 3 14zM19 19l-1-16h7v16zM28 19l3-15 6 2-4 13z"/>',
  steak: '<path fill-rule="evenodd" d="M6 24C6 12 18 8 30 9s15 10 12 17-12 6-17 11-19 4-19-13zM32 17a5 5 0 1 0 .1 0z"/>',
  fish: '<path fill-rule="evenodd" d="M4 24q9-13 21-13 9 0 14 9l7-7v22l-7-7q-5 9-14 9Q13 37 4 24zM14 20a3 3 0 1 0 .1 0z"/>',
  shrimp: '<path d="M40 14C28 3 7 9 6 25q0 15 18 17l1-9q-9-1-9-9 2-10 15-6l3 9 9 3z"/><path d="m24 34 3 11 6-4-2-8z"/>',
  egg: '<path fill-rule="evenodd" d="M24 4c11 0 21 14 20 24S35 44 24 44 5 39 4 28 13 4 24 4zM24 18a9 9 0 1 0 .1 0z"/>',
  pancakes: '<rect x="5" y="20" width="38" height="8" rx="4"/><rect x="7" y="30" width="34" height="8" rx="4"/><path d="M5 40h38v4H5zM17 10h14v7H17z"/>',
  bagel: '<path fill-rule="evenodd" d="M24 7c12 0 21 7 21 17s-9 17-21 17S3 34 3 24 12 7 24 7zm0 11c-4 0-7 3-7 6s3 6 7 6 7-3 7-6-3-6-7-6z"/><path d="m12 16 3 1M22 12h3M33 16l3 2M37 28l-2 2" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/>',
  bread: '<path d="M4 33q0-10 9-12 1-9 11-9t11 9q9 2 9 12l-5 5-6-6q-9-4-18 0l-6 6z"/><path d="m16 19 3 10M32 19l-3 10" stroke="#fff" stroke-opacity=".7" stroke-width="2.5"/>',
  cake: '<path d="M5 25 34 9q9 3 9 16zM5 28h38v4H5zM5 35h38v6H5z"/>',
  icecream: '<path d="M13 25h22L24 46z"/><path d="M12 22q-5-10 5-12 3-9 12-5 9 0 8 9 6 6-1 8z"/>',
  donut: '<path fill-rule="evenodd" d="M24 5a19 19 0 1 0 .1 0zm0 13a6 6 0 1 1-.1 0z"/><path d="m13 15 3 2M32 12l-2 3M37 24h-4M15 33l3-2M29 36l-1-3" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/>',
  cookie: '<path fill-rule="evenodd" d="M24 4a20 20 0 1 0 20 20q-7 2-9-5-8 1-7-7-5-2-4-8zM17 15a3 3 0 1 0 .1 0zM15 29a3 3 0 1 0 .1 0zM29 30a3.5 3.5 0 1 0 .1 0z"/>',
  coffee: '<path d="M7 21h28v12q0 10-10 10h-8Q7 43 7 33z"/><path d="M36 24h3q7 1 6 8t-10 7v-5q5 0 5-4t-4-2zM15 16q-4-6 0-12M25 16q-4-6 0-12" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/>',
  drink: '<path d="M10 15h28l-4 29H14zM7 10h34v5H7z"/><path d="m24 10 5-8h10" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/>',
  boba: '<path fill-rule="evenodd" d="M10 14h28l-4 31H14zM18 36a3 3 0 1 0 .1 0zM26 38a3 3 0 1 0 .1 0zM30 31a3 3 0 1 0 .1 0zM22 29a3 3 0 1 0 .1 0z"/><path d="M8 13q2-7 16-7t16 7z"/><path d="M26 9 31 1" stroke="currentColor" stroke-width="5"/>',
  beer: '<path d="M9 16h24v28H9z"/><path d="M33 22h4q6 0 6 8t-6 8h-4v-5h3q2 0 2-3t-2-3h-3z"/><path d="M8 14q-4-8 6-8 4-5 10-1 9-2 9 5 2 4-3 4z"/><path d="M16 23v15M26 23v15" stroke="#fff" stroke-opacity=".65" stroke-width="3"/>',
  wine: '<path d="M13 4h22q3 22-8 25v11h8v4H13v-4h8V29q-11-3-8-25z"/>'
};

// Whole words that name each kind. A plural "s" or "es" is taken off before matching.
const FOOD_WORDS = {
  burger: "burger cheeseburger hamburger slider smashburger american diner",
  pizza: "pizza pizzeria margherita pepperoni calzone stromboli italian",
  chicken: "chicken wing tender nugget drumstick katsu turkey duck",
  taco: "taco tacos birria pastor carnita quesadilla nacho tostada mexican tex-mex taqueria",
  burrito: "burrito wrap shawarma gyro kebab chimichanga enchilada",
  noodles: "noodle ramen pho udon soba pad thai|lo mein|chow mein|pasta spaghetti lasagna lasagne linguine fettuccine carbonara penne gnocchi vietnamese thai",
  rice: "rice poke bibimbap donburi risotto paella korean chinese hawaiian",
  sushi: "sushi sashimi nigiri maki roll japanese",
  dumpling: "dumpling gyoza potsticker momo pierogi bao dim sum|wonton",
  curry: "curry masala tikka korma vindaloo biryani dal naan indian",
  soup: "soup chowder stew bisque broth chili gumbo",
  salad: "salad vegan vegetarian healthy mediterranean greek falafel hummus",
  sandwich: "sandwich sandwiche sub hoagie toast toastie melt panini club blt cheesesteak deli blt reuben",
  hotdog: "hot dog|hotdog corndog corn dog|bratwurst sausage",
  fries: "fries frie tots chips poutine onion ring",
  steak: "steak steakhouse ribeye sirloin brisket rib bbq barbecue barbeque pork bacon prime filet mignon",
  fish: "fish salmon tuna cod halibut seafood trout",
  shrimp: "shrimp prawn lobster crab oyster calamari scallop mussel clam",
  egg: "egg omelet omelette benedict frittata breakfast brunch",
  pancakes: "pancake waffle french toast|crepe hotcake",
  bagel: "bagel pretzel",
  bread: "bread croissant pastry bakery biscuit muffin scone roti baguette focaccia",
  cake: "cake cheesecake pie tart brownie cupcake dessert tiramisu cobbler crumble",
  icecream: "ice cream|icecream gelato sundae sorbet frozen yogurt|milkshake shake froyo",
  donut: "donut doughnut churro beignet",
  cookie: "cookie macaron",
  coffee: "coffee latte espresso cappuccino mocha americano cafe tea chai macchiato",
  drink: "drink soda cola lemonade juice smoothie horchata water float",
  boba: "boba bubble tea|milk tea",
  beer: "beer ale lager ipa stout brewery brewpub pub",
  wine: "wine sangria winery"
};
// "one two|three": entries are words; two-word names are written with a bar after them ("ice cream|icecream").
const FOOD_KEYS = Object.entries(FOOD_WORDS).flatMap(([kind, list]) => {
  const parts = list.split("|"), keys = [];
  parts.forEach((part, i) => {
    const words = part.split(" ");
    if (i < parts.length - 1) keys.push(words.splice(-2).join(" "));   // the two words before a bar are one name
    keys.push(...words);
  });
  return keys.filter(Boolean).map((key) => [key, kind]);
});

const textWords = (s) => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().split(/[^a-z-]+/).filter(Boolean)
  .map((w) => (FOOD_KEYS.some(([k]) => k === w) ? w : FOOD_KEYS.some(([k]) => k === w.replace(/s$/, "")) ? w.replace(/s$/, "") : w.replace(/es$/, "")));

// The kind one name or cuisine says, or null. The food is what comes before "with" or "and"; inside that, the last
// matching word wins ("chicken salad sandwich" is a sandwich).
function kindOf(text) {
  for (const part of String(text ?? "").split(/\s+(?:with|and|w\/)\s+|[&,+(]/i)) {
    const line = ` ${textWords(part).join(" ")} `;
    let best = null;
    for (const [key, kind] of FOOD_KEYS) {
      const at = line.lastIndexOf(` ${key} `);
      if (at < 0) continue;
      const end = at + key.length;
      if (!best || end > best.end || (end === best.end && key.length > best.size)) best = { end, size: key.length, kind };
    }
    if (best) return best.kind;
  }
  return null;
}
// The first of these texts that says a kind; the plain takeout box when none does.
const foodKind = (...texts) => texts.flat().reduce((found, t) => found ?? kindOf(t), null) ?? "box";
const placeKind = (s) => foodKind(s.place.cuisines, s.place.usual.map((u) => s.dishes.find((d) => d.id === u.dishId)?.name));

// A box keeps its color for good: it comes from the place's id. Five colors, never crimson.
const boxColor = (id) => "k" + ([...String(id)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % 5 + 1);

function artSvg(viewBox, inner, className = "") {
  const t = document.createElement("template");
  t.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" class="${className}" fill="currentColor" aria-hidden="true" focusable="false">${inner}</svg>`;
  return t.content.firstChild;
}
const foodArt = (kind, className = "food") => artSvg("0 0 48 48", FOOD_ART[kind] ?? FOOD_ART.box, className);

// ---------- Printed pieces ----------
const PRINT = [["burger", 1], ["pizza", 2], ["chicken", 1], ["taco", 2], ["noodles", 1], ["cake", 2]];
const bagPrint = () => artSvg("0 0 210 112", PRINT.map(([k, c], i) =>
  `<svg class="ink${c}" x="${(i % 3) * 78 + 2}" y="${Math.floor(i / 3) * 62}" width="50" height="50" viewBox="0 0 48 48">${FOOD_ART[k]}</svg>`).join(""), "bag-print");

// A noodle carton and an open clamshell, standing in front of the bag.
const spread = () => artSvg("0 0 360 176",
  '<path d="M96 66 138 4M110 68 150 14" stroke="#D81E5B" stroke-width="7" stroke-linecap="round"/><path d="M16 66q4-44 62-44t64 44z" fill="#D98B22"/>' +
  '<g fill="none" stroke="#F8C552" stroke-width="7" stroke-linecap="round"><path d="M22 62q6-30 30-22t22 22"/><path d="M38 38q24-20 46 0t-4 26"/><path d="M70 32q34-8 40 14t22 18"/></g>' +
  '<ellipse cx="48" cy="48" rx="20" ry="14" fill="#fff"/><ellipse cx="49" cy="48" rx="10" ry="8" fill="#FF9F1C"/><path d="M84 54q4-18 22-14t14 18q-18 8-36-4z" fill="#6E2F18"/>' +
  '<path d="M6 62h146l-18 106q-1 8-9 8H33q-8 0-9-8z" fill="#fff"/><path d="M11 92h136l-4 20H15z" fill="#25217A"/><path d="M19 127h121l-3 15H21z" fill="#FFCB2E"/><path d="M26 156h106l-2 10H28z" fill="#25217A"/>' +
  '<path d="M156 26h180q6 0 7 6l8 68H148l6-68q0-6 2-6z" fill="#fff"/><path d="M164 36h164l7 60H157z" fill="#E9E9F4"/>' +
  '<g fill="#FFCB4A"><path d="m286 38 11 2-7 62-11-2zM302 32l11 1-4 68-11-1zM318 44l10 3-13 56-10-3z"/></g>' +
  '<path d="m178 74 64-32q10-4 18 3l34 38-70 30z" fill="#D98B35"/><g stroke="#A65F22" stroke-width="5" stroke-linecap="round"><path d="m214 66 30 33M234 56l31 34"/></g>' +
  '<rect x="168" y="86" width="126" height="20" rx="10" fill="#5A2A14"/><path d="M168 82h128l-10 12-5 14q-4 6-8 0l-3-14h-44l-6 9q-5 3-8-3l-3-6h-37z" fill="#FFC53A"/>' +
  '<path d="M142 110q0-6 6-6h204q6 0 6 6l-12 58q-1 8-9 8H164q-8 0-9-8z" fill="#fff"/><path d="M147 130h206l-4 17H150z" fill="#D81E5B"/>', "spread");

const cookieHalf = (side) => artSvg(side === "l" ? "0 0 63 90" : "55 0 65 90",
  '<path d="M3 58C0 26 28 5 60 5s60 21 57 53c-1 17-17 27-31 22C74 76 66 64 60 52 54 64 46 76 34 80 20 85 4 75 3 58z" fill="#B87224"/>' +
  '<path d="M3 53C1 23 28 3 60 3s59 20 57 50c-1 15-17 25-31 20C74 69 66 60 60 47 54 60 46 69 34 73 20 78 4 68 3 53z" fill="#EDB458"/>' +
  '<path d="M5 59C16 47 38 45 59 49 52 63 44 70 33 73 20 77 7 70 5 59zM115 57C105 47 82 45 61 49c7 14 15 21 26 24 13 3 26-5 28-16z" fill="#D9973A"/>' +
  '<g fill="none" stroke-linejoin="round"><path d="M58 0 62 12 55 22 63 32 56 42 62 54" stroke="#8E5516" stroke-width="13"/><path d="M58 0 62 12 55 22 63 32 56 42 62 54" stroke="#FFE9B8" stroke-width="5"/></g>', "half half-" + side);

// The ferry-boat paper tray a dish sits in, head to head.
const boatTray = (side) => artSvg("0 0 165 56",
  `<path d="M6 4h153l-20 48H26z" fill="#fff"/><path d="M2 4q40 16 80 16t81-16l-20 46q-2 5-8 5H30q-6 0-8-5z" fill="${side ? "#D81E5B" : "#4742B4"}"/>` +
  '<path d="M12 26h8l10 28h-6zM36 18l12 2 4 34H42zM66 21h12v33H68zM98 21l12-1-4 34H94zM126 18l12-4-14 40h-8z" fill="#fff"/>', "boat-tray");

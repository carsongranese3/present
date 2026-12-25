// Which drawing stands for an ingredient on the fridge shelves. Names are free text (typed or imported), so this
// matches words: a common food gets its own drawing (FOOD_ART), a less common one a container (BOX_ART) with a short
// name on its label, and anything else a plain container. Pure; the drawings are in art.js.
// Order matters: the first rule that matches wins, so "garlic powder" is a jar before "garlic" is garlic.
// A rule: [words, food id] or [words, "box:" + container id].
const PANTRY = [
  // Look-alikes: names that contain another food's word.
  ["garlic cloves?", "garlic"], ["chocolate chips?", "chocolate"],
  ["baking (powder|soda)|yeast|corn ?starch|gelatin|pudding mix|cake mix|cocoa( powder)?", "box:box"],
  ["(chili|chile|curry|garlic|onion|mustard|ginger) powder|(garlic|onion|celery|seasoned) salt|(red )?pepper flakes|cayenne( pepper)?|white pepper|ground (mustard|ginger|coriander)|\\w+ seasoning|spice mix|allspice|cumin|paprika|cinnamon|turmeric|nutmeg|cloves?(?! (of )?garlic)(?=$|,| ground)|cardamom|coriander(?! lea(f|ves))|dried (oregano|basil|thyme|parsley|rosemary|dill|sage)|oregano|bay lea(f|ves)|garam masala|za'?atar|sumac|saffron|fennel seeds?|(sesame|poppy|chia|caraway|mustard) seeds?|bouillon( cubes?)?", "box:jar"],
  ["(chicken|beef|vegetable|veggie|bone|turkey|fish|mushroom)? ?(broth|stock)", "broth"],
  ["peanut butter|almond butter|nut butter|tahini", "peanutbutter"],
  ["(rice|corn|soba|udon|ramen|egg|glass)? ?noodles?|ramen", "noodles"],
  ["hot sauce|sriracha|tabasco|gochujang|sambal", "hotsauce"],
  ["soy sauce|tamari|coconut aminos", "soysauce"],
  ["(tomato|marinara|pasta|pizza|spaghetti) (paste|sauce|puree)|marinara|(crushed|diced|canned|stewed|whole peeled|fire[- ]roasted) tomato(es)?|cans?( of)?( \\w+)? tomato(es)?|salsa|enchilada sauce", "cannedtomato"],
  ["vinegar|fish sauce|oyster sauce|hoisin|teriyaki|worcestershire|bbq sauce|barbecue sauce|liquid smoke|(ranch|caesar|italian|salad) dressing|(corn|agave|chocolate) syrup|molasses|bourbon|rum|vodka|brandy|whiskey|tequila|mirin|sherry|beer|(lemon|lime|orange|apple) extract", "box:bottle"],
  ["(coconut|condensed|evaporated) (milk|cream)|chickpeas?|garbanzos?|water chestnuts?|tuna|sardines?|anchov(y|ies)|(green|chipotle) chiles?|chipotles?|olives|capers|artichokes?", "box:can"],
  ["cream cheese|sour cream|cottage cheese|ricotta|mascarpone|cool whip|cr[eè]me fra[iî]che|whipped topping|ice cream|frosting|hummus|pesto|guacamole|shortening|lard|miso( paste)?", "box:tub"],
  ["(almond|oat|soy) milk|(orange|apple|cranberry|pineapple|tomato|grape) juice|half[- ]and[- ]half", "box:carton"],
  ["ground (turkey|pork|lamb|chicken|veal|sausage)|turkey|pork|lamb|veal|ribs|brisket|pepperoni|prosciutto|salami|chorizo|pancetta|duck|hot dogs?(?! buns?)|meatballs?|scallops?|crab|lobster|mussels|clams", "box:tray"],
  ["green beans|snap peas|snow peas|asparagus|brussels sprouts?|beets?|radish(es)?|turnips?|parsnips?|leeks?|shallots?|fennel|bok choy|okra|artichoke hearts?|bean sprouts|watermelon|melon|cantaloupe|mango(es|s)?|peach(es)?|pears?|plums?|grapes|kiwis?|cherries|dates|figs|pomegranate|papaya", "box:producebag"],
  ["(powdered|confectioners'?|icing) sugar|bread ?crumbs|panko|croutons|corn ?meal|quinoa|couscous|lentils?|barley|bulgur|farro|polenta|grits|raisins|dried cranberries|marshmallows|chips|crackers|pretzels|popcorn|granola|cereal|coffee|(black|green|chamomile) tea|protein powder|flax ?seeds?|sunflower seeds|graham crackers?|almond flour|coconut flour", "box:bag"],
  // Foods with their own drawing.
  ["eggplants?|aubergines?", "eggplant"], ["pineapples?", "pineapple"], ["(butternut|acorn) squash|pumpkin( puree)?", "pumpkin"],
  ["shredded coconut|coconuts?( flakes)?", "coconut"],
  ["(vegetable|olive|canola|avocado|sesame|peanut|coconut|corn|sunflower)? ?oil|cooking spray", "oil"],
  ["butter ?milk|milk", "milk"], ["butter(?! lettuce)|margarine|ghee", "butter"], ["(heavy|whipping|light)?( whipping)? ?cream", "cream"],
  ["yogh?urt", "yogurt"], ["cheese|cheddar|mozzarella|parmesan|parmigiano|feta|gouda|swiss|provolone|monterey jack|pepper ?jack|gruyere|halloumi|paneer|cotija|queso", "cheese"],
  ["eggs?|egg (yolks?|whites?)", "egg"], ["tofu|tempeh|seitan", "tofu"],
  ["(hamburger|burger|hot dog)? ?buns?|bread|baguette|brioche|rolls|bagels?|english muffins?|sourdough|toast|naan|pitas?|ciabatta", "bread"], ["tortillas?|wraps?|taco shells?", "tortilla"],
  ["(peppercorns?|(ground |black |cracked )+pepper|salt and pepper|pepper to taste|^pepper$)", "peppercorn"], ["(jalape[nñ]os?|serranos?|habaneros?|poblanos?|chil(i|e|li)(es|s)?( peppers?)?|thai chil\\w+)", "chili"], ["(bell |red |green |yellow |orange |sweet )*peppers?", "pepper"],
  ["(green|spring) onions?|scallions?|chives?", "greenonion"], ["onions?", "onion"], ["garlic", "garlic"], ["ginger|galangal", "ginger"],
  ["tomato(es)?", "tomato"], ["sweet potato(es)?|yams?", "sweetpotato"], ["potato(es)?|russets?|fries|hash browns", "potato"], ["carrots?", "carrot"], ["celery", "celery"],
  ["spinach|kale|arugula|chard|collards?|mixed greens|salad greens|lettuce|romaine|butter lettuce|spring mix", "greens"], ["cabbage|coleslaw mix|sauerkraut|kimchi", "cabbage"], ["broccoli|broccolini", "broccoli"], ["cauliflower", "cauliflower"],
  ["cucumbers?|pickles?", "cucumber"], ["zucchinis?|courgettes?|yellow squash", "zucchini"], ["mushrooms?|portobellos?|shiitakes?|creminis?", "mushroom"], ["corn( on the cob)?|corn kernels", "corn"], ["peas", "peas"], ["avocados?", "avocado"],
  ["(fresh )?(cilantro|coriander lea(f|ves)|parsley|basil|mint|dill|thyme|rosemary|sage|tarragon|lemongrass|herbs)", "herbs"],
  ["lemons?", "lemon"], ["limes?", "lime"], ["(orange|clementine|mandarin|tangerine|grapefruit)s?", "orange"], ["apples?|applesauce", "apple"], ["bananas?|plantains?", "banana"], ["strawberr(y|ies)", "strawberry"], ["(blue|rasp|black|cran)berr(y|ies)|berries", "berries"],
  ["ground beef|ground chuck|hamburger|beef mince|minced beef", "beef"], ["steaks?|beef|sirloin|rib ?eye|chuck|flank", "steak"], ["bacon", "bacon"], ["sausages?|bratwurst|kielbasa|andouille", "sausage"], ["ham", "ham"],
  ["chicken (thighs?|legs?|wings?|drumsticks?)|drumsticks?|wings|(whole|rotisserie) chicken", "drumstick"], ["chicken", "chicken"], ["salmon|cod|tilapia|halibut|trout|mahi|snapper|fish", "fish"], ["shrimps?|prawns?", "shrimp"],
  ["flour", "flour"], ["brown sugar", "brownsugar"], ["sugar|stevia|sweetener", "sugar"], ["rice", "rice"], ["pasta|spaghetti|penne|macaroni|fettuccine|linguine|lasagna( noodles)?|rigatoni|orzo|gnocchi|fusilli|farfalle|ravioli|tortellini", "pasta"], ["oats|oatmeal", "oats"],
  ["(wal|pea|hazel|pine ?)nuts?|nuts|almonds?|pecans?|cashews?|pistachios?", "nuts"], ["chocolate( chips)?|nutella", "chocolate"], ["honey|maple syrup|syrup", "honey"], ["vanilla( extract| bean)?", "vanilla"], ["salt", "salt"],
  ["ketchup", "ketchup"], ["mustard", "mustard"], ["mayo(nnaise)?", "mayo"], ["wine|prosecco|champagne", "wine"], ["ice|ice cubes", "ice"], ["water", "water"],
  ["beans?", "beans"]
// No lookbehind: iPhones before iOS 16.4 can't read it, and the whole app would stop.
].map(([words, to]) => [new RegExp(`(?:^|[^\\p{L}])(${words})(?![\\p{L}])`, "iu"), to]);

const TINTS = ["#C6321A", "#E08A00", "#1B7F3B", "#7449CC", "#0E9A90", "#C44A77", "#8A5A2B"];
const SPICE_TINTS = [[/chil|cayenne|paprika|flakes|saffron|sumac/i, "#C6321A"], [/cinnamon|clove|nutmeg|allspice|cardamom/i, "#8A4B23"], [/turmeric|curry|mustard|ginger/i, "#D99A00"],
  [/oregano|basil|thyme|parsley|rosemary|dill|sage|bay/i, "#4E8A3A"], [/cumin|coriander|masala|garlic|onion/i, "#B07A32"]];
const nameHash = (s) => [...s].reduce((n, c) => (n * 31 + c.codePointAt(0)) >>> 0, 7);

// -> { food: id } or { box: id, label: "Cumin" | "", tint: "#…" }
function pantryArt(name) {
  const text = String(name ?? "").normalize("NFC");
  for (const [re, to] of PANTRY) {
    const m = text.match(re);
    if (!m || !m[1].trim()) continue;
    if (!to.startsWith("box:")) return { food: to };
    // A short name goes on the label; the shelf tag under it always has the full one.
    const said = m[1].trim(), word = said.split(/[\s-]+/).find((w) => !/^(dried|ground|red|white|black|green)$/i.test(w)) ?? "";
    const label = said.length <= 9 ? said : word.length <= 10 ? word : "";
    return { box: to.slice(4), label: label.charAt(0).toUpperCase() + label.slice(1).toLowerCase(),
      tint: (to === "box:jar" && SPICE_TINTS.find(([r]) => r.test(m[1]))?.[1]) || TINTS[nameHash(m[1].toLowerCase()) % TINTS.length] };
  }
  return { box: "plain", label: "", tint: "#5B84B8" };
}

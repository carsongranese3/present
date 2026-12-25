importScripts("config.js"); // APP_ID: one id, so a copied gift can't reuse another gift's cache name
const CACHE_VERSION = 28; // bump on every update; changing this file's bytes is what triggers the update
const CACHE = APP_ID + "-v" + CACHE_VERSION;
const FILES = ["./", "index.html", "splash.css", "splash.js", "config.js", "theme.js", "shell.js", "gemini.js", "fishing.js", "fish-art.js", "app.js", "style.css", "manifest.json",
  "icon-180.png", "icon-192.png", "icon-512.png",
  "fonts/dela-gothic-one.woff2", "fonts/murecho.woff2",
  "brush/dab-wide.svg", "brush/dab.svg", "brush/edge.svg", "brush/strokes.svg", "brush/wood.svg",
  "prints/african-pompano.svg", "prints/albacore.svg", "prints/alligator-gar.svg", "prints/almaco-jack.svg",
  "prints/amberjack.svg", "prints/american-eel.svg", "prints/american-shad.svg", "prints/arctic-char.svg",
  "prints/arctic-grayling.svg", "prints/atlantic-croaker.svg", "prints/atlantic-mackerel.svg",
  "prints/atlantic-moonfish.svg", "prints/atlantic-salmon.svg", "prints/ballyhoo.svg",
  "prints/banded-rudderfish.svg", "prints/bar-jack.svg", "prints/barracuda.svg", "prints/bermuda-chub.svg",
  "prints/bigeye-scad.svg", "prints/bigeye-tuna.svg", "prints/bigeye.svg", "prints/bigmouth-buffalo.svg",
  "prints/black-crappie.svg", "prints/black-drum.svg", "prints/black-grouper.svg",
  "prints/black-sea-bass.svg", "prints/blackfin-snapper.svg", "prints/blackfin-tuna.svg",
  "prints/blacktip-shark.svg", "prints/blue-catfish.svg", "prints/blue-marlin.svg",
  "prints/blue-runner.svg", "prints/blue-shark.svg", "prints/blue-tang.svg", "prints/bluefin-tuna.svg",
  "prints/bluefish.svg", "prints/bluegill.svg", "prints/blueline-tilefish.svg",
  "prints/bluestriped-grunt.svg", "prints/bonefish.svg", "prints/bonito.svg", "prints/bonnethead.svg",
  "prints/bowfin.svg", "prints/brook-trout.svg", "prints/brown-trout.svg", "prints/bull-shark.svg",
  "prints/bullhead.svg", "prints/burbot.svg", "prints/butterfly-ray.svg", "prints/butterflyfish.svg",
  "prints/cero-mackerel.svg", "prints/chain-pickerel.svg", "prints/channel-catfish.svg",
  "prints/chum-salmon.svg", "prints/clearnose-skate.svg", "prints/clown-knifefish.svg", "prints/cobia.svg",
  "prints/coho-salmon.svg", "prints/common-carp.svg", "prints/coney.svg", "prints/cowfish.svg",
  "prints/cownose-ray.svg", "prints/cubera-snapper.svg", "prints/cutthroat-trout.svg",
  "prints/dog-snapper.svg", "prints/eagle-ray.svg", "prints/fat-snook.svg", "prints/filefish.svg",
  "prints/flathead-catfish.svg", "prints/flier.svg", "prints/florida-gar.svg", "prints/flounder.svg",
  "prints/french-angelfish.svg", "prints/french-grunt.svg", "prints/freshwater-drum.svg",
  "prints/gafftopsail-catfish.svg", "prints/gag-grouper.svg", "prints/goldfish.svg",
  "prints/goliath-grouper.svg", "prints/grass-carp.svg", "prints/gray-angelfish.svg", "prints/graysby.svg",
  "prints/great-white-shark.svg", "prints/green-sunfish.svg", "prints/grouper.svg", "prints/guitarfish.svg",
  "prints/gulf-flounder.svg", "prints/gulf-toadfish.svg", "prints/halibut.svg",
  "prints/hammerhead-shark.svg", "prints/hardhead-catfish.svg", "prints/hogchoker.svg",
  "prints/hogfish.svg", "prints/horse-eye-jack.svg", "prints/jack-crevalle.svg",
  "prints/jaguar-cichlid.svg", "prints/jolthead-porgy.svg", "prints/king-mackerel.svg",
  "prints/king-salmon.svg", "prints/ladyfish.svg", "prints/lake-trout.svg", "prints/lane-snapper.svg",
  "prints/largemouth-bass.svg", "prints/leatherjack.svg", "prints/lemon-shark.svg",
  "prints/lesser-amberjack.svg", "prints/lionfish.svg", "prints/lizardfish.svg",
  "prints/longbill-spearfish.svg", "prints/longear-sunfish.svg", "prints/longnose-gar.svg",
  "prints/lookdown.svg", "prints/mahi-mahi.svg", "prints/mako-shark.svg", "prints/mangrove-snapper.svg",
  "prints/manta-ray.svg", "prints/mayan-cichlid.svg", "prints/menhaden.svg", "prints/mojarra.svg",
  "prints/moray-eel.svg", "prints/mullet.svg", "prints/muskie.svg", "prints/mutton-snapper.svg",
  "prints/nassau-grouper.svg", "prints/needlefish.svg", "prints/northern-kingfish.svg",
  "prints/northern-pike.svg", "prints/nurse-shark.svg", "prints/ocean-triggerfish.svg",
  "prints/oceanic-whitetip-shark.svg", "prints/opah.svg", "prints/oscar.svg", "prints/other.svg",
  "prints/paddlefish.svg", "prints/parrotfish.svg", "prints/peacock-bass.svg", "prints/permit.svg",
  "prints/pigfish.svg", "prints/pinfish.svg", "prints/pink-salmon.svg", "prints/pompano-dolphinfish.svg",
  "prints/pompano.svg", "prints/porcupinefish.svg", "prints/porkfish.svg", "prints/puddingwife.svg",
  "prints/pumpkinseed.svg", "prints/queen-angelfish.svg", "prints/queen-snapper.svg",
  "prints/queen-triggerfish.svg", "prints/rainbow-runner.svg", "prints/rainbow-trout.svg",
  "prints/red-grouper.svg", "prints/red-hind.svg", "prints/red-porgy.svg", "prints/red-snapper.svg",
  "prints/redbreast-sunfish.svg", "prints/redear-sunfish.svg", "prints/redfin-pickerel.svg",
  "prints/redfish.svg", "prints/remora.svg", "prints/ribbonfish.svg", "prints/rock-bass.svg",
  "prints/rock-beauty.svg", "prints/rock-hind.svg", "prints/sailfin-catfish.svg", "prints/sailfish.svg",
  "prints/sand-perch.svg", "prints/sand-seatrout.svg", "prints/sandbar-shark.svg", "prints/sauger.svg",
  "prints/sawfish.svg", "prints/scamp.svg", "prints/schoolmaster.svg", "prints/scorpionfish.svg",
  "prints/scrawled-filefish.svg", "prints/sea-robin.svg", "prints/sergeant-major.svg",
  "prints/sharpnose-shark.svg", "prints/sheepshead.svg", "prints/shoal-bass.svg", "prints/silk-snapper.svg",
  "prints/silky-shark.svg", "prints/silver-perch.svg", "prints/silver-trout.svg",
  "prints/skipjack-tuna.svg", "prints/smallmouth-bass.svg", "prints/snakehead.svg", "prints/snook.svg",
  "prints/snowy-grouper.svg", "prints/sockeye-salmon.svg", "prints/southern-flounder.svg",
  "prints/southern-kingfish.svg", "prints/southern-puffer.svg", "prints/spadefish.svg",
  "prints/spanish-hogfish.svg", "prints/spanish-mackerel.svg", "prints/speckled-hind.svg",
  "prints/speckled-trout.svg", "prints/spinner-shark.svg", "prints/spiny-dogfish.svg", "prints/spot.svg",
  "prints/spotted-bass.svg", "prints/spotted-gar.svg", "prints/squirrelfish.svg", "prints/stargazer.svg",
  "prints/steelhead.svg", "prints/stingray.svg", "prints/stoplight-parrotfish.svg",
  "prints/striped-bass.svg", "prints/striped-burrfish.svg", "prints/sturgeon.svg",
  "prints/summer-flounder.svg", "prints/sunshine-bass.svg", "prints/suwannee-bass.svg",
  "prints/swordfish.svg", "prints/tarpon.svg", "prints/thresher-shark.svg", "prints/tiger-muskie.svg",
  "prints/tiger-shark.svg", "prints/tilapia.svg", "prints/tilefish.svg", "prints/tomtate.svg",
  "prints/triggerfish.svg", "prints/tripletail.svg", "prints/trumpetfish.svg", "prints/trunkfish.svg",
  "prints/vermilion-snapper.svg", "prints/wahoo.svg", "prints/walking-catfish.svg", "prints/walleye.svg",
  "prints/warmouth.svg", "prints/warsaw-grouper.svg", "prints/weakfish.svg", "prints/white-bass.svg",
  "prints/white-catfish.svg", "prints/white-crappie.svg", "prints/white-grunt.svg",
  "prints/white-marlin.svg", "prints/white-mullet.svg", "prints/white-perch.svg", "prints/white-sucker.svg",
  "prints/whitebone-porgy.svg", "prints/whiting.svg", "prints/yellow-bass.svg",
  "prints/yellow-bullhead.svg", "prints/yellow-jack.svg", "prints/yellow-perch.svg",
  "prints/yellowedge-grouper.svg", "prints/yellowfin-grouper.svg", "prints/yellowfin-tuna.svg",
  "prints/yellowtail-snapper.svg",
  "tides-tampa-bay.json", "regulations-fl.json"];
const PREFIX = APP_ID + "-v";

// No skipWaiting: a new version takes over on the next open, never mid-use.
addEventListener("install", (e) => {
  // cache: "reload" so a stale HTTP cache can't be frozen into the new version
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))));
});

addEventListener("activate", (e) => {
  // Only this app's own old caches; the origin is shared with other gifts.
  e.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)))));
});

addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  // Open our cache by name: caches.match() would also search other gifts' caches.
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true }))
    .then((hit) => hit || fetch(e.request)));
});

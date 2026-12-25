// The one place that decides a clip's frame times and real speed. The T0 iPhone test (tools/slomo-test/) can change
// what is true here; nothing outside this file reads a frame rate to decide how fast a clip plays.

const VIDEO_ACCEPT = "video/*";   // what the picker asks for; T0 may show that Files must be asked for instead
const SURE_FPS = 100;             // a file with this many frames a second is an untouched slow-motion original, so it plays in real time
const MAX_BOXES = 1000, MAX_INDEX_BYTES = 50e6;   // a real video's index is far smaller; a made-up file must not freeze the iPad

let bunny = null;
const mediabunny = () => (bunny ??= import("./mediabunny-1.66.8.min.mjs").catch((e) => { bunny = null; throw e; }));

async function openVideo(blob) {
  const M = await mediabunny();
  const input = new M.Input({ source: new M.BlobSource(blob), formats: M.ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track) { input.dispose(); throw new Error("no video"); }
  return { M, input, track, sink: new M.EncodedPacketSink(track) };
}

// Every frame's time in seconds, in the order shown. Key frames' times (where a cut can begin) are added to `keys`.
async function readFrames(blob, keys = []) {
  const { input, sink } = await openVideo(blob);
  try {
    const out = [];
    for await (const p of sink.packets(undefined, undefined, { metadataOnly: true })) {
      if (p.timestamp <= -1e-6) continue;
      out.push(Math.max(0, p.timestamp));
      if (p.type === "key") keys.push(Math.max(0, p.timestamp));
    }
    if (out.length < 2) throw new Error("no frames");
    return out.sort((a, b) => a - b);
  } finally { input.dispose(); }
}

// True when the file's edit list replays or slows parts of it. The player follows that list and the frame reader
// can't, so their times would disagree: such a file is refused.
async function hasSlowedParts(blob) {
  const kids = (d, s, e) => {   // boxes between s and e: [{ type, s, e }] (s = start of the contents)
    const out = [];
    while (s + 8 <= e) {
      if (out.length >= MAX_BOXES) throw new Error("too many parts");
      let n = d.getUint32(s), h = 8;
      const type = String.fromCharCode(...[4, 5, 6, 7].map((i) => d.getUint8(s + i)));
      if (n === 1) { n = Number(d.getBigUint64(s + 8)); h = 16; }
      if (n === 0) n = e - s;
      if (n < h || s + n > e) break;
      out.push({ type, s: s + h, e: s + n });
      s += n;
    }
    return out;
  };
  for (let pos = 0, boxes = 0; pos + 16 <= blob.size;) {
    if (++boxes > MAX_BOXES) throw new Error("too many parts");
    const head = new DataView(await blob.slice(pos, pos + 16).arrayBuffer());
    let n = head.getUint32(0);
    if (n === 1) n = Number(head.getBigUint64(8));
    if (n === 0) n = blob.size - pos;
    if (n < 8) return false;
    if (head.getUint32(4) !== 0x6d6f6f76) { pos += n; continue; }   // "moov"
    if (n > MAX_INDEX_BYTES) throw new Error("index too large");
    const d = new DataView(await blob.slice(pos, pos + n).arrayBuffer()), top = kids(d, 0, d.byteLength)[0];
    return !!top && kids(d, top.s, top.e).filter((b) => b.type === "trak").some((trak) => {
      const parts = kids(d, trak.s, trak.e), part = (b, t) => b && kids(d, b.s, b.e).find((x) => x.type === t);
      const hdlr = part(parts.find((x) => x.type === "mdia"), "hdlr"), elst = part(parts.find((x) => x.type === "edts"), "elst");
      if (!elst || !hdlr || d.getUint32(hdlr.s + 8) !== 0x76696465) return false;   // "vide"
      const v1 = d.getUint8(elst.s) === 1, size = v1 ? 20 : 12;
      let real = 0, slowed = false;
      for (let i = 0; i < d.getUint32(elst.s + 4); i++) {
        const o = elst.s + 8 + i * size;
        if ((v1 ? Number(d.getBigInt64(o + 8)) : d.getInt32(o + 4)) < 0) continue;   // an empty gap, not a part of the video
        real++;
        if (d.getUint32(o + size - 4) !== 0x10000) slowed = true;   // rate 1.0
      }
      return slowed || real > 1;
    });
  }
  return false;
}

const gapsOf = (frames) => frames.slice(1).map((t, i) => t - frames[i]);
const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
const frameGap = (frames) => median(gapsOf(frames));
const lengthOf = (frames) => frames[frames.length - 1] + frameGap(frames);

// fps: frames per second of the file as it plays. speed: 1 only when that is certain, otherwise null (the user picks).
// mixed: the frame spacing changes part way, as when slow motion is baked into part of a clip; no single speed is right.
// Only three or more slow frames in a row count: a phone that drops single frames hasn't slowed anything.
function judgeTiming(frames) {
  const gaps = gapsOf(frames), total = gaps.reduce((a, b) => a + b, 0);
  const fast = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 10)];
  const isSlow = gaps.map((g) => g > fast * 1.8);
  const slow = gaps.filter((_, i) => [i - 2, i - 1, i].some((s) => isSlow[s] && isSlow[s + 1] && isSlow[s + 2])).reduce((a, b) => a + b, 0);
  const mixed = slow > total * 0.05 && total - slow > total * 0.05;
  const fps = Math.round(100 / frameGap(frames)) / 100;
  return { fps, mixed, speed: !mixed && fps >= SURE_FPS ? 1 : null };
}

// File seconds to real seconds. null while the speed is unknown: never a guess.
const realSeconds = (clip, t) => (clip.speed == null ? null : t * clip.speed);

// Plus or minus one real frame, in seconds, rounded up: 0.04 at 30 fps, 0.02 at 60, 0.01 at 120 and faster (spec F3).
// The 0.01 allows for a measured rate a hair under the real one, like 99.98.
const accuracyOf = (clip) => (clip.speed == null ? null : Math.max(1, Math.ceil((100 * clip.speed) / clip.fps - 0.01)) / 100);

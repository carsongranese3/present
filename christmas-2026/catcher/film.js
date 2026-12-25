// Clips: trimming, saving, pop time and averages, clip files. No screens here.

const now = () => new Date().toISOString();
const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const maxSeconds = (type) => MAX_SECONDS[type] ?? MAX_EXERCISE;

// ---------- Video ----------

// Copies start..end into a new MP4 without re-encoding. A copied video can only begin on a key frame, so it begins at
// the last one before start: the extra lead-in stays visible, and the file needs no edit list to hide it.
// shortcut: the copy is built in memory (about 160 MB for 20 s at 240 fps), stream it to disk if a 5-minute at-bat fails on an iPad
async function trimVideo(blob, start, end) {
  const { M, input, track, sink } = await openVideo(blob);
  try {
    const key = await sink.getKeyPacket(start, { metadataOnly: true }) ?? await sink.getFirstPacket({ metadataOnly: true });
    const output = new M.Output({ format: new M.Mp4OutputFormat({ fastStart: false }), target: new M.BufferTarget() });
    const job = await M.Conversion.init({ input, output, trim: { start: key.timestamp, end }, copy: { mode: "forced" },
      tracks: "primary", tags: () => ({}), showWarnings: false });   // no tags: a phone video can carry its location
    if (!job.isValid || !job.utilizedTracks.includes(track)) throw new Error("can't copy this video");
    await job.execute();
    return new Blob([output.target.buffer], { type: "video/mp4" });
  } finally { input.dispose(); }
}

const videoEvent = (v, name, ms = 8000) => new Promise((resolve, reject) => {
  const done = (fn, arg) => { clearTimeout(timer); v.removeEventListener(name, ok); v.removeEventListener("error", bad); fn(arg); };
  const ok = () => done(resolve), bad = () => done(reject, new Error("can't play this video"));
  const timer = setTimeout(bad, ms);
  v.addEventListener(name, ok);
  v.addEventListener("error", bad);
});

// Also proves the player can open the clip: rejects if it can't.
async function videoThumb(blob, t) {
  const v = document.createElement("video"), url = URL.createObjectURL(blob);
  v.muted = v.playsInline = true;
  v.preload = "auto";
  try {
    const loaded = videoEvent(v, "loadeddata");
    v.src = url;
    v.load();
    await loaded;
    const sought = videoEvent(v, "seeked");
    v.currentTime = t;
    await sought;
    const bmp = await createImageBitmap(v);
    try { return (await drawJpeg(bmp, 480, 0.7)).blob; } finally { bmp.close(); }
  } finally { v.removeAttribute("src"); v.load(); URL.revokeObjectURL(url); }
}

// ---------- Saving ----------

const isFull = (e) => e?.name === "QuotaExceededError" || /quota|full|space/i.test(e?.message ?? "");

// The clip and its video go in together or not at all.
async function saveClip(clip, media) {
  if (!validateRecord("clip", clip)) throw new Error("bad clip");
  await run(["clip", "media"], "readwrite", (t) => { t.objectStore("clip").add(clip); t.objectStore("media").add(media); });
  lsSet("hasData", "1");
  markChanged();
}

// tags: { type, date, setting, angle, note }. speed and part (part of it is slowed) are the user's pick, used only when the
// file itself doesn't settle it.
async function importClip(file, { start, end, speed, part }, tags) {
  const video = await trimVideo(file, start, end);
  const frames = await readFrames(video), timing = judgeTiming(frames), duration = lengthOf(frames);
  const thumb = await videoThumb(video, Math.min(duration * 0.5, frames[frames.length - 1]));
  const id = crypto.randomUUID(), at = now();
  const clip = { id, ...tags, star: false, duration, fps: timing.fps, speed: timing.speed ?? (timing.mixed || part ? null : speed ?? null), mixed: timing.mixed || (!timing.speed && !!part),
    marks: [], ratings: [], draws: [], info: [], aiNote: null, createdAt: at, updatedAt: at };
  await saveClip(clip, { id, video, thumb, createdAt: at });
  return clip;
}

// change(clip) edits a copy read in the same transaction. Resolves the saved clip, or undefined if it is gone.
async function updateClip(id, change) {
  let out;
  try {
    await run("clip", "readwrite", (t) => {
      const os = t.objectStore("clip"), g = os.get(id);
      g.onsuccess = () => { if (g.result) { out = g.result; change(out); out.updatedAt = now(); validateRecord("clip", out) ? os.put(out) : t.abort(); } };
    });
  } catch (e) { reportSaveError(); throw e; }
  markChanged();
  return out;
}

// At-bats stay: one linked to this clip keeps its pitches.
async function deleteClip(id) {
  await run(["clip", "media"], "readwrite", (t) => { t.objectStore("clip").delete(id); t.objectStore("media").delete(id); });
  if (!(await getAll("clip")).length && !(await getAll("atbat")).length) localStorage.removeItem(LS_PREFIX + "hasData");   // emptied on purpose, not cleared by the iPad
  markChanged();
}

// Frees the space of these clips' videos and keeps everything else about them: grades, notes, marks and the small picture.
// A clip kept for comparing keeps its video, whatever was asked. Resolves how many were cleared.
async function clearVideos(ids) {
  let n = 0;
  await run(["clip", "media"], "readwrite", (t) => {
    const media = t.objectStore("media");
    for (const id of ids) t.objectStore("clip").get(id).onsuccess = (e) => {
      if (!e.target.result || e.target.result.star) return;
      media.get(id).onsuccess = (m) => { const rec = m.target.result; if (rec?.video) { media.put({ ...rec, video: null }); n++; } };
    };
  });
  return n;
}

const markOf = (clip, name) => clip.marks.find((m) => m.name === name)?.t ?? null;
const infoOf = (clip, name) => clip.info.find((x) => x.name === name)?.value ?? null;
const setMark = (clip, name, t) => { clip.marks = clip.marks.filter((m) => m.name !== name).concat(t == null ? [] : { name, t }).sort((a, b) => a.t - b.t); };
const setInfo = (clip, name, value) => { clip.info = clip.info.filter((x) => x.name !== name).concat(value == null ? [] : { name, value }); };

// ---------- Pop time ----------

// Seconds, or null for what can't be known yet. problem: "mixed" | "speed" | "order" | "marks" | null.
function popTimes(clip) {
  const [c, r, g] = TYPES.throw.marks.map((n) => markOf(clip, n));
  const none = { pop: null, transfer: null, throw: null, accuracy: null, check: false };
  if (clip.mixed) return { ...none, problem: "mixed" };
  if (clip.speed == null) return { ...none, problem: "speed" };
  const set = [c, r, g].filter((t) => t !== null);
  if (set.some((t, i) => i && t <= set[i - 1])) return { ...none, problem: "order" };
  const gap = (a, b) => (a === null || b === null ? null : realSeconds(clip, b - a));
  const pop = gap(c, g), ms = Math.round(pop * 1000);   // whole thousandths, so 1.5 s is never read as 1.4999
  return { pop, transfer: gap(c, r), throw: gap(r, g), accuracy: accuracyOf(clip), check: pop !== null && (ms < 1500 || ms > 3500),
    problem: set.length < 3 ? "marks" : null };
}

// One group per base and per practice or game, never mixed. Throws that can't be averaged yet are in `rest` with the reason.
function popGroups(clips) {
  const groups = [], rest = [];
  for (const clip of clips.filter((c) => c.type === "throw")) {
    const times = popTimes(clip), base = infoOf(clip, "base"), problem = times.problem ?? (base ? null : "base");
    if (problem) { rest.push({ clip, times, problem }); continue; }
    let g = groups.find((x) => x.base === base && x.setting === clip.setting);
    if (!g) groups.push(g = { base, setting: clip.setting, throws: [] });
    g.throws.push({ clip, times });
  }
  for (const g of groups) {
    const avg = (k) => g.throws.reduce((a, x) => a + x.times[k], 0) / g.throws.length;
    Object.assign(g, { pop: avg("pop"), transfer: avg("transfer"), throw: avg("throw"),
      best: g.throws.reduce((a, x) => (x.times.pop < a.times.pop ? x : a)), accuracy: Math.max(...g.throws.map((x) => x.times.accuracy)) });
  }
  groups.sort((a, b) => a.base.localeCompare(b.base) || a.setting.localeCompare(b.setting));
  return { groups, rest };
}

// Foot down to contact, under the same rules as pop time. problem: "mixed" | "speed" | "order" | "marks" | null.
function swingTime(clip) {
  const down = markOf(clip, "Foot down"), hit = markOf(clip, "Contact"), none = { time: null, accuracy: null };
  if (clip.mixed) return { ...none, problem: "mixed" };
  if (clip.speed == null) return { ...none, problem: "speed" };
  if (down === null || hit === null) return { ...none, problem: "marks" };
  if (hit <= down) return { ...none, problem: "order" };
  return { time: realSeconds(clip, hit - down), accuracy: accuracyOf(clip), problem: null };
}
// The one time a clip's card shows, or null.
function clipTime(clip) {
  const t = clip.type === "throw" ? popTimes(clip) : clip.type === "swing" ? swingTime(clip) : null;
  const value = t && (clip.type === "throw" ? t.pop : t.time);
  return value === null ? null : { value, accuracy: t.accuracy };
}

// ---------- Space ----------

const sizeText = (n) => (n < 1e6 ? "Less than 1 MB" : n < 1e9 ? `${Math.round(n / 1e6)} MB` : `${(n / 1e9).toFixed(1)} GB`);
// low: under 2 GB left, or 90% used.
const spaceState = ({ usage = 0, quota = 0 }) => ({ usage, quota, low: quota > 0 && (quota - usage < 2e9 || usage > quota * 0.9),
  text: quota ? `${sizeText(usage)} used of ${sizeText(quota)}` : `${sizeText(usage)} used` });
// The browser's own figure can leave stored videos out, so it is never less than the videos' sizes.
const space = async () => {
  try {
    const [e, media] = await Promise.all([navigator.storage.estimate(), getAll("media")]);
    return spaceState({ quota: e.quota, usage: Math.max(e.usage, media.reduce((a, m) => a + (m.video?.size ?? 0), 0)) });
  } catch { return null; }
};

// ---------- Clip files ----------

const clipFileName = (clip) => `${clip.type}-${clip.date}-${clip.id}.mp4`;
// Files adds " 2" or " (1)" to a second copy.
const idFromName = (name) => /^[a-z]+-\d{4}-\d\d-\d\d-([\w-]{1,64})(?: ?\(\d+\)| \d+)?\.(?:mp4|mov|m4v)$/i.exec(name)?.[1] ?? null;

// Groups for the share sheet: at most 10 clips or 500 MB each.
function clipBatches(clips, media, maxCount = 10, maxBytes = 500e6) {
  const out = [];
  let bytes = 0;
  for (const c of clips) {
    const video = media.get(c.id)?.video;
    if (!video) continue;
    if (!out.length || out[out.length - 1].length >= maxCount || bytes + video.size > maxBytes) { out.push([]); bytes = 0; }
    out[out.length - 1].push(new File([video], clipFileName(c), { type: "video/mp4" }));
    bytes += video.size;
  }
  return out;
}

// "matched" | "here" (it already has its video) | "unknown" (no clip with that id) | "wrong" (not that clip's video) | "full" | "failed"
async function bringBack(file) {
  const id = idFromName(file.name), clip = id && await get("clip", id);
  if (!clip) return "unknown";
  const old = await get("media", id);
  if (old?.video) return "here";
  try {
    // The marks only fit the very same video.
    if (await hasSlowedParts(file)) return "wrong";   // clips saved from here never have slowed parts
    const video = await trimVideo(file, 0, clip.duration + 1), frames = await readFrames(video);   // copied like any import, so no location comes along
    if (Math.abs(lengthOf(frames) - clip.duration) > 0.05 || Math.abs(judgeTiming(frames).fps - clip.fps) > 1) return "wrong";
    const thumb = old?.thumb ?? await videoThumb(video, clip.duration / 2);
    await run("media", "readwrite", (t) => { t.objectStore("media").put({ id, video, thumb, createdAt: old?.createdAt ?? now() }); });
    return "matched";
  } catch (e) { return isFull(e) ? "full" : "failed"; }
}

// The kept part of a video: at least a tenth of a second, at most max; the end the user didn't move follows.
function trimWindow(start, end, length, max, moved) {
  const least = Math.min(0.1, length), fit = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  if (moved === "end") { end = fit(end, least, length); start = fit(start, Math.max(0, end - max), end - least); }
  else { start = fit(start, 0, length - least); end = fit(end, start + least, Math.min(length, start + max)); }
  return { start, end };
}

// F8 AI notes, only with a saved key: still frames at the clip's marks, cropped and covered on the iPad, looked at by
// the user, then sent when they tap Send. Nothing else about the clip goes, and the reply is only ever text.

const MAX_STILLS = 6, SEND_EDGE = 768;
const AI_SYSTEM = "You help a softball or baseball player improve from still pictures of one repetition. Say one thing done well, one thing to work on, and one drill, each in one or two short plain sentences. Only say what the pictures show. Never give a time, speed, angle, distance, score, rating or other measurement, in digits or in words. No markup.";
const AI_SCHEMA = { type: "OBJECT", properties: { good: { type: "STRING" }, work: { type: "STRING" }, drill: { type: "STRING" } }, required: ["good", "work", "drill"] };

// A measurement in digits or words: "0.3", "9 out of 10", "two seconds", "90 degrees". Plain counts ("ten throws") are fine.
const MEASURE = /\d\.\d|\d\s*(s\b|°|%|\/\s*\d)|(\d|\b(one|two|three|four|five|six|seven|eight|nine|ten|half an?|tenths?|hundredths?))[\s-]*(of an? )?(ms|milliseconds?|secs?|seconds?|minutes?|mph|miles|km\/h|fps|degrees?|percent|inch|inches|out of)\b/i;
// Only the skill and mark names: no name, school, date, place, note or checklist words.
const aiPrompt = (type, marks) => `Skill: ${type === "throw" ? "catcher's throw to a base" : type === "frame" ? "catcher framing a pitch" : type === "block" ? "catcher blocking a pitch" : type === "transition" ? "catcher's glove-to-throw transition" : "hitting swing"}. The pictures are in order: ${marks.map((m, i) => `${i + 1}. ${m}`).join(", ")}.`;

// The reply is untrusted. Exactly the three fields, short plain text, and no measurement: the app times things, not the AI.
function cleanNotes(r) {
  const keys = ["good", "work", "drill"];
  if (!r || typeof r !== "object" || Array.isArray(r) || Object.keys(r).sort().join() !== [...keys].sort().join()) return null;
  const ok = (v) => typeof v === "string" && v.trim().length > 0 && v.length <= 600 && !/<[a-z!/]|\]\(|[*_`#]{2}|https?:/i.test(v) && !MEASURE.test(v);
  if (!keys.every((k) => ok(r[k]))) return null;
  return `Done well: ${r.good.trim()}\nWork on: ${r.work.trim()}\nDrill: ${r.drill.trim()}`;
}

// The picture that is sent: only what is inside the crop, with the covers painted solid, as a new JPEG with no metadata.
// Boxes are [left, top, width, height], 0-1 of the whole picture.
function stillToSend(source, crop, covers) {
  const W = source.width, H = source.height;
  const [cx, cy, cw, ch] = [crop[0] * W, crop[1] * H, Math.max(1, crop[2] * W), Math.max(1, crop[3] * H)].map(Math.round);
  const k = Math.min(1, SEND_EDGE / Math.max(cw, ch)), c = document.createElement("canvas"), g = c.getContext("2d");
  c.width = Math.max(1, Math.round(cw * k));
  c.height = Math.max(1, Math.round(ch * k));
  g.drawImage(source, cx, cy, cw, ch, 0, 0, c.width, c.height);
  g.fillStyle = "#000";
  for (const [x, y, w, h] of covers) {   // rounded outward, so no edge pixel of a face shows
    const l = Math.floor((x * W - cx) * k) - 1, t = Math.floor((y * H - cy) * k) - 1;
    g.fillRect(l, t, Math.ceil(((x + w) * W - cx) * k) + 1 - l, Math.ceil(((y + h) * H - cy) * k) + 1 - t);
  }
  return toJpeg(c, 0.85);
}

async function askNotes(type, shots, alive) {
  const parts = [{ text: aiPrompt(type, shots.map((s) => s.mark)) }];
  for (const s of shots) parts.push({ inlineData: { mimeType: "image/jpeg", data: (await blobToDataUrl(s.blob)).split(",")[1] } });
  const text = cleanNotes(await gemini(parts, { system: AI_SYSTEM, schema: AI_SCHEMA, timeout: 30000, alive }));
  if (!text) throw new AIError("Gemini's answer didn't make sense. Try again.");
  return text;
}

// The frames at the marks. Faces get a cover to start with only where the browser can find them (iPad Safari can't).
async function grabStills(clip, stage) {
  await stage.pause();
  const was = stage.at, shots = [];
  const finder = "FaceDetector" in window ? new window.FaceDetector() : null;
  for (const m of [...clip.marks].filter((m) => TYPES[clip.type].marks.includes(m.name)).sort((a, b) => a.t - b.t).slice(0, MAX_STILLS)) {
    await stage.seek(nearest(stage.frames, m.t));
    const v = stage.video, k = Math.min(1, 1600 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement("canvas");
    c.width = Math.round(v.videoWidth * k);
    c.height = Math.round(v.videoHeight * k);
    c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
    let covers = [];
    try {
      covers = (await finder?.detect(c) ?? []).map(({ boundingBox: b }) => {
        const x = clamp((b.x - b.width * 0.2) / c.width, 0, 1), y = clamp((b.y - b.height * 0.3) / c.height, 0, 1);
        return [x, y, Math.min(1 - x, (b.width * 1.4) / c.width), Math.min(1 - y, (b.height * 1.6) / c.height)];
      });
    } catch { /* no face finder here: the user covers them */ }
    shots.push({ mark: m.name, source: c, crop: [0, 0, 1, 1], covers });
  }
  await stage.seek(was);
  return shots;
}

function aiSheet(clip, stage, done) {
  sheet("AI notes", (close) => {
    const box = el("div", {}, el("p", { role: "status", textContent: "Getting the pictures…" }));
    let shots = [], at = 0, pick = 0;   // pick: 0 is the crop, 1.. a cover
    const here = () => box.isConnected;
    const step = (title, ...kids) => { const h = el("h3", { textContent: title, tabIndex: -1 }); fill(box, h, ...kids); h.focus(); };

    function edit() {
      const s = shots[at], canvas = el("canvas", { className: "still", width: s.source.width, height: s.source.height, role: "img", "aria-label": `Picture at ${s.mark}` });
      const rect = () => (pick ? s.covers[pick - 1] : s.crop);
      const paint = () => {
        const g = canvas.getContext("2d"), W = canvas.width, H = canvas.height, line = Math.max(W, H) / 200;
        g.drawImage(s.source, 0, 0);
        const [x, y, w, h] = s.crop;
        g.fillStyle = "rgb(0 0 0 / 0.65)";   // dimmed: left out
        const outside = new Path2D();
        outside.rect(0, 0, W, H); outside.rect(x * W, y * H, w * W, h * H);
        g.fill(outside, "evenodd");
        g.fillStyle = "#000";
        for (const [a, b, c, d] of s.covers) g.fillRect(a * W, b * H, c * W, d * H);
        const r = rect();
        for (const [color, width] of [["#000", line * 2], ["#FFD400", line]]) { g.strokeStyle = color; g.lineWidth = width; g.strokeRect(r[0] * W, r[1] * H, r[2] * W, r[3] * H); }
      };
      // Left, top, width, height as sliders: the keyboard and VoiceOver way to do what dragging does.
      const sliders = ["Left", "Top", "Width", "Height"].map((name, i) => {
        const out = el("output"), input = el("input", { type: "range", id: `box-${i}`, min: 0, max: 100, step: 1, oninput: () => {
          const r = rect();
          r[i] = Number(input.value) / 100;
          if (i < 2) r[i] = Math.min(r[i], 1 - r[i + 2]);
          else r[i] = clamp(r[i], 0.02, 1 - r[i - 2]);
          sync();
        } });
        return { row: el("div", { className: "field" }, el("label", { htmlFor: input.id }, name + " ", out), input), set() { input.value = Math.round(rect()[i] * 100); out.textContent = `${input.value}%`; input.setAttribute("aria-valuetext", out.textContent); } };
      });
      const sync = () => { sliders.forEach((x) => x.set()); paint(); };
      let from = null;
      const spot = (e) => { const r = canvas.getBoundingClientRect(); return [clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)]; };
      canvas.addEventListener("pointerdown", (e) => { if (e.button) return; canvas.setPointerCapture(e.pointerId); from = spot(e); });
      canvas.addEventListener("pointermove", (e) => {
        if (!from) return;
        const to = spot(e), w = Math.abs(to[0] - from[0]), h = Math.abs(to[1] - from[1]);
        if (w < 0.02 || h < 0.02) return;   // a tap moves nothing
        rect().splice(0, 4, Math.min(from[0], to[0]), Math.min(from[1], to[1]), w, h);
        sync();
      });
      for (const n of ["pointerup", "pointercancel"]) canvas.addEventListener(n, () => { from = null; });
      const redraw = () => keepFocus(edit);
      step(`Picture ${at + 1} of ${shots.length}: ${s.mark}`, canvas,
        chips("Box to change", [[0, "Player crop"], ...s.covers.map((_, i) => [i + 1, `Face cover ${i + 1}`])], pick, (v) => { pick = v; redraw(); }),
        el("div", { className: "row tight" }, btn("Add a face cover", () => { s.covers.push([0.45, 0.2, 0.1, 0.15]); pick = s.covers.length; redraw(); }, "", { disabled: s.covers.length >= 10 }),
          pick ? btn("Remove this cover", () => { s.covers.splice(pick - 1, 1); pick = 0; redraw(); }) : null),
        el("div", { className: "sliders" }, ...sliders.map((x) => x.row)),
        el("div", { className: "row" }, at ? btn("Previous picture", () => { at--; pick = 0; edit(); }) : null,
          at < shots.length - 1 ? btn("Next picture", () => { at++; pick = 0; edit(); }, "primary") : btn("See what will be sent", () => review(), "primary")));
      sync();
    }

    let making = false;
    async function review(problem = "") {
      if (making) return;   // a second tap
      making = true;
      let pictures;   // made once: what is shown here is what Send sends
      try { pictures = await Promise.all(shots.map(async (s) => ({ mark: s.mark, blob: await stillToSend(s.source, [...s.crop], s.covers.map((c) => [...c])) }))); }
      catch { return step("AI notes", el("p", { role: "alert", textContent: "Couldn't make the pictures." })); }
      finally { making = false; }
      if (!here()) return;
      const status = el("p", { role: "status", textContent: problem });
      const back = btn("Change the pictures", () => { at = pick = 0; edit(); });
      const send = btn("Send", async () => {
        send.disabled = back.disabled = true;
        status.textContent = "Asking Gemini…";
        let text;
        try { text = await askNotes(clip.type, pictures, here); }
        catch (e) {
          send.disabled = back.disabled = false;
          status.textContent = e instanceof AIError ? e.message : "Gemini had a problem. Try again.";
          return;
        }
        if (!here()) return;   // closed while waiting: dropped
        close();
        await done(text);
      }, "primary");
      step(shots.length === 1 ? "This picture goes to Google" : `These ${shots.length} pictures go to Google`,
        el("ul", { className: "tosend" }, ...pictures.map((s) => el("li", {}, el("img", { src: blobUrl(s.blob), alt: `Picture at ${s.mark}, as it will be sent` })))),
        el("p", { textContent: "Sent with them: the skill and mark names. Google may use what is sent to improve its products, and people may read it." }),
        status, el("div", { className: "row" }, send, back));
    }

    grabStills(clip, stage).then((list) => {
      if (!here()) return;
      shots = list;
      if (shots.length) edit();
      else step("No marks yet", el("p", { textContent: "Set a mark on this clip first." }));
    }).catch(() => { if (here()) step("AI notes", el("p", { role: "alert", textContent: "Couldn't get pictures from this video." })); });
    return [box];
  });
}

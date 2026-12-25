"use strict";
// Gemini key setup, copied from sushi/gemini.js (only the privacy line differs); the helpers are in ai.js. A grown-up saves their own key in Settings (or on the tour's last card); it stays in this
// phone's localStorage ("<APP_ID>:geminiKey"), never in a backup or export, and is sent only in the
// x-goog-api-key header, never in a URL. Features come later: when hasAI(), call gemini(parts, opts).
// Without a key this app never contacts Google.

// Tried in order. Each model has its own capacity and its own free daily limit, so when one is overloaded (503), out of
// quota (429) or retired (404) the next is asked straight away (the cookbook project's approach, which works on the free tier).
const GEMINI_MODELS = ["gemini-3.1-flash-lite", "gemini-3.5-flash", "gemini-3-flash-preview", "gemini-2.5-flash", "gemini-2.5-flash-lite"];
const GEMINI_API = "https://generativelanguage.googleapis.com/v1beta/models";
const aiKey = () => lsGet("geminiKey") || "";
const hasAI = () => aiKey() !== "";
const validKeyShape = (k) => /^[A-Za-z0-9_.-]{20,200}$/.test(k);

class AIError extends Error {}   // message is safe to show

function aiStatusError(status) {
  return new AIError(status === 404 ? "This app's Gemini model is no longer available. Ask for an app update."
    : [400, 401, 403].includes(status) ? "The Gemini key didn't work. Check it in Settings."
    : status === 429 ? "Gemini is busy, or the key's limit is used up. Try again later."
    : status >= 500 ? "Google's Gemini servers are busy right now. Try again in a minute." : "Gemini had a problem. Try again.");
}

// One request to Gemini; resolves the reply text, or the parsed JSON when a schema is given. Throws AIError.
// timeout: per model. A model that is slow (timeout), busy, out of quota or retired hands over to the next, until
// the whole call has used 2.5 x timeout. alive(): false once the screen that asked is gone, which stops any further sending.
async function gemini(parts, { schema, system, key = aiKey(), timeout = 20000, alive = () => true } = {}) {
  if (!key) throw new AIError("Add a Gemini key in Settings first.");
  if (!navigator.onLine) throw new AIError("You're offline. Try again with internet.");
  const deadline = Date.now() + timeout * 2.5;
  let res = null;
  for (const model of GEMINI_MODELS) {
    const left = deadline - Date.now();
    if (left < 2000 || !alive()) break;
    try {
      res = await fetch(`${GEMINI_API}/${model}:generateContent`, {
        method: "POST", signal: AbortSignal.timeout(Math.min(timeout, left)), referrerPolicy: "no-referrer",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [{ parts }],
          ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
          ...(schema ? { generationConfig: { responseMimeType: "application/json", responseSchema: schema } } : {})
        })
      });
    } catch (e) {
      if (e.name !== "TimeoutError") throw new AIError("Couldn't reach Gemini. Check the internet.");
      res = null;   // this model was too slow: next model
      continue;
    }
    if (!(res.status >= 500 || res.status === 429 || res.status === 404)) break;   // busy, out of quota, retired: next model
  }
  if (!res) throw new AIError("Gemini took too long. Try again.");
  if (!res.ok) throw aiStatusError(res.status);
  const body = await res.json().catch(() => null);
  const text = (body?.candidates?.[0]?.content?.parts ?? []).map((x) => (typeof x.text === "string" ? x.text : "")).join("");
  if (!text) throw new AIError("Gemini didn't answer. Try again.");
  if (!schema) return text;
  try { return JSON.parse(text); } catch { throw new AIError("Gemini's answer didn't make sense. Try again."); }
}

// Checks the key works (a free list of models, so it never depends on one model existing). Throws AIError.
async function testKey(key) {
  if (!navigator.onLine) throw new AIError("You're offline. Try again with internet.");
  let res;
  try {
    res = await fetch(`${GEMINI_API}?pageSize=1`, { headers: { "x-goog-api-key": key }, cache: "no-store", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(15000) });
  } catch { throw new AIError("Couldn't reach Gemini. Check the internet."); }
  if (!res.ok) throw aiStatusError(res.status);
}

// The "Gemini helpers" box in Settings (#ai-box). The key is saved only after testKey works, then shown as "…last 4".
function drawAIBox() {
  document.dispatchEvent(new Event("ai-key-changed"));   // app.js shows or hides the helpers
  const box = document.getElementById("ai-box");
  if (!box) return;
  const h = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(Boolean)); return e; };
  const status = h("p", { role: "status" });
  const k = aiKey();
  const help = h("details", {}, h("summary", { textContent: "How to get a key" }),
    h("ol", {}, ...["Open Google AI Studio (the link above) and sign in with a Google account.",
      "Tap Get API key, then Create API key.", "Copy the whole key, paste it here, then tap Save key.",
      "Free keys may let Google use what's sent to improve its products. A paid key with a budget limit doesn't.",
      "In Google AI Studio or Google Cloud, limit the key to the Gemini API and set a budget alert, so a lost phone can't run up costs."]
      .map((t) => h("li", { textContent: t }))));
  const intro = h("p", { textContent: "When you use Gemini, the words you type and the names of the lists are sent to Google. More like these also sends what is in that list. Your photos, notes, memories, people and location are never sent. Without a key, nothing is sent." });
  if (k) {
    const remove = h("button", { type: "button", textContent: "Remove key" });
    remove.onclick = async () => {
      if (!(await confirmBox("Remove the Gemini key? The Gemini helpers turn off on this phone.", "Remove key", "Keep it"))) return;
      localStorage.removeItem(LS_PREFIX + "geminiKey"); drawAIBox();
    };
    box.replaceChildren(intro, h("p", { className: "strong", textContent: `Key saved, ending in …${k.slice(-4)}. Gemini helpers are on.` }), h("div", { className: "row" }, remove), status, help);
    return;
  }
  const input = h("input", { type: "password", id: "ai-key", name: "gemini-key", autocomplete: "off", spellcheck: false, autocapitalize: "off", placeholder: "Paste your key" });
  const save = h("button", { type: "button", className: "primary", textContent: "Save key" });
  save.onclick = async () => {
    const key = input.value.trim();
    if (!validKeyShape(key)) { status.textContent = "That doesn't look like a Gemini key. Copy the whole key from Google AI Studio."; return; }
    save.disabled = true; status.textContent = "Checking the key…";
    try { await testKey(key); } catch (e) { status.textContent = e instanceof AIError ? e.message : "Gemini had a problem. Try again."; save.disabled = false; return; }
    lsSet("geminiKey", key); drawAIBox();
  };
  const link = h("p", {}, h("a", { href: "https://aistudio.google.com/apikey", target: "_blank", rel: "noopener noreferrer", textContent: "Get a free key from Google AI Studio" }));
  box.replaceChildren(intro, link, h("label", { htmlFor: "ai-key", textContent: "Gemini key" }), input, h("div", { className: "row" }, save), status, help);
}
drawAIBox();

// Last card of the first-open tour (shell's showTour): the Settings key box moves into the card and goes
// back when the tour closes, so there is one key form (same checks, same ids and styles). No card once a key is saved.
function keyTourCard() {
  const box = document.getElementById("ai-box");
  if (!box || hasAI()) return null;
  const parent = box.parentNode, next = box.nextSibling;
  const body = document.createElement("div");
  body.append(box);
  return {
    title: "Turn on Gemini helpers",
    text: "Optional. Not now? Tap Done, and add a key any time in Settings.",
    body,
    onClose: () => parent.insertBefore(box, next?.parentNode === parent ? next : null)
  };
}

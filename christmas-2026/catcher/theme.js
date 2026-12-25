// The look, set before the first paint: Light / Auto / Dark (Light until chosen) and the ink color, both picked in Settings
// and kept on this iPad only (localStorage), never in the backup. The colors themselves are in style.css.
const INKS = { blue: "Blue", navy: "Navy", black: "Black", green: "Green", purple: "Purple", brown: "Brown" };
const stored = (k) => { try { return localStorage.getItem(APP_ID + ":" + k); } catch { return null; } };   // storage blocked
const wornInk = () => { const v = stored("ink"); return v !== null && Object.hasOwn(INKS, v) ? v : "blue"; };
function applyTheme(choice = stored("theme") ?? "light") {   // never chosen: Light (user, 2026-12-16)
  const night = choice === "dark" || (choice === "auto" && matchMedia("(prefers-color-scheme: dark)").matches), root = document.documentElement;
  root.dataset.night = night ? "1" : "0";
  root.dataset.ink = wornInk();
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => { m.content = night ? "#2B211B" : "#CBA276"; });   // the status bar
}
applyTheme();
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => applyTheme());

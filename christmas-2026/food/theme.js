// Light / Auto / Dark (Light until chosen), chosen in Settings. Runs in <head> so a chosen look never flashes the other.
// Kept on this phone only (localStorage), never in the backup.
const THEME_COLORS = { light: "#C4EAD8", dark: "#1D1A63" };
// The status bar takes the color the screen says it has (--bar in style.css).
function paintBar() {
  const color = document.body && getComputedStyle(document.body).getPropertyValue("--bar").trim();
  if (color) document.querySelectorAll('meta[name="theme-color"]').forEach((m) => { m.content = color.startsWith("var") ? m.content : color; });
}
function applyTheme(choice = localStorage.getItem(APP_ID + ":theme") ?? "light") { // never chosen: Light (user, 2026-12-16)
  const forced = choice === "light" || choice === "dark" ? choice : null;
  if (forced) document.documentElement.dataset.theme = forced; else delete document.documentElement.dataset.theme;
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    m.content = THEME_COLORS[forced ?? (m.media.includes("dark") ? "dark" : "light")];
  });
}
try { applyTheme(); } catch { applyTheme("light"); /* storage blocked */ }

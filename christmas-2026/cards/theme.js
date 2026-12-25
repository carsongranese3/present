// Light / Auto / Dark (Light until chosen), chosen on Backup & settings. Runs in <head> so a chosen look never flashes the other.
// Kept on this phone only (localStorage), never in the backup.
const THEME_COLORS = { light: "#FFD91F", dark: "#16204A" };
function applyTheme(choice = localStorage.getItem(APP_ID + ":theme") ?? "light") { // never chosen: Light (user, 2026-12-16)
  const forced = choice === "light" || choice === "dark" ? choice : null;
  if (forced) document.documentElement.dataset.theme = forced; else delete document.documentElement.dataset.theme;
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    m.content = THEME_COLORS[forced ?? (m.media.includes("dark") ? "dark" : "light")];
  });
}
applyTheme();

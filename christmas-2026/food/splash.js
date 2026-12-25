// Loading screen (#splash in index.html, look in splash.css). Runs in <head>, so it is up from the first paint.
// It leaves once its animation has played and the first page is drawn. The same file in every gift.
(() => {
  const installed = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  if (!installed || performance.getEntriesByType("navigation")[0]?.type === "reload") return;   // a browser tab only installs
  const root = document.documentElement, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  root.classList.add("splash");
  document.addEventListener("DOMContentLoaded", async () => {
    const box = document.getElementById("splash"), app = document.getElementById("app");
    const drawn = new Promise((r) => {
      const look = () => { if (app.childElementCount || app.hidden) r(); };   // hidden: the can't-save screen
      new MutationObserver(look).observe(app, { childList: true, attributes: true });
      look();
    });
    const played = Promise.allSettled(box.getAnimations({ subtree: true }).map((a) => a.finished));
    // at least 0.9 s, so it never just flashes (Reduce Motion has no animation); at most 5 s, so nobody is stuck on it
    await Promise.race([Promise.all([played, drawn, wait(900)]).then(() => wait(200)), wait(5000)]);
    root.classList.add("splash-out");
    await wait(250);
    box.remove();
    root.classList.remove("splash", "splash-out");
  });
})();

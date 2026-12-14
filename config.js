// Single place for site-wide settings. Loaded first (not deferred) on every page.
// To move the API to a custom domain, change only this line.
window.NB_API = "https://netibharatam-api.vmadhu430.workers.dev";

// Avoid an English-then-Telugu/Hindi flash on refresh: hide the page for a
// moment until page.js applies the saved language (with a safety timeout).
(() => {
  try {
    const saved = localStorage.getItem("netibharatam-language");
    if (saved === "te" || saved === "hi") {
      const root = document.documentElement;
      root.lang = saved;
      root.classList.add("nb-lang-pending");
      setTimeout(() => root.classList.remove("nb-lang-pending"), 1500);
    }
  } catch (error) { /* Storage can be unavailable; English is shown then. */ }
})();

// Trending ticker speed: the scroll time is based on the headline strip's real
// width, so it moves at the same comfortable reading speed on every page,
// whether it holds 12 headlines or 120. Tap or keyboard focus pauses it.
window.NBTickerFit = (track) => {
  requestAnimationFrame(() => {
    const loopWidth = track.scrollWidth / 2; // the strip holds two copies
    const pixelsPerSecond = window.matchMedia("(max-width:700px)").matches ? 30 : 40;
    track.style.setProperty("--nb-ticker-duration", Math.max(30, Math.round(loopWidth / pixelsPerSecond)) + "s");
  });
};
// Touch screens: the first tap on the moving strip pauses it (instead of opening
// a headline); the next tap opens the headline. Tapping elsewhere resumes it.
let nbTickerSwallowClick = false;
document.addEventListener("pointerdown", (event) => {
  const ticker = event.target.closest && event.target.closest(".trending-text");
  document.querySelectorAll(".trending-text.is-paused").forEach((el) => { if (el !== ticker) el.classList.remove("is-paused"); });
  if (ticker && event.pointerType !== "mouse" && !ticker.classList.contains("is-paused")) {
    ticker.classList.add("is-paused");
    nbTickerSwallowClick = true;
  }
});
document.addEventListener("click", (event) => {
  if (nbTickerSwallowClick) { nbTickerSwallowClick = false; if (event.target.closest(".trending-text")) event.preventDefault(); }
}, true);

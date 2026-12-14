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

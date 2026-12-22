// Opstra's strategy page does not update its prices on its own; a page load
// fetches fresh ones. So, on an open strategy during NSE hours, this script
// reads Total P&L ~8 s after the page loads, sends it to NetiBharatam if it
// changed, and reloads the page a minute later. It never reloads while you
// are working in the tab (any click or key press in the last 3 minutes), and
// stops reloading on any page without a strategy (login, home, other pages).
// Sleep is handled by itself: after the laptop wakes, the pending reload runs.
(function () {
  "use strict";
  const READ_DELAY_MS = 8000;
  const RELOAD_EVERY_MS = 60000;
  const QUIET_MS = 3 * 60000;
  const SENT_KEY = "nbOpstraLastSent";
  let lastInputAt = 0;
  for (const type of ["keydown", "mousedown", "wheel", "touchstart"]) {
    window.addEventListener(type, () => { lastInputAt = Date.now(); }, { capture: true, passive: true });
  }

  function notice(text) {
    let box = document.getElementById("nb-opstra-notice");
    if (!text) { box?.remove(); return; }
    if (!box) {
      box = document.createElement("div");
      box.id = "nb-opstra-notice";
      box.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:2147483647;max-width:320px;padding:12px 14px;border-radius:10px;background:#a12e2e;color:#fff;font:600 14px/1.4 system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.25)";
      document.documentElement.append(box);
    }
    box.textContent = text;
  }
  function status(statusText) {
    chrome.runtime.sendMessage({ type: "opstra-status", status: statusText }, () => void chrome.runtime.lastError);
  }
  function looksLoggedOut(text) {
    return /\b(log\s?in|sign\s?in)\b/i.test(text) && /\b(password|otp|mobile|email|ucc|client\s?id)\b/i.test(text);
  }
  function scheduleReload() {
    setTimeout(function tryReload() {
      if (!window.NBOpstra.nseMarketOpen()) return;
      if (Date.now() - lastInputAt < QUIET_MS) { setTimeout(tryReload, 30000); return; }
      location.reload();
    }, RELOAD_EVERY_MS);
  }
  function check() {
    if (!window.NBOpstra.nseMarketOpen()) return;
    const text = document.body ? document.body.innerText : "";
    const reading = window.NBOpstra.parseOpstraText(text);
    if (reading.total_pnl === null || !reading.underlying || !reading.expiry_month) {
      if (looksLoggedOut(text) || /sso\.|signin\./.test(location.hostname)) {
        notice("NetiBharatam: Opstra is logged out. Please log in and open the strategy so the live P&L keeps updating.");
        status("login_needed");
      }
      return;   // not a strategy page: no reload loop
    }
    notice("");
    scheduleReload();
    const valueKey = [reading.underlying, reading.expiry_month, reading.total_pnl].join("|");
    if (sessionStorage.getItem(SENT_KEY) === valueKey) return;
    chrome.runtime.sendMessage({ type: "opstra-pnl", reading }, response => {
      if (chrome.runtime.lastError) return;
      if (response && response.ok) sessionStorage.setItem(SENT_KEY, valueKey);
    });
  }
  setTimeout(check, READ_DELAY_MS);
})();

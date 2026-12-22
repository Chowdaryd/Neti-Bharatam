// Every minute during NSE hours, read the open strategy's Total P&L and hand it
// to the background worker. Only a changed value is sent to NetiBharatam.
// After the laptop sleeps (or Opstra's numbers stop moving), the tab reloads
// itself; if Opstra then asks to log in, a clear notice is shown.
(function () {
  "use strict";
  const TICK_MS = 60000;
  const STALE_MS = 15 * 60000;      // numbers unchanged this long during market hours -> reload
  const WAKE_GAP_MS = 3 * 60000;    // timers paused this long -> the laptop was asleep
  const RELOAD_KEY = "nbOpstraLastReload";
  let lastSent = "", lastValueKey = "", lastValueChangeAt = Date.now(), lastTickAt = Date.now();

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
  function reloadOnce(reason) {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
    if (Date.now() - last < STALE_MS) return;   // never more than one reload per 15 minutes
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
    chrome.runtime.sendMessage({ type: "opstra-status", status: "reloading", reason }, () => void chrome.runtime.lastError);
    location.reload();
  }
  function looksLoggedOut(text) {
    return /\b(log\s?in|sign\s?in)\b/i.test(text) && /\b(password|otp|mobile|email|client\s?id)\b/i.test(text);
  }
  function check() {
    const now = Date.now();
    const slept = now - lastTickAt > WAKE_GAP_MS;
    lastTickAt = now;
    if (!window.NBOpstra.nseMarketOpen()) return;
    if (slept) { reloadOnce("woke from sleep"); return; }
    const text = document.body ? document.body.innerText : "";
    const reading = window.NBOpstra.parseOpstraText(text);
    if (reading.total_pnl === null || !reading.underlying) {
      if (looksLoggedOut(text)) {
        notice("NetiBharatam: Opstra is logged out. Please log in and open the strategy so the live P&L keeps updating.");
        chrome.runtime.sendMessage({ type: "opstra-status", status: "login_needed" }, () => void chrome.runtime.lastError);
      }
      return;
    }
    notice("");
    const valueKey = [reading.underlying, reading.expiry_month, reading.total_pnl].join("|");
    if (valueKey !== lastValueKey) { lastValueKey = valueKey; lastValueChangeAt = now; }
    else if (now - lastValueChangeAt > STALE_MS) { reloadOnce("numbers stopped changing"); return; }
    if (valueKey === lastSent) return;
    chrome.runtime.sendMessage({ type: "opstra-pnl", reading }, response => {
      if (chrome.runtime.lastError) return;
      if (response && response.ok) lastSent = valueKey;
    });
  }
  setTimeout(check, 5000);
  setInterval(check, TICK_MS);
  // Waking the laptop or switching back to the tab checks straight away.
  document.addEventListener("visibilitychange", () => { if (!document.hidden) setTimeout(check, 2000); });
  window.addEventListener("online", () => setTimeout(check, 2000));
})();

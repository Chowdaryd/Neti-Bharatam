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
  const RESEND_MS = 5 * 60000;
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
    // Opstra's home page when logged out shows "LOGIN/SIGN UP" in the header.
    return /login\s*\/\s*sign\s*up/i.test(text) ||
      (/\b(log\s?in|sign\s?in)\b/i.test(text) && /\b(password|otp|mobile|email|ucc|client\s?id)\b/i.test(text));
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
    // Skip a repeat only for 5 minutes. If two computers take turns, the
    // other one may have sent a different value meanwhile, so the value is
    // re-sent now and then (the Worker writes nothing when it is unchanged).
    const last = JSON.parse(sessionStorage.getItem(SENT_KEY) || "{}");
    if (last.key === valueKey && Date.now() - last.at < RESEND_MS) return;
    chrome.runtime.sendMessage({ type: "opstra-pnl", reading }, response => {
      if (chrome.runtime.lastError) return;
      if (response && response.ok) sessionStorage.setItem(SENT_KEY, JSON.stringify({ key: valueKey, at: Date.now() }));
    });
  }
  // "Send now" button on a strategy page: one reading at any time of day
  // (automatic sends stay within market hours). Shows the site's answer.
  function sendNowButton() {
    const reading = window.NBOpstra.parseOpstraText(document.body ? document.body.innerText : "");
    if (reading.total_pnl === null || !reading.underlying || !reading.expiry_month) return;
    if (document.getElementById("nb-opstra-send")) return;
    const button = document.createElement("button");
    button.id = "nb-opstra-send";
    button.type = "button";
    button.textContent = "Send P&L to NetiBharatam";
    button.style.cssText = "position:fixed;left:16px;bottom:16px;z-index:2147483647;padding:8px 12px;border:0;border-radius:8px;background:#0f6b78;color:#fff;font:600 13px system-ui,sans-serif;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.2)";
    button.addEventListener("click", () => {
      const now = window.NBOpstra.parseOpstraText(document.body.innerText);
      if (now.total_pnl === null) { button.textContent = "Could not read Total PNL"; return; }
      button.disabled = true;
      button.textContent = "Sending…";
      chrome.runtime.sendMessage({ type: "opstra-pnl", reading: now }, response => {
        button.disabled = false;
        const err = chrome.runtime.lastError;
        const data = response && response.data || {};
        if (!err && response && response.ok && data.thread_title) {
          button.textContent = (data.updated ? "Sent ₹" : "Already ₹") + now.total_pnl.toLocaleString("en-IN") + " → " + data.thread_title;
        } else {
          button.textContent = "Not sent: " + (err ? err.message : (data.error || data.status || (response && response.error) || "no answer"));
        }
      });
    });
    document.documentElement.append(button);
  }
  setTimeout(check, READ_DELAY_MS);
  setTimeout(sendNowButton, READ_DELAY_MS);
})();

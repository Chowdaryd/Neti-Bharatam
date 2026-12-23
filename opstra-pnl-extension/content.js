// Opstra's strategy page does not update its prices on its own; a page load
// fetches fresh ones. So, on an open strategy during NSE hours, this script
// reads Total P&L ~8 s after the page loads, sends it to NetiBharatam if it
// changed, and reloads the page a minute later. It never reloads while you
// are working in the tab (any click or key press in the last 3 minutes), and
// stops reloading on any page without a strategy (login, home, other pages).
// Sleep is handled by itself: after the laptop wakes, the pending reload runs.
// The Options Portfolio page (one tab for all trades) is handled further down.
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

  // ---- Options Portfolio page: one tab for every open trade ---------------
  // Trades can sit in Opstra's REAL PORTFOLIO or PAPER PORTFOLIO. Both are read
  // from Opstra's own portfolio data (the same request its REFRESH button
  // makes), so neither view has to be opened. Only open trades are sent; the
  // overall "Portfolio P&L" is never sent. If that data cannot be read, the
  // rows on screen are used instead: each collapsed row shows underlying, date,
  // spot, strategy name, a green (open) or red (closed) dot and that trade's
  // P&L. Reloading this page shows a blank page, so the tab is never reloaded
  // here (a blank page goes via Home -> Portfolio instead).
  const PORTFOLIO_SENT_KEY = "nbOpstraPortfolioSent";
  const GO_PORTFOLIO_KEY = "nbOpstraGoPortfolio";
  const onPortfolio = () => /\/strategy-builder\/portfolio\/?$/.test(location.pathname);
  function portfolioRows() {
    const seen = new Set(), rows = [];
    for (const dot of document.querySelectorAll("i.fa-circle")) {
      if (dot.offsetParent === null) continue;
      let el = dot;
      for (let k = 0; k < 8 && el; k++) {
        el = el.parentElement;
        if (el && /\d{1,2}-[A-Za-z]{3}-\d{4}/.test(el.innerText)) break;
      }
      if (!el || seen.has(el) || (el.innerText.match(/₹/g) || []).length !== 1) continue;
      seen.add(el);
      const reading = window.NBOpstra.parsePortfolioRowText(el.innerText);
      if (reading) rows.push({ ...reading, open: /\bgreen-icon\b/.test(dot.className) });
    }
    return rows;
  }
  const PORTFOLIOS = ["real", "paper"];
  let opstraUser = "";
  async function portfolioData(retried) {
    if (!opstraUser) {
      const session = await fetch("/api/session/", { credentials: "include" }).then(r => r.ok ? r.json() : null).catch(() => null);
      opstraUser = session && typeof session.sub === "string" ? session.sub : "";
      if (!opstraUser) return null;
    }
    const rows = [];
    let read = 0, realRead = false;
    for (const portfolio of PORTFOLIOS) {
      const json = await fetch("/api/free/strategybuilder/portfolio/" + portfolio + "&" + encodeURIComponent(opstraUser), { credentials: "include" })
        .then(r => r.ok ? r.json() : null).catch(() => null);
      if (!json || !Array.isArray(json.data)) continue;
      read++;
      if (portfolio === "real") realRead = true;
      rows.push(...window.NBOpstra.parsePortfolioJson(json, portfolio));
    }
    // Paper answered but Real did not: a Paper trade could take the thread of a
    // Real trade of the same month, so send nothing now; the next minute retries.
    if (read && !realRead) return "real_missing";
    if (!read) {
      // Logged out, or logged in again as someone else: look the user up again (once).
      const hadUser = !!opstraUser;
      opstraUser = "";
      return hadUser && !retried ? portfolioData(true) : null;
    }
    return rows;
  }
  function sendReading(reading) {
    return new Promise(resolve => chrome.runtime.sendMessage({ type: "opstra-pnl", reading }, response => {
      if (chrome.runtime.lastError) resolve({ ok: false, error: chrome.runtime.lastError.message });
      else resolve(response || { ok: false, error: "no answer" });
    }));
  }
  const PORTFOLIO_LABEL = { real: "Real", paper: "Paper", screen: "On screen" };
  async function sendPortfolio(force) {
    const sent = JSON.parse(sessionStorage.getItem(PORTFOLIO_SENT_KEY) || "{}");
    const results = [];
    const data = await portfolioData();
    if (data === "real_missing") return ["Real portfolio did not load, so nothing was sent. Trying again in a minute."];
    const rows = data || portfolioRows().map(row => ({ ...row, portfolio: "screen" }));
    const taken = {};   // one trade per thread: Real first, then Paper
    for (const row of rows) {
      const label = PORTFOLIO_LABEL[row.portfolio] + " · " + row.name;
      if (!row.open) { results.push(label + ": closed, skipped"); continue; }
      if (!row.expiry_month) { results.push(label + ": no month in the name, skipped"); continue; }
      const thread = row.underlying + "|" + row.expiry_month;
      if (taken[thread]) { results.push(label + ": skipped, " + taken[thread] + " already sends to this month's thread"); continue; }
      taken[thread] = label;
      const valueKey = [row.underlying, row.expiry_month, row.total_pnl].join("|");
      const sentKey = row.portfolio + ":" + row.name;
      const last = sent[sentKey];
      if (!force && last && last.key === valueKey && Date.now() - last.at < RESEND_MS) continue;
      const response = await sendReading({ underlying: row.underlying, expiry_month: row.expiry_month, total_pnl: row.total_pnl });
      const data = response.data || {};
      if (response.ok) sent[sentKey] = { key: valueKey, at: Date.now() };
      results.push(label + ": " + (response.ok && data.thread_title ? "₹" + row.total_pnl.toLocaleString("en-IN") + " → " + data.thread_title
        : "not sent (" + (data.error || data.status || response.error || "error") + ")"));
    }
    sessionStorage.setItem(PORTFOLIO_SENT_KEY, JSON.stringify(sent));
    return results;
  }
  function clickRefresh() {
    const button = [...document.querySelectorAll("button")].find(b => b.innerText.trim().toUpperCase() === "REFRESH" && !b.disabled);
    if (button) button.click();
    return !!button;
  }
  async function portfolioTick() {
    if (!onPortfolio() || !window.NBOpstra.nseMarketOpen()) return;
    const text = document.body ? document.body.innerText : "";
    if (!/Options Portfolio/i.test(text)) {
      if (looksLoggedOut(text)) { notice("NetiBharatam: Opstra is logged out. Please log in and open Portfolio so the live P&L keeps updating."); status("login_needed"); return; }
      // Opstra shows a blank page when /portfolio is loaded directly: go Home, then click Portfolio.
      const last = Number(sessionStorage.getItem(GO_PORTFOLIO_KEY + "At") || 0);
      if (Date.now() - last > 10 * 60000) {
        sessionStorage.setItem(GO_PORTFOLIO_KEY, "1");
        sessionStorage.setItem(GO_PORTFOLIO_KEY + "At", String(Date.now()));
        location.assign("/");
      }
      return;
    }
    notice("");
    if (Date.now() - lastInputAt >= QUIET_MS && clickRefresh()) await new Promise(r => setTimeout(r, 6000));
    await sendPortfolio(false);
  }
  function clickPortfolioLink() {
    const link = [...document.querySelectorAll("a")].find(a => /\/strategy-builder\/portfolio\/?$/.test(a.getAttribute("href") || "") || a.innerText.trim().toUpperCase() === "PORTFOLIO");
    if (link) link.click();
    return !!link;
  }
  function goPortfolioFromHome() {
    if (sessionStorage.getItem(GO_PORTFOLIO_KEY) !== "1" || onPortfolio()) return;
    sessionStorage.removeItem(GO_PORTFOLIO_KEY);
    clickPortfolioLink();
  }
  // Remembered while the Portfolio page is in use. If Opstra logs out and,
  // after the login, the tab lands on Home, go back to Portfolio by itself
  // during market hours (not while someone is using the tab).
  const PORTFOLIO_MODE_KEY = "nbOpstraPortfolioMode";
  const onHome = () => location.pathname === "/" || location.pathname === "";
  let lastHomeReturnAt = 0;
  function backToPortfolio() {
    if (onPortfolio()) { if (/Options Portfolio/i.test(document.body ? document.body.innerText : "")) localStorage.setItem(PORTFOLIO_MODE_KEY, "1"); return; }
    if (localStorage.getItem(PORTFOLIO_MODE_KEY) !== "1" || !onHome() || !window.NBOpstra.nseMarketOpen()) return;
    const text = document.body ? document.body.innerText : "";
    if (looksLoggedOut(text)) {
      notice("NetiBharatam: Opstra is logged out. Please log in; the extension then opens Portfolio and carries on by itself.");
      status("login_needed");
      return;
    }
    notice("");
    if (Date.now() - lastInputAt < QUIET_MS || Date.now() - lastHomeReturnAt < 2 * 60000) return;
    lastHomeReturnAt = Date.now();
    clickPortfolioLink();
  }
  function portfolioButton() {
    if (!onPortfolio()) { document.getElementById("nb-opstra-send-all")?.remove(); return; }
    if (document.getElementById("nb-opstra-send-all") || !/Options Portfolio/i.test(document.body ? document.body.innerText : "")) return;
    const button = document.createElement("button");
    button.id = "nb-opstra-send-all";
    button.type = "button";
    button.textContent = "Send all P&L to NetiBharatam";
    button.style.cssText = "position:fixed;left:16px;bottom:16px;z-index:2147483647;max-width:520px;padding:8px 12px;border:0;border-radius:8px;background:#0f6b78;color:#fff;font:600 13px system-ui,sans-serif;cursor:pointer;text-align:left;white-space:pre-line;box-shadow:0 4px 14px rgba(0,0,0,.2)";
    button.addEventListener("click", async () => {
      button.disabled = true;
      button.textContent = "Sending…";
      const results = await sendPortfolio(true);
      button.disabled = false;
      button.textContent = results.length ? results.join("\n") : "No open trades found in Real or Paper portfolio";
    });
    document.documentElement.append(button);
  }

  setTimeout(check, READ_DELAY_MS);
  setTimeout(sendNowButton, READ_DELAY_MS);
  setTimeout(goPortfolioFromHome, 5000);
  setTimeout(() => { backToPortfolio(); portfolioButton(); portfolioTick(); }, READ_DELAY_MS);
  // The portfolio page is a single-page app: keep checking without reloading.
  setInterval(() => { backToPortfolio(); portfolioButton(); portfolioTick(); }, RELOAD_EVERY_MS);
})();

// Reads Opstra's own strategy summary from the page text. Pure function so it
// can be tested without a browser: parseOpstraText(document.body.innerText).
(function (root) {
  "use strict";
  // A money value as Opstra prints it: "+14,654", "₹ +11,544 (6.40%)", "−2,430".
  const VALUE = "[+\\-−–]?\\s*₹?\\s*[+\\-−–]?\\s*[0-9][0-9,]*(?:\\.\\d+)?";
  const VALUE_LINE = new RegExp("^(" + VALUE + ")(?:\\s*\\([^)]*\\))?$");
  const INLINE = new RegExp("^total\\s*(?:p\\s*&\\s*l|pnl)\\s*[:\\-]?\\s*(" + VALUE + ")(?:\\s*\\([^)]*\\))?$", "i");
  const LABEL = /^total\s*(?:p\s*&\s*l|pnl)$/i;
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function toNumber(text) {
    const raw = String(text).replace(/[−–]/g, "-");
    const negative = /-/.test(raw);
    const value = Number(raw.replace(/[^0-9.]/g, ""));
    return Number.isFinite(value) ? (negative ? -value : value) : null;
  }
  function parseOpstraText(text) {
    const lines = String(text || "").split(/\n+/).map(line => line.trim()).filter(Boolean);
    // Strategy summary: "Total PNL" (or "Total P&L") then its value, or both on
    // one line. A table header "Total P&L" followed by "Unbooked" is skipped.
    let totalPnl = null;
    for (let i = 0; i < lines.length && totalPnl === null; i++) {
      const inline = lines[i].match(INLINE);
      if (inline) totalPnl = toNumber(inline[1]);
      else if (LABEL.test(lines[i]) && i + 1 < lines.length) {
        const next = lines[i + 1].match(VALUE_LINE);
        if (next) totalPnl = toNumber(next[1]);
      }
    }
    const joined = lines.join("\n");
    const underlyingMatch = joined.match(/\b(BANKNIFTY|NIFTY|SENSEX)\b(?=\s+IV Chart|[\s\n]+[0-9][0-9,]*\.\d+)/);
    // Leg rows: "25JAN2027 23500PE" (strategy builder) or "25th Jan 23500 PE"
    // (drafts). The most common month is the expiry.
    const counts = {};
    for (const m of joined.matchAll(/\b\d{1,2}\s*(?:st|nd|rd|th)?\s*(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s*(?:\d{4}|\d{2})?\s+\d{4,6}\s*(?:CE|PE)\b/gi)) {
      const month = MONTHS.find(x => x.toLowerCase() === m[1].slice(0, 3).toLowerCase());
      counts[month] = (counts[month] || 0) + 1;
    }
    const expiryMonth = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || null;
    return { total_pnl: totalPnl, underlying: underlyingMatch ? underlyingMatch[1].toUpperCase() : null, expiry_month: expiryMonth };
  }
  function nseMarketOpen(date = new Date()) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date).map(p => [p.type, p.value]));
    if (!["Mon", "Tue", "Wed", "Thu", "Fri"].includes(parts.weekday)) return false;
    const minutes = Number(parts.hour) * 60 + Number(parts.minute);
    return minutes >= 555 && minutes <= 935;
  }
  // Month named in a strategy name: "Nifty-January" -> Jan, "Nifty-Feb" -> Feb.
  function monthFromName(name) {
    const words = String(name || "").split(/[^A-Za-z]+/).filter(Boolean).map(w => w.toLowerCase());
    const FULL = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
    const found = new Set();
    for (const word of words) {
      const index = FULL.findIndex((full, i) => word === full || word === MONTHS[i].toLowerCase() || (i === 8 && word === "sept"));
      if (index >= 0) found.add(MONTHS[index]);
    }
    return found.size === 1 ? [...found][0] : null;
  }
  // One collapsed row of Opstra's Options Portfolio, as its innerText:
  // "NIFTY / 08-Dec-2026 11:44 / 25663 (-0.42%) / Nifty-January / ₹ +15704.00".
  // The month comes from the strategy name, or from the legs if those are given.
  function parsePortfolioRowText(text, legsText = "") {
    const lines = String(text || "").split(/\n+/).map(line => line.trim()).filter(Boolean);
    const underlyingIndex = lines.findIndex(line => /^(BANKNIFTY|NIFTY|SENSEX)$/.test(line));
    const dateIndex = lines.findIndex(line => /^\d{1,2}-[A-Za-z]{3}-\d{4}(?:\s+\d{1,2}:\d{2})?$/.test(line));
    const pnlIndex = lines.findIndex(line => /^₹/.test(line));
    if (underlyingIndex < 0 || dateIndex < 0 || pnlIndex < 0) return null;
    const pnlMatch = lines[pnlIndex].match(new RegExp("^(" + VALUE + ")$"));
    if (!pnlMatch) return null;
    const between = lines.slice(dateIndex + 1, pnlIndex).filter(line => !/^[0-9][0-9.,]*\s*\(.*\)$/.test(line));
    const name = between[between.length - 1] || "";
    const expiryMonth = monthFromName(name) || parseOpstraText(legsText).expiry_month;
    return { underlying: lines[underlyingIndex], name, total_pnl: toNumber(pnlMatch[1]), expiry_month: expiryMonth };
  }
  // Opstra's own portfolio data, as /api/free/strategybuilder/portfolio/<real|paper>&<user>
  // returns it: { data: [{ ticker, strategyName, tradestatus, totalPNL, positions: [{ expiry }] }] }.
  // The page's REFRESH button fetches the same data, so it has the live P&L.
  function parsePortfolioJson(json, portfolio) {
    const list = json && Array.isArray(json.data) ? json.data : [];
    return list.map(item => {
      const raw = item && item.totalPNL;
      // A missing P&L is skipped, never sent as ₹0.
      const pnl = typeof raw === "number" || (typeof raw === "string" && raw.trim() !== "") ? Number(raw) : NaN;
      if (!item || !/^(BANKNIFTY|NIFTY|SENSEX)$/i.test(item.ticker || "") || !Number.isFinite(pnl)) return null;
      const legs = (Array.isArray(item.positions) ? item.positions : []).map(p => String(p && p.expiry || "") + " " + String(p && p.strike || "") + " " + String(p && p.optiontype || "")).join("\n");
      const name = String(item.strategyName || "").trim();
      return {
        portfolio,
        underlying: String(item.ticker).toUpperCase(),
        name,
        total_pnl: Math.round(pnl * 100) / 100,
        expiry_month: monthFromName(name) || parseOpstraText(legs).expiry_month,
        open: String(item.tradestatus || "").toLowerCase() === "open"
      };
    }).filter(Boolean);
  }
  root.NBOpstra = { parseOpstraText, parsePortfolioRowText, parsePortfolioJson, monthFromName, nseMarketOpen };
})(typeof window !== "undefined" ? window : globalThis);

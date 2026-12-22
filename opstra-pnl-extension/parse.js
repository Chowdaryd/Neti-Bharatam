// Reads Opstra's own strategy summary from the page text. Pure function so it
// can be tested without a browser: parseOpstraText(document.body.innerText).
(function (root) {
  "use strict";
  const NUMBER = /^[+\-−–]?\s*₹?\s*[0-9][0-9,]*(?:\.\d+)?$/;
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function toNumber(text) {
    const clean = String(text).replace(/[₹,\s]/g, "").replace(/[−–]/g, "-");
    const value = Number(clean);
    return Number.isFinite(value) ? value : null;
  }
  function parseOpstraText(text) {
    const lines = String(text || "").split(/\n+/).map(line => line.trim()).filter(Boolean);
    // Summary bar: a line "Total P&L" followed by its value. The positions
    // table header also says "Total P&L" but is followed by "Unbooked".
    let totalPnl = null;
    for (let i = 0; i < lines.length - 1 && totalPnl === null; i++) {
      if (/^total\s*p\s*&\s*l$/i.test(lines[i]) && NUMBER.test(lines[i + 1])) totalPnl = toNumber(lines[i + 1]);
      else {
        const inline = lines[i].match(/^total\s*p\s*&\s*l\s*[:\-]?\s*([+\-−–]?\s*₹?\s*[0-9][0-9,]*(?:\.\d+)?)$/i);
        if (inline) totalPnl = toNumber(inline[1]);
      }
    }
    const joined = lines.join("\n");
    const underlyingMatch = joined.match(/\b(BANKNIFTY|NIFTY|SENSEX)\b[\s\n]+[0-9][0-9,]*\.\d+/);
    // Leg rows look like "25th Jan 23500 PE"; the most common month is the expiry.
    const counts = {};
    for (const m of joined.matchAll(/\b\d{1,2}\s*(?:st|nd|rd|th)?\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4,6}\s+(?:CE|PE)\b/gi)) {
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
  root.NBOpstra = { parseOpstraText, nseMarketOpen };
})(typeof window !== "undefined" ? window : globalThis);

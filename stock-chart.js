// Live NSE chart with trade levels for Stocks threads.
// Draws candles from the Worker's edge-cached /stock-chart feed (no D1) and
// marks Entry, Target and Stop loss from the trade's own posts.
(function () {
  "use strict";
  const RANGES = [["1d", "1D"], ["5d", "5D"], ["1mo", "1M"], ["6mo", "6M"]];
  const REFRESH_MS = 60000;
  const SVG = "http://www.w3.org/2000/svg";
  const COLORS = { up: "#16834a", down: "#d34b4b", entry: "#2563eb", target: "#16834a", stop: "#d34b4b", price: "#111827", grid: "#e3e9e5", text: "#46564c" };

  const toNumber = value => {
    const n = Number(String(value || "").replace(/,/g, ""));
    return Number.isFinite(n) && n > 0 ? n : null;
  };

  // "Target : 1100/1261", "Targets 920, 960 & 1000", "T1 920 T2 960",
  // "Stop loss: 850", "SL - 850", "SL revised to 860".
  function parseLevels(text) {
    const source = String(text || "").replace(/₹|Rs\.?|INR/gi, " ");
    const targets = [];
    // A price, with optional Indian/Western thousands commas: 1,261 or 1,00,000.
    const NUM = "[0-9]+(?:,[0-9]{2,3})*(?:\\.[0-9]+)?";
    const targetRe = new RegExp("\\b(?:targets?|tgt|t[1-9])\\b[^0-9\\n]{0,15}(" + NUM + "(?:\\s*(?:\\/|,|&|and|-)\\s*" + NUM + ")*)", "gi");
    let match;
    while ((match = targetRe.exec(source))) {
      for (const part of match[1].match(new RegExp(NUM, "g")) || []) {
        const value = toNumber(part);
        if (value !== null && !targets.includes(value)) targets.push(value);
      }
    }
    const stopRe = new RegExp("\\b(?:stop[\\s-]*loss|sl)\\b[^0-9\\n]{0,20}(" + NUM + ")", "gi");
    let stop = null;
    while ((match = stopRe.exec(source))) stop = toNumber(match[1]) ?? stop;
    // "Entry price : 146.9", "Current trading price : 895", "Entry : 1215-1227".
    const entryMatch = source.match(new RegExp("\\b(?:entry(?:\\s*price)?|current\\s+trad(?:ing|ed)\\s+price|buy(?:\\s*price)?)\\b[^0-9\\n]{0,15}(" + NUM + "(?:\\s*(?:-|to)\\s*" + NUM + ")?)", "i"));
    const entries = entryMatch ? (entryMatch[1].match(new RegExp(NUM, "g")) || []).map(toNumber).filter(v => v !== null) : [];
    return { targets, stop, entries };
  }

  // Newest post that mentions a level wins, so a revised stop loss or new
  // target in a follow-up replaces the original one.
  function threadLevels(thread) {
    const newestFirst = [...thread].sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")) || Number(b.id || 0) - Number(a.id || 0));
    let targets = [], stop = null;
    for (const post of newestFirst) {
      const levels = parseLevels(post.body);
      if (!targets.length && levels.targets.length) targets = levels.targets;
      if (stop === null && levels.stop !== null) stop = levels.stop;
    }
    // Entry is the original trade's: the oldest post that states one.
    const firstWithEntry = [...newestFirst].reverse().map(post => parseLevels(post.body).entries).find(list => list.length);
    return { targets, stop, entries: firstWithEntry || [] };
  }

  function nseOpenNow(date = new Date()) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date).map(p => [p.type, p.value]));
    if (!["Mon", "Tue", "Wed", "Thu", "Fri"].includes(parts.weekday)) return false;
    const minutes = Number(parts.hour) * 60 + Number(parts.minute);
    return minutes >= 555 && minutes <= 935;
  }

  const el = (name, attrs = {}, parent) => {
    const node = document.createElementNS(SVG, name);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    if (parent) parent.append(node);
    return node;
  };
  const money = v => "₹" + Number(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  function draw(svg, data, levels) {
    svg.replaceChildren();
    const W = 640, H = 280, left = 8, right = 92, top = 12, bottom = 26;
    const candles = data.candles || [];
    const lows = candles.map(c => c[3]), highs = candles.map(c => c[2]);
    let min = Math.min(...lows, data.price), max = Math.max(...highs, data.price);
    // Keep the candles readable: only pull levels into view when they are near.
    const span0 = Math.max(max - min, data.price * 0.01);
    const near = v => v >= min - span0 * 1.5 && v <= max + span0 * 1.5;
    const lines = [];
    levels.entries.forEach(value => lines.push({ value, label: "Entry", color: COLORS.entry }));
    if (levels.stop) lines.push({ value: levels.stop, label: "SL", color: COLORS.stop });
    levels.targets.forEach((t, i) => lines.push({ value: t, label: levels.targets.length > 1 ? "T" + (i + 1) : "Target", color: COLORS.target }));
    lines.filter(l => near(l.value)).forEach(l => { min = Math.min(min, l.value); max = Math.max(max, l.value); });
    const pad = (max - min) * 0.06 || data.price * 0.01;
    min -= pad; max += pad;
    const y = v => top + (max - v) / (max - min) * (H - top - bottom);
    const plotW = W - left - right;

    for (let i = 0; i <= 4; i++) {
      const v = min + (max - min) * i / 4, yy = y(v);
      el("line", { x1: left, x2: W - right, y1: yy, y2: yy, stroke: COLORS.grid, "stroke-width": 1 }, svg);
    }
    const step = plotW / Math.max(candles.length, 1);
    if (candles.length > 160) {
      const d = candles.map((c, i) => (i ? "L" : "M") + (left + step * (i + 0.5)).toFixed(1) + " " + y(c[4]).toFixed(1)).join(" ");
      el("path", { d, fill: "none", stroke: COLORS.price, "stroke-width": 1.6 }, svg);
    } else {
      const bodyW = Math.max(1.5, Math.min(10, step * 0.65));
      candles.forEach((c, i) => {
        const x = left + step * (i + 0.5), color = c[4] >= c[1] ? COLORS.up : COLORS.down;
        el("line", { x1: x, x2: x, y1: y(c[2]), y2: y(c[3]), stroke: color, "stroke-width": 1 }, svg);
        const yTop = y(Math.max(c[1], c[4])), hBody = Math.max(1, Math.abs(y(c[1]) - y(c[4])));
        el("rect", { x: x - bodyW / 2, y: yTop, width: bodyW, height: hBody, fill: color }, svg);
      });
    }

    // Lines sit at their true price; their labels are nudged apart so a
    // stop loss next to the current price stays readable.
    const tags = [];
    lines.forEach(l => {
      const text = l.label + " " + Math.round(l.value * 100) / 100;
      if (l.value >= min && l.value <= max) tags.push({ line: y(l.value), at: y(l.value), text, color: l.color, dash: "6 4" });
      else tags.push({ line: null, at: l.value > max ? top + 9 : H - bottom - 9, text: text + (l.value > max ? " ↑" : " ↓"), color: l.color });
    });
    tags.push({ line: y(data.price), at: y(data.price), text: Number(data.price).toFixed(2), color: COLORS.price, dash: "2 2" });
    tags.forEach(t => { if (t.line !== null) el("line", { x1: left, x2: W - right, y1: t.line, y2: t.line, stroke: t.color, "stroke-width": 1.3, "stroke-dasharray": t.dash }, svg); });
    tags.sort((a, b) => a.at - b.at);
    for (let i = 1; i < tags.length; i++) tags[i].at = Math.max(tags[i].at, tags[i - 1].at + 19);
    const overflow = tags.length ? tags[tags.length - 1].at - (H - bottom - 9) : 0;
    if (overflow > 0) {
      tags[tags.length - 1].at -= overflow;
      for (let i = tags.length - 2; i >= 0; i--) tags[i].at = Math.min(tags[i].at, tags[i + 1].at - 19);
    }
    tags.forEach(t => {
      el("rect", { x: W - right + 3, y: t.at - 9, width: right - 5, height: 18, rx: 3, fill: t.color }, svg);
      const label = el("text", { x: W - right + 7, y: t.at + 4, fill: "#fff", "font-size": 11, "font-weight": 700, "font-family": "system-ui, sans-serif" }, svg);
      label.textContent = t.text;
    });

    if (candles.length) {
      const fmt = data.range === "1d" ? { hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short" };
      [0, Math.floor(candles.length / 2), candles.length - 1].forEach(i => {
        const t = el("text", { x: left + step * (i + 0.5), y: H - 8, fill: COLORS.text, "font-size": 11, "text-anchor": i === 0 ? "start" : i === candles.length - 1 ? "end" : "middle", "font-family": "system-ui, sans-serif" }, svg);
        t.textContent = new Date(candles[i][0] * 1000).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", ...fmt });
      });
    }
  }

  function attach(container, root, thread) {
    const symbol = String(root?.stock_symbol || "").trim().toUpperCase();
    if (!symbol || !window.NB_API || container.querySelector(".nb-stock-chart")) return null;
    const parsed = threadLevels(thread && thread.length ? thread : [root]);
    const saved = toNumber(root.stock_entry_price);
    // The saved entry (used for P&L) wins; a written range like 1215-1227 is
    // shown as two Entry lines when nothing is saved yet.
    const levels = { ...parsed, entry: saved ?? parsed.entries[0] ?? null, entries: saved ? [saved] : parsed.entries };
    const box = document.createElement("section");
    box.className = "nb-stock-chart";
    box.setAttribute("aria-label", "Live chart for NSE " + symbol);
    box.style.cssText = "margin:0 0 14px;padding:12px;border:1px solid #d7e2d9;border-radius:10px;background:#fff";
    const head = document.createElement("div");
    head.style.cssText = "display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px";
    const title = document.createElement("div");
    title.style.cssText = "font-weight:800;color:#17613b";
    const quote = document.createElement("span");
    quote.style.cssText = "margin-left:8px;font-weight:700;color:#111827";
    title.append("Live chart • NSE: " + symbol, quote);
    const buttons = document.createElement("div");
    buttons.style.cssText = "display:flex;gap:4px";
    const svg = el("svg", { viewBox: "0 0 640 280", role: "img", "aria-label": "Price chart for " + symbol });
    svg.style.cssText = "display:block;width:100%;height:auto";
    const note = document.createElement("small");
    note.style.cssText = "display:block;margin-top:6px;color:#68776f";
    note.textContent = "Loading live price…";
    let range = "1d", timer = null, loading = false;

    async function load() {
      if (loading) return;
      loading = true;
      try {
        const response = await fetch(window.NB_API + "/stock-chart?symbol=" + encodeURIComponent(symbol) + "&range=" + range);
        const data = await response.json();
        if (!response.ok || !data || !(data.price > 0)) throw new Error(data?.error || "unavailable");
        draw(svg, data, levels);
        const base = levels.entry || data.previous_close;
        if (base) {
          const change = (data.price - base) / base * 100, sign = change > 0 ? "+" : "";
          quote.textContent = money(data.price) + " (" + sign + change.toFixed(2) + "%" + (levels.entry ? " from entry" : "") + ")";
          quote.style.color = change >= 0 ? COLORS.up : COLORS.down;
        } else quote.textContent = money(data.price);
        const when = data.market_time ? new Date(data.market_time * 1000).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) : "";
        note.textContent = "Last price " + (when ? "at " + when + " IST" : "") + ". Data from Yahoo Finance, may be delayed. Lines show this trade's Entry, Target and Stop loss.";
      } catch {
        note.textContent = "Live chart is not available right now. It will try again shortly.";
      } finally {
        loading = false;
      }
    }
    function schedule() {
      clearInterval(timer);
      timer = setInterval(() => {
        if (!document.hidden && range === "1d" && nseOpenNow() && document.body.contains(box)) load();
        if (!document.body.contains(box)) clearInterval(timer);
      }, REFRESH_MS);
    }
    RANGES.forEach(([value, label]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.dataset.range = value;
      const style = active => "padding:4px 9px;border:1px solid #b9cbbf;border-radius:6px;font:inherit;font-size:.8rem;cursor:pointer;" + (active ? "background:#17613b;color:#fff" : "background:#fff;color:#17613b");
      b.style.cssText = style(value === range);
      b.addEventListener("click", () => {
        range = value;
        buttons.querySelectorAll("button").forEach(x => { x.style.cssText = style(x.dataset.range === range); });
        load();
      });
      buttons.append(b);
    });
    head.append(title, buttons);
    box.append(head, svg, note);
    container.prepend(box);
    // Only fetch when the chart scrolls into view.
    const start = () => { load(); schedule(); };
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver(entries => {
        if (entries.some(e => e.isIntersecting)) { io.disconnect(); start(); }
      }, { rootMargin: "200px" });
      io.observe(box);
    } else start();
    return box;
  }

  window.NBStockChart = { attach, parseLevels, threadLevels, nseOpenNow };
})();

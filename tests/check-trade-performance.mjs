import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const worker = readFileSync(new URL("../cloudflare-worker.js", import.meta.url), "utf8");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const script = readFileSync(new URL("../script.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");

assert.match(worker, /\{ name: "Nifty", href: "nifty\.html", group: "indian" \}/);
assert.match(worker, /\{ name: "Bank Nifty", href: "bank-nifty\.html", group: "indian" \}/);
assert.match(worker, /\{ name: "Sensex", href: "sensex\.html", group: "indian" \}/);
assert.match(worker, /\{ name: "Stocks", href: "stocks\.html", group: "indian" \}/);
assert.match(worker, /\{ name: "Bitcoin", href: "bitcoin\.html", group: "global" \}/);
assert.match(worker, /\{ name: "Gold", href: "gold\.html", group: "global" \}/);
assert.match(worker, /\{ name: "Crude Oil", href: "crude-oil\.html", group: "global" \}/);
for (const key of ["profit_5_10k", "profit_10_15k", "profit_15_20k", "profit_20k_plus", "stop_loss", "trade_closed", "active", "early_exit"]) {
  assert.ok(worker.includes(key), "API must return " + key);
}
assert.match(worker, /pnl >= 5000 && pnl < 10000/);
assert.match(worker, /pnl >= 10000 && pnl < 15000/);
assert.match(worker, /pnl >= 15000 && pnl < 20000/);
assert.match(worker, /pnl >= 20000/);
assert.match(html, /id="tradePerformanceRows"/);
assert.match(html, /₹5K–10K/);
assert.match(html, /₹10K–15K/);
assert.match(html, /₹15K–20K/);
assert.match(html, /₹20K\+/);
assert.match(html, /Stop Loss/);
assert.match(html, /Trade Closed/);
assert.match(script, /href\+name/);
assert.match(script, /performanceProfitTotal/);
assert.match(css, /\.performance-table-wrap/);
console.log("Trading performance dashboard category links, profit bands, status columns and responsive styles are present.");

// Live NSE price refresh for Stocks P&L: parsing, market hours, symbol
// handling, D1 read/write behaviour and the no-AI save path.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import {
  normalizeNseSymbol,
  parseStockSymbolFromBody,
  isNseMarketOpen,
  isStockLivePriceTick,
  parseYahooChartPrice,
  parseGoogleFinancePrice,
  pickNseSymbolFromSearch,
  fetchLiveNsePrice,
  stockLivePriceChanged,
  refreshLiveStockPrices,
  STOCK_LIVE_PRICE_INTERVAL_MINUTES,
  processStockTradePost
} from "../cloudflare-worker.js";

// --- Symbols ---------------------------------------------------------------
assert.equal(normalizeNseSymbol("godrejprop"), "GODREJPROP");
assert.equal(normalizeNseSymbol("NSE:GODREJPROP"), "GODREJPROP");
assert.equal(normalizeNseSymbol("GODREJPROP.NS"), "GODREJPROP");
assert.equal(normalizeNseSymbol("M&M"), "M&M");
assert.equal(normalizeNseSymbol("BAJAJ-AUTO"), "BAJAJ-AUTO");
assert.equal(normalizeNseSymbol(""), null);
assert.equal(normalizeNseSymbol("DROP TABLE posts"), null);
assert.equal(parseStockSymbolFromBody("Godrej Properties\nNSE: GODREJPROP\nEntry price: 895"), "GODREJPROP");
assert.equal(parseStockSymbolFromBody("Symbol - tatamotors"), "TATAMOTORS");
assert.equal(parseStockSymbolFromBody("Entry price: 895\nTarget: 1100"), null);
assert.equal(pickNseSymbolFromSearch({ quotes: [
  { symbol: "GODREJPROP.BO", quoteType: "EQUITY" },
  { symbol: "GODREJPROP.NS", quoteType: "EQUITY" }
] }), "GODREJPROP");
assert.equal(pickNseSymbolFromSearch({ quotes: [{ symbol: "AAPL", quoteType: "EQUITY" }] }), null);

// --- Market hours (India time) ----------------------------------------------
const ist = (iso) => new Date(iso + "+05:30");
assert.equal(STOCK_LIVE_PRICE_INTERVAL_MINUTES, 1, "approved interval: every minute during market hours");
assert.equal(isNseMarketOpen(ist("2026-12-21T09:14:00")), false, "before open");
assert.equal(isNseMarketOpen(ist("2026-12-21T09:15:00")), true, "Monday open");
assert.equal(isNseMarketOpen(ist("2026-12-21T15:35:00")), true, "closing capture");
assert.equal(isNseMarketOpen(ist("2026-12-21T15:36:00")), false, "after close");
assert.equal(isNseMarketOpen(ist("2026-12-19T11:00:00")), false, "Saturday");
assert.equal(isNseMarketOpen(ist("2026-12-20T11:00:00")), false, "Sunday");
assert.equal(isStockLivePriceTick(ist("2026-12-21T10:05:00"), 5), true);
assert.equal(isStockLivePriceTick(ist("2026-12-21T10:06:00"), 5), false);
assert.equal(isStockLivePriceTick(ist("2026-12-21T10:06:00")), true);
assert.equal(isStockLivePriceTick(ist("2026-12-19T10:06:00")), false, "never on Saturday");
assert.equal(isStockLivePriceTick(ist("2026-12-21T10:06:00"), 1), true);
let ticks = 0;
for (let m = 0; m < 24 * 60; m++) if (isStockLivePriceTick(new Date(ist("2026-12-21T00:00:00").getTime() + m * 60000))) ticks++;
assert.equal(ticks, 381, "381 one-minute checks per trading day (9:15 to 3:35)");

// --- Price parsing ---------------------------------------------------------
assert.equal(parseYahooChartPrice({ chart: { result: [{ meta: { currency: "INR", regularMarketPrice: 871.2 } }] } }), 871.2);
assert.equal(parseYahooChartPrice({ chart: { result: [{ meta: { currency: "USD", regularMarketPrice: 10 } }] } }), null);
assert.equal(parseYahooChartPrice({ chart: { result: null, error: { code: "Not Found" } } }), null);
assert.equal(parseGoogleFinancePrice('<div data-exchange="NSE" data-last-price="1,036.90" data-last-normal-market-timestamp="1">'), 1036.9);
assert.equal(parseGoogleFinancePrice("<html>consent page</html>"), null);
assert.equal(stockLivePriceChanged(871.2, 871.2), false);
assert.equal(stockLivePriceChanged(871.2, 871.25), true);
assert.equal(stockLivePriceChanged(null, 871.2), true);

const reply = (status, body) => ({ ok: status === 200, status, json: async () => body, text: async () => String(body) });
const yahooOk = (price) => async (url) => url.includes("finance.yahoo.com")
  ? reply(200, { chart: { result: [{ meta: { currency: "INR", regularMarketPrice: price } }] } })
  : reply(500, "");
assert.deepEqual(await fetchLiveNsePrice("GODREJPROP", yahooOk(871.2)), { price: 871.2, source: "yahoo" });
const googleOnly = async (url) => url.includes("google.com/finance/quote/GODREJPROP:NSE")
  ? reply(200, '<div data-last-price="870.95">') : reply(429, "");
assert.deepEqual(await fetchLiveNsePrice("GODREJPROP", googleOnly), { price: 870.95, source: "google" });
assert.equal(await fetchLiveNsePrice("GODREJPROP", async () => { throw new Error("blocked"); }), null,
  "both sources failing must return null, never throw");
let requested = "";
await fetchLiveNsePrice("M&M", async (url) => { requested = url; return reply(200, { chart: { result: [{ meta: { regularMarketPrice: 3000 } }] } }); });
assert.match(requested, /chart\/M%26M\.NS\?/, "symbols are URL-encoded");

// --- Cron refresh against a real SQLite database ---------------------------
function d1(db) {
  let reads = 0, writes = 0;
  const wrap = (sql) => {
    let args = [];
    const stmt = {
      bind(...a) { args = a; return stmt; },
      async all() { reads++; return { results: db.prepare(sql).all(...args) }; },
      async first() { reads++; return db.prepare(sql).get(...args) ?? null; },
      async run() { writes++; const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; }
    };
    return stmt;
  };
  return { prepare: wrap, stats: () => ({ reads, writes }) };
}
const db = new DatabaseSync(":memory:");
db.exec(`CREATE TABLE posts (id INTEGER PRIMARY KEY, slug TEXT, title TEXT, body TEXT, category TEXT, status TEXT,
  trade_status TEXT, trade_display_value REAL, parent_post_id INTEGER, created_at TEXT, updated_at TEXT,
  stock_entry_price REAL, stock_current_price REAL, stock_points REAL, stock_pnl_amount REAL,
  stock_change_percent REAL, stock_quantity INTEGER)`);
const env = { DB: d1(db) };
assert.deepEqual(await refreshLiveStockPrices(env, yahooOk(1)), { checked: 0, updated: 0, skipped: "stock_symbol column not created yet" },
  "the cron must not fail before Admin has created the new column");
db.exec("ALTER TABLE posts ADD COLUMN stock_symbol TEXT");
db.exec("CREATE INDEX idx_posts_live_stocks ON posts(id) WHERE category='stocks' AND parent_post_id IS NULL AND status='published' AND stock_symbol IS NOT NULL");
const insert = db.prepare(`INSERT INTO posts (id,title,body,category,status,trade_status,parent_post_id,stock_entry_price,stock_current_price,stock_quantity,stock_symbol)
  VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
insert.run(1, "Godrej open", "", "stocks", "published", "active", null, 895, 880, 50, "GODREJPROP");
insert.run(2, "Godrej follow-up", "", "stocks", "published", "active", 1, null, null, null, null);
insert.run(3, "Closed trade", "", "stocks", "published", "stop_loss", null, 500, 480, 50, "TATAMOTORS");
insert.run(4, "No symbol", "", "stocks", "published", "active", null, 100, 100, 50, null);
insert.run(5, "Nifty", "", "nifty", "published", "active", null, null, null, null, null);
insert.run(6, "Unchanged", "", "stocks", "published", null, null, 200, 871.2, 10, "ABC");

const plan = db.prepare(`EXPLAIN QUERY PLAN SELECT id,stock_symbol,stock_entry_price,stock_current_price,stock_quantity FROM posts
  WHERE category='stocks' AND parent_post_id IS NULL AND status='published'
  AND stock_symbol IS NOT NULL AND COALESCE(trade_status,'') IN ('','active') LIMIT 15`).all().map(r => r.detail).join(" ");
assert.match(plan, /idx_posts_live_stocks/, "the cron query must use the small partial index, not scan posts: " + plan);

const fetched = [];
const result = await refreshLiveStockPrices(env, async (url) => { fetched.push(url); return yahooOk(871.2)(url); });
assert.deepEqual(result, { checked: 2, updated: 1, failed: 0 }, "only open Stocks roots with a symbol are checked");
assert.equal(fetched.length, 2);
assert.ok(!fetched.some(u => u.includes("TATAMOTORS")), "closed trades are never fetched");
const godrej = db.prepare("SELECT * FROM posts WHERE id=1").get();
assert.equal(godrej.stock_current_price, 871.2);
assert.equal(godrej.stock_entry_price, 895, "entry price is never overwritten by the live price");
assert.equal(godrej.stock_pnl_amount, -1190, "(871.20 - 895) x 50 shares");
assert.equal(db.prepare("SELECT stock_current_price FROM posts WHERE id=3").get().stock_current_price, 480);

const before = env.DB.stats();
const again = await refreshLiveStockPrices(env, yahooOk(871.2));
const after = env.DB.stats();
assert.deepEqual(again, { checked: 2, updated: 0, failed: 0 });
assert.equal(after.reads - before.reads, 1, "one D1 query per run");
assert.equal(after.writes - before.writes, 0, "no D1 write when the price did not move");
const failed = await refreshLiveStockPrices(env, async () => reply(503, ""));
assert.deepEqual(failed, { checked: 2, updated: 0, failed: 2 });
assert.equal(db.prepare("SELECT stock_current_price FROM posts WHERE id=1").get().stock_current_price, 871.2,
  "a failed fetch keeps the last saved price");

// --- Saving a Stocks post with a symbol: no screenshots, no Workers AI ------
const realFetch = globalThis.fetch;
const noAiEnv = { DB: env.DB, AI: { run: async () => { throw new Error("Workers AI must not be called"); } } };
globalThis.fetch = yahooOk(910);
insert.run(10, "Godrej Properties", "Godrej Properties\nNSE: GODREJPROP\nEntry price: 895\n![chart](https://raw.githubusercontent.com/mad7289/Neti-Bharatam/media/uploads/a.png)",
  "stocks", "published", "active", null, null, null, null, null);
let saved = await processStockTradePost(noAiEnv, { postId: 10, body: "", refreshEntry: true, quantity: 50 });
assert.equal(saved.status, "captured");
assert.equal(saved.stock_symbol, "GODREJPROP");
assert.deepEqual([saved.performance.entry_price, saved.performance.current_price, saved.performance.pnl_amount], [895, 910, 750]);
assert.equal(db.prepare("SELECT stock_symbol FROM posts WHERE id=10").get().stock_symbol, "GODREJPROP");

// A follow-up without a screenshot keeps the entry and refreshes the live price.
globalThis.fetch = yahooOk(920);
insert.run(11, "Godrej update", "Still holding", "stocks", "published", "active", 10, null, null, null, null);
saved = await processStockTradePost(noAiEnv, { postId: 11, parentId: 10, body: "Still holding", isFollowup: true });
assert.deepEqual([saved.status, saved.performance.entry_price, saved.performance.current_price], ["captured", 895, 920]);

// No written entry price: the live price at first publish becomes the entry.
globalThis.fetch = async (url) => url.includes("/v1/finance/search")
  ? reply(200, { quotes: [{ symbol: "TATAMOTORS.NS", quoteType: "EQUITY" }] }) : yahooOk(700)(url);
insert.run(12, "Tata Motors", "Tata Motors breakout", "stocks", "published", "active", null, null, null, null, null);
saved = await processStockTradePost(noAiEnv, { postId: 12, body: "", refreshEntry: true });
assert.deepEqual([saved.status, saved.stock_symbol, saved.performance.entry_price, saved.performance.pnl_amount], ["captured", "TATAMOTORS", 700, 0],
  "the symbol is looked up from the title once and the live price is the entry");

// Live feed down: last saved price is kept, nothing throws.
globalThis.fetch = async () => reply(503, "");
saved = await processStockTradePost(noAiEnv, { postId: 10, body: "", refreshEntry: true });
assert.deepEqual([saved.status, saved.performance.current_price], ["live_price_unavailable", 920]);
globalThis.fetch = realFetch;

// --- Wiring guards ----------------------------------------------------------
const worker = readFileSync(new URL("../cloudflare-worker.js", import.meta.url), "utf8");
const wrangler = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
assert.match(wrangler, /crons = \["\* \* \* \* \*"\]/, "no new Cloudflare cron trigger is added");
assert.match(worker, /if \(everyMinuteCron && isStockLivePriceTick\(new Date\(scheduledAt\)\)\) \{\s*ctx\.waitUntil\(runCronTask\(env, cron, "Live Stocks P&L refresh", \(\) => refreshLiveStockPrices\(env\), \{ quiet: true \}\)\);/);
const liveBlock = worker.slice(worker.indexOf("// LIVE NSE PRICES FOR STOCKS P&L"), worker.indexOf("async function getStockThreadRoot"));
assert.doesNotMatch(liveBlock, /env\.AI|runAutomationAI|extractStockCurrentPrice/, "the live-price path must not use Workers AI");
const livePath = worker.slice(worker.indexOf("async function processLiveStockTrade"), worker.indexOf("async function processStockTradePost"));
assert.doesNotMatch(livePath, /env\.AI|extractStockCurrentPrice|resolveStockEntryPriceFromRoot/, "a thread with a symbol never reads screenshots");

console.log("Live NSE price refresh tests passed.");

// Automatic close of Stocks trades at the target, stop loss or trailing stop loss: the real
// Worker code against a real SQLite database, with the texts of real posts.
// Run: node --no-warnings tests/check-stock-auto-close.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { runInNewContext } from "node:vm";

console.warn = () => {};
const { readStockTargets, readStockTradeLevels, parseYahooMinutePrices, refreshOpenStockTradesFromYahoo } = await import("../cloudflare-worker.js");

assert.deepEqual(readStockTargets("Entry Price : 972.2\nTarget : 1053/1189"), [1053, 1189]);
assert.deepEqual(readStockTargets("Targets : 758/834/864 \nAdd More @549"), [758, 834, 864]);
assert.deepEqual(readStockTargets("Target : 1272 ( short term ) "), [1272]);
assert.deepEqual(readStockTargets("Target 1 : ₹1,053\nTarget 2 : ₹1,189"), [1053, 1189]);
assert.deepEqual(readStockTargets("Target : 1272 in 45 days"), [], "not clear enough");
assert.equal(readStockTargets("Nothing here"), undefined);
const levels = (root, ...updates) => { const { target, stop, trailing } = readStockTradeLevels([{ id: 1, body: root, created_at: "2026-12-01 05:00:00" }, ...updates.map((body, i) => ({ id: i + 2, parent_post_id: i + 1, body, created_at: "2026-12-0" + (i + 2) + " 05:00:00" }))], 1000); return [target, stop, trailing]; };
assert.deepEqual(levels("Target : 1100/1200\nStop loss : 950"), [1100, 950, false]);
assert.deepEqual(levels("Target : 1100\nStop loss : Rs. 950", "Trailing SL : ₹1,040", "Chart only"), [1100, 1040, true]);
assert.deepEqual(levels("Target : 1100", "Target : 1150/1200"), [1150, null, false], "the newest target wins");
assert.deepEqual(levels("Target : 1100\nSL : 950", "Stop loss 940 or 930"), [1100, null, false], "an unclear newest stop loss closes nothing");
assert.deepEqual(levels("Target : 900"), [null, null, false], "a target below the entry");
assert.deepEqual(levels("Target : 11000\nSL : 95"), [null, null, false], "typing mistakes");

const sqlite = new DatabaseSync(":memory:");
sqlite.exec(`CREATE TABLE posts (id INTEGER PRIMARY KEY, title TEXT, body TEXT, category TEXT, status TEXT DEFAULT 'published', trade_status TEXT, trade_started_on TEXT, trade_closed_on TEXT, parent_post_id INTEGER, created_at TEXT, updated_at TEXT);`);
const env = { DB: { prepare(sql) { let args = []; const st = { bind(...v) { args = v; return st; },
  async all() { return { results: sqlite.prepare(sql).all(...args) }; }, async first() { return sqlite.prepare(sql).get(...args) ?? null; },
  async run() { return { meta: { changes: Number(sqlite.prepare(sql).run(...args).changes) } }; } }; return st; } } };
let minutes = [], clock = 0, asked = [];
const realNow = Date.now;
Date.now = () => clock;
globalThis.fetch = async url => {
  asked.push(String(url));
  const last = minutes.at(-1);
  return Response.json({ chart: { result: [{ meta: { symbol: "TEST.NS", currency: "INR", regularMarketPrice: last[4], regularMarketTime: last[0] / 1000 + 20 }, timestamp: minutes.map(m => m[0] / 1000), indicators: { quote: [{ open: minutes.map(m => m[1]), high: minutes.map(m => m[2]), low: minutes.map(m => m[3]), close: minutes.map(m => m[4]) }] } }] } });
};
await refreshOpenStockTradesFromYahoo(env);   // adds the columns
const at = time => Date.parse("2027-01-04T" + time + ":00+05:30");
let id = 1;
// path: { "10:02": [open, high, low, close] }; other minutes stay at 1000. Checks run every five minutes.
const day = async (body, path, { update, from = "10:00", to = "10:30", root } = {}) => {
  if (!root) { root = id++; sqlite.prepare("INSERT INTO posts(id,title,body,category,trade_status,created_at,stock_entry_price,stock_symbol,stock_quantity) VALUES (?,'T',?,'stocks','active','2026-12-20 05:00:00',1000,'TEST',50)").run(root, body); }
  if (update) sqlite.prepare("INSERT INTO posts(id,title,body,category,trade_status,parent_post_id,created_at) VALUES (?,'U',?,'stocks','active',?,'2026-12-21 05:00:00')").run(id++, update, root);
  for (let now = at(from); now <= at(to); now += 300000) {
    clock = now + 20000; minutes = [];
    for (let t = at(from) - 1800000; t <= now; t += 60000) { const name = new Date(t + 330 * 60000).toISOString().slice(11, 16); minutes.push([t, ...(path[name] || [1000, 1001, 999, 1000])]); }
    await refreshOpenStockTradesFromYahoo(env, clock);
  }
  const row = { ...sqlite.prepare("SELECT * FROM posts WHERE id=?").get(root) };
  return { root, row, thread: sqlite.prepare("SELECT * FROM posts WHERE id=? OR parent_post_id=?").all(root, root), result: [row.trade_status, row.trade_exit_reason, row.trade_exit_price, row.trade_closed_at, row.stock_points, row.stock_pnl_amount] };
};
const both = "Entry Price : 1000\nTarget : 1053/1189\nStop loss : 950";
// Touched for one minute between two checks: the exact minute and the level are saved.
let test = await day(both, { "10:13": [1040, 1054, 1039, 1045] }, { update: "Update #01" });
assert.deepEqual(test.result, ["target_hit_closed", "target", 1053, "2027-01-04 04:43:00", 53, 2650]);
assert.ok(test.thread.every(post => post.trade_status === "target_hit_closed" && post.trade_closed_on === "2027-01-04"));
assert.deepEqual((await day(both, { "10:13": [960, 961, 949, 955] })).result, ["stop_loss", "stop_loss", 950, "2027-01-04 04:43:00", -50, -2500]);
assert.deepEqual((await day("Target : 1100\nSL : 950", { "10:13": [1045, 1046, 1039, 1041], "10:07": [1044, 1050, 1043, 1049], "10:08": [1044, 1050, 1043, 1049] }, { update: "Trailing stoploss : 990" })).row.trade_status, "active");
const high = Object.fromEntries(Array.from({ length: 90 }, (_, i) => [new Date(Date.UTC(2027, 0, 1, 9, 30 + i)).toISOString().slice(11, 16), [1060, 1061, 1059, 1060]]));
assert.deepEqual((await day("Target : 1100\nSL : 950", { ...high, "10:13": [1045, 1046, 1039, 1041] }, { update: "Trailing stoploss : 1040" })).result.slice(0, 3), ["trade_closed", "trailing_stop", 1040], "a trailing stop loss with a profit is not a lost trade");
assert.deepEqual((await day(both, { "10:13": [955, 956, 940, 945], "10:12": [955, 1060, 955, 956] })).result.slice(0, 1), ["stop_loss"], "a wrong print is ignored, the stop loss after it counts");
assert.equal((await day(both, { "10:13": [1000, 1200, 800, 1000] })).row.trade_status, "active", "one wrong print");
assert.equal((await day("Target : 1053", high)).row.trade_status, "active", "already past the level when it was published");
assert.equal((await day(both, { "09:40": [1040, 1054, 1039, 1045] })).row.trade_status, "active", "a price from before the level was known");
assert.equal((await day("No levels here", { "10:13": [1040, 1054, 1039, 1045] })).row.trade_status, "active");
// The share opens below the stop loss: the first price is the exit.
assert.deepEqual((await day(both, { "10:13": [930, 932, 925, 928] })).result.slice(0, 3), ["stop_loss", "stop_loss", 930]);
// The day before is looked at once more in the first checks of a day.
asked = []; await day("No levels", {}, { from: "09:20", to: "09:40" });
assert.deepEqual([...new Set(asked.map(url => url.match(/range=(\dd)/)[1]))], ["2d", "1d"]);
Date.now = realNow;
assert.equal(parseYahooMinutePrices({}).length, 0);

// The post shows the closed time and the exit price.
const element = () => ({ dataset: {}, style: {}, children: [], append(child) { this.children.push(child); }, get lastElementChild() { return this.children.at(-1); } });
const page = { window: {}, document: { documentElement: { lang: "en" }, createElement: element, addEventListener() {} } };
runInNewContext(readFileSync(new URL("../config.js", import.meta.url), "utf8"), page);
assert.deepEqual(page.window.NBTradeDates(test.thread[1], test.thread).children.map(line => line.textContent.replace(/\s/g, " ")), ["Trade Opened / Started on: 20 Dec 2026", "Target Hit and Trade closed on: 4 Jan 2027, 10:13 am IST", "Exit price: ₹1,053 (target hit)"]);
console.log("Stocks automatic close checks passed.");

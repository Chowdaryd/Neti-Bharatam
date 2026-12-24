// Opstra live Total P&L: page parsing in the extension and the Worker route
// that copies the value to the matching open thread (no OCR, no AI).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { DatabaseSync } from "node:sqlite";

const store = new Map();
globalThis.caches = { default: {
  async match(request) { const hit = store.get(request.url); return hit ? hit.clone() : undefined; },
  async put(request, response) { store.set(request.url, response.clone()); }
} };
const workerModule = await import("../cloudflare-worker.js");
const worker = workerModule.default;
const { pickOpstraThread, parseOpstraPnlPayload, opstraCategory } = workerModule;

// --- Extension parser, using the text layout of a real Opstra drafts page ---
const sandbox = { globalThis: {}, Intl, Date, Number, String, Object };
sandbox.globalThis = sandbox;
vm.runInNewContext(readFileSync(new URL("../opstra-pnl-extension/parse.js", import.meta.url), "utf8"), sandbox);
const { parseOpstraText, nseMarketOpen } = sandbox.NBOpstra;
const page = `Drafts Mode
Portfolios
niftydec
Create New Strategy
My Strategy
6 of 6 Positions
Total P&L
+14,654
Unbooked P&L
+3,000
Booked P&L
+11,655
Notes
Net Positions
Orderbook
NIFTY
25406.65
-0.61%
Info
Breakeven: 24759 (-2.6%), 27183 (+7.0%)
Max Profit: +44,382
Instrument
Qty
Avg
LTP
Total P&L
Unbooked
Booked
B
25th Jan 23500 PE
130
53.40
17.15
-4,713
-4,713
0
S
25th Jan 25000 PE
-65
263.85
170.85
+6,045
S
25th Jan 26500 CE
-65
196.45`;
assert.deepEqual(JSON.parse(JSON.stringify(parseOpstraText(page))), { total_pnl: 14654, underlying: "NIFTY", expiry_month: "Jan" });
assert.equal(parseOpstraText(page.replace("+14,654", "−2,430")).total_pnl, -2430, "losses with a typographic minus are read");
assert.equal(parseOpstraText(page.replace("Total P&L\n+14,654\n", "")).total_pnl, null, "the table header alone never gives a value");
assert.equal(parseOpstraText("Opstra home page").underlying, null);
// Text of the real Opstra strategy builder page (opstra.definedge.com, 22 Dec 2026).
const builder = `arrow_drop_down
Select Index/Stock
Spot Price: 25384.55
Futures Price: 25454
Lot Size: 65
IV: 13.26
NIFTY IV Chart
DTE: 34
NOTES
CLOSE STRATEGY
SAVE STRATEGY
Nifty-January
Strategy Positions
B
2x 25JAN2027 23500PE - ₹ 53.4
(-4511)
S
1x 25JAN2027 24800PE - ₹ 211.05
(+7312.5)
S
1x 25JAN2027 27000CE - ₹ 159
(+8040.5)
Prob. of Profit
69.53%
Max. Profit
₹ +37,606
 (20.85%)
Breakevens
24811.0-27578.0
Total PNL
₹ +11,544 (6.40%)
Net Credit
₹ +30,293.25
NIFTY
SPOT
21300
25384.55
Positional Delta: 44.38
Total PNL: ₹ +11,544`;
assert.deepEqual(JSON.parse(JSON.stringify(parseOpstraText(builder))), { total_pnl: 11544, underlying: "NIFTY", expiry_month: "Jan" });
assert.equal(parseOpstraText(builder.replace("₹ +11,544 (6.40%)", "₹ -3,210.5 (-1.20%)").replace("Total PNL: ₹ +11,544", "")).total_pnl, -3210.5);
assert.equal(parseOpstraText(builder.replaceAll("NIFTY", "BANKNIFTY")).underlying, "BANKNIFTY");
// Options Portfolio rows (real collapsed-row text, 22 Dec 2026).
const { parsePortfolioRowText, monthFromName } = sandbox.NBOpstra;
const jan = "check_box_outline_blank\nNIFTY\n08-Dec-2026 11:44\n25663 (-0.42%)\n  Nifty-January \n₹ +15704.00";
assert.deepEqual(JSON.parse(JSON.stringify(parsePortfolioRowText(jan))), { underlying: "NIFTY", name: "Nifty-January", total_pnl: 15704, expiry_month: "Jan" });
assert.deepEqual(JSON.parse(JSON.stringify(parsePortfolioRowText("NIFTY\n15-Dec-2026 12:41\n25830 (-0.39%)\nNifty-Feb\n₹ -5235.75"))), { underlying: "NIFTY", name: "Nifty-Feb", total_pnl: -5235.75, expiry_month: "Feb" });
assert.equal(parsePortfolioRowText("Portfolio P&L\n₹ +20,939.75"), null, "the portfolio total is not a trade row");
assert.equal(parsePortfolioRowText("NIFTY\n15-Dec-2026 12:41\n25830 (-0.39%)\nMy strangle\n₹ +10", "NIFTY 23FEB2027 26200PE Sell").expiry_month, "Feb", "legs give the month when the name has none");
assert.equal(parsePortfolioRowText("NIFTY\n15-Dec-2026 12:41\n25830 (-0.39%)\nMy strangle\n₹ +10").expiry_month, null);
assert.equal(monthFromName("BankNifty-Sept-strangle"), "Sep");
assert.equal(monthFromName("Jan to Feb roll"), null, "two months is ambiguous");
const content = readFileSync(new URL("../opstra-pnl-extension/content.js", import.meta.url), "utf8");
assert.match(content, /green-icon/, "only open (green) portfolio rows are sent");
assert.doesNotMatch(content.slice(content.indexOf("---- Options Portfolio page")), /location\.reload\(/, "the portfolio page is never reloaded (it would come back blank)");
const ist = iso => new Date(iso + "+05:30");
assert.equal(nseMarketOpen(ist("2026-12-22T12:00:00")), true);
assert.equal(nseMarketOpen(ist("2026-12-22T16:00:00")), false);
assert.equal(nseMarketOpen(ist("2026-12-26T12:00:00")), false, "Saturday");

// --- Thread matching ---------------------------------------------------------
const roots = [{ id: 2848, title: "Nifty-Feb-Option-Selling" }, { id: 17, title: "NIfty-January-OptionSelling" }];
assert.equal(pickOpstraThread(roots, "Jan").id, 17);
assert.equal(pickOpstraThread(roots, "feb").id, 2848);
assert.equal(pickOpstraThread(roots, "Mar"), null, "no guess when two threads are open and none names the month");
assert.equal(pickOpstraThread([roots[0]], "Mar").id, 2848, "a single open thread is used");
assert.equal(pickOpstraThread([{ id: 9, title: "Nifty Decent setup" }, { id: 8, title: "x" }], "Dec"), null, "month must be a whole word");
assert.equal(opstraCategory("BANKNIFTY"), "bank-nifty");
assert.equal(parseOpstraPnlPayload({ underlying: "FINNIFTY", total_pnl: 1 }), null);

// --- Worker route against SQLite --------------------------------------------
const db = new DatabaseSync(":memory:");
db.exec(`CREATE TABLE posts (id INTEGER PRIMARY KEY, title TEXT, category TEXT, status TEXT, trade_status TEXT,
  trade_display_value REAL, parent_post_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT)`);
const add = db.prepare("INSERT INTO posts (id,title,category,status,trade_status,trade_display_value,parent_post_id) VALUES (?,?,?,?,?,?,?)");
add.run(17, "NIfty-January-OptionSelling", "nifty", "published", "active", 13595, null);
add.run(4761, "Update #27", "nifty", "published", "active", 13000, 17);
add.run(4767, "Update #28", "nifty", "published", "active", 13595, 4761);
add.run(4768, "Draft note", "nifty", "draft", "active", 999, 4767);
add.run(4769, "Chart only", "nifty", "published", "active", null, 4767);
add.run(2848, "Nifty-Feb-Option-Selling", "nifty", "published", "active", 2434, null);
add.run(1, "NIFTY Options Strategy: 1 December Expiry", "nifty", "published", "trade_closed", 3000, null);
let reads = 0, writes = 0;
const D1 = { prepare(sql) { let args = []; const st = {
  bind(...a) { args = a; return st; },
  async all() { reads++; return { results: db.prepare(sql).all(...args) }; },
  async run() { writes++; return { meta: { changes: Number(db.prepare(sql).run(...args).changes) } }; }
}; return st; } };
const env = { DB: D1, OPSTRA_SYNC_KEY: "k".repeat(40) };
const post = (body, key = env.OPSTRA_SYNC_KEY, method = "POST") => worker.fetch(new Request("https://api.example.workers.dev/opstra/pnl", {
  method, headers: { "Content-Type": "application/json", "X-Opstra-Key": key, Origin: "chrome-extension://abc" }, body: method === "POST" ? JSON.stringify(body) : undefined
}), env);

assert.equal((await post({ underlying: "NIFTY", total_pnl: 1 }, "wrong")).status, 401);
assert.equal((await post({ underlying: "NIFTY", total_pnl: 1 }, "")).status, 401);
assert.equal((await post({}, env.OPSTRA_SYNC_KEY, "GET")).status, 405);
assert.equal((await worker.fetch(new Request("https://api.example.workers.dev/opstra/pnl", { method: "POST", body: "{}" }), { DB: D1 })).status, 503);
let res = await post({ underlying: "NIFTY", expiry_month: "Jan", total_pnl: 14654 });
let body = await res.json();
assert.equal(res.status, 200);
assert.deepEqual([body.updated, body.thread_id], [true, 17], "the extension's origin is accepted with the key");
assert.equal(db.prepare("SELECT trade_display_value v FROM posts WHERE id=17").get().v, 14654);
assert.equal(db.prepare("SELECT trade_display_value v FROM posts WHERE id=4767").get().v, 14654, "the newest update with a P&L (what the thumbnail shows) is updated too");
assert.deepEqual(db.prepare("SELECT id, trade_display_value v FROM posts WHERE id IN (4761,4768,4769) ORDER BY id").all().map(r => r.v), [13000, 999, null], "older updates, drafts and entries without a P&L keep their values");
assert.equal(db.prepare("SELECT trade_display_value v FROM posts WHERE id=2848").get().v, 2434, "the Feb thread is untouched");
const before = { reads, writes };
body = await (await post({ underlying: "NIFTY", expiry_month: "Jan", total_pnl: 14654 })).json();
assert.equal(body.status, "unchanged");
assert.equal(reads - before.reads, 0, "open threads come from the edge cache");
assert.equal(writes - before.writes, 1, "one guarded UPDATE that changes nothing when the value is the same");
body = await (await post({ underlying: "NIFTY", expiry_month: "Feb", total_pnl: -1200.5 })).json();
assert.deepEqual([body.thread_id, db.prepare("SELECT trade_display_value v FROM posts WHERE id=2848").get().v], [2848, -1200.5]);
body = await (await post({ underlying: "SENSEX", expiry_month: "Jan", total_pnl: 10 })).json();
assert.equal(body.status, "no_matching_open_thread");
assert.equal(db.prepare("SELECT trade_display_value v FROM posts WHERE id=1").get().v, 3000, "closed trades are never changed");

const source = readFileSync(new URL("../cloudflare-worker.js", import.meta.url), "utf8");
const block = source.slice(source.indexOf("// OPSTRA LIVE TOTAL P&L"), source.indexOf("export async function updateThreadThumbnailPnl"));
assert.doesNotMatch(block, /env\.AI/, "no Workers AI");
const wrangler = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
assert.match(wrangler, /crons = \["\* \* \* \* \*"\]/, "no cron change");

assert.match(content, /function backToPortfolio\(\)/, "after a re-login on Home, the tab returns to Portfolio by itself");
assert.match(content, /Date\.now\(\) - lastInputAt < QUIET_MS \|\| Date\.now\(\) - lastHomeReturnAt < 2 \* 60000/, "never while someone uses the tab, at most every 2 minutes");
// Real and Paper portfolios, from Opstra's own portfolio data (shape seen live, 23 Dec 2026).
const { parsePortfolioJson } = sandbox.NBOpstra;
const realJson = { data: [
  { ticker: "NIFTY", strategyName: "Nifty-January", tradestatus: "open", totalPNL: 16276.000000000004, positions: [{ expiry: "25JAN2027", strike: 23500, optiontype: "PE" }] },
  { ticker: "NIFTY", strategyName: "Old trade", tradestatus: "closed", totalPNL: -120, positions: [{ expiry: "30DEC2026", strike: 26000, optiontype: "CE" }] },
  { ticker: "RELIANCE", strategyName: "Not an index", tradestatus: "open", totalPNL: 5, positions: [] }
], portfolioPNL: 16156 };
assert.deepEqual(JSON.parse(JSON.stringify(parsePortfolioJson(realJson, "real"))), [
  { portfolio: "real", underlying: "NIFTY", name: "Nifty-January", total_pnl: 16276, expiry_month: "Jan", open: true },
  { portfolio: "real", underlying: "NIFTY", name: "Old trade", total_pnl: -120, expiry_month: "Dec", open: false }
], "P&L rounded to paise, month from the name or else the legs, only index trades");
const paperJson = { data: [{ ticker: "BANKNIFTY", strategyName: "BN strangle", tradestatus: "open", totalPNL: -2310.7499999999995, positions: [{ expiry: "24FEB2027", strike: 60000, optiontype: "CE" }, { expiry: "24FEB2027", strike: 56000, optiontype: "PE" }] }] };
assert.deepEqual(JSON.parse(JSON.stringify(parsePortfolioJson(paperJson, "paper"))), [
  { portfolio: "paper", underlying: "BANKNIFTY", name: "BN strangle", total_pnl: -2310.75, expiry_month: "Feb", open: true }
]);
assert.deepEqual(JSON.parse(JSON.stringify(parsePortfolioJson({ data: [] }, "paper"))), []);
assert.deepEqual(JSON.parse(JSON.stringify(parsePortfolioJson({ data: [null, { ticker: "NIFTY" }, { ticker: "NIFTY", strategyName: "Nifty-Feb", totalPNL: null }, { ticker: "NIFTY", strategyName: "Nifty-Feb", totalPNL: "" }, { ticker: "NIFTY", strategyName: "Nifty-Feb", tradestatus: "OPEN", totalPNL: "250.5" }] }, "real"))),
  [{ portfolio: "real", underlying: "NIFTY", name: "Nifty-Feb", total_pnl: 250.5, expiry_month: "Feb", open: true }], "a missing P&L is never sent as 0");
assert.deepEqual(JSON.parse(JSON.stringify(parsePortfolioJson(null, "paper"))), []);
assert.match(content, /const PORTFOLIOS = \["real", "paper"\]/, "both Real and Paper portfolios are read");
assert.match(content, /if \(read && !realRead\) return "real_missing"/, "Paper alone is never sent when Real failed to load (it could take a Real trade's thread)");
assert.match(content, /already sends to this month's thread/, "a month open in both portfolios is sent once (Real first)");
console.log("Opstra live Total P&L tests passed.");

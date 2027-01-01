// P&L on Bitcoin, Gold, Silver, Copper and Crude Oil trades (global-pnl.js), with the texts of
// real posts. Run: node --no-warnings tests/check-global-pnl.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = name => readFileSync(new URL("../" + name, import.meta.url), "utf8");
const source = read("global-pnl.js");
globalThis.window = {};
globalThis.document = { getElementById: () => null, documentElement: { lang: "en" } };
(0, eval)(source);
const { readTrade, calculate, quoteFor, pnlText } = window.NBGlobalPnl;

let id = 1;
const post = (body, status, extra = {}) => ({ id: id++, slug: "p" + id, title: "T", body, trade_status: status, parent_post_id: null, created_at: "2026-12-30 10:00:00", ...extra });
const now = Date.parse("2026-12-31T03:00:00Z");
const quote = (price, asOf = "2026-12-31T02:55:00Z") => ({ price, asOf: Date.parse(asOf) });
const shown = (thread, live) => { const trade = readTrade(thread), result = trade && calculate(trade, live, now); return result ? pnlText(result) : null; };

// Bitcoin sell trade BTC-01: the target is below the entry, so a fall is profit.
const btc = post("Bitcoin/tether \n\nEntry price: 50946\nTarget : 46800\nStoploss : 53500 \n", "active");
assert.equal(readTrade([btc]).side, -1);
assert.equal(shown([btc], quote(50755)), "+$191.00 · +0.37%");
assert.equal(shown([btc], quote(51946)), "−$1,000.00 · −1.96%");
assert.equal(shown([btc], quote(50946)), "$0.00 · 0.00%");

// Crude oil buy trades, closed at the target.
const oil = post("US OIL \n\nEntry price/current price : 76.88\nTarget : 77.94\nstoploss : 75.8\n", "target_hit_closed");
assert.equal(shown([oil]), "+$1.06 · +1.38%");
const oldOil = post("US OIL \n\nCurrent Price : 77.389 $\nTarget Price : 79.85 $\nStop loss : 75$ \n\nDuration 1 Month", "target_hit_closed");
assert.equal(shown([oldOil]), "+$2.46 · +3.18%");
assert.equal(shown([{ ...oil, trade_status: "stop_loss" }]), "−$1.08 · −1.40%");

// A written exit price wins; a plain close without one shows nothing.
const exit = post("Exit price : 78.29", "target_hit_closed", { parent_post_id: oil.id, created_at: "2026-12-31 01:00:00" });
assert.equal(shown([oil, exit]), "+$1.41 · +1.83%");
assert.equal(shown([{ ...oil, trade_status: "trade_closed" }]), null);
assert.equal(shown([{ ...oil, trade_status: "trade_closed" }, post("Closed at 77.10", "trade_closed", { parent_post_id: oil.id })]), "+$0.22 · +0.29%");
// A stop loss moved past the entry does not turn a buy trade into a sell trade.
const trailed = post("Stop loss : 77.5", "active", { parent_post_id: oil.id, created_at: "2026-12-31 01:00:00" });
assert.equal(shown([{ ...oil, trade_status: "active" }, trailed], quote(77.88)), "+$1.00 · +1.30%");

// Never guess.
const gold = post("Gold Levels \nCurrent trading price : 3599$\nUpper level - 3851$ \nlower levle -  3357$ ", "target_hit_closed");
assert.equal(readTrade([gold]), null, "levels without a target or stop loss");
assert.equal(readTrade([post("Fall", "educational_chart")]), null);
assert.equal(readTrade([post("Entry price: 100\nTarget : 110 / 120", "active")]), null, "two targets on one line");
assert.equal(readTrade([post("Entry price: 100\nTarget : 110\nStoploss : 105", "active")]), null, "target and stop loss on the same side");
// BTC-01 on 1 Jan 2027: 1937 was saved as Total P&L on the first post and an update.
const btcUpdate = post("Update #03\nTime Frame: 4 hours \nTrailing stoploss alert @49850", "active", { parent_post_id: btc.id, trade_display_value: 1937, created_at: "2026-12-30 15:53:50" });
assert.equal(shown([{ ...btc, trade_display_value: 1937 }, btcUpdate], quote(49101)), "+$1,845.00 · +3.62%", "a saved Total P&L does not replace the automatic P&L");
assert.equal(shown([btc], null), null, "no live price");
assert.equal(shown([btc], quote(50755, "2026-12-30T09:00:00Z")), null, "price older than the trade");
assert.equal(shown([{ ...btc, created_at: "2026-12-01 10:00:00" }], quote(50755, "2026-12-20T09:00:00Z")), null, "dead feed");
assert.equal(shown([btc], quote(3500)), null, "price of something else");

const feed = { enabled: true, price_as_of: "2026-12-31T02:10:26.000Z", prices: { bitcoin_usd: 50755, gold_usd_oz: 3531.9, crude_oil_usd_bbl: 77.74, crude_oil_as_on: "2026-12-31T01:04:56.000Z" } };
assert.equal(quoteFor("bitcoin", feed).price, 50755);
assert.equal(quoteFor("crude-oil", feed).asOf, Date.parse("2026-12-31T01:04:56Z"), "oil has its own price time");
assert.equal(quoteFor("gold", { enabled: false }), null, "live feed switched off in Admin");

// Silver per ounce, copper per pound with a third decimal; other units show nothing.
const metal = (category, body, price) => { const trade = readTrade([post(body, "active")], category), result = trade && calculate(trade, quote(price), now); return result ? pnlText(result) : null; };
assert.equal(metal("silver", "Entry price: 41.5\nTarget : 44\nStoploss : 40", 42.26), "+$0.76 · +1.83%");
assert.equal(metal("copper", "Entry price: 6.026\nTarget : 6.4\nStoploss : 5.9", 6.0305), "+$0.005 · +0.07%");
assert.equal(metal("copper", "Entry price: 13200\nTarget : 14000\nStoploss : 12900", 13300), null, "dollars per tonne");
assert.equal(metal("silver", "Entry price: 240000\nTarget : 250000\nStoploss : 235000", 241000), null, "rupees per kilo");
const metalFeed = { enabled: true, price_as_of: "2026-12-31T02:10:26.000Z", prices: { silver_usd_oz: 42.26, silver_as_on: "2026-12-31T02:10:26.000Z", copper_usd_lb: 6.026, copper_as_on: "2026-12-31T01:04:56.000Z" } };
assert.deepEqual([quoteFor("silver", metalFeed).price, quoteFor("copper", metalFeed).price, quoteFor("copper", metalFeed).asOf], [42.26, 6.026, Date.parse("2026-12-31T01:04:56Z")]);
assert.equal(quoteFor("copper", feed), null, "a feed without copper");

for (const page of ["bitcoin", "gold", "silver", "copper", "crude-oil", "global-markets", "index"]) assert.match(read(page + ".html"), /<script src="global-pnl\.js" defer><\/script>/, page);
for (const page of ["nifty", "stocks", "sensex", "bank-nifty"]) assert.doesNotMatch(read(page + ".html"), /global-pnl/, page + " is not changed");
console.log("Global Markets P&L checks passed.");

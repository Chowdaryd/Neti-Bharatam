// Verifies the % change beside Bitcoin, Gold Spot, US 10-Year and WTI Crude on
// the homepage: correct figures, no wrong figure when a source fails, prices
// never affected, and no extra D1 reads. Runs the real Worker, providers mocked.
// Run: node --no-warnings tests/check-market-price-change.mjs
import assert from "node:assert/strict";

const errors = console.error;
console.error = () => {};
const store = new Map();
globalThis.caches = { default: {
  match: async request => store.get(request.url)?.clone(),
  put: async (request, response) => { store.set(request.url, response); },
  delete: async request => store.delete(request.url)
} };
const worker = (await import(new URL("../cloudflare-worker.js", import.meta.url))).default;

let reads = 0;
const statement = {
  bind() { return statement; },
  run: async () => ({ meta: { changes: 0 } }),
  first: async () => { reads++; return { enabled: 1 }; },
  all: async () => { reads++; return { results: [] }; }
};
const env = { DB: { prepare: () => statement }, ADMIN_TOKEN: "test-secret" };

// Real gold closes from the provider, 21-25 Dec 2026 (25 Dec: market shut).
const history = [
  { d: "2026-12-18", c: 3657.53, h: 3711.96, l: 3630.39 },
  { d: "2026-12-21", c: 3619.04, h: 3686.63, l: 3612.92 },
  { d: "2026-12-22", c: 3599.39, h: 3628.02, l: 3570.33 },
  { d: "2026-12-23", c: 3624.84, h: 3624.84, l: 3573.55 },
  { d: "2026-12-24", c: 3636.99, h: 3652.81, l: 3608.57 },
  { d: "2026-12-25", c: 3636.99, h: 3636.99, l: 3636.99 }
];
// Real Yahoo daily bars, 18-24 Dec 2026. After the session Yahoo's own
// chartPreviousClose equals the latest price, so it must not be used.
const yahoo = (price, gmtoffset, bars, latest = bars.at(-1)?.[0] ?? "2026-12-24T18:44:59Z") => ({ chart: { result: [{
  meta: { regularMarketPrice: price, chartPreviousClose: price, regularMarketTime: Date.parse(latest) / 1000, gmtoffset },
  timestamp: bars.map(([time]) => Date.parse(time) / 1000),
  indicators: { quote: [{ close: bars.map(([, close]) => close) }] }
}] } });
const oilBars = [["2026-12-21T05:00:00Z", 81.94], ["2026-12-22T05:00:00Z", 84.34], ["2026-12-23T05:00:00Z", 81.29]];
const yieldBars = [["2026-12-22T13:20:00Z", 5.011], ["2026-12-23T13:20:00Z", 5.028], ["2026-12-24T15:30:00Z", 5.028]];
const oil = (price, ...more) => yahoo(price, -18000, [...oilBars, ...more]);
const spot = (gold = 3636.99, asOf = "2026-12-25T07:30:00.000Z") => ({ xau: { price: 429.43 }, spot_usd_oz: gold, btc_usd: 49515, price_as_of: asOf, data_state: { status: "fresh" } });
const normal = {
  "/api/v1/spot": spot(),
  "/api/v1/history": { points: history },
  "BTC-USD/stats": { open: "47140.60", last: "48356.86" },
  "%5ETNX": yahoo(5.028, -21600, yieldBars),
  "CL%3DF": oil(80.93, ["2026-12-24T14:30:00Z", 80.93])
};
async function feed(changes = {}) {
  const sources = { ...normal, ...changes };
  globalThis.fetch = async input => {
    const url = String(input?.url || input);
    const key = Object.keys(sources).sort((a, b) => b.length - a.length).find(part => url.includes(part));
    const body = key && sources[key];
    if (body === "timeout") throw new DOMException("timed out", "TimeoutError");
    if (!body) return new Response("", { status: 503 });
    return new Response(typeof body === "string" ? body : JSON.stringify(body));
  };
  store.clear();
  const response = await worker.fetch(new Request("https://api.test/live-feed"), env, { waitUntil() {} });
  assert.equal(response.status, 200);
  return (await response.json()).prices;
}

let prices = await feed();
assert.equal(prices.bitcoin_change_24h_pct, 2.58);
assert.equal(prices.us_10y_yield_change_pct, 0, "24 Dec closed level with 23 Dec");
assert.equal(prices.crude_oil_change_pct, -0.44, "24 Dec against 23 Dec close");
assert.equal(prices.gold_change_pct, 0.34, "holiday: last session's move (24 Dec over 23 Dec), not 0%");

// Gold across the trading week.
const gold = async (value, asOf, points = history, updated_at) => (await feed({ "/api/v1/spot": spot(value, asOf), "/api/v1/history": { points, updated_at } })).gold_change_pct;
assert.equal(await gold(3610, "2026-12-23T12:00:00Z", history.slice(0, 4)), 0.29, "open market: against 22 Dec close");
assert.equal(await gold(3650, "2026-12-23T22:30:00Z", history.slice(0, 4)), 0.69, "new session after 22:00 UTC: against 23 Dec close");
assert.equal(await gold(3636.99, "2026-12-26T10:00:00Z"), 0.34, "Saturday after a holiday: last real session");
assert.equal(await gold(3657.53, "2026-12-19T10:00:00Z", [{ d: "2026-12-17", c: 3695.24, h: 3719.04, l: 3657.13 }, history[0]]), -1.02, "Saturday: Friday's move");
assert.equal(await gold(3700, "2026-12-27T22:30:00Z"), 1.73, "Sunday-night reopening: against the last close");
// 25 Dec as it really was: shut, but the quote flickered between 3636.99 and 3638.10.
const flicker = [...history.slice(0, 5), { d: "2026-12-25", c: 3636.99, h: 3638.1, l: 3636.99 }];
assert.equal(await gold(3636.98999, "2026-12-25T13:06:00Z", flicker, "2026-12-25T10:01:04Z"), 0.34, "holiday with a flicker");
assert.equal(await gold(3638.1, "2026-12-25T13:06:00Z", flicker, "2026-12-25T10:01:04Z"), 0.37, "holiday, quote mid-flicker");
assert.equal(await gold(3636.99, "2026-12-26T10:00:00Z", flicker, "2026-12-25T22:01:00Z"), 0.34, "weekend after a flickering holiday");
assert.equal(await gold(3638.1, "2026-12-24T23:00:00Z", flicker, "2026-12-24T22:40:00Z"), 0.03, "first hour of a session: a small move is real");
assert.equal(await gold(3638.1, "2026-12-25T13:06:00Z", [...history.slice(0, 5), { d: "2026-12-25", c: 3638.1, h: 3650, l: 3620 }], "2026-12-25T10:01:04Z"), 0.03, "open market that came back near the last close");
assert.equal(await gold(3650, "2026-12-25T13:06:00Z", flicker, "2026-12-25T10:01:04Z"), 0.36, "price moved after the history was saved");
// 1 Jan 2027 as it really was: shut, with no entry for the day and the price 55 cents off the close.
const newYear = [{ d: "2026-12-29", c: 3542.26, h: 3622.83, l: 3537.92 }, { d: "2026-12-30", c: 3525.61, h: 3571.98, l: 3515.5 }, { d: "2026-12-31", c: 3578.18, h: 3591.64, l: 3509.74 }];
assert.equal(await gold(3577.629883, "2027-01-01T07:30:01Z", newYear, "2027-01-01T04:01:55Z"), 1.48, "holiday with no entry");
assert.equal(await gold(3577.629883, "2027-01-02T07:30:00Z", newYear, "2027-01-02T04:01:00Z"), 1.48, "weekend after it");
assert.equal(await gold(3600, "2027-01-01T07:30:01Z", newYear, "2027-01-01T04:01:55Z"), 0.61, "no entry but the price really moved");
assert.equal(await gold(3580, "2027-01-03T23:30:00Z", newYear, "2027-01-03T22:01:00Z"), 0.05, "Monday session: against the last close");
assert.equal(await gold(3564.96, "2026-12-31T07:16:00Z", [...newYear.slice(0, 2), { d: "2026-12-31", c: 3567.91, h: 3574.72, l: 3509.74 }], "2026-12-31T04:01:01Z"), 1.12, "normal day, as on the live site");
assert.equal(await gold(3636.99, "not a date"), null);
assert.equal(await gold(3636.99, "2026-12-25T07:30:00Z", []), null);

// Oil: the evening session belongs to the next day; repeated bars of one day and empty bars are skipped.
const crude = async quote => (await feed({ "CL%3DF": quote })).crude_oil_change_pct;
assert.equal(await crude(oil(82, ["2026-12-23T23:30:00Z", 82])), 0.87, "18:30 New York: against that day's close");
assert.equal(await crude(oil(80, ["2026-12-24T05:00:00Z", 80.93], ["2026-12-24T21:30:00Z", 80])), -1.59, "same day twice: against 23 Dec");
assert.equal(await crude(oil(80.93, ["2026-12-24T05:00:00Z", null], ["2026-12-24T14:30:00Z", 80.93])), -0.44);
assert.equal((await feed({ "%5ETNX": yahoo(5.1, -21600, yieldBars) })).us_10y_yield_change_pct, 1.43);

// 31 Dec 2026, 11:37 AM IST: Yahoo sent the price with no daily bars. The change
// then comes from the backup closes. NYMEX settled at 76.36 on 30 Dec.
const seconds = time => Date.parse(time) / 1000;
const backup = { points: [
  { t: seconds("2026-12-29T05:00:00Z"), c: 78.93 }, { t: seconds("2026-12-30T05:00:00Z"), c: 76.36 }, { t: seconds("2026-12-31T05:00:00Z"), c: 79.19 }] };
const noBars = yahoo(79.19, -18000, [], "2026-12-31T05:04:59Z");
noBars.chart.result[0].timestamp = undefined;
noBars.chart.result[0].indicators = { quote: [{}] };
prices = await feed({ "CL%3DF": noBars, "symbol=oil": backup });
assert.deepEqual([prices.crude_oil_usd_bbl, prices.crude_oil_change_pct], [79.19, 3.71]);
const stooq = { "CL%3DF": null, "stooq.com": "Symbol,Date,Time,Open,High,Low,Close,Volume\nCL.F,2026-12-31,06:05:00,77.3,79.4,77.2,79.19,100\n" };
prices = await feed({ ...stooq, "symbol=oil": backup });
assert.deepEqual([prices.crude_oil_usd_bbl, prices.crude_oil_change_pct], [79.19, 3.71], "Stooq price also gets its change");
prices = await feed({ ...stooq, "symbol=oil": "timeout" });
assert.deepEqual([prices.crude_oil_usd_bbl, prices.crude_oil_change_pct], [79.19, null], "backup down: price stays, no wrong change");
let asked = [];
await feed();
const answer = globalThis.fetch;
globalThis.fetch = async input => { asked.push(String(input?.url || input)); return answer(input); };
store.clear();
await worker.fetch(new Request("https://api.test/live-feed"), env, { waitUntil() {} });
assert.ok(asked.some(url => url.includes("CL%3DF?range=1mo&interval=1d")), "a month of daily bars");
assert.ok(!asked.some(url => url.includes("symbol=oil")), "backup is not called when Yahoo has the bars");

// A failed change source hides only that change; every price stays.
for (const failure of [null, "timeout", "not json"]) {
  prices = await feed({ "/api/v1/history": failure, "BTC-USD/stats": failure });
  assert.equal(prices.gold_change_pct, null);
  assert.equal(prices.bitcoin_change_24h_pct, null);
  assert.deepEqual([prices.bitcoin_usd, prices.gold_usd_oz, prices.us_10y_yield_pct, prices.crude_oil_usd_bbl], [49515, 3636.99, 5.028, 80.93]);
}
prices = await feed({ "%5ETNX": yahoo(5.03, -21600, []), "CL%3DF": yahoo(80.93, -18000, []) });
assert.deepEqual([prices.us_10y_yield_change_pct, prices.crude_oil_change_pct], [null, null], "no earlier bar: no change");

// Daily fallbacks compare with the observation before the latest one.
prices = await feed({ "%5ETNX?range=1mo": null, "%5ETNX?range=1d": yahoo(5.028, -21600, yieldBars) });
assert.deepEqual([prices.us_10y_yield_pct, prices.us_10y_yield_change_pct], [5.028, null]);
prices = await feed({ "%5ETNX": null, "CL%3DF": null,
  "home.treasury.gov": "<entry><d:NEW_DATE>2026-12-23T00:00:00</d:NEW_DATE><d:BC_10YEAR>5.00</d:BC_10YEAR></entry><entry><d:NEW_DATE>2026-12-24T00:00:00</d:NEW_DATE><d:BC_10YEAR>5.03</d:BC_10YEAR></entry>",
  "DCOILWTICO": "observation_date,DCOILWTICO\n2026-12-21,80.00\n2026-12-22,82.00\n2026-12-23,.\n" });
assert.deepEqual([prices.us_10y_yield_pct, prices.us_10y_yield_as_of, prices.us_10y_yield_change_pct], [5.03, "2026-12-24", 0.6]);
assert.deepEqual([prices.crude_oil_usd_bbl, prices.crude_oil_as_on, prices.crude_oil_change_pct], [82, "2026-12-22", 2.5]);

// Silver and Copper, real Yahoo bars of 28-31 Dec 2026. The general symbol mixes the
// March price with bars of the nearly finished month; the March contract's own bars count.
const metal = (name, price, closes) => {
  const answer = yahoo(price, -18000, closes.map((close, i) => ["2026-12-" + (28 + i) + "T05:00:00Z", close]), "2026-12-31T21:59:59Z");
  answer.chart.result[0].meta.shortName = name;
  return answer;
};
const metals = {
  "/api/v1/spot": { ...spot(), silver_usd_oz: 42.261501 },
  "SI%3DF": metal("Silver Mar 27", 42.54, [41.553, 41.133, 40.274, 42.442]), "SIH27.CMX": metal("Silver Mar 27", 42.54, [41.894, 41.472, 40.569, 42.736]),
  "HG%3DF": metal("Copper Mar 27", 6.026, [5.395, 5.378, 5.4325, 5.9815]), "HGH27.CMX": metal("Copper Mar 27", 6.026, [5.4535, 5.4355, 5.4795, 6.031])
};
prices = await feed(metals);
assert.deepEqual([prices.silver_usd_oz, prices.silver_as_on, prices.silver_change_pct], [42.261501, "2026-12-25T07:30:00.000Z", 4.86], "spot price, March contract's move");
assert.deepEqual([prices.copper_usd_lb, prices.copper_as_on, prices.copper_change_pct], [6.026, "2026-12-31T21:59:59.000Z", 9.97]);
prices = await feed({ ...metals, "/api/v1/spot": spot(), "HGH27.CMX": null });
assert.deepEqual([prices.silver_usd_oz, prices.silver_as_on], [42.54, "2026-12-31T21:59:59.000Z"], "no spot silver: futures price with its own time");
assert.deepEqual([prices.copper_usd_lb, prices.copper_change_pct], [6.026, null], "contract missing: price stays, no wrong change");
prices = await feed({ ...metals, "HG%3DF": "timeout", "SI%3DF": "not json" });
assert.deepEqual([prices.copper_usd_lb, prices.copper_change_pct, prices.silver_usd_oz, prices.silver_change_pct, prices.gold_usd_oz], [null, null, 42.261501, null, 3636.99], "one source down never hides the rest");

// D1: still one settings read per cache refresh, none on a cached response.
reads = 0;
await feed();
assert.equal(reads, 1);
await worker.fetch(new Request("https://api.test/live-feed"), env, { waitUntil() {} });
assert.equal(reads, 1);
console.error = errors;
console.log("Market price change checks passed");

// Live Stocks chart: Worker candle feed (edge cache, no D1) and the level
// parser used by stock-chart.js.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const store = new Map();
globalThis.caches = { default: {
  async match(request) { const hit = store.get(request.url); return hit ? hit.clone() : undefined; },
  async put(request, response) { store.set(request.url, response.clone()); }
} };
const worker = (await import("../cloudflare-worker.js")).default;
const { compactYahooChart, STOCK_CHART_RANGES, matchRoute } = await import("../cloudflare-worker.js");

assert.deepEqual(matchRoute("GET", "/stock-chart"), { ok: true });
assert.deepEqual(Object.keys(STOCK_CHART_RANGES), ["1d", "5d", "1mo", "6mo"]);

const yahoo = {
  chart: { result: [{
    meta: { currency: "INR", symbol: "GODREJPROP.NS", regularMarketPrice: 871.2, chartPreviousClose: 880.1, regularMarketTime: 1766380200 },
    timestamp: [1766376900, 1766377200, 1766377500],
    indicators: { quote: [{ open: [880, 875.5, null], high: [882.444, 876, 873], low: [874, 870, 870.5], close: [875.5, 871, 871.2] }] }
  }], error: null }
};
const compact = compactYahooChart(yahoo, "GODREJPROP");
assert.deepEqual(compact.candles, [[1766376900, 880, 882.44, 874, 875.5], [1766377200, 875.5, 876, 870, 871]],
  "candles are rounded and incomplete bars are dropped");
assert.equal(compact.price, 871.2);
assert.equal(compact.previous_close, 880.1);
assert.equal(compactYahooChart({ chart: { result: [{ meta: { currency: "USD", regularMarketPrice: 5 } }] } }, "X"), null);

let upstreamCalls = 0, lastUpstream = "";
globalThis.fetch = async (url) => {
  upstreamCalls++; lastUpstream = String(url);
  return new Response(JSON.stringify(yahoo), { status: 200, headers: { "content-type": "application/json" } });
};
const env = {}; // No DB binding at all: the route must never touch D1.
const call = (query) => worker.fetch(new Request("https://api.example.workers.dev/stock-chart" + query, { headers: { Origin: "https://neti-bharatam.pages.dev" } }), env);

let response = await call("?symbol=godrejprop&range=5d");
assert.equal(response.status, 200);
let body = await response.json();
assert.equal(body.symbol, "GODREJPROP");
assert.equal(body.range, "5d");
assert.equal(body.candles.length, 2);
assert.match(lastUpstream, /chart\/GODREJPROP\.NS\?range=5d&interval=15m/);
assert.match(response.headers.get("Cache-Control") || "", /max-age=(60|1800)/);
response = await call("?range=5d&symbol=GODREJPROP&utm=x");
assert.equal(response.status, 200);
assert.equal(upstreamCalls, 1, "repeat views are served from the edge cache");
assert.equal((await call("?symbol=bad%20symbol")).status, 400);
assert.equal((await call("?symbol=GODREJPROP&range=10y")).status, 400);
assert.equal(upstreamCalls, 1, "invalid requests never reach Yahoo");
globalThis.fetch = async () => new Response("blocked", { status: 429 });
response = await call("?symbol=TATAMOTORS&range=1d");
assert.equal(response.status, 502, "a blocked feed returns a clean error");

const source = readFileSync(new URL("../cloudflare-worker.js", import.meta.url), "utf8");
const chartBlock = source.slice(source.indexOf("// PUBLIC LIVE STOCK CHART:"), source.indexOf("export async function refreshOpenStockTradesFromYahoo"));
assert.doesNotMatch(chartBlock, /env\.DB|env\.AI/, "the chart feed uses no D1 and no Workers AI");

// --- Level parsing in the browser script ------------------------------------
const sandbox = { window: {}, document: {}, Intl, Date, Number, String, Math, Object };
vm.runInNewContext(readFileSync(new URL("../stock-chart.js", import.meta.url), "utf8"), sandbox);
const { parseLevels, threadLevels, nseOpenNow } = sandbox.window.NBStockChart;
const plain = value => JSON.parse(JSON.stringify(value));
assert.deepEqual(plain(parseLevels("Godrej Consumer Products Limited\nCurrent trading price : 895\nTarget : 1100/1261\nStop loss : 850")), { targets: [1100, 1261], stop: 850, entries: [895] });
assert.deepEqual(plain(parseLevels("Targets ₹920, 960 & 1,000\nSL - 860.5")), { targets: [920, 960, 1000], stop: 860.5, entries: [] });
assert.deepEqual(plain(parseLevels("T1 920 T2 960")), { targets: [920, 960], stop: null, entries: [] });
assert.deepEqual(plain(parseLevels("Entry price 895, no levels yet")), { targets: [], stop: null, entries: [895] });
assert.deepEqual(plain(parseLevels("Reliance Industries\n\nEntry : 1215-1227\nTarget : 1272.1/1307\nDuration : 45 days")), { targets: [1272.1, 1307], stop: null, entries: [1215, 1227] });
assert.deepEqual(plain(parseLevels("MedPlus chart\nEntry Price : 615.15\nTargets : 758/834/864\nAdd More @549")), { targets: [758, 834, 864], stop: null, entries: [615.15] });
assert.deepEqual(plain(threadLevels([
  { id: 1, created_at: "2026-12-20 10:00:00", body: "Target: 1100/1261\nStop loss: 850" },
  { id: 2, created_at: "2026-12-21 10:00:00", body: "SL revised to 880" }
])), { targets: [1100, 1261], stop: 880, entries: [] }, "a newer follow-up's stop loss replaces the original");
const ist = iso => new Date(iso + "+05:30");
assert.equal(nseOpenNow(ist("2026-12-22T10:00:00")), true);
assert.equal(nseOpenNow(ist("2026-12-22T16:00:00")), false);
assert.equal(nseOpenNow(ist("2026-12-20T10:00:00")), false);

console.log("Live stock chart tests passed.");

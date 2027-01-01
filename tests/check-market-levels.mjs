// Verifies Lower/Upper bound levels of Educational charts: what Admin may save, when the
// closing price is added, and that one point outside the range is a fail.
// Run: node --no-warnings tests/check-market-levels.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { readMarketLevels, pickClosingPrice, yahooDailyBars, settleMarketLevels } from "../cloudflare-worker.js";

const at = text => Date.parse(text);
const before = at("2027-01-04T03:00:00Z"); // Monday 8:30 AM IST
const input = { lower: "25200", upper: "25374", period: "day", date: "2027-01-04", close: "" };
const save = (changes, category = "nifty", saved = null, now = before) => readMarketLevels({ ...input, ...changes }, category, saved, now);

// Saving
const day = JSON.parse(save({}).value);
assert.deepEqual([day.lower, day.upper, day.from, day.until, day.close], [25200, 25374, "2027-01-04", "2027-01-04", undefined]);
assert.deepEqual((({ from, until }) => [from, until])(JSON.parse(save({ period: "week", date: "2027-01-06" }).value)), ["2027-01-04", "2027-01-08"]);
assert.equal(JSON.parse(save({ period: "week", date: "2027-01-10" }, "bitcoin").value).until, "2027-01-10", "a Bitcoin week ends on Sunday");
assert.equal(save({ lower: "", upper: "" }).value, null, "empty bounds mean no levels");
assert.equal(readMarketLevels(null, "nifty").value, null);
assert.equal(save({}, "stories").value, null, "only market posts have levels");
for (const wrong of [{ lower: "" }, { upper: "" }, { lower: "25374", upper: "25200" }, { upper: "25200" }, { lower: "abc" }, { date: "" }, { date: "2027-02-30" }, { date: "2027-01-09" }, { close: "25300" }])
  assert.match(save(wrong).error || "", /^Market levels: /, JSON.stringify(wrong));
const closed = at("2027-01-04T10:05:00Z");
assert.deepEqual((({ close, source }) => [close, source])(JSON.parse(save({ close: "25300.5" }, "nifty", null, closed).value)), [25300.5, "admin"]);
const auto = JSON.stringify({ ...day, close: 25300, closed_on: "2027-01-04", source: "auto" });
assert.equal(save({}, "nifty", auto, closed).value, auto, "saving the post again changes nothing");
assert.deepEqual((({ close, set_at }) => [close, set_at !== day.set_at])(JSON.parse(save({ upper: "25290" }, "nifty", auto, closed).value)), [25300, true], "new bounds keep the close and get a new time");
assert.equal(JSON.parse(save({ date: "2027-01-05" }, "nifty", auto, closed).value).close, undefined, "a new date waits for its own close");

// Closing price
const bar = (day, close) => ({ day, close });
const week = [bar("2027-01-01", 25275.5), bar("2027-01-04", 25300), bar("2027-01-05", 25310), bar("2027-01-07", 25390.4)];
assert.equal(pickClosingPrice(week, "2027-01-04", "2027-01-08"), null, "Friday may still be missing");
assert.deepEqual(pickClosingPrice([...week, bar("2027-01-11", 1)], "2027-01-04", "2027-01-08"), { close: 25390.4, closed_on: "2027-01-07" }, "Friday was a holiday");
assert.equal(pickClosingPrice([...week, bar("2027-01-08", null), bar("2027-01-11", 1)], "2027-01-04", "2027-01-08"), null, "never use Thursday when Friday's close is only late");
assert.deepEqual(pickClosingPrice(week, "2027-01-06", "2027-01-06"), { no_session: true });
assert.equal(pickClosingPrice([], "2027-01-06", "2027-01-06"), null);
// Yahoo on 1 January 2027, after the close: the day's own bar is empty.
const yahoo = { meta: { gmtoffset: 19800, regularMarketPrice: 25275.5, regularMarketTime: at("2027-01-01T10:11:11Z") / 1000 }, timestamp: [at("2026-12-31T03:45:00Z") / 1000, at("2027-01-01T03:45:00Z") / 1000], indicators: { quote: [{ close: [25309.900390625, null] }] } };
assert.equal(yahooDailyBars(yahoo, at("2027-01-01T11:00:00Z"))[1].close, 25275.5);
assert.equal(yahooDailyBars(yahoo, at("2027-01-01T10:12:00Z"))[1].close, null, "not before 4:15 PM");
const midday = structuredClone(yahoo); midday.meta.regularMarketTime = at("2027-01-01T06:00:00Z") / 1000;
assert.equal(yahooDailyBars(midday, at("2027-01-01T11:00:00Z"))[1].close, null, "a price from before the close is not the close");

// Adding it to posts
let calls = 0, writes = [];
globalThis.fetch = async () => { calls++; return new Response(JSON.stringify({ chart: { result: [yahoo] } })); };
const env = { DB: { prepare: sql => ({ bind: (...args) => ({ run: async () => { writes.push([sql, args]); return { meta: { changes: 1 } }; } }) }) } };
const levels = (id, changes = {}, category = "nifty") => ({ id, category, market_levels: JSON.stringify({ lower: 25200, upper: 25374, from: "2027-01-01", until: "2027-01-01", ...changes }) });
const evening = at("2027-01-01T11:00:00Z");
await settleMarketLevels(env, [levels(1)], at("2027-01-01T10:30:00Z"));
await settleMarketLevels(env, [levels(2, { close: 25300 }), levels(3, { no_session: true }), { ...levels(4), status: "draft" }, levels(5, {}, "silver"), { id: 6, category: "nifty" }], evening);
assert.equal(calls + writes.length, 0, "no calls or writes when nothing is due");
const due = levels(7);
assert.equal(await settleMarketLevels(env, [due], evening), 1);
assert.deepEqual((({ close, closed_on, source }) => [close, closed_on, source])(JSON.parse(due.market_levels)), [25275.5, "2027-01-01", "auto"]);
assert.deepEqual([calls, writes.length, writes[0][1][1]], [1, 1, 7]);
await settleMarketLevels(env, [levels(7)], evening + 60000);
assert.equal(calls, 1, "tries again only after five minutes");
globalThis.fetch = async () => { throw new Error("offline"); };
const warn = console.warn; console.warn = () => {};
assert.equal(await settleMarketLevels(env, [levels(8)], evening), 0, "an outage never breaks the page");
console.warn = warn;

// What readers see
const element = () => ({ dataset: {}, style: {}, children: [], setAttribute() {}, append(child) { this.children.push(child); } });
const page = { window: {}, document: { documentElement: { lang: "en" }, createElement: element, addEventListener() {} } };
const read = name => readFileSync(new URL("../" + name, import.meta.url), "utf8");
runInNewContext(read("config.js"), page);
const show = (changes, status = "educational_chart") => page.window.NBMarketLevels({ ...levels(1, changes), trade_status: status });
const outcome = close => show({ close, closed_on: "2027-01-01" }).dataset.levelResult;
assert.deepEqual([25200, 25300, 25374].map(outcome), ["success", "success", "success"]);
assert.deepEqual([25199, 25375, 25199.95, 25374.05].map(outcome), ["fail", "fail", "fail", "fail"]);
assert.equal(show({}).dataset.levelResult, "pending");
assert.equal(show({}, "active"), null, "only Educational chart and Market view posts show levels");
assert.equal(page.window.NBMarketLevels({ trade_status: "educational_chart" }), null);
for (const file of ["nifty.html", "posts.js"]) assert.match(read(file), /window\.NBMarketLevels\(post\)/, file + " must show the levels");
console.log("Market levels: saving, closing price and Success/Failed are correct.");

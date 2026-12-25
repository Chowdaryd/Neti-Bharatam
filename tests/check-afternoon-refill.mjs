// Runs the real scheduled() handler minute by minute against a real SQLite
// database and checks the extra 1:02 PM refill of Stories, Science and Maths:
// - it runs once a day, fills the queues and publishes nothing;
// - it does not call Workers AI when every queue is already full;
// - the 9:05, 9:20, 9:35 and 9:55 PM jobs keep their times.
// Run: node --no-warnings tests/check-afternoon-refill.mjs
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";

const CATEGORIES = ["stories", "science", "maths"];
const REFILL = "Afternoon Education queue refill", NIGHT = "Daily seven-day Education queue maintenance";
globalThis.fetch = async url => /\/(stories|science|maths)\/queue-bank\.json$/.test(String(url))
  ? Response.json({ stories: [], lessons: [] }) : new Response("{}", { status: 503 });
console.error = () => {}; console.warn = () => {};

const RealDate = Date;
let now = 0;
globalThis.Date = class extends RealDate {
  constructor(...args) { super(...(args.length ? args : [now])); }
  static now() { return now; }
};
const { default: worker } = await import(new URL("../cloudflare-worker.js", import.meta.url));

const sqlite = new DatabaseSync(":memory:");
sqlite.exec("CREATE TABLE posts (id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT UNIQUE, title TEXT, body TEXT, category TEXT, status TEXT, parent_post_id INTEGER, trade_status TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT);");
let queries = 0;
const DB = { prepare(sql) {
  let args = [];
  const st = {
    bind(...values) { args = values; return st; },
    async first() { queries++; return sqlite.prepare(sql).get(...args) ?? null; },
    async all() { queries++; return { results: sqlite.prepare(sql).all(...args) }; },
    async run() { queries++; const info = sqlite.prepare(sql).run(...args); return { meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } }; }
  };
  return st;
}, async batch(list) { const out = []; for (const st of list) out.push(await st.run()); return out; } };

// Workers AI stand-in: each reply is a different, long enough lesson.
let aiCalls = 0;
const AI = { async run(_model, input) {
  const prompt = String(input.messages?.at(-1)?.content || "");
  if (!prompt.includes("Create one complete bilingual")) throw new Error("not a lesson request");
  const id = String.fromCharCode(97 + Math.floor(aiCalls / 26), 97 + aiCalls++ % 26);
  const count = prompt.includes("bilingual stories lesson") ? 21 : 16;
  const text = word => Array.from({ length: count }, (_, i) => Array(20).fill(word + id).join(" ") + " " + (i + 1) + ".").join("\n");
  return { response: `TITLE_EN: Zorin${id} Quelta${id} Marvo${id}\nTITLE_TE: పాఠం ${id}\nBODY_EN:\n${text("brim")}\nEND_BODY_EN\nBODY_TE:\n${text("పదం")}\nEND_BODY_TE\n` };
} };

const tick = async istTime => {
  now = RealDate.parse(istTime + ":00+05:30");
  const jobs = [];
  await worker.scheduled({ cron: "* * * * *", scheduledTime: now }, { DB, AI }, { waitUntil: job => jobs.push(job) });
  await Promise.allSettled(jobs);
};
const time = minutes => String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0");
const queued = () => Object.fromEntries(CATEGORIES.map(category => [category, sqlite.prepare("SELECT COUNT(*) AS n FROM story_queue WHERE category=? AND status='queued'").get(category).n]));
const published = () => sqlite.prepare("SELECT COUNT(*) AS n FROM posts WHERE category IN ('stories','science','maths')").get().n;
const started = task => sqlite.prepare("SELECT COUNT(*) AS n FROM cron_execution_log WHERE task=? AND status='started'").get(task)?.n;

// 1. Nothing is refilled before 1:02 PM. Then each queue gets one item, and nothing is published.
// The evening before, the site finishes its one-time index of used titles, as it already has on the live site.
for (const start of ["20:00", "20:15", "20:30"]) await tick("2026-12-28T" + start);
await tick("2026-12-29T13:00");
await tick("2026-12-29T13:01");
assert.equal(started(REFILL), 0);
assert.equal(aiCalls, 0);
await tick("2026-12-29T13:02");
assert.equal(started(REFILL), 1);
assert.deepEqual(queued(), { stories: 1, science: 1, maths: 1 }, "each empty queue gets one new item");
assert.equal(aiCalls, 3, "at most one Workers AI item for each category");
assert.equal(published(), 0, "the refill must not publish");

// 2. Over a whole weekday and a whole Sunday every job runs at its own time.
const day = async date => {
  const runs = {};
  for (let minute = 0; minute < 1440; minute++) {
    const tasks = [REFILL, NIGHT, ...CATEGORIES.map(category => "Daily " + category + " publish")];
    const before = tasks.map(started);
    await tick(date + "T" + time(minute));
    tasks.forEach((task, i) => { if (started(task) > before[i]) (runs[task] ||= []).push(time(minute)); });
  }
  return runs;
};
assert.deepEqual(await day("2026-12-30"), {
  [REFILL]: ["13:02"],
  "Daily stories publish": ["21:05", "21:20", "21:35", "21:50"],
  "Daily science publish": ["21:20", "21:35", "21:50"],
  "Daily maths publish": ["21:35", "21:50"],
  [NIGHT]: ["21:55"]
});
assert.equal(published(), 3, "one Story, one Science and one Maths post on the weekday");
assert.deepEqual(await day("2027-01-03"), { [REFILL]: ["13:02"] }, "Sunday only has the afternoon refill");
assert.equal(published(), 3, "nothing is published on Sunday");

// 3. Full queues: no Workers AI call and no new item.
for (let n = 4; n < 26 && Object.values(queued()).some(count => count < 7); n++) await tick("2027-01-" + String(n).padStart(2, "0") + "T13:02");
assert.deepEqual(queued(), { stories: 7, science: 7, maths: 7 });
const calls = aiCalls, waiting = JSON.stringify(sqlite.prepare("SELECT id,publish_date,status FROM story_queue").all());
const last = sqlite.prepare("SELECT MAX(id) AS id FROM cron_execution_log").get().id;
queries = 0;
await tick(new RealDate(now + 5.5 * 3600000).toISOString().slice(0, 10) + "T13:02");
assert.equal(aiCalls, calls, "full queues need no Workers AI");
assert.equal(JSON.stringify(sqlite.prepare("SELECT id,publish_date,status FROM story_queue").all()), waiting);
assert.ok(sqlite.prepare("SELECT id FROM cron_execution_log WHERE id>? AND task=? AND status='success'").get(last, REFILL));
assert.ok(queries <= 40, "a run with full queues stays small, but used " + queries + " queries");

console.log("The 1:02 PM refill fills the Education queues without publishing; evening times are unchanged. Queries with full queues: " + queries + ".");

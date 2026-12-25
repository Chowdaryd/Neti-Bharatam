// Verifies the weekday story themes against a real SQLite database and the real
// stories/queue-bank.json, with the clock moved day by day:
// - before 28 December 2026 the already queued stories publish in their old order;
// - from then on each day publishes a story of its own weekday theme;
// - deleting or publishing a story early does not shift the other days' themes;
// - a day is never left empty.
// Run: node --no-warnings tests/check-story-weekday-themes.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const bank = JSON.parse(readFileSync(new URL("../stories/queue-bank.json", import.meta.url), "utf8"));
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
for (const story of bank.stories.filter(item => item.weekday)) {
  assert.ok(DAYS.includes(story.weekday), story.id + " has an unknown weekday");
  assert.ok(story.body_en.length >= 16 && story.body_en.length === story.body_te.length, story.id + " needs matching English and Telugu lines");
}
assert.equal(new Set(bank.stories.map(item => item.id)).size, bank.stories.length, "story ids must be unique");
const weekdayOf = title => bank.stories.find(item => item.title_en === title)?.weekday;

let bankUp = true;
globalThis.fetch = async url => String(url).endsWith("/stories/queue-bank.json") && bankUp
  ? new Response(JSON.stringify(bank), { status: 200 }) : new Response("{}", { status: 503 });
console.error = () => {}; console.warn = () => {};

// Movable clock: 9:05 PM India time on the chosen day.
const RealDate = Date;
let now = 0;
globalThis.Date = class extends RealDate {
  constructor(...args) { super(...(args.length ? args : [now])); }
  static now() { return now; }
};
const setDay = day => { now = RealDate.parse(day + "T21:05:00+05:30"); };
const addDays = (day, count) => new RealDate(RealDate.parse(day + "T00:00:00Z") + count * 86400000).toISOString().slice(0, 10);
const weekday = day => ["Sun", ...DAYS][new RealDate(day + "T00:00:00Z").getUTCDay()];

const worker = await import(new URL("../cloudflare-worker.js", import.meta.url));

function freshDatabase() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`CREATE TABLE posts (id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT UNIQUE, title TEXT, body TEXT, category TEXT, status TEXT, parent_post_id INTEGER, trade_status TEXT, created_at TEXT, updated_at TEXT);
    CREATE TRIGGER stamp AFTER INSERT ON posts BEGIN UPDATE posts SET created_at=clock() WHERE id=NEW.id; END;
    CREATE TABLE story_queue (id INTEGER PRIMARY KEY AUTOINCREMENT, publish_date TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'stories', title_en TEXT NOT NULL, title_te TEXT NOT NULL, body_en TEXT NOT NULL, body_te TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued', post_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, published_at TEXT, UNIQUE(category, publish_date));`
    .replace("clock()", "(SELECT value FROM test_clock)").replace("CREATE TRIGGER", "CREATE TABLE test_clock (value TEXT); INSERT INTO test_clock VALUES (''); CREATE TRIGGER"));
  const DB = {
    prepare(sql) {
      let args = [];
      const missing = error => /no such table/.test(error.message);
      const st = {
        bind(...values) { args = values; return st; },
        async first() { try { return sqlite.prepare(sql).get(...args) ?? null; } catch (error) { if (missing(error)) return null; throw error; } },
        async all() { try { return { results: sqlite.prepare(sql).all(...args) }; } catch (error) { if (missing(error)) return { results: [] }; throw error; } },
        async run() {
          sqlite.prepare("UPDATE test_clock SET value=?").run(new RealDate(now).toISOString().slice(0, 19).replace("T", " "));
          const info = sqlite.prepare(sql).run(...args); return { meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } };
        }
      };
      return st;
    },
    async batch(statements) { const out = []; for (const st of statements) out.push(await st.run()); return out; }
  };
  return { sqlite, env: { DB } };
}
const { sqlite, env } = freshDatabase();
const old = (date, title) => sqlite.prepare("INSERT INTO story_queue (publish_date,title_en,title_te,body_en,body_te) VALUES (?,?,?,?,?)").run(date, title, "పాత " + title, "Old body " + title, "పాత వివరణ " + title);

// The queue as it stands before the change: bank stories first, then AI ones.
const bankTitle = id => bank.stories.find(item => item.id === id).title_en;
const before = ["dhruva-star-of-devotion", "sudama-friendship-krishna", "gajendra-courage-lake", "markandeya-sage-and-time", "govardhana-village-teamwork"].map(bankTitle);
["2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28"].forEach((date, index) => old(date, before[index]));
old("2026-12-29", "Old AI story one"); old("2026-12-30", "Old AI story two");

const published = {};
async function run(from, to) {
  for (let day = from; day <= to; day = addDays(day, 1)) {
    if (weekday(day) === "Sun") continue;
    setDay(day);
    const result = await worker.publishCategoryQueue(env, "stories", day);
    assert.equal(result.published, true, day + " must publish a story");
    published[day] = result.title_en;
  }
}
await run("2026-12-24", "2026-12-26");
assert.deepEqual(Object.values(published), before.slice(0, 3), "this week keeps its queued order");

await run("2026-12-28", "2026-12-29");
assert.equal(weekdayOf(published["2026-12-28"]), "Mon");
assert.equal(weekdayOf(published["2026-12-29"]), "Tue");

// Admin deletes Wednesday's story and publishes Thursday's early.
const queued = day => sqlite.prepare("SELECT id,title_en FROM story_queue WHERE status='queued' AND publish_date=?").get(day);
const deleted = queued("2026-12-30").title_en;
sqlite.prepare("UPDATE story_queue SET status='deleted' WHERE publish_date='2026-12-30'").run();
const early = queued("2026-12-31");
setDay("2026-12-29");
await worker.publishQueuedStory(env, early.id, "stories", null, { manual: true });
await run("2026-12-30", "2027-01-05");
for (const [day, title] of Object.entries(published)) {
  if (day >= "2026-12-28") assert.equal(weekdayOf(title), weekday(day), day + " published the wrong theme: " + title);
}
const all = Object.values(published);
assert.equal(new Set([...all, early.title_en, deleted]).size, all.length + 2, "no story may repeat, and a deleted story must not return");
assert.ok(before.slice(3).includes(published["2027-01-01"]), "an older mythology story is used on Friday, not wasted");

// Refill and spares: old stories without a theme stay last in line.
const spare = sqlite.prepare("SELECT title_en FROM story_queue WHERE status='queued' AND publish_date LIKE 'spare-%' ORDER BY id").all().map(row => row.title_en);
assert.deepEqual(spare, ["Old AI story one", "Old AI story two"]);

// With no stock for a day and no bank or AI, a spare is published so the day is not empty.
bankUp = false;
sqlite.prepare("DELETE FROM story_queue WHERE status='queued' AND theme_day='Wed'").run();
await run("2027-01-06", "2027-01-06");
assert.equal(published["2027-01-06"], "Old AI story one");
console.log("Stories follow their weekday themes from 28 December 2026.");
for (const [day, title] of Object.entries(published)) console.log(" ", weekday(day), day, title);

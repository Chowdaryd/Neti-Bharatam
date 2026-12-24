// Runs a whole quiz Sunday through the real scheduled() handler and a real
// SQLite database: 4:00 PM draft, 8:00 PM automatic publish, and the fallback
// that builds the quiz from the week's published stories.
// Run: node --no-warnings tests/check-quiz-from-stories.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";

const question = (label, i) => ({ en: label + " question " + i, te: label + " ప్రశ్న " + i, options: [0, 1, 2, 3].map(n => ({ en: "Option " + n, te: "ఎంపిక " + n })), answer: i % 4 });
const files = {};
globalThis.fetch = async url => {
  const name = String(url).match(/\/quiz-bank\/([\w-]+)\.json$/)?.[1];
  if (!name) return new Response("{}", { status: 503 });
  if (files[name] === 500) return new Response("", { status: 500 });
  return files[name] ? Response.json(files[name]) : new Response("", { status: 404 });
};
console.error = () => {}; console.warn = () => {};
const { default: worker } = await import(new URL("../cloudflare-worker.js", import.meta.url));

function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("CREATE TABLE posts (id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT UNIQUE, title TEXT, body TEXT, category TEXT, status TEXT, parent_post_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT);"
    + "CREATE TABLE weekly_quizzes (id INTEGER PRIMARY KEY AUTOINCREMENT, week_start TEXT NOT NULL UNIQUE, questions_json TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'published', created_at TEXT DEFAULT CURRENT_TIMESTAMP);"
    + "CREATE TABLE cron_execution_log (id INTEGER PRIMARY KEY AUTOINCREMENT, cron TEXT, task TEXT, status TEXT, scheduled_at TEXT, started_at TEXT, finished_at TEXT, details TEXT);");
  const DB = { prepare(sql) {
    let args = [];
    const st = {
      bind(...values) { args = values; return st; },
      async first() { return sqlite.prepare(sql).get(...args) ?? null; },
      async all() { return { results: sqlite.prepare(sql).all(...args) }; },
      async run() { const info = sqlite.prepare(sql).run(...args); return { meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } }; }
    };
    return st;
  }, async batch(list) { const out = []; for (const st of list) out.push(await st.run()); return out; } };
  const tick = async istTime => {
    const jobs = [];
    await worker.scheduled({ cron: "* * * * *", scheduledTime: Date.parse(istTime + ":00+05:30") }, { DB }, { waitUntil: job => jobs.push(job) });
    await Promise.allSettled(jobs);
  };
  const story = (title, istTime) => sqlite.prepare("INSERT INTO posts (slug,title,body,category,status,created_at) VALUES (?,?,'b','stories','published',?)")
    .run(title, "[[EN]]" + title + "[[TE]]కథ", new Date(istTime + ":00+05:30").toISOString().slice(0, 19).replace("T", " "));
  const quiz = week => sqlite.prepare("SELECT status,questions_json FROM weekly_quizzes WHERE week_start=?").get(week);
  const log = task => sqlite.prepare("SELECT status,details FROM cron_execution_log WHERE task=? AND status<>'started' ORDER BY id DESC LIMIT 1").get(task);
  // Presses "Generate / Retry Draft" in Admin at the given India time, with a real session.
  const press = async istTime => {
    sqlite.exec("CREATE TABLE IF NOT EXISTS admin_sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, token_hash TEXT, expires_at TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP)");
    sqlite.prepare("INSERT INTO admin_sessions (token_hash,expires_at) VALUES (?,'2999-01-01 00:00:00')").run(createHash("sha256").update("a".repeat(64)).digest("hex"));
    const RealDate = Date, now = RealDate.parse(istTime + ":00+05:30");
    globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return now; } };
    try {
      const origin = "https://neti-bharatam.pages.dev";
      const response = await worker.fetch(new Request("https://api.test/admin/quiz/draft/generate", { method: "POST", headers: { Origin: origin, Authorization: "Bearer " + "a".repeat(64), "Content-Type": "application/json" }, body: "{}" }), { DB, ADMIN_TOKEN: "test" }, { waitUntil() {} });
      return { status: response.status, ...await response.json() };
    } finally { globalThis.Date = RealDate; }
  };
  return { tick, story, quiz, log, press };
}

// 1. A hand-made file: draft at 4:00 PM, not public before 8:00 PM, published at 8:00 PM.
files["2026-12-21"] = { week_start: "2026-12-21", questions: Array.from({ length: 25 }, (_, i) => question("File", i)) };
let day = setup();
await day.tick("2026-12-27T15:59");
assert.equal(day.quiz("2026-12-21"), undefined);
await day.tick("2026-12-27T16:00");
assert.equal(day.quiz("2026-12-21").status, "draft", "the draft is ready for preview at 4:00 PM");
await day.tick("2026-12-27T19:59");
assert.equal(day.quiz("2026-12-21").status, "draft", "nothing is public before 8:00 PM");
await day.tick("2026-12-27T20:00");
assert.equal(day.quiz("2026-12-21").status, "published", "the cron job publishes the quiz at 8:00 PM");
await day.tick("2026-12-27T20:01");
assert.equal(day.log("Weekly quiz automatic publish").status, "skipped", "later ticks do nothing");

// 2. No file for the week: the draft comes from the stories published Monday to Saturday.
const names = ["Tale One", "Tale Two", "Tale Three", "Tale Four", "Tale Five", "Tale Six"];
files["story-questions"] = { stories: [...names, "Last Week", "Sunday Extra"].map(title_en => ({ title_en, questions: Array.from({ length: 5 }, (_, i) => question(title_en, i)) })) };
day = setup();
day.story("Last Week", "2027-01-02T21:05");
names.forEach((title, i) => day.story(title, "2027-01-0" + (4 + i) + "T21:05"));
day.story("Sunday Extra", "2027-01-10T09:00");
await day.tick("2027-01-10T16:00");
let quiz = day.quiz("2027-01-04"), questions = JSON.parse(quiz.questions_json);
assert.equal(quiz.status, "draft");
assert.equal(questions.length, 25);
const counts = names.map(title => questions.filter(q => q.en.startsWith(title)).length);
assert.deepEqual(counts, [5, 4, 4, 4, 4, 4], "every story of the week is asked about; other weeks are not");
assert.equal(new Set(questions.map(q => q.en)).size, 25);
await day.tick("2027-01-10T20:00");
assert.equal(day.quiz("2027-01-04").status, "published");

// 3. Five stories (one day missed) are still enough.
day = setup();
names.slice(0, 5).forEach((title, i) => day.story(title, "2027-01-0" + (4 + i) + "T21:05"));
await day.tick("2027-01-10T16:00");
assert.equal(JSON.parse(day.quiz("2027-01-04").questions_json).length, 25);

// 4. Too few questions: no quiz, and the log names the story without questions.
day = setup();
[...names.slice(0, 4), "Unknown Tale"].forEach((title, i) => day.story(title, "2027-01-0" + (4 + i) + "T21:05"));
await day.tick("2027-01-10T16:00");
await day.tick("2027-01-10T20:00");
assert.equal(day.quiz("2027-01-04"), undefined);
assert.match(day.log("Weekly quiz draft generation").details, /only 20 of 25 questions; no questions yet for: Unknown Tale/);

// 5. The 4:00 PM load failed: the 8:00 PM job loads and publishes the quiz itself.
day = setup();
files["2026-12-21"] = 500;
await day.tick("2026-12-27T16:00");
assert.equal(day.quiz("2026-12-21"), undefined, "a GitHub error is not mistaken for a missing file");
files["2026-12-21"] = { week_start: "2026-12-21", questions: Array.from({ length: 25 }, (_, i) => question("File", i)) };
await day.tick("2026-12-27T20:00");
assert.equal(day.quiz("2026-12-21").status, "published");

// 5b. Admin review: a corrected file replaces the saved draft, and nothing else can.
day = setup();
const fileQuiz = label => ({ week_start: "2026-12-21", questions: Array.from({ length: 25 }, (_, i) => question(label, i)) });
const savedLabel = () => JSON.parse(day.quiz("2026-12-21").questions_json)[0].en;
files["2026-12-21"] = fileQuiz("Mistake");
await day.tick("2026-12-27T16:00");
assert.equal((await day.press("2026-12-27T15:30")).status, 403, "closed before 4:00 PM");
let result = await day.press("2026-12-27T16:30");
assert.equal(result.unchanged, true, "the same file changes nothing");
files["2026-12-21"] = { week_start: "2026-12-21", questions: [] };
assert.equal((await day.press("2026-12-27T17:00")).status, 502);
files["2026-12-21"] = 500;
assert.equal((await day.press("2026-12-27T17:01")).status, 502);
assert.equal(savedLabel(), "Mistake question 0", "a broken or unreadable file keeps the saved draft");
files["2026-12-21"] = fileQuiz("Corrected");
await day.tick("2026-12-27T17:05");
assert.equal(savedLabel(), "Mistake question 0", "cron jobs never replace a draft");
result = await day.press("2026-12-27T17:10");
assert.equal(result.status, 200);
assert.equal(result.replaced, true);
assert.equal(savedLabel(), "Corrected question 0");
assert.equal(day.quiz("2026-12-21").status, "draft", "reloading does not publish");
await day.tick("2026-12-27T20:00");
assert.equal(day.quiz("2026-12-21").status, "published");
files["2026-12-21"] = fileQuiz("Too late");
assert.equal((await day.press("2026-12-27T20:05")).status, 409);
assert.equal(savedLabel(), "Corrected question 0", "a published quiz is never replaced");

// 6. Every stored question set is complete in English, Telugu and Hindi. A title that
// is not in the story bank (yet) is printed: its questions would never be used.
const bank = JSON.parse(readFileSync(new URL("../quiz-bank/story-questions.json", import.meta.url), "utf8"));
const known = new Set(JSON.parse(readFileSync(new URL("../stories/queue-bank.json", import.meta.url), "utf8")).stories.map(item => item.title_en));
for (const item of bank.stories) {
  if (!known.has(item.title_en)) console.log("Note: not in stories/queue-bank.json: " + item.title_en);
  assert.ok(item.questions.length >= 5, item.title_en + " needs at least 5 questions");
  for (const q of item.questions) {
    assert.ok(q.en?.trim() && q.te?.trim() && q.hi?.trim() && q.options?.length === 4 && [0, 1, 2, 3].includes(q.answer), "incomplete question: " + q.en);
    assert.equal(new Set(q.options.map(o => o.en)).size, 4, "repeated option: " + q.en);
    assert.ok(q.options.every(o => o.en?.trim() && o.te?.trim() && o.hi?.trim()));
  }
}

// 7. Full Sundays with the real question sets, six stories a week.
files["story-questions"] = bank;
for (let start = 0; start + 6 <= bank.stories.length; start += 6) {
  day = setup();
  const week = bank.stories.slice(start, start + 6).map(item => item.title_en);
  week.forEach((title, i) => day.story(title, "2027-02-0" + (1 + i) + "T21:05"));
  await day.tick("2027-02-07T16:00");
  await day.tick("2027-02-07T20:00");
  quiz = day.quiz("2027-02-01"); questions = JSON.parse(quiz.questions_json);
  assert.equal(quiz.status, "published");
  assert.equal(questions.length, 25);
  assert.ok(questions.every(q => q.hi && q.options.every(o => o.hi)), "Hindi is stored with the quiz, so no AI is needed");
  for (const title of week) assert.ok(bank.stories.find(item => item.title_en === title).questions.some(q => questions.some(x => x.en === q.en)), "no question for " + title);
}

console.log("Weekly quiz: draft at 4:00 PM, published by the cron job at 8:00 PM, made from the week's stories when no file exists.");

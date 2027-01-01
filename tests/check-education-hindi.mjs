// Verifies the Hindi backfill for Stories, Science and Maths against a real
// SQLite database and a fake Workers AI, and that ordinary English words are no
// longer protected from translation as if they were market symbols.
// Run: node --no-warnings tests/check-education-hindi.mjs
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";

globalThis.fetch = async () => new Response("{}", { status: 503 });
console.error = () => {}; console.warn = () => {};
const { backfillPostTranslations, translateTextToLanguage } = await import(new URL("../cloudflare-worker.js", import.meta.url));

const sent = [];
let broken = "";
const AI = { async run(model, { messages }) {
  const source = messages[1].content.split("SOURCE TEXT:\n")[1];
  sent.push(source);
  if (broken && source.includes(broken)) return { response: "" };
  // Keep the markers, turn every other word into Hindi and add a comma after markers.
  return { response: source.replace(/ZXQPH\d{5}QXZ|[A-Za-z']+/g, word => /^ZXQPH/.test(word) ? word : "शब्द") };
} };

// 1. Only real symbols, amounts and links are protected.
let hindi = await translateTextToLanguage("The scheme covers 7.5 homes. Hold the spoon, buy rice and sell it in 1914, not later.", "hi", "en", { AI });
assert.doesNotMatch(hindi, /[A-Za-z]/, "no English word may be left in the Hindi text: " + hindi);
assert.match(hindi, /7\.5/); assert.match(hindi, /1914,/);
hindi = await translateTextToLanguage("The analysts said BUY NIFTY 24,500 CE at Rs 120.50, which is up 5% from the price seen yesterday evening, and the full report with every detail is at https://example.com/a", "hi", "en", { AI });
for (const token of ["BUY", "NIFTY", "24,500", "CE", "Rs 120.50", "5%", "https://example.com/a"]) assert.ok(hindi.includes(token), token + " must be kept: " + hindi);

// 2. The backfill fills Education gaps, one post per run.
const sqlite = new DatabaseSync(":memory:");
sqlite.exec("CREATE TABLE posts (id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT UNIQUE, title TEXT, body TEXT, category TEXT, status TEXT, parent_post_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT)");
const DB = { prepare(sql) {
  let args = [];
  const st = {
    bind(...values) { args = values; return st; },
    async first() { return sqlite.prepare(sql).get(...args) ?? null; },
    async all() { return { results: sqlite.prepare(sql).all(...args) }; },
    async run() { const info = sqlite.prepare(sql).run(...args); return { meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } }; }
  };
  return st;
} };
const env = { DB, AI };
const post = (slug, category, title, body) => Number(sqlite.prepare("INSERT INTO posts (slug,title,body,category,status) VALUES (?,?,?,?,'published')").run(slug, title, body, category).lastInsertRowid);
const lesson = (slug, category, en) => post(slug, category, "[[EN]]" + en + "[[TE]]పాఠం", "[[EN]]\n" + en + " was written in 1887, and 2 × 3 = 6.\n[[TE]]\n1887లో రాశారు.");
for (let i = 0; i < 5; i++) post("world-" + i, "news", "Headline " + i, "Body " + i);
const ids = [lesson("story-1", "stories", "A Tale"), lesson("science-1", "science", "Sound"), lesson("maths-1", "maths", "Stubborn Fractions")];
const saved = () => sqlite.prepare("SELECT post_id FROM post_translations_v2 WHERE lang='hi' AND post_id IN (" + ids.join() + ") ORDER BY post_id").all().map(row => row.post_id);
const educationRun = 0, normalRun = 900000 * (2 * Math.floor(Date.now() / 1800000) + 1);
broken = "Stubborn";
for (let i = 0; i < 60; i++) await backfillPostTranslations(env, 1, educationRun);
assert.deepEqual(saved(), ids.slice(0, 2), "a post that keeps failing must not block the others");
broken = "";
await backfillPostTranslations(env, 1, educationRun);
assert.deepEqual(saved(), ids);
assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM post_translations_v2 WHERE lang='te' AND post_id IN (" + ids.join() + ")").get().n, 0, "the reviewed Telugu text is never replaced");
assert.match(sqlite.prepare("SELECT body FROM post_translations_v2 WHERE post_id=? AND lang='hi'").get(ids[0]).body, /1887,.*2 × 3 = 6/);

// 3. The other runs, and runs with no Education gap, continue with all other posts.
sent.length = 0;
sqlite.exec("CREATE TABLE IF NOT EXISTS translation_backfill_state (id INTEGER PRIMARY KEY CHECK(id=1), last_post_id INTEGER NOT NULL DEFAULT 0, updated_at TEXT DEFAULT CURRENT_TIMESTAMP); INSERT OR IGNORE INTO translation_backfill_state (id,last_post_id) VALUES (1,0)");
// News is translated before it is published, so the backfill passes over it.
const market = [post("nifty-1", "nifty", "Nifty plan", "Wait for the opening range."), post("gold-1", "gold", "Gold plan", "Wait for the dip.")];
// These two are old: trade posts of the last three days are done before this walk.
sqlite.exec("UPDATE posts SET created_at='2026-01-01 00:00:00' WHERE category IN ('nifty','gold')");
sqlite.exec("UPDATE translation_backfill_state SET last_post_id=" + ids.at(-1));
assert.equal((await backfillPostTranslations(env, 1, normalRun)).last_post_id, market[0]);
assert.equal((await backfillPostTranslations(env, 1, educationRun)).last_post_id, market[1]);
assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM post_translations_v2 t JOIN posts p ON p.id=t.post_id WHERE p.category='news'").get().n, 0);

console.log("Education Hindi: missing translations are filled first, one post per run, and ordinary words are translated.");

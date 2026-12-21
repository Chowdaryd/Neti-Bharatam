// Verifies the D1 read savings against a real SQLite database:
// the 15-minute News cleanup, the Global News "already seen" check, the
// recent-title lookups and the notifications query use indexes instead of
// scanning whole tables, and still return the same results.
// Run: node --no-warnings tests/check-d1-query-savings.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

globalThis.fetch = async () => new Response("{}", { status: 503 });
console.error = () => {}; console.warn = () => {};
const worker = await import(new URL("../cloudflare-worker.js", import.meta.url));
const source = readFileSync(new URL("../cloudflare-worker.js", import.meta.url), "utf8");
const follow = readFileSync(new URL("../follow.js", import.meta.url), "utf8");

const sqlite = new DatabaseSync(":memory:");
sqlite.exec(`CREATE TABLE posts (id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT UNIQUE, title TEXT, body TEXT, category TEXT, status TEXT, parent_post_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT);
CREATE TABLE comments (id INTEGER PRIMARY KEY, post_id INTEGER, comment_text TEXT);
CREATE TABLE site_followers (browser_id TEXT PRIMARY KEY, categories TEXT);
CREATE INDEX idx_posts_category_status_created ON posts(category, status, created_at DESC);
CREATE INDEX idx_posts_status_created ON posts(status, created_at DESC);`);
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
const env = { DB };
const stamp = daysAgo => new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 19).replace("T", " ");
const plan = (sql, ...args) => sqlite.prepare("EXPLAIN QUERY PLAN " + sql).all(...args).map(row => row.detail).join(" | ");

// Seed: 300 old and 200 recent News posts, a registry row each, some education posts.
await worker.cleanupOldNews(env); // creates the registry tables and the new index
const insertPost = sqlite.prepare("INSERT INTO posts (slug,title,body,category,status,created_at) VALUES (?,?,?,?,?,?)");
const insertGlobal = sqlite.prepare("INSERT INTO global_news_registry (story_key,post_id,source_urls_json,source_domains_json,created_at) VALUES (?,?,?,?,?)");
for (let i = 0; i < 500; i++) {
  const old = i < 300, created = stamp(old ? 4 + i / 1000 : i / 1000);
  const id = Number(insertPost.run("world-" + i, "Headline " + i, "Body", "news", "published", created).lastInsertRowid);
  insertGlobal.run("key" + i, id, JSON.stringify(["https://example.com/story-" + i]), JSON.stringify(["example.com"]), created);
  if (old) sqlite.prepare("INSERT INTO comments (post_id, comment_text) VALUES (?, 'old')").run(id);
}
for (let i = 0; i < 50; i++) insertPost.run("story-" + i, "Story " + i, "Body", "stories", "published", stamp(i / 10));

// 1. Cleanup reads through the (category, created_at) index and deletes only old rows.
const cutoff = worker.d1DaysAgo(3);
assert.match(plan("SELECT COUNT(*) AS total FROM posts WHERE category = 'news' AND created_at < ?", cutoff), /USING (COVERING )?INDEX idx_posts_category_created \(category=\? AND created_at<\?\)/);
assert.doesNotMatch(source, /datetime\(created_at\) < " \+ cutoff/, "cleanup must not wrap created_at in datetime()");
await worker.ensureGlobalNewsSeenUrls(env); // fills the seen-URL table once from the registry
const result = await worker.cleanupOldNews(env);
assert.equal(result.deleted, 300);
assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM posts WHERE category='news'").get().n, 200);
assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM posts WHERE category='stories'").get().n, 50, "other categories are untouched");
assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM comments").get().n, 0);
assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM global_news_registry").get().n, 200);
assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM global_news_seen_urls").get().n, 200, "seen URLs age out with their posts");

// 2. The Global News sync looks up only candidate URLs, by primary key.
const seen = await worker.findSeenGlobalNewsUrls(env, ["https://example.com/story-450", "https://example.com/story-10", "https://example.com/brand-new"]);
assert.deepEqual([...seen], ["https://example.com/story-450"], "recent URLs are seen; deleted and new ones are not");
assert.match(plan("SELECT url FROM global_news_seen_urls WHERE url IN (?,?)", "a", "b"), /SEARCH global_news_seen_urls USING (COVERING )?INDEX sqlite_autoindex/);
assert.doesNotMatch(source, /SELECT source_urls_json FROM global_news_registry WHERE created_at/, "the sync must not load 3 days of registry rows");

// 3. Recent-title lookups and notifications use the category index range.
assert.match(plan("SELECT title FROM posts WHERE category='news' AND status='published' AND created_at>=? ORDER BY created_at DESC LIMIT 300", cutoff), /SEARCH posts USING INDEX idx_posts_category_status_created \(category=\? AND status=\? AND created_at>\?\)/);
const notifications = source.match(/"SELECT p\.id, p\.slug, p\.title, p\.category, p\.created_at FROM posts p JOIN json_each[^"]+"/)[0].slice(1, -1);
assert.doesNotMatch(notifications, /datetime\(/, "notifications must compare created_at directly");
sqlite.prepare("INSERT INTO site_followers VALUES ('b', '[\"news\"]')").run();
const since = new Date(Date.now() - 0.35 * 86400000).toISOString();
const rows = sqlite.prepare(notifications).all("b", new Date(Date.parse(since)).toISOString().slice(0, 19).replace("T", " "));
assert.equal(rows.length, 50, "only News posts newer than the cursor are returned");
const notifPlan = plan(notifications, "b", cutoff);
assert.match(notifPlan, /SEARCH p USING INDEX idx_posts_(category_)?status_created/);
assert.doesNotMatch(notifPlan, /SCAN p( |$)/);

// 4. Quiz winners are cached; the follow status is remembered in the browser.
assert.match(source, /writePublicCache\(winnersCacheKey, winnersResponse, 300\)/);
assert.match(follow, /localStorage\.getItem\(followCacheKey\)/);
assert.match(follow, /rememberFollow\(values\)/);
assert.match(follow, /rememberFollow\(\[\]\)/);

console.log("D1 query savings: cleanup, seen-URL checks, title lookups and notifications all use indexes.");

// Publishing from Admin must not fail on a used slug, a lost connection, a title
// without English letters or a slow translation. Real Worker, real SQLite.
// Run: node --no-warnings tests/check-admin-publish-errors.mjs
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

console.error = () => {}; console.warn = () => {};
globalThis.caches = { default: { match: async () => undefined, put: async () => {}, delete: async () => true } };
let githubAnswers = [];
globalThis.fetch = async url => String(url).startsWith("https://api.github.com/") ? new Response("{}", { status: githubAnswers.shift() }) : new Response("", { status: 503 });
const { default: worker } = await import(new URL("../cloudflare-worker.js", import.meta.url));

const sqlite = new DatabaseSync(":memory:");
sqlite.exec("CREATE TABLE posts (id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT UNIQUE, title TEXT, body TEXT, category TEXT, status TEXT, parent_post_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT); CREATE TABLE admin_sessions (token_hash TEXT, expires_at TEXT)");
const token = "a".repeat(64);
sqlite.prepare("INSERT INTO admin_sessions VALUES (?, datetime('now','+1 hour'))").run(createHash("sha256").update(token).digest("hex"));
let broken = "";
const DB = { prepare(sql) {
  let args = [];
  if (broken && sql.startsWith(broken)) throw new Error("D1_ERROR: daily read limit exceeded");
  const st = {
    bind(...values) { args = values; return st; },
    async first() { return sqlite.prepare(sql).get(...args) ?? null; },
    async all() { return { results: sqlite.prepare(sql).all(...args) }; },
    async run() { const info = sqlite.prepare(sql).run(...args); return { meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } }; }
  };
  return st;
}, async batch(list) { return Promise.all(list.map(item => item.run())); } };
let aiCalls = [], answer = async () => { throw new Error("4006"); };
const env = { DB, AI: { run: (model, input) => { aiCalls.push(model); return answer(input); } }, GITHUB_TOKEN: "t", ADMIN_TOKEN: "x" };
const call = async (method, path, body, auth = token) => {
  const waiting = [];
  const response = await worker.fetch(new Request("https://api.test" + path, { method, headers: { Origin: "https://neti-bharatam.pages.dev", "Content-Type": "application/json", Authorization: "Bearer " + auth }, body: JSON.stringify(body) }), env, { waitUntil: work => waiting.push(work) });
  return { waiting, ...(await response.json()), status: response.status };
};
const post = (title, body, extra = {}) => call("POST", "/admin/posts", { title, body, category: "bitcoin", status: "published", ...extra });
const count = () => sqlite.prepare("SELECT COUNT(*) AS n FROM posts").get().n;

// 1. The same post again (the phone lost the answer): one copy, and a success.
const first = await post("BTC-77", "Entry price : 100");
assert.equal(first.status, 201);
const again = await post("BTC-77", "Entry price : 100");
assert.deepEqual([again.status, again.id, count()], [201, first.id, 1]);

// 2. Another post with a used slug gets the next one.
assert.equal((await post("BTC-77", "Entry price : 200")).slug, "btc-77-2");
const update = await post("BTC-77", "Update #01", { slug: "btc-77-01", parent_post_id: first.id });
assert.equal(update.slug, "btc-77-01");
assert.equal((await post("BTC-77", "Update #02", { slug: "btc-77-01", parent_post_id: update.id })).slug, "btc-77-02");

// 3. A title in Telugu only.
const telugu = await post("నిఫ్టీ ప్లాన్", "Update #1");
assert.equal(telugu.status, 201); assert.match(telugu.slug, /^bitcoin-\d{4}-\d{2}-\d{2}t\d{2}-\d{2}$/);

// 4. Total P&L left empty on purpose: no AI reads the screenshot.
const chart = "![c](https://raw.githubusercontent.com/mad7289/Neti-Bharatam/media/uploads/2027/01/c.png)";
aiCalls = [];
const empty = await post("NIFTY-01", "Update #1\n\n" + chart, { category: "nifty", trade_status: "active", trade_pnl_skip: true });
assert.deepEqual([empty.trade_display_value, empty.pnl_extraction, aiCalls.length], [null, "left_empty", 0]);

// 5. A translation that hangs does not hold up the answer, and goes on after it.
const realTimeout = globalThis.setTimeout;
globalThis.setTimeout = (task, ms, ...rest) => realTimeout(task, ms === 12000 ? 20 : ms, ...rest);
let finish; answer = () => new Promise((resolve, reject) => { finish = () => reject(new Error("late")); });
const slow = await post("Gold view this week", "A long text for the service", { category: "gold" });
assert.equal(slow.status, 201); assert.match(slow.translation.error, /still being prepared/); assert.equal(slow.waiting.length, 1);
answer = async () => { throw new Error("late"); }; finish(); await Promise.all(slow.waiting);
globalThis.setTimeout = realTimeout;

// 6. GitHub busy for a moment; a real refusal is still shown.
const picture = { data_url: "data:image/png;base64,iVBORw0KGgo=" };
githubAnswers = [409, 502, 201]; assert.equal((await call("POST", "/admin/images", picture)).status, 201);
githubAnswers = [403]; assert.match((await call("POST", "/admin/images", picture)).error, /permission/);

// 7. The reason of a server error is shown to Admin, and an ended login says so.
broken = "INSERT INTO posts"; assert.equal((await post("X-1", "text")).error, "The server could not finish this: D1_ERROR: daily read limit exceeded"); broken = "";
assert.equal((await call("POST", "/admin/posts", {}, "b".repeat(64))).status, 401);

const admin = readFileSync(new URL("../admin.html", import.meta.url), "utf8");
assert.match(admin, /if\(response\.status===401&&sessionToken\)endSession\(\)/, "an ended login opens the login box");
assert.match(admin, /if\(!editingId&&!\$\("parentPost"\)\.value\)\$\("postSlug"\)/, "typing a title keeps the slug of an update");
console.log("Admin publishing error checks passed.");

// Admin "Space & Limits": real figures only, a warning when a limit is near or
// used up, few D1 rows, and nothing deleted. Runs the real Worker on SQLite.
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";

const sqlite = new DatabaseSync(":memory:");
sqlite.exec("CREATE TABLE admin_sessions (token_hash TEXT, expires_at TEXT); CREATE TABLE posts (id INTEGER PRIMARY KEY, title TEXT, body TEXT); INSERT INTO posts (title,body) VALUES ('కథ','12345'),('ab',NULL);");
const token = "a".repeat(64);
const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)))].map(b => b.toString(16).padStart(2, "0")).join("");
sqlite.prepare("INSERT INTO admin_sessions VALUES (?,datetime('now','+1 hour'))").run(hash);

let size = 120e6, statements = [], databaseError = "";
const prepare = sql => {
  let values = [];
  const run = kind => {
    if (databaseError) throw new Error("D1_ERROR: " + databaseError);
    statements.push(sql);
    const st = sqlite.prepare(sql);
    if (kind === "first") return st.get(...values) ?? null;
    if (kind === "all") return { results: st.all(...values), meta: { size_after: size } };
    return { meta: { changes: Number(st.run(...values).changes) } };
  };
  const st = { bind: (...v) => { values = v; return st; }, first: async () => run("first"), all: async () => run("all"), run: async () => run("run") };
  return st;
};
let cloudflare = {}, cloudflareCalls = [];
globalThis.caches = { default: { match: async () => null, put: async () => {}, delete: async () => {} } };
globalThis.fetch = async (url, init = {}) => {
  if (String(url).includes("api.github.com")) return Response.json({ size: 250000 });
  assert.equal(String(url), "https://api.cloudflare.com/client/v4/graphql");
  cloudflareCalls.push(init);
  const field = JSON.parse(init.body).query.match(/sum\{(\w+)\}/)[1];
  const value = cloudflare[field];
  return value === undefined ? Response.json({ data: null, errors: [{ message: "unknown field" }] })
    : Response.json({ data: { viewer: { accounts: [{ usage: value.map(used => ({ sum: { [field]: used } })) }] } }, errors: null });
};
console.warn = console.error = () => {};
const { default: worker, runWorkersAI, databaseLimitMessage } = await import(new URL("../cloudflare-worker.js", import.meta.url));
const env = { DB: { prepare }, ADMIN_TOKEN: "secret" };
async function call(method, path, login = token) {
  statements = [];
  const response = await worker.fetch(new Request("https://api.test" + path, { method, headers: { Origin: "https://neti-bharatam.pages.dev", ...(login && { Authorization: "Bearer " + login }) } }), env, { waitUntil() {} });
  return { status: response.status, data: await response.json() };
}
const limits = async () => (await call("GET", "/admin/limits")).data;

// Admin only.
assert.equal((await call("GET", "/admin/limits", "")).status, 401);
assert.equal((await call("POST", "/admin/limits/space", "b".repeat(64))).status, 401);

// Without the Cloudflare key: size is measured, the rest says "key", and no figure is invented.
let data = await limits();
assert.deepEqual([data.space.used, data.space.left, data.space.level], [120e6, 380e6, "ok"]);
assert.equal(data.github.used, 250e6);
assert.equal(data.ai.level, "unknown");
assert.deepEqual(data.usage.map(item => [item.id, item.level, item.reason, item.used]), ["reads", "writes", "neurons", "requests"].map(id => [id, "unknown", "key", undefined]));
assert.equal(cloudflareCalls.length, 0);

// Less than 100 MB left is a warning, less than 25 MB left is urgent.
size = 401e6; assert.equal((await limits()).space.level, "low");
size = 480e6; assert.equal((await limits()).space.level, "full");
size = undefined; data = await limits();
assert.deepEqual([data.space.level, data.space.used], ["unknown", undefined]);
size = 120e6;

// Opening the panel reads the session and the small status table, nothing else.
await limits();
assert.equal(statements.length, 2);
assert.ok(statements.every(sql => /FROM (admin_sessions|site_limit_status)/.test(sql)));

// Workers AI: working, used up (time kept from the first refusal), then working again.
const answer = { response: "ok" };
env.AI = { run: async () => answer };
assert.equal(await runWorkersAI(env, "m", {}), answer);
assert.equal((await limits()).ai.level, "ok");
statements = []; await runWorkersAI(env, "m", {});
assert.equal(statements.length, 0, "repeat answers cost no D1 work");
env.AI.run = async () => { throw new Error("4006: you have used up your daily free allocation of 10,000 neurons"); };
await assert.rejects(runWorkersAI(env, "m", {}), /daily free allocation/);
data = await limits();
assert.equal(data.ai.level, "full"); assert.ok(data.ai.blocked_since && data.ai.last_blocked_at);
env.AI.run = async () => { throw new Error("Capacity temporarily exceeded"); };
await assert.rejects(runWorkersAI(env, "m", {}));
assert.equal((await limits()).ai.level, "full", "another error does not change the state");
env.AI.run = async () => answer;
await runWorkersAI(env, "m", {});
data = await limits();
assert.deepEqual([data.ai.level, data.ai.blocked_since], ["ok", null]); assert.ok(data.ai.last_blocked_at);
// A database problem never breaks the AI call.
databaseError = "down"; env.AI.run = async () => { throw new Error("daily free allocation"); };
await assert.rejects(runWorkersAI(env, "m", {}), /daily free allocation/);
databaseError = "";

// With the key: Cloudflare's figures; one missing figure does not hide the others.
Object.assign(env, { CLOUDFLARE_ANALYTICS_TOKEN: "key", CLOUDFLARE_ACCOUNT_ID: "acc" });
cloudflare = { rowsRead: [4000000, 100000], rowsWritten: [], requests: [1200] };
data = await limits();
const usage = Object.fromEntries(data.usage.map(item => [item.id, item]));
assert.deepEqual([usage.reads.used, usage.reads.level], [4100000, "low"]);
assert.deepEqual([usage.writes.used, usage.writes.level], [0, "ok"]);
assert.deepEqual([usage.neurons.level, usage.neurons.reason, usage.neurons.used], ["unknown", "failed", undefined]);
assert.equal(usage.requests.used, 1200);
assert.ok(cloudflareCalls.every(init => init.headers.Authorization === "Bearer key"));
assert.ok(!JSON.stringify(data).includes('"key"'), "the key is never sent to the browser");

// Space check: bytes per table, at most once an hour, and it deletes nothing.
let audit = (await call("POST", "/admin/limits/space")).data.audit;
const posts = audit.tables.find(table => table.name === "posts");
assert.deepEqual([posts.rows, posts.bytes], [2, 1 + 6 + 5 + 1 + 2]);
assert.ok(statements.every(sql => !/^\s*(DELETE|DROP|UPDATE|ALTER)/i.test(sql)));
assert.equal((await call("POST", "/admin/limits/space")).data.audit.checked_at, audit.checked_at);
assert.ok(!statements.some(sql => /FROM "posts"/.test(sql)), "the second check within an hour uses the saved answer");

// A used-up database limit is explained, also on login, instead of "Internal server error".
databaseError = "Your account has exceeded D1's free tier daily row read limit. Upgrade to a paid plan or wait until tomorrow (midnight UTC) to continue.";
for (const [method, path] of [["GET", "/admin/session"], ["POST", "/admin/login"]]) {
  const result = await call(method, path);
  assert.equal(result.status, 503); assert.equal(result.data.limit_reached, true);
  assert.match(result.data.error, /free reading limit.*5:30 AM/);
}
assert.match(databaseLimitMessage(new Error("Your account has exceeded D1's free tier daily row write limit.")), /saving limit/);
assert.match(databaseLimitMessage(new Error("Exceeded maximum DB size.")), /full/);
assert.equal(databaseLimitMessage(new Error("no such column")), "");
console.log("Admin limits verified: measured figures, warnings, AI state, space check, and clear limit messages.");

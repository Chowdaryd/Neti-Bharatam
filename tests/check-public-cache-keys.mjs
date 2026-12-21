// Verifies that public API cache keys ignore query parameters a route does not
// read. Junk such as ?zz=random, &lang=, &view=, &limit=, a trailing slash or a
// reordered query must reuse the cached response instead of reading D1 again.
// Runs the real Worker with an in-memory edge cache and a counting stub DB.
// Run: node tests/check-public-cache-keys.mjs
import assert from "node:assert/strict";

globalThis.fetch = async () => new Response("{}", { status: 503 });
console.error = () => {};
const store = new Map();
const keyOf = request => (typeof request === "string" ? request : request.url);
globalThis.caches = { default: {
  match: async request => {
    const hit = store.get(keyOf(request));
    return hit ? new Response(hit.body, { status: hit.status, headers: hit.headers }) : undefined;
  },
  put: async (request, response) => { store.set(keyOf(request), { body: await response.text(), status: response.status, headers: [...response.headers] }); },
  delete: async request => store.delete(keyOf(request))
} };
const worker = (await import(new URL("../cloudflare-worker.js", import.meta.url))).default;

let reads = 0;
const row = { id: 1, slug: "sample-post", title: "Sample", body: "Body", category: "stories", status: "published", created_at: "2026-12-01 10:00:00", updated_at: "2026-12-01 10:00:00" };
const statement = {
  bind() { return statement; },
  run: async () => ({ meta: { changes: 0 } }),
  first: async () => { reads++; return row; },
  all: async () => { reads++; return { results: [row] }; }
};
const env = { DB: { prepare: () => statement }, ADMIN_TOKEN: "test-secret" };
const get = async path => {
  const response = await worker.fetch(new Request("https://api.test" + path, { headers: { Origin: "https://neti-bharatam.pages.dev" } }), env, { waitUntil() {} });
  await response.text();
  return response.status;
};

const groups = [
  ["/posts?category=stories", ["/posts?category=stories&zz=random1", "/posts?zz=2&category=stories", "/posts/?category=stories", "/posts?category=stories&lang=hi", "/posts?category=stories&lang=te&view=headlines&limit=5", "/posts?category=stories&translation_version=forged"]],
  ["/posts", ["/posts?x=1", "/posts?lang=en", "/posts/"]],
  ["/posts/sample-post", ["/posts/sample-post?zz=1", "/posts/sample-post?lang=hi", "/posts/%73ample-post", "/posts/sample-post/"]],
  ["/comments?post=sample-post", ["/comments?post=sample-post&zz=1", "/comments?zz=2&post=sample-post", "/comments/?post=sample-post"]],
  ["/trade-performance", ["/trade-performance?zz=1", "/trade-performance/?a=b"]],
  ["/announcement", ["/announcement?zz=1", "/announcement/"]]
];
for (const [first, variants] of groups) {
  assert.equal(await get(first), 200, first + " should succeed");
  const before = reads;
  assert.ok(before > 0, first + " should read D1 on its first, uncached call");
  for (const variant of variants) {
    assert.equal(await get(variant), 200, variant + " should succeed");
    assert.equal(reads, before, variant + " read D1 again instead of reusing the cache for " + first);
  }
}

// Different real inputs still get their own entries.
let before = reads;
await get("/posts?category=science");
assert.ok(reads > before, "a different category must not reuse the stories cache");
before = reads;
await get("/posts/another-post");
assert.ok(reads > before, "a different slug must not reuse another article's cache");

// Posting a comment clears the cached comment list for that post.
assert.ok(store.has("https://api.test/comments?post=sample-post"));
const postEnv = { ...env, DB: { prepare: sql => {
  const answer = /FROM posts WHERE slug/.test(sql) ? { id: 1 } : /INSERT INTO rate_limits/.test(sql) ? { count: 1 } : null;
  const s = { bind() { return s; }, run: async () => ({ meta: { changes: 1, last_row_id: 9 } }), first: async () => answer, all: async () => ({ results: [] }) };
  return s;
} } };
const posted = await worker.fetch(new Request("https://api.test/comments", { method: "POST", headers: { Origin: "https://neti-bharatam.pages.dev", "Content-Type": "application/json" }, body: JSON.stringify({ post_slug: "sample-post", visitor_name: "Ravi", comment_text: "Nice story" }) }), postEnv, { waitUntil() {} });
assert.equal(posted.status, 201, "the test comment should be accepted");
assert.ok(!store.has("https://api.test/comments?post=sample-post"), "a new comment should clear the cached comment list");

console.log("Public cache keys ignore unknown query parameters: " + groups.reduce((n, [, v]) => n + v.length, 0) + " junk variants reused the cache with no extra D1 reads.");

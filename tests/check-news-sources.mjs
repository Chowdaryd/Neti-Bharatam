// Verifies that a news article names and links its original publisher, using
// columns read in the same single article query (no extra D1 reads), and that
// the private registry columns are not exposed raw.
// Run: node tests/check-news-sources.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

globalThis.fetch = async () => new Response("{}", { status: 503 });
console.error = () => {};
globalThis.caches = { default: { match: async () => undefined, put: async () => {}, delete: async () => true } };
const worker = (await import(new URL("../cloudflare-worker.js", import.meta.url))).default;

const base = { id: 7, title: "Gold steadies", body: "Gold held near a record.", category: "news", parent_post_id: null, created_at: "2026-12-21 10:00:00", updated_at: "2026-12-21 10:00:00", title_te: "", body_te: "" };
const run = async (slug, extra) => {
  const sql = [];
  const env = { ADMIN_TOKEN: "x", DB: { prepare: text => {
    sql.push(text);
    const isArticle = /WHERE p\.slug = \?/.test(text);
    const s = { bind() { return s; }, run: async () => ({ meta: {} }), first: async () => (isArticle ? { ...base, slug, ...extra } : null), all: async () => ({ results: [] }) };
    return s;
  } } };
  const response = await worker.fetch(new Request("https://api.test/posts/" + slug, { headers: { Origin: "https://neti-bharatam.pages.dev" } }), env, { waitUntil() {} });
  return { data: await response.json(), articleQueries: sql.filter(q => /FROM posts p/.test(q) && /WHERE p\.slug/.test(q)) };
};

let { data, articleQueries } = await run("world-abc", { global_source_urls: JSON.stringify(["https://www.bloomberg.com/news/a", "https://www.cnbc.com/b", "javascript:alert(1)", "https://www.bloomberg.com/news/c"]) });
assert.equal(articleQueries.length, 1, "sources must come from the one article query");
assert.match(articleQueries[0], /g\.source_urls_json/);
assert.deepEqual(data.post.sources, [{ name: "Bloomberg", url: "https://www.bloomberg.com/news/a" }, { name: "CNBC", url: "https://www.cnbc.com/b" }]);
assert.ok(!("global_source_urls" in data.post) && !("pib_source_url" in data.post), "raw registry columns must not be returned");

({ data } = await run("pib-123", { pib_source_url: "https://www.pib.gov.in/PressReleasePage.aspx?PRID=123" }));
assert.deepEqual(data.post.sources, [{ name: "Press Information Bureau (PIB)", url: "https://www.pib.gov.in/PressReleasePage.aspx?PRID=123" }]);

({ data } = await run("world-unknown", { global_source_urls: JSON.stringify(["https://news.example.org/x"]) }));
assert.deepEqual(data.post.sources, [{ name: "news.example.org", url: "https://news.example.org/x" }]);

({ data } = await run("world-none", {}));
assert.deepEqual(data.post.sources, []);

// Both news pages render the credit, and no page still calls aggregated items "original reports".
for (const file of ["news.html", "news-article.html"]) {
  const html = readFileSync(new URL("../" + file, import.meta.url), "utf8");
  assert.match(html, /nbAppendNewsSource\(meta,/, file + " should show the source credit");
  assert.doesNotMatch(html, /original news reports/i, file + " should not claim original reporting");
}
assert.match(readFileSync(new URL("../config.js", import.meta.url), "utf8"), /window\.nbAppendNewsSource = /);
console.log("News articles credit and link their original publishers, with no extra D1 queries.");

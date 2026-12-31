// Verifies that repository-only files are kept off the public website, that
// normal pages and assets never invoke the Pages Function, and that the quiz
// bank can be read from a private repository.
// Run: node --no-warnings tests/check-private-files.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";

const root = new URL("..", import.meta.url);
const routes = JSON.parse(readFileSync(new URL("_routes.json", root), "utf8"));
const { isBlockedPath, onRequest } = await import(new URL("functions/_middleware.js", root));
const matchesRoute = path => routes.include.some(rule => rule.endsWith("/*") ? path.startsWith(rule.slice(0, -1)) : path === rule);

assert.ok(routes.include.length > 0 && routes.include.length + routes.exclude.length <= 100 && routes.include.every(rule => rule.length <= 100), "_routes.json must meet Cloudflare's limits");

// Files the website really serves.
const publicFile = name => /\.(html|css|svg|png|webp|txt|xml)$/.test(name) || ["config.js", "page.js", "script.js", "posts.js", "post-browser.js", "follow.js", "ticker.js", "live-pnl-note.js", "global-pnl.js", "market-stories.js", "_headers"].includes(name);
const publicDirs = new Set(["assets"]);
const ignored = new Set([".git", "node_modules", "functions", "_routes.json"]);

for (const name of readdirSync(root)) {
  if (ignored.has(name)) continue;
  const isDir = statSync(new URL(name, root)).isDirectory();
  const path = "/" + name + (isDir ? "/x.json" : "");
  if (isDir ? publicDirs.has(name) : publicFile(name)) {
    assert.equal(isBlockedPath(path), false, path + " is a public file and must not be blocked");
    assert.equal(matchesRoute(path), false, path + " must not invoke the Function");
  } else {
    assert.ok(isBlockedPath(path), path + " is repository-only and must be blocked");
    assert.ok(matchesRoute(path), path + " must be listed in _routes.json");
  }
}
// Pages that share a name with a blocked folder are never blocked.
for (const page of ["/", "/stories", "/science", "/maths", "/quiz", "/stories.html", "/maths.html", "/news-article?slug=x"]) {
  assert.equal(isBlockedPath(page), false, page + " must stay public");
}
for (const secret of ["/quiz-bank/2026-12-07.json", "/cloudflare-worker.js", "/wrangler.toml", "/stories/queue-bank.json", "/maths/queue-bank.json", "/tests/smoke.mjs", "/migrations/0001_baseline.sql"]) {
  assert.ok(isBlockedPath(secret) && matchesRoute(secret), secret + " must be blocked");
}

// The Function answers 404 with the site's 404 page, and passes pages through.
const assets = { fetch: async () => new Response("<h1>Not found page</h1>", { status: 200 }) };
let response = await onRequest({ request: new Request("https://site.test/quiz-bank/2026-12-07.json"), env: { ASSETS: assets }, next: async () => new Response("SECRET") });
assert.equal(response.status, 404);
assert.equal(await response.text(), "<h1>Not found page</h1>");
assert.equal(response.headers.get("X-Robots-Tag"), "noindex");
response = await onRequest({ request: new Request("https://site.test/stories"), env: { ASSETS: assets }, next: async () => new Response("Stories page") });
assert.equal(response.status, 200);
assert.equal(await response.text(), "Stories page");

// Quiz bank source: private repository with a token when configured, public otherwise.
const calls = [];
globalThis.fetch = async (url, init) => { calls.push({ url: String(url), auth: init?.headers?.Authorization || "" }); return new Response("{}"); };
console.error = () => {};
const { fetchQuizBank } = await import(new URL("cloudflare-worker.js", root));
await fetchQuizBank({ QUIZ_BANK_REPO: "mad7289/Neti-Bharatam-quiz", GITHUB_TOKEN: "t0ken" }, "2026-12-28");
assert.equal(calls[0].url, "https://api.github.com/repos/mad7289/Neti-Bharatam-quiz/contents/quiz-bank/2026-12-28.json");
assert.equal(calls[0].auth, "Bearer t0ken");
await fetchQuizBank({}, "2026-12-28");
assert.equal(calls[1].url, "https://raw.githubusercontent.com/mad7289/Neti-Bharatam/main/quiz-bank/2026-12-28.json");
await assert.rejects(() => fetchQuizBank({ QUIZ_BANK_REPO: "bad repo name" }, "2026-12-28"));

console.log("Repository-only files are blocked, pages stay public, and the quiz bank can come from a private repo.");

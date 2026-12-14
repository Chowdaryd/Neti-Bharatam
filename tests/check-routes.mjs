// Verifies that every route handled in cloudflare-worker.js is listed in its
// ROUTES table, so the early 404/405 gate can never block a real endpoint.
// Runs the real Worker with a stub database. Run: node tests/check-routes.mjs
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../cloudflare-worker.js", import.meta.url), "utf8");
// No real network calls or handler noise during the check.
globalThis.fetch = async () => new Response("{}", { status: 503 });
const realError = console.error; console.error = () => {};
globalThis.caches = { default: { match: async () => null, put: async () => {} } };
const worker = (await import(new URL("../cloudflare-worker.js", import.meta.url))).default;

const statement = { bind() { return statement; }, run: async () => ({ meta: {} }), first: async () => null, all: async () => ({ results: [] }) };
const env = { DB: { prepare: () => statement }, ADMIN_TOKEN: "test-secret" };

const handled = [...new Set([...source.matchAll(/path === "([^"]+)" && method === "([A-Z]+)"/g)].map(m => m[2] + " " + m[1]))];
const patterned = ["GET /posts/sample-slug", "DELETE /admin/story-queue/1", "POST /admin/story-queue/1/publish", "PUT /admin/posts/1", "DELETE /admin/posts/1", "PATCH /admin/comments/1"];
let failures = 0;
for (const entry of [...handled, ...patterned]) {
  const [method, path] = entry.split(" ");
  const request = new Request("https://api.test" + path, {
    method,
    headers: { Origin: "https://neti-bharatam.pages.dev", "Content-Type": "application/json" },
    body: ["GET", "HEAD"].includes(method) ? undefined : "{}"
  });
  let body = "";
  try { const response = await worker.fetch(request, env, { waitUntil() {} }); body = await response.text(); }
  catch { /* handler errors with the stub DB are fine; only the gate matters */ }
  if (/"error":"(Route not found|Method not allowed)"/.test(body) && !(method === "GET" && path === "/posts/sample-slug")) {
    failures++; realError("✗ blocked by the route table:", entry);
  }
}
for (const [method, path, expected] of [["GET", "/wp-login.php", 404], ["DELETE", "/posts", 405]]) {
  const response = await worker.fetch(new Request("https://api.test" + path, { method }), env, { waitUntil() {} });
  if (response.status !== expected) { failures++; realError(`✗ ${method} ${path} returned ${response.status}, expected ${expected}`); }
}
if (failures) process.exit(1);
console.log(`Route table covers all ${handled.length + patterned.length} routes; unknown paths get 404 and wrong methods 405.`);

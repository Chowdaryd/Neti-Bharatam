// Admin can delete a wrongly uploaded image, but never one that a saved post uses.
// Runs the real Worker with a stub database and a stub GitHub.
import assert from "node:assert/strict";

const base = "https://raw.githubusercontent.com/mad7289/Neti-Bharatam/media/";
const file = "uploads/2026/12/11111111-2222-4333-8444-555555555555.png";
let bodies = [], githubCalls = [];
globalThis.fetch = async (url, init = {}) => {
  githubCalls.push((init.method || "GET") + " " + new URL(url).pathname);
  return Response.json({ sha: "abc" });
};
globalThis.caches = { default: { match: async () => null, put: async () => {} } };
const worker = (await import(new URL("../cloudflare-worker.js", import.meta.url))).default;
const prepare = sql => {
  const statement = {
    bind: () => statement, run: async () => ({ meta: { changes: 1 } }),
    first: async () => /admin_sessions/i.test(sql) ? { id: 1, ok: 1, expires_at: "2999-01-01 00:00:00" } : null,
    all: async () => ({ results: sql === "SELECT body FROM posts" ? bodies.map(body => ({ body })) : [] })
  };
  return statement;
};
const env = { DB: { prepare }, ADMIN_TOKEN: "test-secret", GITHUB_TOKEN: "test" };
async function remove(url, token = "a".repeat(64)) {
  githubCalls = [];
  const response = await worker.fetch(new Request("https://api.test/admin/images", {
    method: "DELETE",
    headers: { Origin: "https://neti-bharatam.pages.dev", "Content-Type": "application/json", ...(token && { Authorization: "Bearer " + token }) },
    body: JSON.stringify({ url })
  }), env, { waitUntil() {} });
  return { status: response.status, data: await response.json() };
}

assert.equal((await remove(base + file, "")).status, 401, "needs an Admin login");
assert.equal(githubCalls.length, 0);

let result = await remove(base + file);
assert.deepEqual([result.status, result.data.deleted], [200, true]);
assert.ok(githubCalls.some(call => call.startsWith("DELETE ") && call.endsWith(file)));

bodies = ["Trade\n\n![chart](" + base + file + ")"];
result = await remove(base + file);
assert.deepEqual([result.status, result.data.deleted], [200, false], "an image in a saved post stays");
assert.equal(githubCalls.length, 0);

for (const url of ["", base + "uploads/../index.html", base.replace("/media/", "/main/") + file, base + file + "?x=1"]) {
  assert.equal((await remove(url)).status, 400, "refused: " + url);
  assert.equal(githubCalls.length, 0);
}
console.log("Admin image delete verified: login needed, saved posts keep their images, other files are refused.");

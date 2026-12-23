// Keeps repository-only files off the public website.
//
// Cloudflare Pages serves every file in the repository root. This function
// runs ONLY for the paths listed in /_routes.json (Worker source, deployment
// config, quiz and Education banks, tests, migrations), so normal page and
// asset requests never invoke it and use no Workers requests. It never touches
// the API or D1.
const BLOCKED_FILES = new Set([
  "/cloudflare-worker.js", "/wrangler.toml", "/package.json", "/package-lock.json",
  "/WORKER-DEPLOYMENT.md", "/cloudflare-migration.sql", "/follow-migration.sql", "/_routes.json"
]);
const BLOCKED_FOLDERS = ["/quiz-bank/", "/stories/", "/science/", "/maths/", "/migrations/", "/tests/", "/opstra-sync-extension/", "/opstra-pnl-extension/", "/functions/", "/.github/"];

export function isBlockedPath(pathname) {
  const path = decodeURIComponent(String(pathname || "/")).replace(/\/{2,}/g, "/");
  const lower = path.toLowerCase();
  if (BLOCKED_FILES.has(path) || [...BLOCKED_FILES].some(file => file.toLowerCase() === lower)) return true;
  return BLOCKED_FOLDERS.some(folder => lower.startsWith(folder));
}

export async function onRequest(context) {
  const url = new URL(context.request.url);
  let blocked = true;
  try { blocked = isBlockedPath(url.pathname); } catch { blocked = true; }
  if (!blocked) {
    // A page such as /stories or /maths that happens to share a folder name.
    const response = await context.next();
    const passed = new Response(response.body, response);
    passed.headers.set("X-NB-Guard", "pass");
    return passed;
  }
  let body = "Page not found";
  try {
    const page = await context.env.ASSETS.fetch(new URL("/404", url.origin));
    if (page.ok) body = await page.text();
  } catch { /* fall back to the plain message */ }
  return new Response(body, {
    status: 404,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
      "X-NB-Guard": "blocked"
    }
  });
}

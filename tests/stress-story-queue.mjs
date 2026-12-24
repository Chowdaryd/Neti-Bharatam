// Randomised check of the Stories queue: odd starting queues, deletions, early
// publishing, overlapping refills, missed evenings, and GitHub or Workers AI being
// unavailable. Fixed seeds, so a failure can be repeated.
// Run: node --no-warnings tests/stress-story-queue.mjs [runs] [first run]
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const RealDate = Date, DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const START = "2026-12-28", ORIGIN = "https://neti-bharatam.pages.dev";
const bank = JSON.parse(readFileSync(new URL("../stories/queue-bank.json", import.meta.url), "utf8"));
const addDays = (day, count) => new RealDate(RealDate.parse(day + "T00:00:00Z") + count * 86400000).toISOString().slice(0, 10);
const weekday = day => DAYS[new RealDate(day + "T00:00:00Z").getUTCDay()];
let now = 0, bankUp = true, seed = 1, aiCount = 0;
globalThis.Date = class extends RealDate {
  constructor(...args) { super(...(args.length ? args : [now])); }
  static now() { return now; }
};
const at = (day, time) => { now = RealDate.parse(day + "T" + time + ":00+05:30"); };
const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const chance = p => random() < p;
globalThis.fetch = async url => String(url).endsWith("/stories/queue-bank.json") && bankUp
  ? new Response(JSON.stringify(bank)) : new Response("{}", { status: 503 });
console.error = () => {}; console.warn = () => {};
const wait = () => new Promise(resolve => setImmediate(resolve));

function database() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.function("clock", () => new RealDate(now).toISOString().slice(0, 19).replace("T", " "));
  sqlite.exec(`CREATE TABLE posts (id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT UNIQUE, title TEXT, body TEXT, category TEXT, status TEXT, parent_post_id INTEGER, trade_status TEXT, created_at TEXT, updated_at TEXT);
    CREATE TABLE admin_sessions (token_hash TEXT, expires_at TEXT);
    CREATE TABLE story_queue (id INTEGER PRIMARY KEY AUTOINCREMENT, publish_date TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'stories', title_en TEXT NOT NULL, title_te TEXT NOT NULL, body_en TEXT NOT NULL, body_te TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued', post_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, published_at TEXT, UNIQUE(category, publish_date))`);
  const prepare = sql => {
    let args = [];
    const text = sql.replaceAll("CURRENT_TIMESTAMP", /CREATE TABLE/.test(sql) ? "CURRENT_TIMESTAMP" : "clock()").replaceAll("datetime('now'", "datetime(clock()");
    const st = {
      bind(...values) { args = values; return st; },
      async first() { await wait(); return sqlite.prepare(text).get(...args) ?? null; },
      async all() { await wait(); return { results: sqlite.prepare(text).all(...args) }; },
      async run() { await wait(); const info = sqlite.prepare(text).run(...args); return { meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } }; }
    };
    return st;
  };
  return { sqlite, DB: { prepare, async batch(list) { const out = []; for (const st of list) out.push(await st.run()); return out; } } };
}
const lines = (text, count) => Array.from({ length: count }, (_, i) => text + " " + (i + 1) + ".").join("\n");
function aiReply(mode, prompt) {
  if (mode === "down") throw new Error("AI unavailable");
  if (mode === "broken") return { response: "Sorry, no." };
  const id = ++aiCount, theme = (prompt.match(/date (\d{4}-\d{2}-\d{2})/) || [])[1];
  // Every reply is about something else, as real stories are: its words are its own.
  const own = [..."pqrst"].map(letter => letter + String(id).padStart(4, "0").replace(/\d/g, digit => "abcdefghij"[digit]) + "o").join(" ");
  return { response: `TITLE_EN: AI ${weekday(theme)} story ${id} ${own}\nTITLE_TE: ఏఐ కథ ${id}\nBODY_EN:\n${lines(own, 21)}\nEND_BODY_EN\nBODY_TE:\n${lines("తెలుగు వాక్యం " + id, 21)}\nEND_BODY_TE\n` };
}
const tokenHash = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("a".repeat(64)))).toString("hex");
const themeOf = title => bank.stories.find(item => item.title_en === title)?.weekday || (title.match(/^AI (\w{3}) story/) || [])[1] || null;

const runs = Number(process.argv[2] || 40), first = Number(process.argv[3] || 1);
const stats = { published: 0, onTheme: 0, spares: 0, empty: 0, ai: 0 };
for (let run = first; run < first + runs; run++) {
  seed = run * 7919;
  const worker = await import(new URL("../cloudflare-worker.js?run=" + run, import.meta.url));
  const { sqlite, DB } = database();
  let aiMode = "ok";
  const env = { DB, ADMIN_TOKEN: "test", AI: { run: async (_model, input) => aiReply(aiMode, String(input.messages?.at(-1)?.content || "")) } };
  sqlite.prepare("INSERT INTO admin_sessions VALUES (?, '2099-01-01 00:00:00')").run(tokenHash);
  const admin = async (method, path, body) => {
    const response = await worker.default.fetch(new Request("https://api.test" + path, { method, headers: { Origin: ORIGIN, Authorization: "Bearer " + "a".repeat(64), "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined }), env, { waitUntil() {} });
    assert.ok(response.status < 500, `run ${run}: ${method} ${path} answered ${response.status} ${await response.clone().text()}`);
    return { status: response.status, body: await response.json() };
  };
  // Starting queue: 0-9 old rows on arbitrary consecutive dates, some already deleted.
  let date = addDays("2026-12-20", Math.floor(random() * 9));
  const olds = [...bank.stories.filter(item => item.weekday === "Fri").slice(2, 7).map(item => [item.title_en, item.title_te]), ...[1, 2, 3, 4].map(i => ["Old AI " + i, "పాత ఏఐ " + i])].slice(0, Math.floor(random() * 10));
  for (const [en, te] of olds) {
    sqlite.prepare("INSERT INTO story_queue (publish_date,title_en,title_te,body_en,body_te,status) VALUES (?,?,?,?,?,?)").run(date, en, te, "Body " + en, "వివరణ " + en, chance(0.2) ? "deleted" : "queued");
    date = addDays(date, 1);
  }
  const deletedTitles = new Set(sqlite.prepare("SELECT title_en FROM story_queue WHERE status='deleted'").all().map(row => row.title_en));
  const firstDay = addDays("2026-12-24", Math.floor(random() * 8)); // merged early or late
  for (let day = firstDay, n = 0; n < 32; day = addDays(day, 1), n++) {
    bankUp = !chance(0.12); aiMode = chance(0.6) ? "ok" : chance(0.5) ? "down" : "broken";
    at(day, "11:00");
    if (chance(0.25)) await Promise.all([admin("POST", "/admin/story-queue/maintain", { category: "stories" }), admin("POST", "/admin/story-queue/maintain", { category: "stories" })]);
    for (let i = 0; i < 3 && chance(0.3); i++) {
      const list = (await admin("GET", "/admin/story-queue?category=stories")).body.stories;
      if (!list.length) break;
      const pick = list[Math.floor(random() * list.length)];
      if (chance(0.75)) { await admin("DELETE", "/admin/story-queue/" + pick.id); deletedTitles.add(pick.title_en); }
      else await admin("POST", "/admin/story-queue/" + pick.id + "/publish", {});
    }
    if (weekday(day) === "Sun" || chance(0.04)) continue; // Sunday, or the whole evening was missed
    at(day, "21:05");
    const before = await worker.findEducationDayPost(env, "stories", day);
    const stock = sqlite.prepare("SELECT * FROM story_queue WHERE category='stories' AND status='queued'").all();
    const refill = chance(0.2) ? admin("POST", "/admin/story-queue/maintain", { category: "stories" }) : null;
    const results = await Promise.all(chance(0.2)
      ? [worker.publishCategoryQueue(env, "stories", day), worker.publishCategoryQueue(env, "stories", day)]
      : [worker.publishCategoryQueue(env, "stories", day)]);
    await refill;
    const done = results.filter(result => result.published);
    assert.ok(done.length <= 1, `run ${run} ${day}: published twice`);
    if (before.published) assert.equal(done.length, 0, `run ${run} ${day}: published although today's story was out`);
    else if (!done.length) { stats.empty++; assert.ok(!stock.length, `run ${run} ${day}: no story although ${stock.length} were queued: ${JSON.stringify(results)}`); }
    else {
      stats.published++;
      const title = done[0].title_en, theme = themeOf(title);
      if (theme === null) stats.spares++; else if (/^AI /.test(title)) stats.ai++;
      if (day >= START) {
        if (theme === weekday(day)) stats.onTheme++;
        else assert.ok(!stock.some(row => row.theme_day === weekday(day)), `run ${run} ${day}: "${title}" published although a ${weekday(day)} story was queued`);
      }
    }
    if (chance(0.9)) { at(day, "21:55"); await admin("POST", "/admin/story-queue/maintain", { category: "stories" }); }
    // Queue health.
    const rows = sqlite.prepare("SELECT publish_date,theme_day,title_en FROM story_queue WHERE category='stories' AND status='queued'").all();
    for (const row of rows) if (row.theme_day && /^\d/.test(row.publish_date)) assert.equal(weekday(row.publish_date), row.theme_day, `run ${run}: queue date and theme differ`);
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM story_queue WHERE status='publishing'").get().n, 0, "stuck in publishing");
  }
  const titles = sqlite.prepare("SELECT title FROM posts WHERE category='stories'").all().map(row => row.title);
  assert.equal(new Set(titles).size, titles.length, `run ${run}: a story was published twice`);
  for (const title of titles) for (const gone of deletedTitles) assert.ok(!title.startsWith("[[EN]]" + gone + "[[TE]]"), `run ${run}: deleted story "${gone}" was published`);
}
console.log(runs + " random months passed.", JSON.stringify(stats));

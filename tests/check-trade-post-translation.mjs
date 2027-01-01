// Telugu and Hindi of trade posts, with the texts of real posts, a real SQLite
// database and a fake Workers AI that can be out of its free allowance.
// Run: node --no-warnings tests/check-trade-post-translation.mjs
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";

globalThis.fetch = async () => new Response("{}", { status: 503 });
console.error = () => {}; console.warn = () => {};
const { translateTradeLine, backfillPostTranslations } = await import(new URL("../cloudflare-worker.js", import.meta.url));

// 1. Fixed lines need no AI. Numbers stay as they are.
const lines = [
  ["Update #03", "అప్‌డేట్ #03", "अपडेट #03"],
  ["update #7", "అప్‌డేట్ #7", "अपडेट #7"],
  ["Time Frame: 4 hours ", "టైమ్ ఫ్రేమ్: 4 గంటలు", "टाइम फ्रेम: 4 घंटे"],
  ["Time frame : 15 mins ", "టైమ్ ఫ్రేమ్: 15 నిమిషాలు", "टाइम फ्रेम: 15 मिनट"],
  ["Trailing stoploss alert @49850 ", "ట్రెయిలింగ్ స్టాప్ లాస్ అలర్ట్ @49850", "ट्रेलिंग स्टॉप लॉस अलर्ट @49850"],
  ["Trailing stoploss :  49850 ", "ట్రెయిలింగ్ స్టాప్ లాస్ :  49850", "ट्रेलिंग स्टॉप लॉस :  49850"],
  ["Entry price/current price : 76.88", "ఎంట్రీ ధర/ప్రస్తుత ధర : 76.88", "एंट्री भाव/मौजूदा भाव : 76.88"],
  ["Target Price : 79.85 $", "టార్గెట్ : 79.85 $", "लक्ष्य : 79.85 $"],
  ["Target : 1400/1450", "టార్గెట్ : 1400/1450", "लक्ष्य : 1400/1450"],
  ["BTC-01", "BTC-01", "BTC-01"]
];
for (const [en, te, hi] of lines) { assert.equal(translateTradeLine(en, "te"), te); assert.equal(translateTradeLine(en, "hi"), hi); }
for (const other of ["Target 46800 is near, hold on", "Trade closed with a profit of 4000 rupees", "Support : 25000 then 24800", "Nifty levels"]) assert.equal(translateTradeLine(other, "te"), "", other);

const sqlite = new DatabaseSync(":memory:");
sqlite.exec("CREATE TABLE posts (id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT UNIQUE, title TEXT, body TEXT, category TEXT, status TEXT DEFAULT 'published', parent_post_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT)");
const DB = { prepare(sql) {
  let args = [];
  const st = {
    bind(...values) { args = values; return st; },
    async first() { return sqlite.prepare(sql).get(...args) ?? null; },
    async all() { return { results: sqlite.prepare(sql).all(...args) }; },
    async run() { const info = sqlite.prepare(sql).run(...args); return { meta: { changes: Number(info.changes) } }; }
  };
  return st;
} };
let calls = [], refuse = () => true;
const word = { te: "పదం", hi: "शब्द" };
const AI = { async run(model, input) {
  const lang = input.target_language ? (input.target_language === "tel_Telu" ? "te" : "hi") : /Telugu/.test(input.messages[0].content) ? "te" : "hi";
  calls.push({ model, lang, text: input.text || input.messages[1].content });
  if (refuse(lang)) throw new Error("4006: you have used up your daily free allocation of 10,000 neurons");
  return { translations: input.text.map(text => text.replace(/[A-Za-z']+/g, word[lang])) };
} };
const env = { DB, AI };
const picture = "![1000452864](https://raw.githubusercontent.com/mad7289/Neti-Bharatam/media/uploads/2027/01/c86ca355-2ba8.jpg)";
const disclaimer = "Disclaimer: For educational purposes only. Not investment advice.";
const add = (slug, title, body, parent = null, category = "bitcoin") => Number(sqlite.prepare("INSERT INTO posts (slug,title,body,category,parent_post_id) VALUES (?,?,?,?,?)").run(slug, title, body + "\n\n" + picture + "\n\n" + disclaimer, category, parent).lastInsertRowid);
const saved = id => Object.fromEntries(sqlite.prepare("SELECT lang,title,body FROM post_translations_v2 WHERE post_id=? ORDER BY lang").all(id).map(row => [row.lang, row]));
const tradeRun = 900000 * (2 * Math.floor(Date.now() / 1800000) + 1);

// 2. BTC-01 update #02 and #03: complete with the free AI limit used up.
const update = add("btc-01-03", "BTC-01", "Update #03\nTime Frame: 4 hours \nTrailing stoploss alert @49850 \n\n");
assert.equal((await backfillPostTranslations(env, 1, tradeRun)).translated, 1);
assert.equal(calls.length, 0, "no AI call");
assert.ok(saved(update).te.body.startsWith("అప్‌డేట్ #03\nటైమ్ ఫ్రేమ్: 4 గంటలు\n") && saved(update).te.body.includes(picture));
assert.ok(saved(update).hi.body.includes("ट्रेलिंग स्टॉप लॉस अलर्ट @49850"));

// 3. Other words still need the service. Telugu failing does not stop Hindi, and the reason is given.
const plan = add("nifty-march", "Nifty March Trade", "Update #1\nView slight bearish to neutral", null, "nifty");
refuse = lang => lang === "te";
const first = await backfillPostTranslations(env, 1, tradeRun);
assert.equal(first.failed, 1);
assert.match(first.error, /^Telugu is not ready yet, because the free AI limit for today is used up\. The site will try again by itself\.$/);
assert.deepEqual(Object.keys(saved(plan)), ["hi"]);
assert.ok(calls.filter(call => call.lang === "hi").every(call => !JSON.stringify(call.text).includes("http") && !JSON.stringify(call.text).includes("Disclaimer")), "pictures and fixed lines are not sent");
refuse = () => false; calls = [];
assert.equal((await backfillPostTranslations(env, 1, tradeRun)).recent_post_id, plan);
assert.deepEqual(Object.keys(saved(plan)), ["hi", "te"]);
assert.ok(calls.every(call => call.lang === "te"), "Hindi is not made twice");

// 4. An update takes over the title of the post before it.
refuse = () => true; calls = [];
const next = add("nifty-march-01", "Nifty March Trade", "Update #2", plan, "nifty");
assert.equal((await backfillPostTranslations(env, 1, tradeRun)).translated, 1);
assert.equal(saved(next).te.title, saved(plan).te.title);
assert.equal(calls.length, 0);

// 5. An edited post is done again; with no gap left the slow walk continues.
sqlite.prepare("UPDATE posts SET body=? WHERE id=?").run("Update #4\n\n" + disclaimer, update);
assert.equal((await backfillPostTranslations(env, 1, tradeRun)).recent_post_id, update);
assert.ok(saved(update).te.body.startsWith("అప్‌డేట్ #4"));
assert.ok("last_post_id" in await backfillPostTranslations(env, 1, tradeRun));
console.log("Trade post translation checks passed.");

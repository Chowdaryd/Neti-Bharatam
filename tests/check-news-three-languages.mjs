// Verifies that News is published only together with its Telugu and Hindi, that
// PIB releases are complete, that summaries never stop in the middle of a
// sentence, and that India, UAE and world news share the page.
// Run: node --no-warnings tests/check-news-three-languages.mjs
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";

console.error = () => {}; console.warn = () => {};
const pages = new Map();
globalThis.fetch = async input => {
  const url = String(input?.url || input);
  for (const [part, body] of pages) if (url.includes(part)) return new Response(body);
  return new Response("{}", { status: 503 });
};
const worker = await import(new URL("../cloudflare-worker.js", import.meta.url));
const { splitSentences, numbersMatch, unitsMatch, newsSecondRegions, endAtSentence, newsExcerpt, htmlToPibText, translateTextToLanguage, syncPibNews, syncGlobalNews } = worker;

// 1. Sentences: abbreviations do not end one; long and cut-off texts end on a whole one.
assert.deepEqual(splitSentences("Dr. Rao paid Rs. 500 to M/s. A.B. Ltd. on Monday. He left at 5 p.m. for Delhi. Done."),
  ["Dr. Rao paid Rs. 500 to M/s. A.B. Ltd. on Monday.", "He left at 5 p.m. for Delhi.", "Done."]);
const cutOff = "Security was tightened on Saturday. " + "Police put up barricades near the border and checked every vehicle. ".repeat(14) + "Asked about it, a senior BSF of";
assert.match(endAtSentence(cutOff, 1000), /checked every vehicle\.$/);
assert.equal(endAtSentence("Police have registered an FIR", 1000), "Police have registered an FIR.");
assert.equal(endAtSentence("The market rose. Banks led the…", 1000), "The market rose.");
assert.equal(endAtSentence("It ended well.", 1000), "It ended well.");
assert.equal(newsExcerpt("<p>[<em>Editor's Note: Follow our live blog</em>]</p><p>First point.</p><p>" + "Second point is long ".repeat(30) + ".</p>", 400), "First point.");

// 2. Amounts must survive; a small count may become a word.
assert.ok(numbersMatch("3 people paid Rs 16,800, up 5.2%", "ముగ్గురు రూ.16,800 చెల్లించారు, 5.2% ఎక్కువ"));
assert.ok(!numbersMatch("Rates rose 5%", "రేట్లు పెరిగాయి"));
assert.ok(!numbersMatch("Paid Rs 16,800", "రూ.16,900"));
assert.ok(!numbersMatch("No amount", "రూ.50"));
assert.ok(!unitsMatch("about $9.4 million", "సుమారు 9.4 లక్షల డాలర్లు"));
assert.ok(!unitsMatch("about $9.4 million", "लगभग 9.4 लाख डॉलर"));
assert.ok(unitsMatch("$185 billion and 25 million tonnes", "185 अरब डॉलर और 25 मिलियन टन"));
assert.ok(unitsMatch("Rs 2 lakh crore, Rs 85,000 crore", "రూ.2 లక్షల కోట్లు, రూ.85,000 కోట్లు"));
assert.ok(unitsMatch("Rs 2.5 crore for 3 people", "2.5 करोड़ रुपये 3 लोगों के लिए"));

// 3. The whole PIB page is one <form>; its paragraphs must be kept.
const pibPage = (id, body) => `<html><body><form id="form1"><script>x()</script><h1>Title</h1><div id="PrDateTime">Posted On:\n 26 DEC 2026 7:18PM by PIB Delhi</div>${body}<p>***</p><p>RK/VV/PR</p><p>(Release ID: ${id}) Visitor Counter : 12</p>Read this release in: Hindi</form></body></html>`;
const paragraph = "The Union Minister opened a gas line in Ranasan village today &ndash; the 58th in the tehsil.";
assert.equal(htmlToPibText(pibPage(1, `<p>${paragraph}</p><ul><li>First&nbsp;point</li><li>Second point</li></ul>`)),
  "The Union Minister opened a gas line in Ranasan village today – the 58th in the tehsil.\n\n• First point\n• Second point");

// ---- A real database and a fake Workers AI ----
const sqlite = new DatabaseSync(":memory:");
sqlite.exec("CREATE TABLE posts (id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT UNIQUE, title TEXT, body TEXT, category TEXT, status TEXT, parent_post_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT)");
const DB = {
  prepare(sql) {
    let args = [];
    const st = {
      bind(...values) { args = values; return st; },
      async first() { return sqlite.prepare(sql).get(...args) ?? null; },
      async all() { return { results: sqlite.prepare(sql).all(...args) }; },
      async run() { const info = sqlite.prepare(sql).run(...args); return { meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } }; }
    };
    return st;
  },
  async batch(list) { const out = []; for (const st of list) out.push(await st.run()); return out; }
};
// Every item is first written again in simple words. This stand-in for the writer
// answers with the same facts; check-news-simple-words.mjs tests the writing step.
const written = { calls: 0 };
const isWriter = input => /^You write the news for children/.test(input.messages?.[0]?.content || "");
const writeAgain = input => {
  written.calls++;
  const [, title, text] = input.messages[1].content.match(/ORIGINAL HEADLINE: (.*)\nORIGINAL TEXT:\n([\s\S]*)$/);
  const inOtherWords = text.replace(/((?:\S+\s+){5})/g, "$1then ");
  return { choices: [{ message: { content: "TITLE: " + title + "\nARTICLE:\n" + inOtherWords } }] };
};
let mode = "ok";
const calls = { indic: 0, large: 0 };
const AI = { async run(model, input) {
  if (mode === "quota") throw new Error("4006: you have used up your daily free allocation");
  if (isWriter(input)) return writeAgain(input);
  if (input.text) {
    calls.indic++;
    if (mode === "indic-down") throw new Error("model unavailable");
    const word = input.target_language === "tel_Telu" ? "వార్త" : "समाचार";
    return { translations: input.text.map(text => mode === "wrong-numbers" && /\d/.test(text) ? word + " 999" : text.replace(/[A-Za-z]+/g, word)) };
  }
  calls.large++;
  const system = input.messages[0].content, source = input.messages[1].content.split("SOURCE TEXT:\n")[1];
  if (!source) throw new Error("no editor today");
  const word = /fluent, natural, idiomatic Telugu/.test(system) ? "వార్త" : "समाचार";
  return { response: source.replace(/ZXQPH\d{5}QXZ|[A-Za-z']+/g, token => /^ZXQPH/.test(token) ? token : word) };
} };
const env = { DB, AI };
const news = () => sqlite.prepare("SELECT * FROM posts WHERE category='news' ORDER BY id").all().map(row => ({ ...row, body: row.body.replace(/then /g, "") }));
const complete = () => sqlite.prepare("SELECT COUNT(*) AS n FROM posts p WHERE p.category='news' AND (SELECT COUNT(*) FROM post_translations_v2 t WHERE t.post_id=p.id AND t.lang IN ('te','hi') AND t.title<>'' AND t.body<>'')=2").get().n;

// 4. The small Indian-language model does the work; wrong amounts go to the large one.
assert.match(await translateTextToLanguage("Gold rose 5% today.\n• Silver fell.", "te", "en", { AI }), /^వార్త వార్త 5% వార్త\.\n• వార్త వార్త\.$/);
assert.equal(calls.large, 0);
mode = "wrong-numbers";
assert.match(await translateTextToLanguage("Gold rose 5% today. Silver fell.", "te", "en", { AI }), /5%/);
assert.equal(calls.large, 1, "only the sentence with the wrong number is repeated");
mode = "ok";

// 5. PIB: full text, one a run, spread over the day, with both translations and the source.
const body = id => Array.from({ length: 12 }, (_, i) => `<p>Paragraph ${i + 1} of release ${id} explains the new scheme for farmers in Telangana and says who can apply for it.</p>`).join("");
const pibFeed = ids => `<rss>${ids.map(id => `<item><title>Scheme number ${id} opens</title><link>https://pib.gov.in/PressReleaseIframePage.aspx?PRID=${id}</link></item>`).join("")}</rss>`;
pages.set("RssMain.aspx", pibFeed([900, 901, 902, 903]));
for (const id of [900, 901, 902]) pages.set("PRID=" + id, pibPage(id, body(id)));
pages.set("PRID=903", pibPage(903, "<p>" + "यह विज्ञप्ति केवल हिंदी में है। ".repeat(20) + "</p>"));
const midnight = Date.parse(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
assert.equal((await syncPibNews(env, midnight)).published, 1);
assert.match((await syncPibNews(env, midnight + 60000)).reason, /Enough PIB/);
assert.equal((await syncPibNews(env, midnight + 80 * 60000)).slug, "pib-901");
mode = "quota";
assert.match((await syncPibNews(env, midnight + 6 * 3600000)).reason, /Waiting for the translation service: 4006/);
assert.equal(news().length, 2, "nothing is published in English only");
mode = "ok";
assert.equal((await syncPibNews(env, midnight + 6 * 3600000)).slug, "pib-902", "it is published once the AI answers again");
await syncPibNews(env, midnight + 7 * 3600000);
assert.deepEqual(news().map(row => row.slug), ["pib-900", "pib-901", "pib-902"], "a release that is only in Hindi is passed over");
assert.match(news()[0].body, /^Paragraph 1 [\s\S]*\n\nParagraph 12 of release 900 [\s\S]*apply for it\.$/);
assert.equal(complete(), 3);
assert.match(sqlite.prepare("SELECT canonical_url FROM pib_news_registry WHERE prid='900'").get().canonical_url, /PressReleasePage\.aspx\?PRID=900&lang=1$/);

// 6. Publishers' summaries: India first, then the UAE and the world in turn.
const item = (host, n, text, tag = "description") => `<item><title>${host.split(".")[1]} ${{ "www.business-standard.com": ["bridge opens tomorrow", "winter schools reopen", "trains run early"], "www.khaleejtimes.com": ["road closed sunday"], "www.bbc.co.uk": ["vote counted quickly"] }[host][n]}</title><link>https://${host}/story-${n}</link><pubDate>${new Date(Date.now() - 3600000).toUTCString()}</pubDate><${tag}><![CDATA[${text}]]></${tag}></item>`;
const feed = (host, texts, tag) => `<rss>${texts.map((text, n) => item(host, n, text, tag)).join("")}</rss>`;
pages.set("india-news-216.rss", feed("www.business-standard.com", [cutOff, "Officials in Delhi said the work will finish soon", "Trains in Kerala ran on time all through the week."]));
pages.set("collections/uae.rss", feed("www.khaleejtimes.com", ["<p>Dubai will close the road on Sunday.</p><p>" + "The full article goes on and on here. ".repeat(40) + "</p>"], "content:encoded"));
pages.set("feeds.bbci.co.uk", feed("www.bbc.co.uk", ["The vote was held on Friday in the capital city."]) + `<item><title>Very old item</title><link>https://www.bbc.co.uk/old</link><pubDate>Mon, 01 Jan 2024 00:00:00 GMT</pubDate><description>This old story must never be published now.</description></item>`);
const run = () => { try { sqlite.exec("UPDATE global_news_rss_state SET last_attempt_at=NULL"); } catch { /* first run */ } return syncGlobalNews(env); };
mode = "quota";
assert.equal((await run()).published, 0);
assert.equal(news().length, 3, "nothing is published in English only");
mode = "indic-down";
assert.equal((await run()).published, 2, "the large model takes over when the small one is not available");
mode = "ok";
for (let i = 0; i < 4; i++) await run();
const briefs = news().slice(3);
assert.equal(briefs.length, 5, "every current item once, and the old item never");
assert.match(briefs[0].title, /^business-standard/i);
assert.doesNotMatch(briefs[1].title, /^business-standard/i, "the second place goes to the UAE or the world");
for (const brief of briefs) assert.match(brief.body, /[.!?]$/, "ends on a whole sentence: " + brief.body.slice(-60));
const uae = briefs.find(row => /^khaleejtimes/i.test(row.title));
assert.ok(uae.body.length <= 400 && uae.body.startsWith("Dubai will close the road on Sunday."), "only the opening of the UAE article is used");
assert.equal(complete(), news().length, "every news item has English, Telugu and Hindi");
assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM global_news_registry").get().n, 5);

// 7. An item that can never be translated correctly is given up, not tried for ever.
pages.set("india-news-216.rss", feed("www.business-standard.com", ["The company paid 45,000 workers a bonus on Friday."]).replace(/story-0/g, "story-9").replace("bridge opens tomorrow", "company bonus announced"));
AI.run = async (model, input) => { if (isWriter(input)) return writeAgain(input); calls.indic++; return input.text ? { translations: input.text.map(() => "వార్త 1") } : { response: "వార్త" }; };
for (let i = 0; i < 3; i++) await run();
calls.indic = 0;
await run();
assert.ok(calls.indic <= 1, "after three failures the item costs no more AI");
assert.equal(news().length, 8);

// The feeds are read every ten minutes; the UAE and the world must still take turns.
for (const start of [0, 5]) assert.deepEqual([0, 10, 20, 30].map(minute => newsSecondRegions((start + minute) * 60000)[0]), ["world", "uae", "world", "uae"]);

// 7b. A feed that gives only the headline waits behind items with a summary.
{
  const run0 = AI.run;
  AI.run = async (model, input) => { if (isWriter(input)) return writeAgain(input); if (!input.text) throw new Error("no editor"); const word = input.target_language === "tel_Telu" ? "వార్త" : "समाचार"; return { translations: input.text.map(text => text.replace(/[A-Za-z]+/g, word)) }; };
  pages.set("rss/1206578", `<rss><item><title>Village school in Kerala wins national cleanliness prize</title><link>https://www.indiatoday.in/a</link><pubDate>${new Date().toUTCString()}</pubDate><description>Village school in Kerala wins national cleanliness prize</description></item></rss>`);
  pages.set("india-news-216.rss", feed("www.business-standard.com", ["Engineers finished the new dam wall on Friday evening."]).replace(/story-0/g, "story-15").replace("bridge opens tomorrow", "engineers complete dam wall repairs"));
  const before = news().length;
  await run();
  assert.match(news()[before].title, /engineers complete dam wall repairs/);
  pages.delete("rss/1206578");
  sqlite.prepare("DELETE FROM posts WHERE id>?").run(news()[before - 1].id);
  AI.run = run0;
}

// 8. With its key, Microsoft Translator does the work and Workers AI is not needed.
const azure = { calls: 0, status: 200, wrong: false };
const plainFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input?.url || input));
  if (url.hostname !== "api.cognitive.microsofttranslator.com") return plainFetch(input, init);
  azure.calls++;
  assert.equal(init.headers["Ocp-Apim-Subscription-Key"], "test-key");
  if (azure.status !== 200) return new Response('{"error":{"code":403001}}', { status: azure.status });
  const word = url.searchParams.get("to") === "te" ? "వార్త" : "समाचार";
  return Response.json(JSON.parse(init.body).map(({ Text }) => ({ translations: [{ text: azure.wrong ? word + " 999" : Text.replace(/[A-Za-z]+/g, word) }] })));
};
AI.run = async (model, input) => { if (isWriter(input)) return writeAgain(input); if (input.text) calls.indic++; throw new Error("4006: you have used up your daily free allocation"); };
env.AZURE_TRANSLATOR_KEY = "test-key";
const story = (n, title, text) => pages.set("india-news-216.rss", feed("www.business-standard.com", [text]).replace(/story-0/g, "story-" + n).replace("bridge opens tomorrow", title));
calls.indic = 0;
story(20, "metro line extended north", "The metro will run to 12 new stations from Friday.\nTickets cost Rs 40.");
assert.equal((await run()).published, 1, "Microsoft Translator translates while the Workers AI translation model gives no answer");
assert.equal(calls.indic, 0, "Workers AI is not called for the translation");
assert.equal(complete(), news().length);
const usage = () => sqlite.prepare("SELECT characters FROM translation_usage").get().characters;
assert.ok(usage() > 100 && usage() < 400, "characters sent are counted for both languages");
// Its monthly limit is used up and Workers AI has nothing left: the item waits, then goes out.
azure.status = 403;
story(21, "old harbour gets fresh paint", "Workers painted the old harbour on Friday.");
assert.equal((await run()).published, 0);
azure.status = 200;
assert.equal((await run()).published, 1, "it is published when the service answers again");
// The daily share is used up: no more requests today.
env.AZURE_TRANSLATOR_DAILY_CHARACTERS = String(usage());
story(22, "library reopens after repairs", "The city library opened its doors again on Friday.");
azure.calls = 0;
assert.equal((await run()).published, 0);
assert.equal(azure.calls, 0, "no request is made after the daily share");
delete env.AZURE_TRANSLATOR_DAILY_CHARACTERS;
// A wrong amount is never published, and the item is given up after three tries.
azure.wrong = true;
for (let i = 0; i < 3; i++) await run();
azure.calls = 0;
assert.equal((await run()).published, 0);
assert.equal(azure.calls, 0, "an item with wrong amounts does not use characters for ever");
// Texts that visitors send never use the characters kept for News.
await translateTextToLanguage("Good morning everyone.", "te", "en", env);
assert.equal(azure.calls, 0);

// 9. The News page reads one database row for each post, whatever the language.
sqlite.exec("CREATE TABLE IF NOT EXISTS comments (id INTEGER PRIMARY KEY, post_id INTEGER)");
const reads = [];
const countingDB = { ...DB, prepare(sql) { if (/^\s*SELECT/i.test(sql)) reads.push(sql); return DB.prepare(sql); } };
const openFeed = async () => {
  reads.length = 0;
  const response = await worker.default.fetch(new Request("https://api.example/posts?category=news"), { ...env, ADMIN_TOKEN: "test", DB: countingDB }, { waitUntil() {} });
  const data = await response.json(); assert.ok(data.posts, JSON.stringify(data)); return data.posts;
};
let shown = await openFeed();
assert.equal(shown.length, news().length);
assert.ok(shown.every(post => /[\u0C00-\u0C7F]/.test(post.title_te) && /[\u0C00-\u0C7F]/.test(post.body_te) && /[\u0900-\u097F]/.test(post.title_hi) && /[\u0900-\u097F]/.test(post.body_hi) && post.title_en && post.body_en), "every post has the three languages");
assert.ok(shown.every(post => !("news_translations" in post)), "the stored copy itself is not sent to readers");
assert.ok(!reads.some(sql => /post_translations_v2|_registry/.test(sql)), "no other table is read: " + reads.join(" | "));
const plan = sqlite.prepare("EXPLAIN QUERY PLAN " + reads.find(sql => /category = 'news'/.test(sql))).all().map(row => row.detail).join(" ");
assert.match(plan, /SEARCH posts USING INDEX/, "the list uses an index: " + plan);
// A post edited in Admin never shows the translation of its old text.
sqlite.prepare("UPDATE posts SET body='A new text for this post.' WHERE id=?").run(shown[0].id);
shown = await openFeed();
assert.equal(shown[0].body_te, "");
assert.ok(shown[1].body_te);
console.log("News: complete PIB releases, whole sentences, India/UAE/world in turn, and nothing without Telugu and Hindi.");

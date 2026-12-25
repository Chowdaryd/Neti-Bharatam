// Verifies against a real SQLite database that Stories, Science and Maths:
// - never queue a topic that was already published, even when it is reworded;
// - keep three months of posts, and still refuse a topic after its post is deleted;
// - accept every distinct lesson in the reviewed GitHub banks.
// Run: node --no-warnings tests/check-education-no-repeats.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const read = path => JSON.parse(readFileSync(new URL("../" + path, import.meta.url), "utf8"));
const banks = { stories: read("stories/queue-bank.json").stories, science: read("science/queue-bank.json").lessons, maths: read("maths/queue-bank.json").lessons };
let served = banks;
globalThis.fetch = async url => {
  const category = ["stories", "science", "maths"].find(name => String(url).endsWith("/" + name + "/queue-bank.json"));
  return category ? Response.json({ [category === "stories" ? "stories" : "lessons"]: served[category] }) : new Response("{}", { status: 503 });
};
console.error = () => {}; console.warn = () => {};
const { publishCategoryQueue, publishQueuedStory, cleanupOldEducationPosts, educationKeywords, sameEducationTopic } = await import(new URL("../cloudflare-worker.js", import.meta.url));

const sqlite = new DatabaseSync(":memory:");
sqlite.exec(`CREATE TABLE posts (id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT UNIQUE, title TEXT, body TEXT, category TEXT, status TEXT, parent_post_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE comments (id INTEGER PRIMARY KEY, post_id INTEGER, comment_text TEXT);`);
const DB = {
  prepare(sql) {
    let args = [];
    const st = {
      bind(...values) { assert.ok(values.length <= 100, "D1 allows at most 100 bound values"); args = values; return st; },
      async first() { return sqlite.prepare(sql).get(...args) ?? null; },
      async all() { return { results: sqlite.prepare(sql).all(...args) }; },
      async run() { const info = sqlite.prepare(sql).run(...args); return { meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } }; }
    };
    return st;
  },
  async batch(statements) { const results = []; for (const st of statements) results.push(await st.run()); return results; }
};
const env = { DB };
await publishQueuedStory(env, null, "maths"); // creates story_queue
const stamp = daysAgo => new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 19).replace("T", " ");
const post = (slug, category, title, body, daysAgo) => Number(sqlite.prepare("INSERT INTO posts (slug,title,body,category,status,created_at) VALUES (?,?,?,?,'published',?)")
  .run(slug, "[[EN]]" + title + "[[TE]]శీర్షిక " + slug, "[[EN]]\n" + body + "\n[[TE]]\nవివరణ " + slug, category, stamp(daysAgo)).lastInsertRowid);
const titles = category => sqlite.prepare("SELECT title_en FROM story_queue WHERE category=? ORDER BY id").all(category).map(row => row.title_en);

// 1. Real posts from the live site (December 2026) and the bank lessons that repeat them.
const topic = (title_en, body) => ({ title_en, keywords: educationKeywords(title_en, body) });
const bankTopic = (category, id) => { const item = banks[category].find(x => x.id === id); return topic(item.title_en, [].concat(item.body_en).join("\n")); };
const live = {
  ratio: topic("Ratio and Proportion in Everyday Life", "To understand ratio and proportion, let's consider a recipe. A ratio compares two quantities using the same units. For example, a lemonade recipe uses 2 cups of water for every 1 cup of juice. The water-to-juice ratio is 2:1. If you use 3 cups of juice, you need 6 cups of water. So, the ratio of water to juice remains the same. We can set up a proportion: 2/1 = 6/3. If a recipe uses 3 cups of flour for every 2 cups of sugar, how much flour do you need for 4 cups of sugar? You can set up a proportion."),
  square: topic("Square Numbers and Patterns", "Learn about square numbers and patterns. Square numbers are the result of multiplying a number by itself."),
  balloon: topic("Static Electricity with Balloon", "Blow up a balloon and rub it on hair. This creates static electricity on the balloon. Tiny paper pieces will be attracted to it. Bring the balloon close to the paper pieces.")
};
assert.ok(sameEducationTopic(live.ratio, bankTopic("maths", "maths-05")), "a reworded ratio lesson is a repeat");
assert.ok(sameEducationTopic(live.square, bankTopic("maths", "maths-06")));
assert.ok(sameEducationTopic(live.balloon, bankTopic("science", "science-05")));
assert.ok(!sameEducationTopic(topic("Vikramarka and Betal: The Honest Judge", "A judge heard two men claim one cow. The judge asked each man about the cow."), topic("Vikramarka and Betal: Four Brothers and a Lion", "Four brothers made a lion from a bone. The youngest brother gave the lion life.")), "two different Betal tales are both allowed");
assert.ok(!sameEducationTopic(topic("Water Filtration Model", "Pour dirty water through gravel, sand and cotton."), bankTopic("science", "science-16")), "sharing the word water is not a repeat");

// 2. No distinct reviewed item is refused: only the known repeats inside a bank match each other.
const pairs = [];
const all = Object.entries(banks).flatMap(([category, items]) => items.map(item => ({ id: item.id, ...bankTopic(category, item.id) })));
for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if (sameEducationTopic(all[i], all[j])) pairs.push(all[i].id.slice(0, 11) + "=" + all[j].id.slice(0, 11));
assert.deepEqual(pairs, ["science-01=science-ad7", "science-07=science-bd8"]);

// Stories of one theme share words such as "king" or "constitution"; that alone is not a repeat.
const tale = (title, body) => ({ title_en: title, keywords: educationKeywords(title, body) });
const frame = "King Vikramarka carried Betal. Betal told the king a story. The king answered Betal. Vikramarka went back. ";
assert.equal(sameEducationTopic(tale("Vikramarka and Betal: The Three Suitors", frame + "Three suitors loved a merchant's daughter. The suitors brought ashes; the daughter woke."), tale("Vikramarka and Betal: The Generous Thief", frame + "A thief met a bride. The thief let the bride keep her promise.")), false);
const law = "The Constitution of India gives rights to the people of India. The Constituent Assembly wrote the Constitution. The Assembly debated these rights. ";
assert.equal(sameEducationTopic(tale("Education for Every Child", law + "Every child can go to school. School is free for a child."), tale("The Vote That Belongs to All", law + "Every adult can vote. One vote has one value.")), false);

// 3. A reworded repeat of a published post never enters the queue; other lessons do.
const ratioItem = banks.maths.find(x => x.id === "maths-05"), others = banks.maths.filter(x => ["maths-15", "maths-16"].includes(x.id));
post("maths-old", "maths", "Ratio and Proportion in Everyday Life", "A ratio compares two quantities. A recipe uses 2 cups of water for 1 cup of juice. The ratio of water to juice is 2:1. The recipe needs cups of juice in the same proportion. Set up a proportion.", 95);
for (let i = 0; i < 60; i++) post("career-" + i, "career-guidance", "Career " + i, "Body", 200);
served = { ...banks, maths: [ratioItem, ...others] };
const first = await publishCategoryQueue(env, "maths", "2027-01-04");
assert.equal(first.published, true);
assert.deepEqual(titles("maths"), others.map(x => x.title_en), "the ratio lesson is skipped, the other two are queued");

// 4. Three-month retention: 89 days stays, 91 days goes, with its comments and translations.
const kept = post("story-kept", "stories", "A Kept Tale", "Body", 89), gone = post("story-gone", "stories", "The Clever Potter of Kondapalli", "A potter made a pot.", 91);
sqlite.prepare("INSERT INTO comments (post_id,comment_text) VALUES (?, 'nice')").run(gone);
sqlite.prepare("INSERT INTO post_translations_v2 (post_id,lang,title,body,source_hash) VALUES (?,'hi','t','b','h')").run(gone);
for (let i = 0; i < 60; i++) post("science-bulk-" + i, "science", "Bulk Topic Number " + i, "Body", 100 + i);
let result = await cleanupOldEducationPosts(env);
assert.equal(result.deleted, 40, "one run removes at most 40 posts");
while (result.deleted) result = await cleanupOldEducationPosts(env);
assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM posts WHERE category IN ('stories','science') AND created_at < ?").get(stamp(90)).n, 0);
assert.ok(sqlite.prepare("SELECT id FROM posts WHERE id=?").get(kept));
assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM comments").get().n, 0);
assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM post_translations_v2 WHERE post_id=?").get(gone).n, 0);
assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM posts WHERE category='career-guidance'").get().n, 60, "other categories are untouched");
assert.match(sqlite.prepare("EXPLAIN QUERY PLAN SELECT id FROM posts WHERE category = ? AND created_at < ? ORDER BY created_at LIMIT ?").all("stories", stamp(90), 40).map(r => r.detail).join(), /SEARCH posts USING (COVERING )?INDEX idx_posts_category_created/);

// 5. Months later, the deleted topic is still refused.
assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM posts WHERE slug IN ('maths-old','story-gone')").get().n, 0);
sqlite.exec("UPDATE story_queue SET status='deleted' WHERE status='queued'");
const line = text => Array.from({ length: 16 }, (_, i) => text + " " + i);
served = { ...banks, maths: [ratioItem], stories: [
  { id: "x", weekday: "Mon", title_en: "Clever Potter of Kondapalli Village", title_te: "తెలివైన కుమ్మరి", body_en: line("The potter worked"), body_te: line("కుమ్మరి") },
  { id: "y", weekday: "Mon", title_en: "The Lighthouse Keeper's Daughter", title_te: "దీపస్తంభం", body_en: line("The lamp shone"), body_te: line("దీపం") }] };
assert.equal((await publishCategoryQueue(env, "maths", "2027-04-05")).published, false, "nothing new to publish is better than a repeat");
await publishCategoryQueue(env, "stories", "2027-04-05");
assert.deepEqual(titles("stories"), ["The Lighthouse Keeper's Daughter"]);

console.log("Education: no repeated topics (also after deletion), three months kept, bank lessons all accepted.");

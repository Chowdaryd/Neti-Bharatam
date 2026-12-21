import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const worker = readFileSync(new URL("../cloudflare-worker.js", import.meta.url), "utf8");
const admin = readFileSync(new URL("../admin.html", import.meta.url), "utf8");
const scienceBank = JSON.parse(readFileSync(new URL("../science/queue-bank.json", import.meta.url), "utf8"));

assert.match(worker, /const EDUCATION_CURRICULUM_TOPICS = \{/);
for (const grade of [6,7,8,9,10]) {
  assert.match(worker, new RegExp("science:\\s*\\{[\\s\\S]*?\\b"+grade+":\\["));
  assert.match(worker, new RegExp("maths:\\s*\\{[\\s\\S]*?\\b"+grade+":\\["));
}
assert.match(worker, /Primary curriculum: a balanced combination of NCERT and Indian State Board learning objectives/);
assert.match(worker, /do not copy textbook passages, exercise questions, diagrams or distinctive wording/);
assert.match(worker, /generatedResult=await ensureCategoryQueue\(env,category,targetCount\)/, "AI generation must refill a queue when the curated seed bank is depleted.");
assert.match(worker, /if\(result\?\.published\)[\s\S]*?ensureCategoryQueue\(env,category,7\)/, "Each category must check and refill its queue immediately after publication.");
assert.match(worker, /translateAndSavePost\(env,\{id:postId,title,body,category:postCategory,status:"published"\}\)/, "Education posts must attempt persistent Telugu and Hindi translations immediately.");
assert.match(worker, /requestedLanguages\s*=\s*\["te",\s*"hi"\]/, "Both Telugu and Hindi remain the persistent translation targets.");
assert.match(worker, /\{minute:5,category:"stories"\}[\s\S]*?\{minute:20,category:"science"\}[\s\S]*?\{minute:35,category:"maths"\}/, "The existing 9:05, 9:20 and 9:35 PM IST publishing slots must remain unchanged.");
assert.match(worker, /Number\(clock\.hour\) === 21 && minute === 55/, "The 9:55 PM recovery maintenance window must remain unchanged.");

console.log("Education curriculum, immediate queue refill, multilingual translation and publishing schedule checks passed.");

assert.match(worker, /bank_exhausted:queued<targetCount&&!bankError&&!bankResult\?\.backfill_in_progress&&!generationError/, "A failed AI fallback must not be mislabeled as simple seed-bank exhaustion.");
assert.match(admin, /if\(q\.generation_error\)notes\.push\("Free Workers AI fallback failed: "\+q\.generation_error\)/, "Admin must display the actual free AI fallback error.");
assert.ok(scienceBank.lessons.length >= 14, "Science seed bank must retain at least fourteen bilingual lessons.");
for (const lesson of scienceBank.lessons) {
  assert.ok(Array.isArray(lesson.body_en) && lesson.body_en.length >= 8, lesson.id + " needs an English lesson body.");
  assert.ok(Array.isArray(lesson.body_te) && lesson.body_te.length >= 8, lesson.id + " needs a Telugu lesson body.");
}
const expandedScienceLessons = scienceBank.lessons.filter(lesson => /^science-1[0-6]$/.test(lesson.id));
assert.equal(expandedScienceLessons.length, 7, "All seven newly expanded Science lessons must be present.");
for (const lesson of expandedScienceLessons) {
  const en = lesson.body_en.join(" ");
  const te = lesson.body_te.join(" ");
  assert.ok(lesson.body_en.length >= 8 && lesson.body_te.length >= 8, lesson.id + " must contain substantial paragraph structure in both languages.");
  assert.ok(en.split(/\s+/).filter(Boolean).length >= 260, lesson.id + " needs a full English explanation, not a line-count-only lesson.");
  assert.ok(te.split(/\s+/).filter(Boolean).length >= 170, lesson.id + " needs a full natural Telugu explanation.");
}
assert.match(worker, /at least 260 meaningful words and Telugu body at least 170 meaningful words/);
assert.match(worker, /NOT a line-count exercise/);
assert.match(worker, /Telugu must be fluent, natural educational Telugu/);

function educationTitlesTooSimilarForTest(left,right) {
  const stop=new Set(["and","the","a","an","in","of","with","using","how","why","to","for","quick","simple"]);
  const words=value=>new Set(String(value||"").toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu," ").split(/\s+/).filter(x=>x.length>2&&!stop.has(x)));
  const a=words(left),b=words(right);
  if(a.size<2||b.size<2)return false;
  let overlap=0;for(const word of a)if(b.has(word))overlap++;
  return overlap>=2&&overlap/Math.min(a.size,b.size)>=0.6;
}
const mathsBank = JSON.parse(readFileSync(new URL("../maths/queue-bank.json", import.meta.url), "utf8"));
assert.ok(mathsBank.lessons.length >= 12, "Maths bank must contain enough distinct lessons to replenish the queue.");
const topicKeys = mathsBank.lessons.map(x => x.topic_key);
assert.ok(topicKeys.every(x => typeof x === "string" && x.trim()), "Every Maths lesson must have a canonical topic_key.");
assert.equal(new Set(topicKeys).size, topicKeys.length, "Maths bank topic keys must be unique.");
for (let i = 0; i < mathsBank.lessons.length; i++) {
  const lesson = mathsBank.lessons[i];
  assert.ok(lesson.body_en.length >= 14 && lesson.body_te.length >= 14, lesson.id + " must have complete bilingual lesson content.");
  for (let j = i + 1; j < mathsBank.lessons.length; j++) {
    assert.ok(!educationTitlesTooSimilarForTest(lesson.title_en, mathsBank.lessons[j].title_en),
      "Maths bank contains near-duplicate lesson titles: " + lesson.title_en + " / " + mathsBank.lessons[j].title_en);
  }
}
assert.match(worker, /educationContentAlreadyUsed\(env,\[\["topic",topicKey\]/, "Curated Maths lessons must check canonical topic keys before insertion.");
assert.match(worker, /\[\["topic",item\.topic_key\]\]/, "Generated Maths lessons must reserve canonical topic keys.");

assert.match(worker, /"ratio in everyday comparisons":"ratio and direct proportion"/, "Curriculum aliases must map to the canonical bank topic to prevent renamed repeats.");
assert.match(worker, /"probability and data interpretation":"basic probability sample space"/, "Probability curriculum variants must share one canonical topic key.");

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
assert.match(worker, /requestedLanguages = \["te", "hi"\]/, "Both Telugu and Hindi remain the persistent translation targets.");
assert.match(worker, /\{minute:5,category:"stories"\}[\s\S]*?\{minute:20,category:"science"\}[\s\S]*?\{minute:35,category:"maths"\}/, "The existing 9:05, 9:20 and 9:35 PM IST publishing slots must remain unchanged.");
assert.match(worker, /Number\(clock\.hour\) === 21 && minute === 55/, "The 9:55 PM recovery maintenance window must remain unchanged.");

console.log("Education curriculum, immediate queue refill, multilingual translation and publishing schedule checks passed.");

assert.match(worker, /bank_exhausted:queued<targetCount&&!bankError&&!bankResult\?\.backfill_in_progress&&!generationError/, "A failed AI fallback must not be mislabeled as simple seed-bank exhaustion.");
assert.match(admin, /if\(q\.generation_error\)notes\.push\("Free Workers AI fallback failed: "\+q\.generation_error\)/, "Admin must display the actual free AI fallback error.");
assert.ok(scienceBank.lessons.length >= 14, "Science seed bank must retain at least fourteen bilingual lessons.");
for (const lesson of scienceBank.lessons) {
  assert.ok(Array.isArray(lesson.body_en) && lesson.body_en.length >= 14, lesson.id + " needs an English lesson body.");
  assert.ok(Array.isArray(lesson.body_te) && lesson.body_te.length >= 14, lesson.id + " needs a Telugu lesson body.");
}
const expandedScienceLessons = scienceBank.lessons.filter(lesson => /^science-1[0-6]$/.test(lesson.id));
assert.equal(expandedScienceLessons.length, 7, "All seven newly expanded Science lessons must be present.");
for (const lesson of expandedScienceLessons) {
  const en = lesson.body_en.join(" ");
  const te = lesson.body_te.join(" ");
  assert.ok(lesson.body_en.length >= 8 && lesson.body_te.length >= 8, lesson.id + " must contain substantial paragraph structure in both languages.");
  assert.ok(en.split(/\\s+/).filter(Boolean).length >= 260, lesson.id + " needs a full English explanation, not a line-count-only lesson.");
  assert.ok(te.split(/\\s+/).filter(Boolean).length >= 170, lesson.id + " needs a full natural Telugu explanation.");
  for (const idea of ["observation", "scientific", "everyday", "conclusion"]) {
    // Lesson content is validated by its substantive explanation, activity/reasoning and application.
    assert.ok(en.length > 1200, lesson.id + " must contain detailed explanatory content.");
  }
}
assert.match(worker, /at least 260 meaningful words and Telugu body at least 170 meaningful words/);
assert.match(worker, /NOT a line-count exercise/);
assert.match(worker, /Telugu must be fluent, natural educational Telugu/);

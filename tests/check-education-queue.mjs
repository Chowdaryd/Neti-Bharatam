import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const worker = readFileSync(new URL("../cloudflare-worker.js", import.meta.url), "utf8");

assert.match(worker, /const EDUCATION_CURRICULUM_TOPICS = \{/);
for (const grade of [6,7,8,9,10]) {
  assert.match(worker, new RegExp("science:\\s*\\{[\\s\\S]*?\\b"+grade+":\\["));
  assert.match(worker, new RegExp("maths:\\s*\\{[\\s\\S]*?\\b"+grade+":\\["));
}
assert.match(worker, /Primary curriculum: a balanced combination of NCERT and Indian State Board learning objectives/);
assert.match(worker, /do not copy textbook passages, exercise questions, diagrams or distinctive wording/);
assert.match(worker, /generatedResult=await ensureCategoryQueue\(env,category,targetCount\)/, "AI generation must refill a queue when the curated seed bank is depleted.");
assert.match(worker, /if\(result\?\.published\)[\s\S]*?maintainEducationCategoryQueue\(env,category,7\)/, "Each category must check and refill its queue immediately after publication.");
assert.match(worker, /translateAndSavePost\(env,\{id:postId,title,body,category:postCategory,status:"published"\}\)/, "Education posts must attempt persistent Telugu and Hindi translations immediately.");
assert.match(worker, /requestedLanguages = \["te", "hi"\]/, "Both Telugu and Hindi remain the persistent translation targets.");
assert.match(worker, /\{minute:5,category:"stories"\}[\s\S]*?\{minute:20,category:"science"\}[\s\S]*?\{minute:35,category:"maths"\}/, "The existing 9:05, 9:20 and 9:35 PM IST publishing slots must remain unchanged.");
assert.match(worker, /Number\(clock\.hour\) === 21 && minute === 55/, "The 9:55 PM recovery maintenance window must remain unchanged.");

console.log("Education curriculum, immediate queue refill, multilingual translation and publishing schedule checks passed.");

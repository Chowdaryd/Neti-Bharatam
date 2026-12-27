// Verifies that every label written in the pages has its Telugu and Hindi text in
// the repository, so no label depends on the daily AI allowance, and that the
// numbers in the Hindi text are the same as in the English.
// Run: node --no-warnings tests/check-page-labels.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const root = new URL("..", import.meta.url);
const read = name => readFileSync(new URL(name, root), "utf8");
const page = read("page.js");
const dictionary = name => (0, eval)("(" + page.match(new RegExp("const " + name + "=(\\{[\\s\\S]*?\\n \\});"))[1] + ")");
const pageText = JSON.parse(read("assets/page-text-hi.json"));
const known = { te: dictionary("telugu"), hi: { ...dictionary("hindi"), ...pageText } };
const decode = value => value.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const missing = [];
for (const file of readdirSync(root).filter(name => name.endsWith(".html") && name !== "admin.html")) {
  for (const [tag] of read(file).matchAll(/<[a-z][^>]*\bdata-en="[^"]*"[^>]*>/g)) {
    const english = decode(tag.match(/data-en="([^"]*)"/)[1]).trim();
    for (const lang of ["te", "hi"]) if (!tag.match(new RegExp('data-' + lang + '="[^"]+"')) && !known[lang][english]) missing.push(file + " (" + lang + "): " + english);
  }
}
assert.deepEqual(missing, [], "labels without a translation");
const numbers = text => (text.match(/\d+/g) || []).sort().join();
for (const [english, hindi] of Object.entries(pageText)) {
  assert.match(hindi, /[\u0900-\u097F]|^USD/, english);
  assert.equal(numbers(hindi), numbers(english), english);
}
console.log("Page labels: every label has its Telugu and Hindi text in the repository.");

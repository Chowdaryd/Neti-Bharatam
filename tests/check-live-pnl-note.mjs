// Live P&L note on open Nifty trades (live-pnl-note.js) – static checks.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../live-pnl-note.js", import.meta.url), "utf8");
for (const page of ["nifty", "sensex", "bank-nifty", "stocks"]) {
  const html = readFileSync(new URL("../" + page + ".html", import.meta.url), "utf8");
  assert.match(html, /<script src="live-pnl-note\.js[^"]*" defer><\/script>/, page + ".html loads the banner");
}
for (const page of ["gold", "silver", "copper", "bitcoin", "crude-oil"]) {
  const html = readFileSync(new URL("../" + page + ".html", import.meta.url), "utf8");
  assert.doesNotMatch(html, /live-pnl-note/, page + " has no automatic P&L, so no banner");
}
assert.match(src, /LIVE_CATEGORIES = \{ nifty: "opstra", sensex: "opstra", "bank-nifty": "opstra", stocks: "stocks" \}/);
for (const lang of ["en", "te", "hi"]) assert.equal((src.match(new RegExp("\\n      " + lang + ": \\{", "g")) || []).length, 2, lang + " text for both sources");
assert.match(src, /if \(!\(entry > 0\) \|\| !\(price > 0\)\) return null/, "stocks without a live price get no banner");
assert.match(src, /if \(status !== "active"\) return null/, "only open (Active) trades show the note");
assert.doesNotMatch(src, /fetch\(|NB_API/, "no API calls (no extra D1 reads)");
assert.match(src, /note\.dataset\.key === key\) return/, "unchanged note is left alone (no observer loop)");
assert.match(src, /prefers-reduced-motion: reduce/, "no motion for visitors who ask for reduced motion");
assert.match(src, /animation-play-state:paused/, "the roll pauses on hover and keyboard focus");
assert.doesNotMatch(src, /paper trade|पेपर|పేపర్|every minute|हर मिनट|ప్రతి నిమిషం/i, "public wording makes no claim that may not hold");
console.log("Live P&L note checks passed.");

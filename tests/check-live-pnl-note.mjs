// Live P&L note on open Nifty trades (live-pnl-note.js) – static checks.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../live-pnl-note.js", import.meta.url), "utf8");
const nifty = readFileSync(new URL("../nifty.html", import.meta.url), "utf8");
assert.match(nifty, /<script src="live-pnl-note\.js[^"]*" defer><\/script>/, "nifty.html loads the note");
assert.match(src, /LIVE_CATEGORIES = \["nifty"\]/, "only categories synced from Opstra show the note");
for (const lang of ["en", "te", "hi"]) assert.match(src, new RegExp("\\n    " + lang + ": \\{"), lang + " text");
assert.match(src, /status !== "active"/, "only open (Active) trades show the note");
assert.doesNotMatch(src, /fetch\(|NB_API/, "no API calls (no extra D1 reads)");
assert.match(src, /note\.dataset\.key === key\) return/, "unchanged note is left alone (no observer loop)");
assert.match(src, /prefers-reduced-motion: reduce/, "no motion for visitors who ask for reduced motion");
assert.match(src, /animation-play-state:paused/, "the roll pauses on hover and keyboard focus");
assert.doesNotMatch(src, /paper trade|पेपर|పేపర్|every minute|हर मिनट|ప్రతి నిమిషం/i, "public wording makes no claim that may not hold");
console.log("Live P&L note checks passed.");

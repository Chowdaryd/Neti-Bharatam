// Verifies the step that writes each news item again in simple words: the
// article does not name its source, and no number, unit, currency or name can
// appear that the original does not have.
// Run: node --no-warnings tests/check-news-simple-words.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

console.error = () => {}; console.warn = () => {};
globalThis.fetch = async () => new Response("{}", { status: 503 });
const { removeSourceMentions, spellOutUnits, newsRewriteProblem, longestSharedRun, headlineCase, rewriteNews } = await import(new URL("../cloudflare-worker.js", import.meta.url));

// 1. The source's own name leaves the text.
assert.equal(removeSourceMentions("Gold rallies – Kitco PM Report", ["kitco.com"]), "Gold rallies");
assert.equal(removeSourceMentions("(Kitco NewsWire) - Spot gold rose.", ["kitco.com"]), "Spot gold rose.");
assert.equal(removeSourceMentions("Flights began, a spokesperson told Khaleej Times on Friday.", ["www.khaleejtimes.com"]), "Flights began, a spokesperson said on Friday.");
assert.equal(removeSourceMentions("Prices fell, according to CNBC.", ["cnbc.com"]), "Prices fell.");
assert.equal(removeSourceMentions("Minted coins sold well.", ["cnbc.com"]), "Minted coins sold well.");

// 2. Short units are written out.
assert.equal(spellOutUnits("A $11M theft, $7.3bn out, below $50K, 5G and 3T MRI"), "A $11 million theft, $7.3 billion out, below $50 thousand, 5G and 3T MRI");

// 3. Facts that are not in the original are found.
const source = "Relay lost $11 million on Friday, said Anwar Gargash of the UAE. Seven stations closed. Prices fell 43.6% to $50 thousand. Exports were Rs 2.5 crore.";
const good = "Relay lost $11 million on Friday. Anwar Gargash spoke about it. Prices fell by 43.6%. 7 stations are closed.";
assert.equal(newsRewriteProblem(source, good, ["coindesk.com"]), "");
assert.equal(newsRewriteProblem(source, "The price is now $50,000.", []), "");
assert.equal(newsRewriteProblem("It was felt at 12.26am.", "People felt it at 12:26 AM.", []), "");
assert.match(newsRewriteProblem("He escaped an alleged attack.", "He escaped an attack.", []), /not proven/);
assert.equal(newsRewriteProblem("He escaped an alleged attack.", "Police say he escaped an attack.", []), "");
for (const [text, reason] of [
  ["Relay lost $12 million.", /number 12/], ["Relay lost $11 billion.", /another unit/], ["Relay lost $11.", /lost its unit/],
  ["Prices fell 7%.", /7% is not/], ["Nine stations closed. So nine closed.", /number nine/], ["Exports were worth 2.5 crore euros.", /euros/],
  ["On Friday Donald Trump spoke.", /Donald/], ["Relay told CoinDesk that it lost money.", /CoinDesk/], ["This article is about Relay.", /article itself/]
]) assert.match(newsRewriteProblem(source, text, ["coindesk.com"]), reason, text);
assert.equal(longestSharedRun("the red fox ran over the hill", "a red fox ran home"), 3);

// 4. Headlines are normal sentences and keep real names.
assert.equal(headlineCase("Binance Wallet Stops Some Services", "Binance Wallet stopped a service. A wallet keeps money."), "Binance Wallet stops some services");
assert.equal(headlineCase("Avalanche In Gurez", "No Celebrations In Gurez After Avalanche"), "Avalanche in Gurez");
assert.equal(headlineCase("Avalanches hit gurez Valley", "Avalanches bury gurez valley", "Avalanches hit the Gurez Valley."), "Avalanches hit Gurez Valley");
assert.equal(headlineCase("Oil Companies Join New Group", "BP to rejoin a group", "BP will join a large group."), "Oil companies join new group");
assert.equal(headlineCase("RBI PLANS NEW NOTES", "RBI plans new notes"), "RBI plans new notes");

// 5. The writer: a good answer is used, a bad one is corrected once, and then the item is left out.
const item = { title: "Relay halts services after $11M exploit", body: "Relay said on Friday that no user funds were at risk and that it was working on a fix after the incident.", domains: ["coindesk.com"] };
const writer = (...answers) => { const calls = []; return { calls, AI: { async run(model, input) { calls.push({ model, input: structuredClone(input) }); const answer = answers.shift(); if (answer instanceof Error) throw answer; return answer; } } }; };
const chat = content => ({ choices: [{ message: { content } }] });
const fine = "TITLE: Relay stops its work after a theft\nARTICLE:\nRelay stopped its work on Friday. It says the money of its users is safe. It is now fixing the problem.";
let w = writer(chat(fine));
assert.deepEqual(await rewriteNews(w, item), { title: "Relay stops its work after a theft", body: "Relay stopped its work on Friday. It says the money of its users is safe. It is now fixing the problem." });
assert.equal(w.calls[0].input.chat_template_kwargs.enable_thinking, false, "the costly thinking step stays off");
assert.match(w.calls[0].input.messages[1].content, /\$11 million/);
w = writer(chat(fine.replace("the problem", "the $99 problem")), chat(fine));
assert.ok((await rewriteNews(w, item)).title);
assert.match(w.calls[1].input.messages.at(-1).content, /number 99/);
w = writer(chat("TITLE: Hello\nARTICLE:\nRelay lost $5."), chat("TITLE: Hello\nARTICLE:\nRelay lost $6."));
assert.match((await rewriteNews(w, item)).problem, /6/);
assert.equal(w.calls.length, 2, "never more than two answers for one try");
w = writer(chat("TITLE: Relay stops\nARTICLE:\nRelay said on Friday that no user funds were at risk and that it was working."), chat(fine));
assert.ok((await rewriteNews(w, item)).title, "a copied sentence is written again");
// The reserve model answers when the first one is not available; not when the day's free allowance is used up.
w = writer(new Error("5028: model gone"), { response: fine });
assert.ok((await rewriteNews(w, item)).title);
assert.notEqual(w.calls[0].model, w.calls[1].model);
w = writer(new Error("4006: you have used up your daily free allocation"));
assert.deepEqual(await rewriteNews(w, item), { aiFailed: true });
assert.equal(w.calls.length, 1);
// An answer that was cut off ends on a whole sentence.
w = writer(chat(fine + " Then the company will"));
assert.match((await rewriteNews(w, item)).body, /fixing the problem\.$/);

// 6. The pages show one source line, after the article, and no button to another site.
for (const file of ["news.html", "news-article.html"]) {
  const html = readFileSync(new URL("../" + file, import.meta.url), "utf8");
  assert.equal(html.match(/window\.nbAppendNewsSource\(/g).length, 1);
  assert.doesNotMatch(html, /nbAppendFullStoryLink/);
}
console.log("News is written again in simple words, with its facts checked and its source named only at the end.");

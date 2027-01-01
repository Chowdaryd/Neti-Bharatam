import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";

const worker = readFileSync(new URL("../cloudflare-worker.js", import.meta.url), "utf8");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const script = readFileSync(new URL("../script.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
const admin = readFileSync(new URL("../admin.html", import.meta.url), "utf8");

for (const category of ["nifty", "bank-nifty", "sensex", "stocks", "bitcoin", "gold", "silver", "copper", "crude-oil"]) {
  assert.ok(worker.includes(category + ":") || worker.includes("\"" + category + "\":"), "API category missing: " + category);
}
assert.match(worker, /category: key, \.\.\.categoryNames\[key\]/);
for (const key of ["profit_5k_plus", "profit_5_10k", "profit_10_15k", "profit_15_20k", "target_hit_closed", "stop_loss", "trade_closed", "active", "early_exit"]) {
  assert.ok(worker.includes(key), "API must return " + key);
}
assert.match(worker, /pnl >= 5000 && pnl < 10000/);
assert.match(worker, /pnl >= 10000 && pnl < 15000/);
assert.match(worker, /pnl >= 15000 && pnl < 20000/);
assert.match(html, /id="marketStories"/);
assert.match(html, /<script src="global-pnl\.js" defer><\/script>\s*<script src="market-stories\.js" defer>/, "The global P&L code must load before the market stories.");
assert.match(script, /window\.NBLiveFeed = data;/, "Live prices must be shared with the market stories.");
assert.doesNotMatch(html + script + css, /tradePerformanceChart|renderTradePerformance|performance-chart/, "The old bar chart must stay removed.");

// The real Worker code that picks each market's trades and chart.
const { buildMarketHighlights, highlightText } = await import("../cloudflare-worker.js");
const post = (id, category, status, more = {}) => ({ id, slug: "post-" + id, title: "Post " + id, body: "Body " + id, category, trade_status: status, status: "published", created_at: "2026-12-01 05:00:00", updated_at: "2026-12-01 05:00:00", ...more });
const asked = [];
const { markets } = await buildMarketHighlights([
  post(1, "nifty", "trade_closed", { trade_display_value: 90000, updated_at: "2026-12-30 05:00:00", trade_closed_on: "2026-12-30" }),
  post(2, "nifty", "active", { trade_display_value: -4000 }),
  post(3, "nifty", "", { parent_post_id: 2, updated_at: "2026-12-20 05:00:00", body: "Update #02. Shorted 25800 CE\n\n![Chart](https://raw.githubusercontent.com/mad7289/Neti-Bharatam/media/uploads/2026/12/a.png)" }),
  post(4, "nifty", "educational_chart", { title: "5th January 2027 - Nifty chart", body: "Support : 24832-24900\nResistance : 25600\n\n![Chart](https://raw.githubusercontent.com/mad7289/Neti-Bharatam/media/uploads/2026/12/b.png)" }),
  post(5, "stocks", "active", { stock_entry_price: 100, stock_change_percent: -5, body: "Target : 120" }),
  post(6, "bitcoin", "active", { body: "Sell\nEntry : 100\nTarget : 90\nStop loss : 105" })
], async list => { asked.push(...list); return list; });
assert.equal(markets.nifty.trades[0].slug, "post-2", "A running trade comes before a closed one, whatever its profit or loss.");
assert.equal(markets.nifty.trades[0].pnl, -4000, "A running loss must be shown.");
assert.equal(markets.nifty.trades[0].updates, 2);
assert.equal(markets.nifty.trades[0].note, "Shorted 25800 CE");
assert.equal(markets.nifty.chart.day, "2027-01-05");
assert.equal(markets.nifty.chart.support, "24832-24900");
assert.equal(markets.stocks.trades[0].change_percent, -5);
assert.equal(markets.stocks.trades[0].target, 120);
assert.ok(markets.bitcoin.trades[0].posts.length === 1 && markets["bank-nifty"].trades.length === 0);
assert.ok(asked.length <= 6, "Translations are read only for the posts that are shown.");
assert.ok(highlightText("word ".repeat(200)).length <= 165);
console.log("Market highlights: running trades first, losses shown, chart levels and dates are correct.");

// The homepage code, on a small stand-in for the browser's document.
const stories = readFileSync(new URL("../market-stories.js", import.meta.url), "utf8");
class Element {
  constructor(tag) { this.tag = tag; this.nodes = []; this.className = ""; this.style = { setProperty() {} }; this.classList = { add: name => { this.className += " " + name; } }; }
  set textContent(value) { this.nodes = [String(value)]; }
  get textContent() { return this.nodes.map(node => node.textContent ?? node).join(""); }
  append(...nodes) { this.nodes.push(...nodes); }
  prepend(...nodes) { this.nodes.unshift(...nodes); }
  insertBefore(node, before) { this.nodes.splice(before ? this.nodes.indexOf(before) : this.nodes.length, 0, node); }
  replaceChildren(...nodes) { this.nodes = nodes; }
  setAttribute() {} addEventListener() {} contains() { return false; }
  all() { return [this, ...this.nodes.flatMap(node => node.all ? node.all() : [])]; }
}
async function show(language, payload) {
  const root = new Element("div"), updated = new Element("p"), window = { NB_API: "", setInterval() {} };
  const document = { documentElement: { lang: language }, getElementById: id => id === "marketStories" ? root : updated, createElement: tag => new Element(tag), addEventListener() {} };
  runInNewContext(stories, { window, document, fetch: async () => payload ? { ok: true, json: async () => payload } : { ok: false } });
  await new Promise(resolve => setTimeout(resolve, 20));
  return { text: root.textContent, updated: updated.textContent, links: root.all().filter(el => el.tag === "a").map(el => el.href), tags: root.all().map(el => el.tag) };
}
const payload = { generated_at: "2026-12-31T08:00:00.000Z", totals: { total_trades: 4, active: 3, trade_closed: 1, stop_loss: 0 }, markets };
markets.nifty.trades[1].title = "<img src=x>";
const page = await show("en", payload);
assert.match(page.text, /4 trades posted so far\.3 running0 hit the target1 closed0 hit the stop loss/, "The stop loss count is always shown, also at zero.");
assert.match(page.text, /−₹4,000/);
assert.match(page.text, /−5\.00%/);
assert.match(page.text, /1 trade running: 0 up, 1 down/);
assert.match(page.text, /Nothing is posted yet on Bank Nifty, Sensex, Gold, Silver, Copper, Crude Oil\./);
assert.ok(page.text.includes("<img src=x>") && page.tags.filter(tag => tag === "img").length === 1, "Titles must be shown as text, never as HTML.");
for (const href of ["nifty.html", "nifty.html#post-2", "nifty.html#post-4", "stocks.html", "stocks.html#post-5", "bitcoin.html#post-6", "bank-nifty.html"]) assert.ok(page.links.includes(href), "Link missing: " + href);
for (const language of ["te", "hi"]) {
  const { text } = await show(language, payload);
  assert.doesNotMatch(text, /running|Running|closed|Closed|Open the|Follow|Entry|Support|See |Nothing|undefined|NaN/, "Text must be translated: " + language);
}
assert.match((await show("en", null)).text, /Report temporarily unavailable/);
assert.match((await show("en", { ...payload, markets: {} })).text, /No published trades yet/);
assert.match(css, /\.market-story,\.market-lead-trades\{position:relative\}/, "A click anywhere on a card must stay inside that card.");
assert.match(css, /\.market-story-button::after\{content:"";position:absolute;inset:0\}/, "A click anywhere on a card must open its page.");
assert.match(css, /\.market-story-row,\.market-lead-row\{position:relative;z-index:1\}/, "Each trade's own link must stay on top.");
console.log("Market stories: losses, links into every page, empty markets, failed loading and three languages are correct.");

assert.match(html, /class="trade-performance digital-performance"[\s\S]*id="marketStories"[\s\S]*id="visitorNoteTitle"/, "The market stories must stay inside the Trading Performance panel");
assert.ok(css.includes("grid-template-columns: minmax(0, 2.3fr) minmax(340px, 1fr)"), "Desktop trading performance must use the expanded left-side layout");

assert.ok(worker.includes("COALESCE(NULLIF(root.trade_status,''),MAX(NULLIF(member.trade_status,''))) AS trade_status"), "The original trade's status must take precedence over continuation labels.");
assert.ok(worker.includes("GROUP BY root.id HAVING LOWER(COALESCE(NULLIF(root.trade_status,''),MAX(NULLIF(member.trade_status,'')),'')) NOT IN ('market_view','educational_chart')"), "Only the effective thread status should exclude market-view and educational-chart posts.");
console.log("Market view and educational chart threads are excluded from trade performance totals.");

assert.doesNotMatch(html, /₹20K\+/);
assert.match(worker, /status === "target_hit_closed".*target_hit_closed/);
console.log("Target hit is counted independently and there is no ₹20K+ band.");

assert.doesNotMatch(html, /TOTAL PUBLISHED TRADES|ACTIVE \/ RUNNING|PROFIT BOOKED ₹5K\+|performance-summary-strip|performanceTotal|performanceActive|performanceProfitTotal/);
assert.doesNotMatch(script, /performanceTotal|performanceActive|performanceProfitTotal|profit_5k_plus/);
console.log("Top-level performance summary metrics stay removed.");

assert.match(worker, /normalizedStatus === "active"[\s\S]*isIndexMarket && normalizedStatus === "trade_closed"/, "Total P&L extraction must run for Active trades and closed Nifty, Sensex and Bank Nifty trades.");
assert.match(worker, /indexTradeBecameClosed[\s\S]*\|\|indexTradeBecameClosed\|\|/, "Changing an already-published index trade to Trade closed must trigger a fresh screenshot scan.");
assert.match(worker, /indexTradeBecameClosed\s*=\s*\["nifty",\s*"sensex",\s*"bank-nifty"\]\.includes\(category\)\s*&&\s*normalizedTradeStatus\s*===\s*"trade_closed"/, "Trade-closed screenshot scans must remain limited to Nifty, Sensex and Bank Nifty.");
console.log("Trade-closed status changes trigger latest-screenshot Total P&L refresh for Nifty, Sensex and Bank Nifty only.");


assert.match(admin, /Active\/Running or Trade closed market post is published/, "Admin help must explain screenshot scans for both active and closed index trades.");
assert.match(admin, /If there is no screenshot or Total P&L cannot be confirmed, enter the amount here manually/, "Admin must explicitly support manual Total P&L entry when no screenshot is available.");
assert.match(admin, /Manual Total P&L .* was saved to the thread thumbnail/, "Admin must confirm manual thumbnail P&L updates.");
console.log("Admin supports manual thread-thumbnail Total P&L entry when screenshot evidence is unavailable.");

const pnlResolverSource = admin.match(/function resolveTradeDisplayValue\(rawValue, existingValue\) \{[\s\S]*?\n\}/)?.[0];
assert.ok(pnlResolverSource, "Admin must use one shared helper to preserve existing Total P&L values.");
const resolveTradeDisplayValue = runInNewContext(pnlResolverSource + "\nresolveTradeDisplayValue");
assert.equal(resolveTradeDisplayValue("", 17000), 17000, "A blank field during a normal edit must retain the existing booked P&L.");
assert.equal(resolveTradeDisplayValue("18000", 17000), 18000, "An explicitly entered P&L must replace the previous value.");
assert.equal(resolveTradeDisplayValue("", null), null, "A new trade with no P&L must remain unset.");
assert.match(admin, /const nextDisplayValue=automaticPnl\(selectedParent\.category\)\?null:resolveTradeDisplayValue\(manualValue,selectedParent\.trade_display_value\)/, "Status-only updates must preserve the selected thread's existing P&L.");
assert.match(admin, /const parsedDisplayValue=automaticPnl\(\$\("postCategory"\)\.value\)\?null:resolveTradeDisplayValue\(rawDisplayValue,existing\?\.trade_display_value\)/, "Normal edits must preserve the existing P&L when the field is blank.");
assert.match(admin, /manualValue!==""&&!Number\.isFinite\(nextDisplayValue\)/, "Status-only updates must reject invalid manual P&L instead of silently clearing it.");
console.log("Blank P&L fields preserve existing booked values for normal edits, draft edits and status-only thread updates.");

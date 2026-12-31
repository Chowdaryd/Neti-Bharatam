import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";

const worker = readFileSync(new URL("../cloudflare-worker.js", import.meta.url), "utf8");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const script = readFileSync(new URL("../script.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
const admin = readFileSync(new URL("../admin.html", import.meta.url), "utf8");

for (const category of ["nifty", "bank-nifty", "sensex", "stocks", "bitcoin", "gold", "crude-oil"]) {
  assert.ok(worker.includes(category + ":") || worker.includes("\"" + category + "\":"), "API category missing: " + category);
}
assert.match(worker, /category: key, \.\.\.categoryNames\[key\]/);
for (const key of ["profit_5k_plus", "profit_5_10k", "profit_10_15k", "profit_15_20k", "target_hit_closed", "stop_loss", "trade_closed", "active", "early_exit"]) {
  assert.ok(worker.includes(key), "API must return " + key);
}
assert.match(worker, /pnl >= 5000 && pnl < 10000/);
assert.match(worker, /pnl >= 10000 && pnl < 15000/);
assert.match(worker, /pnl >= 15000 && pnl < 20000/);
assert.match(html, /id="tradePerformanceChart"/);
assert.match(script, /loadTradePerformance\(\);/);
for (const result of ["active", "target_hit_closed", "profit", "trade_closed", "early_exit", "stop_loss"]) {
  assert.ok(css.includes(".performance-chart .is-" + result + "{background:"), "Bar colour missing: " + result);
}

// Run the real chart code with sample counts.
const chartSource = script.match(/  const performanceMarkets = \{[\s\S]*?(?=  async function loadTradePerformance)/)?.[0];
assert.ok(chartSource, "The Trading Performance chart code must be found.");
const draw = (data, language) => runInNewContext("const currentLanguage=" + JSON.stringify(language) + ";\n" + chartSource + "\nrenderTradePerformance(data)", { data });
const zero = { total_trades: 0, active: 0, profit_5_10k: 0, profit_10_15k: 0, profit_15_20k: 0, target_hit_closed: 0, stop_loss: 0, trade_closed: 0, early_exit: 0 };
const sample = {
  categories: [
    { ...zero, category: "nifty", group: "indian", total_trades: 10, active: 2, profit_5_10k: 1, profit_10_15k: 2, target_hit_closed: 1, stop_loss: 1, trade_closed: 2, early_exit: 1 },
    { ...zero, category: "sensex", group: "indian" },
    { ...zero, category: "gold", group: "global", total_trades: 5, target_hit_closed: 5 },
    { ...zero, category: "unknown", group: "global", total_trades: 99 }
  ],
  totals: { ...zero, total_trades: 15, active: 2, profit_5_10k: 1, profit_10_15k: 2, target_hit_closed: 6, stop_loss: 1, trade_closed: 2, early_exit: 1 }
};
const chart = draw(sample, "en");
assert.match(chart, /href="nifty\.html" aria-label="Nifty: 10 \(Running 2, Target hit 1, Closed in profit 3, Closed 2, Exited early 1, Stop loss 1\)"/);
assert.match(chart, /href="gold\.html"[\s\S]*?width:50\.00%/, "Bars must share one scale.");
assert.match(chart, /aria-label="Sensex: No trades yet"/);
assert.match(chart, /<strong>6<\/strong> Target hit/);
assert.match(chart, /Closed in profit \(₹5K–10K: 1, ₹10K–15K: 2\)/, "Profit bands must stay visible.");
assert.match(chart, /15 in all/);
assert.doesNotMatch(chart, /unknown|99|undefined|NaN/);
assert.match(draw({ categories: [{ ...zero, category: "nifty", group: "indian" }], totals: zero }, "en"), /<strong>0<\/strong> Stop loss/, "Stop loss is always shown, also at zero.");
for (const language of ["te", "hi"]) assert.doesNotMatch(draw(sample, language), /Running|Target hit|Closed|Nifty|undefined/, "Chart text must be translated: " + language);
assert.equal(draw({}, "en"), "", "Missing data must fall back to the message.");
console.log("Trading performance chart: market links, shared bar scale, results, profit bands, empty markets and three languages are correct.");

assert.match(script, /document\.querySelector\('\.digital-performance'\)/, "Dashboard loading must target the redesigned panel, not the removed legacy grid ID");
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
assert.match(admin, /const nextDisplayValue=resolveTradeDisplayValue\(manualValue,selectedParent\.trade_display_value\)/, "Status-only updates must preserve the selected thread's existing P&L.");
assert.match(admin, /const parsedDisplayValue=resolveTradeDisplayValue\(rawDisplayValue,existing\?\.trade_display_value\)/, "Normal edits must preserve the existing P&L when the field is blank.");
assert.match(admin, /manualValue!==""&&!Number\.isFinite\(nextDisplayValue\)/, "Status-only updates must reject invalid manual P&L instead of silently clearing it.");
console.log("Blank P&L fields preserve existing booked values for normal edits, draft edits and status-only thread updates.");

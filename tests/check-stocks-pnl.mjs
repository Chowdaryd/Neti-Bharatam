import assert from "node:assert/strict";
import {
  parseExplicitStockEntryPrice,
  resolveStockEntryPrice,
  parseStockCurrentPriceEvidence,
  calculateStockPerformance,
  extractStockCurrentPriceFromImage,
  normalizeStockQuantity,
  firstTradeScreenshotUrl,
  resolveStockEntryPriceFromRoot,
  extractStockCurrentPriceFromUrl,
  updateStockThreadPerformance,
  matchRoute,
  parseStockQuoteEvidence,
  chooseStockCurrentPrice
} from "../cloudflare-worker.js";

assert.deepEqual(matchRoute("POST", "/admin/posts/1147/recalculate-stock-pnl"), { ok: true },
  "the admin recalculation endpoint must be registered in the Worker router");
assert.deepEqual(matchRoute("GET", "/admin/posts/1147/recalculate-stock-pnl"), {
  ok: false, pathKnown: true, allowed: ["POST"]
}, "the recalculation endpoint must reject non-POST methods explicitly");

// The first post may state the entry price using any of the accepted labels.
assert.equal(parseExplicitStockEntryPrice("Entry price: ₹897"), 897);
assert.equal(parseExplicitStockEntryPrice("Current trading price : 895"), 895);
assert.equal(parseExplicitStockEntryPrice("Current traded price: ₹897"), 897);
assert.equal(parseExplicitStockEntryPrice("Current price: ₹897"), 897);
assert.equal(parseExplicitStockEntryPrice("Godrej Consumer Products Limited\nCurrent trading price : 895\nTarget : 1100/1261"), 895);
assert.equal(parseExplicitStockEntryPrice("Godrej Consumer Products Limited\nCurrent trading price : 895"), 895,
  "edited root post's explicit entry price must be re-read even when an older value is already stored");
assert.equal(parseExplicitStockEntryPrice("Current traded price is Rs. 897.50"), 897.5);
assert.equal(parseExplicitStockEntryPrice("Current price = INR 1,234.25"), 1234.25);
assert.equal(parseExplicitStockEntryPrice("No entry or current price was stated."), null);
assert.equal(parseExplicitStockEntryPrice("Unbooked P&L: ₹5,762"), null);
assert.equal(parseExplicitStockEntryPrice("Target: ₹920"), null);
assert.equal(parseExplicitStockEntryPrice("Current price: unclear"), null);
assert.equal(resolveStockEntryPrice({
  body: "Godrej Consumer Products Limited\nCurrent trading price : 895",
  stock_entry_price: 897
}), 895, "an edited root post's explicit entry price must override a stale saved entry");
assert.equal(resolveStockEntryPrice({
  body: "Godrej Consumer Products Limited\nTarget : 1100/1261",
  stock_entry_price: 897
}), 897, "retain the saved entry when the root post has no explicit entry label");

// Accept only evidence explicitly tied to the right-edge current traded price marker.
assert.equal(parseStockCurrentPriceEvidence({
  label_text: "Current traded price",
  evidence_text: "Current traded price: ₹880.00",
  confidence: 0.99
})?.value, 880);
assert.equal(parseStockCurrentPriceEvidence({
  label_text: "Close",
  evidence_text: "Close: 896.00",
  confidence: 0.99
}), null);
assert.equal(parseStockCurrentPriceEvidence({
  label_text: "Current traded price",
  evidence_text: "BUY: 880.00",
  confidence: 0.99
}), null);
assert.equal(parseStockCurrentPriceEvidence({
  label_text: "Current traded price",
  evidence_text: "Current traded price: 880.00",
  confidence: 0.89
}), null);
assert.equal(parseStockCurrentPriceEvidence({
  label_text: "Current traded price",
  evidence_text: "Current traded price: unclear",
  confidence: 0.99
}), null);

// Confirm the reference case: ₹897 entry, ₹880 current, fixed 50 shares.
assert.deepEqual(calculateStockPerformance(897, 880), {
  entry_price: 897,
  current_price: 880,
  quantity: 50,
  points: -17,
  pnl_amount: -850,
  change_percent: -1.9
});
assert.deepEqual(calculateStockPerformance(880, 897), {
  entry_price: 880,
  current_price: 897,
  quantity: 50,
  points: 17,
  pnl_amount: 850,
  change_percent: 1.93
});
assert.equal(calculateStockPerformance(0, 880), null);
assert.equal(calculateStockPerformance(897, NaN), null);


{
  let calls = 0;
  const env = { AI: { async run(model, input) {
    calls++;
    assert.match(input.messages[0].content, /RIGHT EDGE/);
    assert.match(input.messages[0].content, /every candle OHLC value/);
    assert.match(input.messages[0].content, /highlighted green marker/);
    assert.match(input.messages[0].content, /Never use the title-row C\/Close value as current price/);
    return { response: JSON.stringify({
      label_text: "Current traded price",
      evidence_text: "Current traded price: ₹880.00",
      confidence: 0.99,
      rejected: false
    }) };
  } } };
  assert.equal(await extractStockCurrentPriceFromImage(env, "data:image/png;base64,AA=="), 880);
  assert.equal(calls, 2, "price marker must be independently read twice");
}
{
  let calls = 0;
  const env = { AI: { async run() {
    calls++;
    const value = calls === 1 ? 880 : 896;
    return { response: JSON.stringify({
      label_text: "Current traded price",
      evidence_text: "Current traded price: " + value,
      confidence: 0.99,
      rejected: false
    }) };
  } } };
  assert.equal(await extractStockCurrentPriceFromImage(env, "data:image/png;base64,AA=="), null);
  assert.equal(calls, 2, "conflicting readings must be rejected");
}

// Quantity is set per trade; 50 shares by default.
assert.equal(normalizeStockQuantity(""), null);
assert.equal(normalizeStockQuantity("100"), 100);
assert.equal(normalizeStockQuantity(0), null);
assert.equal(normalizeStockQuantity(2.5), null);
assert.equal(calculateStockPerformance(895, 871.2).quantity, 50);
assert.deepEqual(calculateStockPerformance(895, 871.2), {
  entry_price: 895, current_price: 871.2, quantity: 50,
  points: -23.8, pnl_amount: -1190, change_percent: -2.66
});
assert.deepEqual(calculateStockPerformance(895, 871.2, 100), {
  entry_price: 895, current_price: 871.2, quantity: 100,
  points: -23.8, pnl_amount: -2380, change_percent: -2.66
});
assert.equal(calculateStockPerformance(895, 871.2, "bad").quantity, 50);

// Entry price: explicit labelled price in the original post has priority.
// Only when no accepted label exists, OCR the first screenshot of that post.
{
  const godrejRoot = { body: "Godrej Consumer Products Limited\nCurrent trading price : 895\nTarget : 1100/1261\n\n![image](https://raw.githubusercontent.com/mad7289/Neti-Bharatam/media/uploads/2026/12/first.webp)\n\n![image](https://raw.githubusercontent.com/mad7289/Neti-Bharatam/media/uploads/2026/12/second.webp)" };
  assert.equal(firstTradeScreenshotUrl(godrejRoot.body), "https://raw.githubusercontent.com/mad7289/Neti-Bharatam/media/uploads/2026/12/first.webp");
  const seen = [];
  const readOk = async (_env, url) => { seen.push(url); return 895.65; };
  assert.deepEqual(await resolveStockEntryPriceFromRoot({}, godrejRoot, readOk), { value: 895, source: "text" });
  assert.deepEqual(seen, [], "explicit text price must take priority and skip screenshot OCR");

  const screenshotOnly = { body: "Godrej Consumer Products Limited\nTarget : 1100/1261\n\n![image](https://raw.githubusercontent.com/mad7289/Neti-Bharatam/media/uploads/2026/12/first.webp)\n\n![image](https://raw.githubusercontent.com/mad7289/Neti-Bharatam/media/uploads/2026/12/second.webp)" };
  assert.deepEqual(await resolveStockEntryPriceFromRoot({}, screenshotOnly, readOk), { value: 895.65, source: "screenshot" });
  assert.deepEqual(seen, ["https://raw.githubusercontent.com/mad7289/Neti-Bharatam/media/uploads/2026/12/first.webp"],
    "when text has no accepted price label, OCR only the first screenshot");

  const readFail = async () => null;
  assert.equal(await resolveStockEntryPriceFromRoot({}, screenshotOnly, readFail), null,
    "do not invent an entry price when first screenshot OCR fails");
  assert.deepEqual(await resolveStockEntryPriceFromRoot({}, { body: "Entry price: ₹897" }, readOk), { value: 897, source: "text" });
  assert.equal(await resolveStockEntryPriceFromRoot({}, { body: "Target: 920" }, readFail), null);
}

// The real screenshot reader used for the entry price must exist in the Worker
// (the tests above use a stand-in, so check the real one separately).
assert.equal(typeof extractStockCurrentPriceFromUrl, "function");
assert.equal(await extractStockCurrentPriceFromUrl({}, null), null);
assert.equal(await extractStockCurrentPriceFromUrl({}, "https://example.com/not-allowed.png"), null);
assert.equal((await resolveStockEntryPriceFromRoot({}, { body: "Current trading price : 895" }, extractStockCurrentPriceFromUrl))?.value, 895);


{
  let sql = "";
  let values = [];
  const env = { DB: { prepare(statement) {
    sql = statement;
    return { bind(...args) { values = args; return { async run() { return { success: true, meta: { changes: 1 } }; } }; } };
  } } };
  const result = await updateStockThreadPerformance(env, 1147, 895, 871.2, 50);
  assert.deepEqual(result, {
    entry_price: 895, current_price: 871.2, quantity: 50,
    points: -23.8, pnl_amount: -1190, change_percent: -2.66
  });
  assert.match(sql, /^\s*UPDATE posts SET stock_entry_price=/);
  assert.doesNotMatch(sql, /RETURNING/i);
  assert.equal(values.at(-1), 1147);
}
{
  const env = { DB: { prepare() {
    return { bind() { return { async run() { return { success: true, meta: { changes: 0 } }; } }; } };
  } } };
  assert.equal(await updateStockThreadPerformance(env, 1147, 895, 871.2, 50), null,
    "report failure when the targeted root row was not updated");
}

// Godrej regression: never substitute the SELL quote or candle close
// when the highlighted live marker is missing or disagrees with the quote.
assert.equal(parseStockQuoteEvidence({ sell_price: "871.20", quote_confidence: 0.95 }), 871.2);
assert.equal(parseStockQuoteEvidence({ sell_price: null, close_price: 871.2, quote_confidence: 0.99 }), null,
  "candle close must never be used as the live-price cross-check");
assert.equal(parseStockQuoteEvidence({ sell_price: 871.2, quote_confidence: 0.5 }), null);
assert.equal(chooseStockCurrentPrice({ value: 871.2 }, 871.2), 871.2);
assert.equal(chooseStockCurrentPrice({ value: 895.65 }, 895.5), 895.65);
assert.equal(chooseStockCurrentPrice({ value: 1036.9 }, 871.2), null,
  "a crosshair/marker reading that materially disagrees with SELL quote must be rejected");
assert.equal(chooseStockCurrentPrice(null, 871.2), null,
  "SELL quote alone must not be substituted for an unreadable live marker");
assert.equal(chooseStockCurrentPrice({ value: 871.2 }, null), 871.2,
  "a clear, high-confidence live marker can stand alone when SELL quote is unreadable");
assert.equal(chooseStockCurrentPrice(null, null), null);
{
  let calls = 0;
  const env = { AI: { async run() {
    calls++;
    return { response: JSON.stringify({
      label_text: "Current traded price", evidence_text: "Current traded price: 1,036.9", confidence: 0.95,
      sell_price: 871.2, quote_confidence: 0.97, rejected: false
    }) };
  } } };
  assert.equal(await extractStockCurrentPriceFromImage(env, "data:image/png;base64,AA=="), null,
    "do not save the SELL quote when OCR reads a conflicting crosshair value");
  assert.equal(calls, 2, "both marker readings must be checked");
}
{
  const env = { AI: { async run() {
    return { response: JSON.stringify({
      label_text: "Current traded price", evidence_text: "Current traded price: 871.20", confidence: 0.97,
      sell_price: 871.2, quote_confidence: 0.97, rejected: false
    }) };
  } } };
  assert.equal(await extractStockCurrentPriceFromImage(env, "data:image/png;base64,AA=="), 871.2,
    "matching highlighted marker and SELL quote should confirm the live price");
}
console.log("Stocks-only price, quantity and P&L tests passed.");

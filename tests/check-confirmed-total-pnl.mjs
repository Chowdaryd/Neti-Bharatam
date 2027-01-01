// Total P&L is read in Admin and checked there; the value Admin publishes is
// used as-is, so a failed or wrong AI read can never reach the site silently.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { confirmedTotalPnl, extractPublishedActiveTradeTotalPnl, matchRoute } from "../cloudflare-worker.js";

assert.deepEqual(matchRoute("POST", "/admin/trade-pnl/read"), { ok: true });
assert.equal(matchRoute("GET", "/admin/trade-pnl/read").ok, false);

assert.equal(confirmedTotalPnl({ trade_pnl_confirmed: true, trade_display_value: 15990 }, "nifty"), 15990);
assert.equal(confirmedTotalPnl({ trade_pnl_confirmed: true, trade_display_value: "-2500" }, "bank-nifty"), -2500);
assert.equal(confirmedTotalPnl({ trade_pnl_confirmed: true, trade_display_value: 0 }, "sensex"), 0);
assert.equal(confirmedTotalPnl({ trade_display_value: 15990 }, "nifty"), null, "an untouched old value never skips the screenshot check");
assert.equal(confirmedTotalPnl({ trade_pnl_confirmed: true, trade_display_value: "" }, "nifty"), null);
assert.equal(confirmedTotalPnl({ trade_pnl_confirmed: true, trade_display_value: "abc" }, "nifty"), null);
assert.equal(confirmedTotalPnl({ trade_pnl_confirmed: true, trade_display_value: 50 }, "stocks"), null, "Stocks use live prices, not this box");

const worker = readFileSync(new URL("../cloudflare-worker.js", import.meta.url), "utf8");
const admin = readFileSync(new URL("../admin.html", import.meta.url), "utf8");
assert.match(worker, /if \(Number\.isFinite\(post\.confirmedValue\)\) return \{ value: post\.confirmedValue, status: "admin_confirmed" \};/,
  "a confirmed value is used without a Workers AI call");
assert.equal((worker.match(/confirmedValue:confirmedTotalPnl\(data,category\)/g) || []).length, 2, "both create and edit pass the confirmed value");
const readRoute = worker.slice(worker.indexOf("// ADMIN TOTAL P&L READ:"), worker.indexOf("// ADMIN IMAGE UPLOAD:"));
assert.doesNotMatch(readRoute, /env\.DB/, "the pre-read route makes no D1 queries");
assert.match(readRoute, /fetchTradeScreenshotDataUrl/, "only the site's own uploaded screenshots can be read");
assert.match(admin, /trade_pnl_confirmed:totalPnlTouched&&rawDisplayValue!==""/, "Admin marks a value confirmed only when it was read or typed in this edit");
assert.match(admin, /Total P&L is empty\. Click \\"Read from screenshot\\" or type it/, "publishing with an empty box asks once first");
assert.match(admin, /if\(inserted\.length&&needsTotalPnl\(\)\)readTotalPnlFromScreenshot\(\);\n\}/, "uploading a screenshot starts the read");

let aiCalls = 0;
for (const category of ["bitcoin", "gold", "crude-oil"]) {
  const result = await extractPublishedActiveTradeTotalPnl({ AI: { run: async () => { aiCalls += 1; } } }, { status: "published", category, tradeStatus: "active", body: "![c](https://raw.githubusercontent.com/mad7289/Neti-Bharatam/media/uploads/2027/01/c.jpg)" });
  assert.deepEqual(result, { value: null, status: "not_eligible" }, category + " charts are not read while publishing");
}
assert.equal(aiCalls, 0);
assert.match(admin, /function automaticPnl\(category\)\{return TOTAL_PNL_CATEGORIES\.includes\(category\)&&!\["nifty","sensex","bank-nifty"\]/, "Global Markets trades are never asked for a Total P&L");

console.log("Confirmed Total P&L tests passed.");

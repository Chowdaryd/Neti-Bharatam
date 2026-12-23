// Rolling "Live P&L" banner on open (Active) trades whose P&L updates by itself:
// - Nifty / Sensex / Bank Nifty: Total P&L copied from Opstra (opstra-pnl-extension/).
// - Stocks: P&L recalculated from live NSE prices by the Worker every 5 minutes
//   in market hours (open trades that have a saved entry and current price).
// It tells readers no new screenshots will be posted, so an older screenshot
// can show a different number. No API calls: it only reads the rendered thread.
(function () {
  "use strict";
  // Category -> source of the automatic P&L. Global Markets pages (Gold,
  // Bitcoin, Crude Oil) have no automatic P&L, so they get no banner.
  const LIVE_CATEGORIES = { nifty: "opstra", sensex: "opstra", "bank-nifty": "opstra", stocks: "stocks" };
  const TEXT = {
    opstra: {
      en: {
        title: "Live P&L",
        body: "This trade's Total P&L updates automatically from Opstra during market hours. No new screenshots will be posted for it, so older screenshots show the value at the time they were posted.",
        now: "Total P&L now:"
      },
      te: {
        title: "లైవ్ P&L",
        body: "ఈ ట్రేడ్ మొత్తం P&L మార్కెట్ సమయంలో Opstra నుండి ఆటోమేటిక్‌గా అప్‌డేట్ అవుతుంది. దీనికి కొత్త స్క్రీన్‌షాట్‌లు పెట్టబడవు, కాబట్టి పాత స్క్రీన్‌షాట్‌లు అవి పోస్ట్ చేసిన సమయంలోని విలువను చూపిస్తాయి.",
        now: "ప్రస్తుత మొత్తం P&L:"
      },
      hi: {
        title: "लाइव P&L",
        body: "इस ट्रेड का कुल P&L बाज़ार के समय Opstra से अपने-आप अपडेट होता है। इसके लिए नए स्क्रीनशॉट नहीं डाले जाएंगे, इसलिए पुराने स्क्रीनशॉट पोस्ट करने के समय की वैल्यू दिखाते हैं।",
        now: "अभी कुल P&L:"
      }
    },
    stocks: {
      en: {
        title: "Live P&L",
        body: "This trade's P&L updates automatically from live NSE share prices every 5 minutes during market hours. No new screenshots will be posted for it, so older screenshots show the price at the time they were posted.",
        now: "Now:"
      },
      te: {
        title: "లైవ్ P&L",
        body: "ఈ ట్రేడ్ P&L మార్కెట్ సమయంలో ప్రతి 5 నిమిషాలకు NSE లైవ్ షేర్ ధరల నుండి ఆటోమేటిక్‌గా అప్‌డేట్ అవుతుంది. దీనికి కొత్త స్క్రీన్‌షాట్‌లు పెట్టబడవు, కాబట్టి పాత స్క్రీన్‌షాట్‌లు అవి పోస్ట్ చేసిన సమయంలోని ధరను చూపిస్తాయి.",
        now: "ప్రస్తుతం:"
      },
      hi: {
        title: "लाइव P&L",
        body: "इस ट्रेड का P&L बाज़ार के समय हर 5 मिनट में NSE के लाइव शेयर भाव से अपने-आप अपडेट होता है। इसके लिए नए स्क्रीनशॉट नहीं डाले जाएंगे, इसलिए पुराने स्क्रीनशॉट पोस्ट करने के समय का भाव दिखाते हैं।",
        now: "अभी:"
      }
    }
  };
  // Rolling banner: the text scrolls sideways (like the Trending strip), pauses
  // on hover or keyboard focus, and stands still and wraps for visitors whose
  // device asks for reduced motion.
  const CSS = `
.nb-live-pnl-note{margin:0 0 14px;border:1px solid #b9dcc6;border-left:4px solid #176b45;border-radius:8px;background:#eef8f1;color:#1d3b2a;font-size:.92rem;line-height:1.45;display:flex;align-items:stretch;overflow:hidden}
.nb-live-pnl-note-label{flex:0 0 auto;display:flex;align-items:center;padding:8px 11px;background:#176b45;color:#fff;font-weight:700;white-space:nowrap}
.nb-live-pnl-note-track{flex:1 1 auto;overflow:hidden;position:relative}
.nb-live-pnl-note-roll{display:inline-flex;white-space:nowrap;padding:8px 0;animation:nb-live-pnl-roll var(--nb-roll-seconds,30s) linear infinite;will-change:transform}
.nb-live-pnl-note-roll > span{padding-right:56px}
.nb-live-pnl-note-roll b{color:#176b45}.nb-live-pnl-note-roll b.is-negative{color:#b3261e}
.nb-live-pnl-note:hover .nb-live-pnl-note-roll,.nb-live-pnl-note:focus-within .nb-live-pnl-note-roll{animation-play-state:paused}
@keyframes nb-live-pnl-roll{from{transform:translateX(0)}to{transform:translateX(-50%)}}
@media (prefers-reduced-motion: reduce){
 .nb-live-pnl-note-roll{animation:none;white-space:normal;display:block;padding:8px 11px}
 .nb-live-pnl-note-roll > span{padding-right:0}
 .nb-live-pnl-note-roll > span[aria-hidden]{display:none}
}`;
  const category = (document.getElementById("categoryPosts")?.dataset.category ||
    location.pathname.split("/").pop().replace(/\.html?$/, "") || "").toLowerCase();
  const source = LIVE_CATEGORIES[category];
  if (!source) return;
  const style = document.createElement("style");
  style.textContent = CSS;
  document.head.append(style);

  const num = v => (v === undefined || v === "" ? NaN : Number(v));
  function money(value) {
    const sign = value > 0 ? "+" : value < 0 ? "−" : "";
    return sign + "₹" + Math.abs(value).toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 });
  }
  // Returns null when the thread is not an open trade with an automatic P&L.
  function threadState(article, t) {
    // Entries are rendered newest-first; the newest status wins (same rule as
    // the post list thumbnail).
    const entries = Array.from(article.querySelectorAll(".nb-original-entry,.nb-continuation-entry"));
    const status = String(entries.find(e => e.dataset.tradeStatus)?.dataset.tradeStatus || "").toLowerCase();
    if (status !== "active") return null;
    if (source === "stocks") {
      // Stock values live on the thread's first post.
      const root = article.querySelector(".nb-original-entry");
      const entry = num(root?.dataset.stockEntryPrice), price = num(root?.dataset.stockCurrentPrice);
      const pnl = num(root?.dataset.stockPnlAmount), pct = num(root?.dataset.stockChangePercent);
      if (!(entry > 0) || !(price > 0)) return null;
      let now = t.now + " ₹" + price.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      if (Number.isFinite(pnl)) now += " · P&L " + money(pnl) + (Number.isFinite(pct) ? " (" + (pct > 0 ? "+" : pct < 0 ? "−" : "") + Math.abs(pct).toFixed(2) + "%)" : "");
      return { now, negative: pnl < 0 };
    }
    const valueEntry = entries.find(e => e.dataset.tradeDisplayValue !== undefined && e.dataset.tradeDisplayValue !== "");
    const value = valueEntry ? Number(valueEntry.dataset.tradeDisplayValue) : NaN;
    return { now: Number.isFinite(value) ? t.now + " " + money(value) : "", negative: value < 0 };
  }
  function update(article) {
    const lang = TEXT[source][document.documentElement.lang] ? document.documentElement.lang : "en";
    const t = TEXT[source][lang];
    const state = threadState(article, t);
    let note = article.querySelector(":scope > .nb-live-pnl-note");
    if (!state) { note?.remove(); return; }
    const nowText = state.now;
    const key = [lang, nowText].join("|");
    if (note && note.dataset.key === key) return;   // unchanged: avoid observer loops
    if (!note) {
      note = document.createElement("div");
      note.className = "nb-live-pnl-note";
      note.setAttribute("role", "note");
      note.tabIndex = 0;   // keyboard focus pauses the roll
      article.prepend(note);
    }
    note.dataset.key = key;
    note.setAttribute("aria-label", t.title + ". " + t.body + (nowText ? " " + nowText : ""));
    const label = document.createElement("span");
    label.className = "nb-live-pnl-note-label";
    label.textContent = "● " + t.title;
    const track = document.createElement("div");
    track.className = "nb-live-pnl-note-track";
    track.setAttribute("aria-hidden", "true");
    const roll = document.createElement("div");
    roll.className = "nb-live-pnl-note-roll";
    // Two copies make the loop seamless; the second is hidden from screen
    // readers and, with reduced motion, from view.
    for (const copy of [0, 1]) {
      const part = document.createElement("span");
      if (copy) part.setAttribute("aria-hidden", "true");
      if (nowText) {
        const now = document.createElement("b");
        if (state.negative) now.className = "is-negative";
        now.textContent = nowText;
        part.append(now, " · ");
      }
      part.append(t.body);
      roll.append(part);
    }
    roll.style.setProperty("--nb-roll-seconds", Math.max(20, Math.round((t.body.length + nowText.length) * 0.22)) + "s");
    track.append(roll);
    note.replaceChildren(label, track);
  }
  let scheduled = false;
  function run() {
    scheduled = false;
    document.querySelectorAll("article.nb-post-thread").forEach(update);
  }
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(run, 50);
  }
  new MutationObserver(schedule).observe(document.body, { subtree: true, childList: true });
  new MutationObserver(schedule).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  run();
})();

// Live Total P&L note on open (Active) trades whose P&L is copied from Opstra
// automatically (see opstra-pnl-extension/). Tells readers that the value is
// updated without new screenshots, so an older screenshot in the thread can
// show a different number. No API calls: it only reads the rendered thread.
(function () {
  "use strict";
  // Categories whose open trades are synced from Opstra.
  const LIVE_CATEGORIES = ["nifty"];
  const TEXT = {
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
  if (!LIVE_CATEGORIES.includes(category)) return;
  const style = document.createElement("style");
  style.textContent = CSS;
  document.head.append(style);

  function threadState(article) {
    // Entries are rendered newest-first; the newest status and value win
    // (same rule as the post list thumbnail).
    const entries = Array.from(article.querySelectorAll(".nb-original-entry,.nb-continuation-entry"));
    const status = String(entries.find(e => e.dataset.tradeStatus)?.dataset.tradeStatus || "").toLowerCase();
    const valueEntry = entries.find(e => e.dataset.tradeDisplayValue !== undefined && e.dataset.tradeDisplayValue !== "");
    return { status, value: valueEntry ? Number(valueEntry.dataset.tradeDisplayValue) : NaN };
  }
  function formatValue(value) {
    const sign = value > 0 ? "+" : value < 0 ? "−" : "";
    return sign + "₹" + Math.abs(value).toLocaleString("en-IN", { maximumFractionDigits: 2 });
  }
  function update(article) {
    const { status, value } = threadState(article);
    let note = article.querySelector(":scope > .nb-live-pnl-note");
    if (status !== "active") { note?.remove(); return; }
    const lang = TEXT[document.documentElement.lang] ? document.documentElement.lang : "en";
    const t = TEXT[lang];
    const nowText = Number.isFinite(value) ? t.now + " " + formatValue(value) : "";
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
        if (value < 0) now.className = "is-negative";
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

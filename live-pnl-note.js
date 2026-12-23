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
      body: "This trade's Total P&L updates automatically every minute during market hours (9:15 AM – 3:30 PM IST) from our Opstra paper trade. No new screenshots will be posted for it, so older screenshots in this thread show the value at the time they were posted.",
      now: "Total P&L now:"
    },
    te: {
      title: "లైవ్ P&L",
      body: "ఈ ట్రేడ్ మొత్తం P&L మార్కెట్ సమయంలో (ఉదయం 9:15 – మధ్యాహ్నం 3:30 IST) ప్రతి నిమిషం మా Opstra పేపర్ ట్రేడ్ నుండి ఆటోమేటిక్‌గా అప్‌డేట్ అవుతుంది. దీనికి కొత్త స్క్రీన్‌షాట్‌లు పెట్టబడవు, కాబట్టి ఈ థ్రెడ్‌లోని పాత స్క్రీన్‌షాట్‌లు అవి పోస్ట్ చేసిన సమయంలోని విలువను మాత్రమే చూపిస్తాయి.",
      now: "ప్రస్తుత మొత్తం P&L:"
    },
    hi: {
      title: "लाइव P&L",
      body: "इस ट्रेड का कुल P&L बाज़ार के समय (सुबह 9:15 – दोपहर 3:30 IST) में हर मिनट हमारे Opstra पेपर ट्रेड से अपने-आप अपडेट होता है। इसके लिए नए स्क्रीनशॉट नहीं डाले जाएंगे, इसलिए इस थ्रेड के पुराने स्क्रीनशॉट केवल पोस्ट करने के समय की वैल्यू दिखाते हैं।",
      now: "अभी कुल P&L:"
    }
  };
  const category = (document.getElementById("categoryPosts")?.dataset.category ||
    location.pathname.split("/").pop().replace(/\.html?$/, "") || "").toLowerCase();
  if (!LIVE_CATEGORIES.includes(category)) return;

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
      note.style.cssText = "margin:0 0 14px;padding:11px 13px;border:1px solid #b9dcc6;border-left:4px solid #176b45;border-radius:8px;background:#eef8f1;color:#1d3b2a;font-size:.9rem;line-height:1.45";
      article.prepend(note);
    }
    note.dataset.key = key;
    note.replaceChildren();
    const title = document.createElement("strong");
    title.textContent = "● " + t.title;
    title.style.cssText = "display:block;margin-bottom:3px;color:#176b45";
    const body = document.createElement("span");
    body.textContent = t.body;
    note.append(title, body);
    if (nowText) {
      const now = document.createElement("strong");
      now.textContent = nowText;
      now.style.cssText = "display:block;margin-top:6px;color:" + (value < 0 ? "#b3261e" : "#176b45");
      note.append(now);
    }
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

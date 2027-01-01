// Single place for site-wide settings. Loaded first (not deferred) on every page.
// To move the API to a custom domain, change only this line.
window.NB_API = "https://netibharatam-api.vmadhu430.workers.dev";

// Avoid an English-then-Telugu/Hindi flash on refresh: hide the page for a
// moment until page.js applies the saved language (with a safety timeout).
(() => {
  try {
    const saved = localStorage.getItem("netibharatam-language");
    if (saved === "te" || saved === "hi") {
      const root = document.documentElement;
      root.lang = saved;
      root.classList.add("nb-lang-pending");
      setTimeout(() => root.classList.remove("nb-lang-pending"), 1500);
    }
  } catch (error) { /* Storage can be unavailable; English is shown then. */ }
})();

// Post pages redraw their list when prices refresh or the language changes.
// Keep what a visitor is typing in a comment box, and their place in it.
window.NBCommentDrafts = {
  save(root) {
    const drafts = [];
    root.querySelectorAll(".nb-comments[data-post-slug]").forEach((section) => {
      const name = section.querySelector(".nb-comment-fields input"), text = section.querySelector(".nb-comment-fields textarea");
      if (!name || !text) return;
      const active = [name, text].indexOf(document.activeElement);
      if (!name.value && !text.value && active < 0) return;
      const field = active < 0 ? null : [name, text][active];
      drafts.push({ slug: section.dataset.postSlug, name: name.value, text: text.value, active, start: field?.selectionStart, end: field?.selectionEnd });
    });
    return { drafts, scroll: window.scrollY };
  },
  restore(root, saved) {
    if (!saved.drafts.length) return;
    // Runs after the page has drawn the new posts and post-browser.js has placed them.
    setTimeout(() => {
      saved.drafts.forEach((draft) => {
        const section = [...root.querySelectorAll(".nb-comments[data-post-slug]")].find((el) => el.dataset.postSlug === draft.slug);
        if (!section) return;
        const fields = [section.querySelector(".nb-comment-fields input"), section.querySelector(".nb-comment-fields textarea")];
        fields[0].value = draft.name; fields[1].value = draft.text;
        if (draft.active >= 0) { fields[draft.active].focus({ preventScroll: true }); fields[draft.active].setSelectionRange(draft.start, draft.end); }
      });
      window.scrollTo({ top: saved.scroll, behavior: "instant" });
    }, 0);
  }
};

// Trending ticker speed: the scroll time is based on the headline strip's real
// width, so it moves at the same comfortable reading speed on every page,
// whether it holds 12 headlines or 120. Mouse hover slows it to a third of
// that speed (smoothly, without jumping); tap or keyboard focus pauses it.
window.NBTickerFit = (track) => {
  requestAnimationFrame(() => {
    const loopWidth = track.scrollWidth / 2; // the strip holds two copies
    const pixelsPerSecond = window.matchMedia("(max-width:700px)").matches ? 28 : 35;
    track.style.setProperty("--nb-ticker-duration", Math.max(30, Math.round(loopWidth / pixelsPerSecond)) + "s");
  });
};
// Touch screens: the first tap on the moving strip pauses it (instead of opening
// a headline); the next tap opens the headline. Tapping elsewhere resumes it.
let nbTickerSwallowClick = false;
document.addEventListener("pointerdown", (event) => {
  const ticker = event.target.closest && event.target.closest(".trending-text");
  document.querySelectorAll(".trending-text.is-paused").forEach((el) => { if (el !== ticker) el.classList.remove("is-paused"); });
  if (ticker && event.pointerType !== "mouse" && !ticker.classList.contains("is-paused")) {
    ticker.classList.add("is-paused");
    nbTickerSwallowClick = true;
  }
});
document.addEventListener("click", (event) => {
  if (nbTickerSwallowClick) { nbTickerSwallowClick = false; if (event.target.closest(".trending-text")) event.preventDefault(); }
}, true);

// Mouse hover: ease the ticker down to 1/3 speed, and back up on leave.
// playbackRate keeps the current position, so the strip never jumps.
const nbTickerRamp = new WeakMap();
function nbTickerSetSpeed(host, target) {
  const animation = host.querySelector(".trending-track")?.getAnimations?.()[0];
  if (!animation) return;
  cancelAnimationFrame(nbTickerRamp.get(host));
  const from = animation.playbackRate, start = performance.now(), ms = 450;
  const step = (now) => {
    const t = Math.min(1, (now - start) / ms);
    animation.playbackRate = from + (target - from) * (1 - Math.pow(1 - t, 3));
    if (t < 1) nbTickerRamp.set(host, requestAnimationFrame(step));
  };
  nbTickerRamp.set(host, requestAnimationFrame(step));
}
document.addEventListener("pointerover", (event) => {
  const host = event.pointerType === "mouse" && event.target.closest && event.target.closest(".trending-text");
  if (host && !host.contains(event.relatedTarget)) nbTickerSetSpeed(host, 1 / 3);
});
document.addEventListener("pointerout", (event) => {
  const host = event.pointerType === "mouse" && event.target.closest && event.target.closest(".trending-text");
  if (host && !host.contains(event.relatedTarget)) nbTickerSetSpeed(host, 1);
});

// News source credit: appends "Source: Bloomberg ↗" (one link per publisher)
// to an article's meta line. Links open the original report in a new tab.
window.nbAppendNewsSource = (target, post, lang) => {
  const sources = Array.isArray(post && post.sources) ? post.sources : [];
  if (!target || !sources.length) return;
  const line = document.createElement("span");
  line.className = "news-source-credit";
  line.append(document.createTextNode(" · " + (lang === "te" ? "మూలం: " : lang === "hi" ? "स्रोत: " : "Source: ")));
  sources.forEach((source, index) => {
    let href = "";
    try { const link = new URL(String(source.url || "")); if (link.protocol === "https:" || link.protocol === "http:") href = link.toString(); } catch (error) { href = ""; }
    if (index) line.append(document.createTextNode(", "));
    if (!href) { line.append(document.createTextNode(String(source.name || ""))); return; }
    const a = document.createElement("a");
    a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer nofollow";
    a.textContent = String(source.name || "") + " ↗";
    line.append(a);
  });
  target.append(line);
};
// Newspapers let us show a summary only, so the article ends with a clear link to
// the publisher's full story. Government releases (PIB, US Labor) are complete.
window.nbAppendFullStoryLink = (target, post, lang) => {
  const source = (Array.isArray(post && post.sources) ? post.sources : [])[0];
  let link; try { link = new URL(String(source && source.url || "")); } catch (error) { return; }
  if (!target || !/^https?:$/.test(link.protocol) || /(^|\.)(gov\.in|gov)$/i.test(link.hostname) || /(^|\.)doleta\.gov$/i.test(link.hostname)) return;
  const line = document.createElement("p");
  line.className = "news-full-story";
  const a = document.createElement("a");
  a.href = link.toString(); a.target = "_blank"; a.rel = "noopener noreferrer nofollow";
  a.style.cssText = "display:inline-block;padding:11px 16px;border:1px solid var(--green);border-radius:9px;color:var(--green);font-weight:700;text-decoration:none";
  const name = String(source.name || link.hostname);
  a.textContent = (lang === "te" ? "పూర్తి కథనం " + name + "లో చదవండి" : lang === "hi" ? "पूरी खबर " + name + " पर पढ़ें" : "Read the full story on " + name) + " ↗";
  line.append(a);
  target.append(line);
};

// Opened and closed dates of a finished trade, shown on the newest update of its
// thread on every trading page. thread is the whole trade: main post and updates.
window.NBTradeDates = function (post, thread) {
  const status = String(post.trade_status || "").toLowerCase();
  if (!["target_hit_closed", "trade_closed", "completed", "stop_loss", "early_exit"].includes(status)) return null;
  const indianDate = value => {
    const time = Date.parse(String(value || "").trim().replace(" ", "T").replace(/Z?$/, "Z"));
    return Number.isNaN(time) ? "" : new Date(time + 330 * 60000).toISOString().slice(0, 10);
  };
  const main = thread.find(item => !item.parent_post_id) || post;
  const saved = key => post[key] || main[key] || thread.map(item => item[key]).find(Boolean);
  // Trades closed before closing dates were saved: the last update is the one that closed them.
  const lastUpdate = thread.filter(item => item.parent_post_id).map(item => String(item.created_at || "")).sort().pop();
  const opened = saved("trade_started_on") || indianDate(main.created_at);
  const closed = saved("trade_closed_on") || indianDate(lastUpdate);
  const box = document.createElement("div");
  box.className = "trade-date-details";
  box.style.cssText = "font-size:.84rem;color:#46564c;margin:-4px 0 10px;display:grid;gap:4px";
  const addLine = (type, date, labels) => {
    if (!date) return;
    const line = document.createElement("div"), day = new Date(date + "T00:00:00Z");
    line.dataset.tradeDateType = type;
    for (const lang of ["en", "te", "hi"]) line.dataset[lang] = labels[lang] + ": " + (Number.isNaN(day.getTime()) ? date : day.toLocaleDateString(lang + "-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }));
    line.textContent = line.dataset[document.documentElement.lang] || line.dataset.en;
    box.append(line);
  };
  addLine("opened", opened, { en: "Trade Opened / Started on", te: "ట్రేడ్ ప్రారంభ తేదీ", hi: "ट्रेड शुरू होने की तारीख" });
  addLine("closed", closed, status === "target_hit_closed"
    ? { en: "Target Hit and Trade closed on", te: "టార్గెట్ చేరి ట్రేడ్ ముగిసిన తేదీ", hi: "लक्ष्य प्राप्त होने और ट्रेड बंद होने की तारीख" }
    : { en: "Trade closed on", te: "ట్రేడ్ ముగిసిన తేదీ", hi: "ट्रेड बंद होने की तारीख" });
  return box.children.length ? box : null;
};

// The Lower bound and Upper bound that Admin gave for a day or a week, shown inside an
// Educational chart post, with the result once the market has closed: inside the range
// (both bounds included) is a success, anything above or below it is a fail.
window.NBMarketLevels = function (post) {
  const status = String(post.trade_status || "").toLowerCase();
  if (!post.market_levels || !["educational_chart", "market_view"].includes(status)) return null;
  let levels; try { levels = JSON.parse(post.market_levels); } catch (error) { return null; }
  if (!levels || !(levels.lower > 0) || !(levels.upper > 0)) return null;
  const locale = ["bitcoin", "gold", "silver", "copper"].includes(post.category) ? "en-US" : "en-IN";
  const price = value => Number(value).toLocaleString(locale, { maximumFractionDigits: 4 });
  const date = (value, lang, options) => new Date(value).toLocaleString(lang + "-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC", ...options });
  const add = (parent, tag, css, text) => {
    const element = document.createElement(tag); element.style.cssText = css;
    if (text) { for (const lang of ["en", "te", "hi"]) element.dataset[lang] = typeof text === "string" ? text : text[lang]; element.textContent = element.dataset[document.documentElement.lang] || element.dataset.en; }
    if (parent) parent.append(element);
    return element;
  };
  const each = make => ({ en: make("en"), te: make("te"), hi: make("hi") });
  const period = each(lang => levels.period === "week" ? date(levels.from, lang, { year: undefined }) + " – " + date(levels.until, lang) : date(levels.until, lang));
  const box = add(null, "section", "margin:4px 0 16px;padding:14px;border:1px solid #b9cfee;border-radius:12px;background:#fff;color:#1d2b3a");
  box.className = "nb-market-levels"; box.setAttribute("aria-label", "Market levels");
  add(box, "strong", "display:block;font-size:1.02rem;color:#234f91", levels.period === "week" ? { en: "Market levels for the week", te: "వారపు మార్కెట్ స్థాయిలు", hi: "साप्ताहिक बाज़ार स्तर" } : { en: "Market levels for the day", te: "రోజువారీ మార్కెట్ స్థాయిలు", hi: "दैनिक बाज़ार स्तर" });
  add(box, "div", "margin:2px 0 10px;font-size:.88rem;color:#52635a", period);
  const bounds = add(box, "div", "display:grid;grid-template-columns:1fr 1fr;gap:10px");
  for (const [key, label] of [["lower", { en: "Lower bound", te: "దిగువ పరిమితి (Lower bound)", hi: "निचली सीमा (Lower bound)" }], ["upper", { en: "Upper bound", te: "ఎగువ పరిమితి (Upper bound)", hi: "ऊपरी सीमा (Upper bound)" }]]) {
    const tile = add(bounds, "div", "padding:10px 12px;border-radius:9px;background:#eef5ff;min-width:0");
    add(tile, "div", "font-size:.84rem;color:#40566f", label);
    add(tile, "strong", "display:block;font-size:1.3rem;font-variant-numeric:tabular-nums;overflow-wrap:anywhere", price(levels[key]));
  }
  const result = { pending: ["#f3f5f7", "#46564c"], success: ["#e3f5e9", "#12633a"], fail: ["#fdeaea", "#a12e2e"] };
  const strip = (kind, title, text) => {
    box.dataset.levelResult = kind;
    const row = add(box, "div", "margin-top:10px;padding:11px 12px;border-radius:9px;background:" + result[kind][0] + ";color:" + result[kind][1]);
    if (title) add(row, "strong", "display:block;font-size:1.05rem", title);
    add(row, "div", "font-size:.95rem", text);
  };
  if (levels.close > 0) {
    const inside = levels.close >= levels.lower && levels.close <= levels.upper, above = levels.close > levels.upper;
    const close = price(levels.close), gap = price(Math.round((above ? levels.close - levels.upper : levels.lower - levels.close) * 10000) / 10000);
    const day = each(lang => date(levels.closed_on, lang, { year: undefined }));
    if (inside) strip("success", { en: "✓ Success", te: "✓ విజయం", hi: "✓ सफल" }, { en: "Closed at " + close + " on " + day.en + ", inside the range.", te: day.te + " నాడు " + close + " వద్ద ముగిసింది, పరిధి లోపలే ఉంది.", hi: day.hi + " को " + close + " पर बंद हुआ, सीमा के अंदर।" });
    else strip("fail", { en: "✗ Failed", te: "✗ విఫలం", hi: "✗ असफल" }, above
      ? { en: "Closed at " + close + " on " + day.en + ", " + gap + " above the Upper bound.", te: day.te + " నాడు " + close + " వద్ద ముగిసింది, ఎగువ పరిమితి కంటే " + gap + " ఎక్కువ.", hi: day.hi + " को " + close + " पर बंद हुआ, ऊपरी सीमा से " + gap + " ऊपर।" }
      : { en: "Closed at " + close + " on " + day.en + ", " + gap + " below the Lower bound.", te: day.te + " నాడు " + close + " వద్ద ముగిసింది, దిగువ పరిమితి కంటే " + gap + " తక్కువ.", hi: day.hi + " को " + close + " पर बंद हुआ, निचली सीमा से " + gap + " नीचे।" });
  } else if (levels.no_session) strip("pending", null, { en: "The market was closed on this day, so there is no result.", te: "ఈ రోజు మార్కెట్ సెలవు, కాబట్టి ఫలితం లేదు.", hi: "इस दिन बाज़ार बंद था, इसलिए कोई परिणाम नहीं है।" });
  else strip("pending", null, each(lang => { const day = date(levels.until, lang, { year: undefined }); return lang === "te" ? day + " నాడు మార్కెట్ ముగిసిన తర్వాత ఫలితం ఇక్కడ కనిపిస్తుంది." : lang === "hi" ? day + " को बाज़ार बंद होने के बाद परिणाम यहाँ दिखेगा।" : "The result will appear here after the market closes on " + day + "."; }));
  if (levels.set_at) add(box, "div", "margin-top:9px;font-size:.82rem;color:#68776f", each(lang => ({ en: "Levels given on ", te: "స్థాయిలు ఇచ్చిన సమయం: ", hi: "स्तर देने का समय: " })[lang] + date(levels.set_at, lang, { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" }) + " IST"));
  return box;
};

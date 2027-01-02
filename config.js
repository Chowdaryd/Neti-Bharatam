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

// News source credit: one small line at the very end of an article, such as
// "Source: Bloomberg ↗". The article itself does not name its source.
window.nbAppendNewsSource = (target, post, lang) => {
  const sources = Array.isArray(post && post.sources) ? post.sources : [];
  if (!target || !sources.length) return;
  const line = document.createElement("p");
  line.className = "news-source-credit";
  line.append(document.createTextNode(lang === "te" ? "మూలం: " : lang === "hi" ? "स्रोत: " : "Source: "));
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
  // The time is saved for trades that close from January 2027. Older ones keep only their date.
  const closedAt = new Date(String(saved("trade_closed_at") || "").replace(" ", "T") + "Z"), last = box.lastElementChild;
  if (last?.dataset.tradeDateType === "closed" && !Number.isNaN(closedAt.getTime()) && indianDate(saved("trade_closed_at")) === closed) {
    for (const lang of ["en", "te", "hi"]) last.dataset[lang] += ", " + closedAt.toLocaleTimeString(lang + "-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) + " IST";
    last.textContent = last.dataset[document.documentElement.lang] || last.dataset.en;
  }
  // Stocks closed by the site itself: the exit price and why. Global Markets trades have it in their P&L box.
  const reasons = {
    target: { en: "target hit", te: "టార్గెట్ చేరింది", hi: "लक्ष्य प्राप्त" },
    stop_loss: { en: "stop loss hit", te: "స్టాప్ లాస్ తగిలింది", hi: "स्टॉप लॉस लगा" },
    trailing_stop: { en: "trailing stop loss hit", te: "ట్రైలింగ్ స్టాప్ లాస్ తగిలింది", hi: "ट्रेलिंग स्टॉप लॉस लगा" }
  }[saved("trade_exit_reason")], exit = Number(saved("trade_exit_price"));
  if (reasons && exit > 0 && main.category === "stocks") {
    const line = document.createElement("div"), price = "₹" + exit.toLocaleString("en-IN", { maximumFractionDigits: 2 });
    line.dataset.tradeDateType = "exit";
    line.dataset.en = "Exit price: " + price + " (" + reasons.en + ")";
    line.dataset.te = "ఎగ్జిట్ ధర: " + price + " (" + reasons.te + ")";
    line.dataset.hi = "एग्ज़िट भाव: " + price + " (" + reasons.hi + ")";
    line.textContent = line.dataset[document.documentElement.lang] || line.dataset.en;
    box.append(line);
  }
  return box.children.length ? box : null;
};

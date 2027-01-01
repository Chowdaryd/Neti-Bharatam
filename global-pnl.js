// P&L on the Global Markets trades (Bitcoin, Gold, Silver, Copper, Crude Oil).
// Entry, target and stop loss are read from the text of the trade's own posts.
// The current price comes from /live-feed, the same edge-cached feed as the
// homepage prices box. The posts carry no quantity, so P&L is for one unit:
// 1 Bitcoin, 1 ounce of gold or silver, 1 pound of copper or 1 barrel of oil. When the text or the price does
// not give a clear answer, no P&L is shown: nothing is ever guessed.
(function () {
  "use strict";
  const MARKETS = {
    bitcoin: { price: "bitcoin_usd", page: "bitcoin.html", en: ["Bitcoin", "For 1 Bitcoin"], te: ["బిట్‌కాయిన్", "1 బిట్‌కాయిన్‌కు"], hi: ["बिटकॉइन", "1 बिटकॉइन के लिए"] },
    gold: { price: "gold_usd_oz", page: "gold.html", en: ["Gold", "For 1 ounce of gold"], te: ["బంగారం", "1 ఔన్స్ బంగారానికి"], hi: ["सोना", "1 औंस सोने के लिए"] },
    // An entry above maxEntry is a price per kilo or tonne, or in rupees or cents, so "1 ounce"
    // or "1 pound" would be wrong: no P&L is shown. Copper needs a third decimal (digits).
    silver: { price: "silver_usd_oz", asOf: "silver_as_on", maxEntry: 1000, page: "silver.html", en: ["Silver", "For 1 ounce of silver"], te: ["వెండి", "1 ఔన్స్ వెండికి"], hi: ["चांदी", "1 औंस चांदी के लिए"] },
    copper: { price: "copper_usd_lb", asOf: "copper_as_on", page: "copper.html", digits: 3, maxEntry: 50, en: ["Copper", "For 1 pound of copper"], te: ["రాగి", "1 పౌండ్ రాగికి"], hi: ["तांबा", "1 पाउंड तांबे के लिए"] },
    "crude-oil": { price: "crude_oil_usd_bbl", asOf: "crude_oil_as_on", page: "crude-oil.html", en: ["Crude Oil", "For 1 barrel of oil"], te: ["ముడి చమురు", "1 బ్యారెల్ చమురుకు"], hi: ["कच्चा तेल", "1 बैरल तेल के लिए"] }
  };
  const TEXT = {
    en: { pnl: "P&L", entry: "Entry", now: "Price now", exit: "Exit", target: "Target", stop: "Stop loss", buy: "Buy trade", sell: "Sell trade", asOf: "Price as of", atTarget: "Counted at the target price", atStop: "Counted at the stop loss price", atExit: "Counted at the exit price", waiting: "Waiting for the live price", active: "ACTIVE", target_hit_closed: "TARGET HIT", stop_loss: "STOP LOSS", closed: "CLOSED", early_exit: "EXITED EARLY" },
    te: { pnl: "P&L", entry: "ఎంట్రీ", now: "ప్రస్తుత ధర", exit: "ఎగ్జిట్", target: "టార్గెట్", stop: "స్టాప్ లాస్", buy: "కొనుగోలు ట్రేడ్", sell: "అమ్మకం ట్రేడ్", asOf: "ధర సమయం", atTarget: "టార్గెట్ ధర వద్ద లెక్కించబడింది", atStop: "స్టాప్ లాస్ ధర వద్ద లెక్కించబడింది", atExit: "ఎగ్జిట్ ధర వద్ద లెక్కించబడింది", waiting: "లైవ్ ధర కోసం వేచి ఉంది", active: "యాక్టివ్", target_hit_closed: "టార్గెట్ చేరింది", stop_loss: "స్టాప్ లాస్", closed: "ముగిసింది", early_exit: "ముందుగానే ఎగ్జిట్" },
    hi: { pnl: "P&L", entry: "एंट्री", now: "अभी का भाव", exit: "एग्ज़िट", target: "लक्ष्य", stop: "स्टॉप लॉस", buy: "खरीद ट्रेड", sell: "बिक्री ट्रेड", asOf: "भाव का समय", atTarget: "लक्ष्य भाव पर गिना गया", atStop: "स्टॉप लॉस भाव पर गिना गया", atExit: "एग्ज़िट भाव पर गिना गया", waiting: "लाइव भाव का इंतज़ार", active: "सक्रिय", target_hit_closed: "लक्ष्य प्राप्त", stop_loss: "स्टॉप लॉस", closed: "बंद", early_exit: "समय से पहले निकास" }
  };
  const CLOSED = ["target_hit_closed", "stop_loss", "trade_closed", "completed", "early_exit"];
  const MAX_PRICE_AGE = 4 * 86400000;   // covers a long weekend, not a dead feed

  // "Target : 46800", "Current Price : 77.389 $", "Entry price/current price : 76.88".
  // A line with more than one number after the label is unclear, so it is not used.
  function level(body, label) {
    for (const line of String(body || "").split(/\r?\n/)) {
      const match = line.replace(/[*_]/g, "").match(new RegExp("^\\s*(?:" + label + ")\\s*(?:[:=–-]|at\\b)?\\s*(?:USD|US\\$|\\$)?\\s*(\\d[\\d,]*(?:\\.\\d+)?)(.*)$", "i"));
      if (!match) continue;
      const value = Number(match[1].replace(/,/g, ""));
      return value > 0 && !/\d/.test(match[2]) ? value : null;
    }
    return null;
  }
  const LABELS = {
    entry: "entry(?:\\s*price)?(?:\\s*/\\s*current\\s*(?:trad(?:ing|ed)\\s*)?price)?",
    current: "current\\s*(?:trad(?:ing|ed)\\s*)?price",
    target: "target(?:\\s*price)?",
    stop: "stop\\s*-?\\s*loss(?:\\s*price)?|sl",
    exit: "(?:exit|exited|closing|closed)\\s*(?:price|at|:)"
  };
  const time = value => {
    const raw = String(value || "").trim();
    return Date.parse(/Z$|[+-]\d{2}:\d{2}$/.test(raw) ? raw : raw.replace(" ", "T") + (raw.length > 10 ? "Z" : "")) || 0;
  };

  // thread: every post of one trade, in any order. Returns null when the posts do
  // not describe a trade clearly enough to calculate a P&L.
  function readTrade(thread, category) {
    const newest = [...thread].sort((a, b) => time(b.created_at) - time(a.created_at) || Number(b.id) - Number(a.id));
    const root = thread.find(post => !post.parent_post_id) || newest[newest.length - 1];
    if (!root) return null;
    // A Total P&L typed in Admin is already shown and stays the only figure.
    if (thread.some(post => post.trade_display_value != null && post.trade_display_value !== "")) return null;
    const status = String(newest.find(post => post.trade_status)?.trade_status || "").toLowerCase();
    if (status !== "active" && !CLOSED.includes(status)) return null;
    const text = post => post.body_en || post.body;
    const latest = label => newest.map(post => level(text(post), label)).find(value => value !== null) ?? null;
    const entry = level(text(root), LABELS.entry) ?? level(text(root), LABELS.current);
    if (!entry || entry > (MARKETS[category]?.maxEntry || Infinity)) return null;
    // Buy or sell comes from the first post: a stop loss moved later can pass the entry.
    const firstTarget = level(text(root), LABELS.target), firstStop = level(text(root), LABELS.stop);
    const sides = [firstTarget && Math.sign(firstTarget - entry), firstStop && Math.sign(entry - firstStop)].filter(Boolean);
    if (!sides.length || sides.some(side => side !== sides[0])) return null;
    const trade = { digits: MARKETS[category]?.digits || 2, slug: root.slug, title: root.title, title_te: root.title_te, title_hi: root.title_hi, status, side: sides[0], entry, target: latest(LABELS.target), stop: latest(LABELS.stop), opened: time(root.created_at), updated: time(newest[0].created_at), exit: null, exitKind: "" };
    if (status !== "active") {
      const written = latest(LABELS.exit);
      if (written) { trade.exit = written; trade.exitKind = "atExit"; }
      else if (status === "target_hit_closed" && trade.target) { trade.exit = trade.target; trade.exitKind = "atTarget"; }
      else if (status === "stop_loss" && trade.stop) { trade.exit = trade.stop; trade.exitKind = "atStop"; }
      else return null;
    }
    return trade;
  }

  // quote: { price, asOf } from the live feed, or null.
  function calculate(trade, quote, now = Date.now()) {
    let price = trade.exit;
    if (trade.status === "active") {
      if (!quote || !(quote.price > 0)) return null;
      // Too old, older than the trade itself, or far from the entry: not this trade's price.
      if (!quote.asOf || now - quote.asOf > MAX_PRICE_AGE || quote.asOf < trade.opened) return null;
      price = quote.price;
    }
    if (price > trade.entry * 2 || price < trade.entry / 2) return null;
    const scale = 10 ** (trade.digits || 2);
    const amount = Math.round((price - trade.entry) * trade.side * scale) / scale || 0;
    return { price, amount, digits: trade.digits || 2, percent: Math.round((price - trade.entry) / trade.entry * trade.side * 10000) / 100 || 0 };
  }
  function quoteFor(category, feed) {
    const price = Number(feed?.prices?.[MARKETS[category].price]);
    const asOf = MARKETS[category].asOf ? feed?.prices?.[MARKETS[category].asOf] : feed?.price_as_of;
    return feed?.enabled && price > 0 ? { price, asOf: time(asOf), dayOnly: String(asOf || "").length === 10 } : null;
  }

  const lang = () => TEXT[document.documentElement.lang] ? document.documentElement.lang : "en";
  const sign = value => value > 0 ? "+" : value < 0 ? "−" : "";
  const priceText = value => "$" + value.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 3 });
  const pnlText = (result, separator = " · ") => sign(result.amount) + "$" + Math.abs(result.amount).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: result.digits || 2 }) + separator + sign(result.percent) + Math.abs(result.percent).toFixed(2) + "%";
  const quoteTime = quote => new Date(quote.asOf).toLocaleString(lang() + "-IN", quote.dayOnly ? { day: "numeric", month: "short", timeZone: "UTC" } : { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const make = (tag, className, text) => { const el = document.createElement(tag); if (className) el.className = className; if (text !== undefined) el.textContent = text; return el; };
  const tone = result => !result || !result.amount ? "" : result.amount < 0 ? " is-negative" : " is-positive";

  function fillCard(card, category, trade, result, quote) {
    const t = TEXT[lang()], active = trade.status === "active";
    const head = make("div", "nb-global-pnl-head");
    head.append(make("span", "nb-global-pnl-label", t.pnl), make("strong", "nb-global-pnl-value" + tone(result), result ? pnlText(result) : "—"));
    const grid = make("dl", "nb-global-pnl-levels");
    for (const [name, value] of [[t.entry, trade.entry], [active ? t.now : t.exit, result?.price], [t.target, trade.target], [t.stop, trade.stop]]) {
      if (!value) continue;
      const cell = make("div");
      cell.append(make("dt", "", name), make("dd", "", priceText(value)));
      grid.append(cell);
    }
    const note = [MARKETS[category][lang()][1], trade.side > 0 ? t.buy : t.sell, !active ? t[trade.exitKind] : result ? t.asOf + ": " + quoteTime(quote) : t.waiting].join(" · ");
    card.append(head, grid, make("p", "nb-global-pnl-note", note));
  }

  const CSS = `
.nb-global-pnl{margin:0 0 14px;padding:12px 14px;border:1px solid #cddbd2;border-radius:10px;background:#fff;color:#1d3b2a}
.nb-global-pnl-head{display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 10px}
.nb-global-pnl-label{font-size:.85rem;font-weight:800;color:#46564c}
.nb-global-pnl-value{font-size:1.35rem;font-weight:900;color:#33483a;font-variant-numeric:tabular-nums}
.nb-global-pnl-value.is-positive{color:#137a3e}.nb-global-pnl-value.is-negative{color:#b3261e}
.nb-global-pnl-levels{display:grid;grid-template-columns:repeat(auto-fit,minmax(112px,1fr));gap:8px;margin:10px 0 0}
.nb-global-trades .nb-global-pnl-levels{grid-template-columns:repeat(2,minmax(0,1fr))}
@media(max-width:700px){.nb-global-pnl-levels{grid-template-columns:repeat(2,minmax(0,1fr))}}
.nb-global-pnl-levels>div{padding:7px 9px;border-radius:7px;background:#f2f6f3}
.nb-global-pnl-levels dt{font-size:.76rem;font-weight:700;color:#53665b}
.nb-global-pnl-levels dd{margin:2px 0 0;font-size:.98rem;font-weight:800;font-variant-numeric:tabular-nums}
.nb-global-pnl-note{margin:9px 0 0;font-size:.8rem;line-height:1.45;color:#53665b}
.nb-global-trades{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,330px),1fr));gap:14px}
.nb-global-trades .nb-global-pnl{display:block;margin:0;text-decoration:none;border-left:6px solid #64748b}
.nb-global-trades .nb-global-pnl.is-active{border-left-color:#16834a}
.nb-global-trades .nb-global-pnl.is-target_hit_closed{border-left-color:#d69a19}
.nb-global-trades .nb-global-pnl.is-stop_loss{border-left-color:#d34b4b}
.nb-global-trades .nb-global-pnl:hover,.nb-global-trades .nb-global-pnl:focus-visible{box-shadow:0 6px 16px rgba(22,54,37,.13)}
.nb-global-trade-title{display:flex;align-items:center;flex-wrap:wrap;gap:6px 9px;margin-bottom:8px;font-weight:800}
.nb-global-trade-title small{padding:3px 8px;border-radius:12px;background:#eef1f4;color:#33483a;font-size:.7rem;font-weight:800}`;

  // Small surface for tests.
  window.NBGlobalPnl = { readTrade, calculate, quoteFor, pnlText };

  const root = document.getElementById("categoryPosts"), overview = document.getElementById("globalTrades");
  const category = root?.dataset.category;
  if (!overview && !MARKETS[category]) return;
  const style = document.createElement("style");
  style.textContent = CSS;
  document.head.append(style);

  let feed = null, feedAt = 0, asking = false;
  async function loadFeed() {
    if (asking || document.hidden || Date.now() - feedAt < 110000) return;
    asking = true;
    try {
      const response = await fetch(window.NB_API + "/live-feed");
      if (response.ok) feed = await response.json();
    } catch (error) { /* keep the last price; its time is shown beside it */ }
    asking = false; feedAt = Date.now();
    draw();
  }

  // Bitcoin, Gold, Silver, Copper and Crude Oil pages: a P&L box on top of each trade. The posts
  // list reads the same figure from data-global-pnl.
  function drawThreads() {
    let open = false;
    root.querySelectorAll("article.nb-post-thread").forEach(article => {
      const trade = article.nbThread && (article.nbTrade === undefined ? article.nbTrade = readTrade(article.nbThread, category) : article.nbTrade);
      if (!trade) return;
      open = open || trade.status === "active";
      const quote = quoteFor(category, feed), result = calculate(trade, quote);
      const key = [lang(), result?.price, result && trade.status === "active" ? quote.asOf : ""].join("|");
      let card = article.querySelector(":scope > .nb-global-pnl");
      if (card?.dataset.key === key) return;   // unchanged: avoid observer loops
      article.dataset.globalPnl = result ? JSON.stringify({ value: pnlText(result), negative: result.amount < 0 }) : "";
      if (!card) { card = make("section", "nb-global-pnl"); card.setAttribute("aria-label", TEXT.en.pnl); article.prepend(card); }
      card.dataset.key = key;
      card.replaceChildren();
      fillCard(card, category, trade, result, quote);
    });
    return open;
  }

  // Global Markets page: every open trade, then the five trades closed last.
  let trades = [];
  function drawOverview() {
    const list = overview.querySelector(".nb-global-trades"), t = TEXT[lang()];
    const cards = [];
    for (const { category: market, trade } of trades) {
      const quote = quoteFor(market, feed), result = calculate(trade, quote);
      if (!result && trade.status !== "active") continue;
      const card = make("a", "nb-global-pnl is-" + trade.status);
      card.href = MARKETS[market].page + "#" + encodeURIComponent(trade.slug);
      const title = make("div", "nb-global-trade-title");
      title.append(make("span", "", MARKETS[market][lang()][0] + " · " + (trade["title_" + lang()] || trade.title)), make("small", "", t[trade.status] || t.closed));
      card.append(title);
      fillCard(card, market, trade, result, quote);
      cards.push(card);
    }
    list.replaceChildren(...cards);
    overview.hidden = !cards.length;
    return trades.some(item => item.trade.status === "active");
  }
  async function loadOverview() {
    const lists = await Promise.all(Object.keys(MARKETS).map(async market => {
      try {
        const response = await fetch(window.NB_API + "/posts?category=" + market + "&lang=" + lang());
        const posts = response.ok ? (await response.json()).posts || [] : [];
        const byId = new Map(posts.map(post => [String(post.id), post])), threads = new Map();
        for (const post of posts) {
          let top = post;
          for (let i = 0; i < posts.length && byId.has(String(top.parent_post_id)); i++) top = byId.get(String(top.parent_post_id));
          if (top.parent_post_id) continue;
          threads.set(top.id, [...(threads.get(top.id) || []), post]);
        }
        return [...threads.values()].map(thread => readTrade(thread, market)).filter(Boolean).map(trade => ({ category: market, trade }));
      } catch (error) { return []; }
    }));
    const all = lists.flat().sort((a, b) => b.trade.updated - a.trade.updated);
    trades = [...all.filter(item => item.trade.status === "active"), ...all.filter(item => item.trade.status !== "active").slice(0, 5)];
    draw();
  }

  // The live price is asked for only while an open trade is on the page.
  function draw() { if (overview ? drawOverview() : drawThreads()) loadFeed(); }
  if (overview) loadOverview();
  else new MutationObserver(draw).observe(root, { subtree: true, childList: true });
  new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  document.addEventListener("visibilitychange", draw);
  setInterval(draw, 120000);
  draw();
})();

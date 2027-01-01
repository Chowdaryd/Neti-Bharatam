// Homepage "Trading Performance": the newest trade or chart of every market, with a
// link into its page. The Worker's /market-highlights picks the posts (running trades
// first, then the latest update, never by profit or loss) and keeps them for 10 minutes.
// Bitcoin, Gold, Silver, Copper and Crude Oil P&L is worked out by global-pnl.js, as on their pages.
(function () {
  "use strict";
  const root = document.getElementById("marketStories");
  const updated = document.getElementById("tradePerformanceUpdated");
  const MARKETS = {
    nifty: { page: "nifty.html", en: "Nifty", te: "నిఫ్టీ", hi: "निफ्टी" },
    "bank-nifty": { page: "bank-nifty.html", en: "Bank Nifty", te: "బ్యాంక్ నిఫ్టీ", hi: "बैंक निफ्टी" },
    sensex: { page: "sensex.html", en: "Sensex", te: "సెన్సెక్స్", hi: "सेंसेक्स" },
    stocks: { page: "stocks.html", en: "Stocks", te: "స్టాక్స్", hi: "स्टॉक्स" },
    bitcoin: { page: "bitcoin.html", en: "Bitcoin", te: "బిట్‌కాయిన్", hi: "बिटकॉइन" },
    gold: { page: "gold.html", en: "Gold", te: "బంగారం", hi: "सोना" },
    silver: { page: "silver.html", en: "Silver", te: "వెండి", hi: "चांदी" },
    copper: { page: "copper.html", en: "Copper", te: "రాగి", hi: "तांबा" },
    "crude-oil": { page: "crude-oil.html", en: "Crude Oil", te: "ముడి చమురు", hi: "कच्चा तेल" }
  };
  const days = (n, one, many) => n + " " + (n === 1 ? one : many);
  const TEXT = {
    en: {
      total: n => days(n, "trade", "trades") + " posted so far.", running: n => n + " running", hit: n => n + " hit the target", closed: n => n + " closed", lost: n => n + " hit the stop loss",
      openedToday: "Opened today, running", runningFor: n => "Running for " + days(n, "day", "days"),
      ended: { target_hit_closed: n => n ? "Target hit in " + days(n, "day", "days") : "Target hit on the same day", stop_loss: n => n ? "Stop loss hit after " + days(n, "day", "days") : "Stop loss hit on the same day" },
      closedOn: (date, n) => "Closed on " + date + (n ? " after " + days(n, "day", "days") : ""), exitedOn: (date, n) => "Exited early on " + date + (n ? " after " + days(n, "day", "days") : ""),
      updates: n => n + " updates", latest: note => "Latest: " + note, buy: "buy trade", sell: "sell trade", target: "Target", stop: "Stop loss", entry: "Entry",
      now: price => "now " + price, exit: price => "closed at " + price, which: "Which side will it reach first?", waiting: "Waiting for the live price.",
      stocks: (n, up, down) => days(n, "trade", "trades") + " running: " + up + " up, " + down + " down", stocksClosed: "Latest finished trades",
      chart: date => date + " chart", support: "Support", resistance: "Resistance", whereTo: (market, date) => "Where can " + market + " go by " + date + "?", holdToday: "Will these levels hold today?", held: "Did these levels hold?",
      open: market => "Open the " + market + " page", follow: "Follow this trade", reached: "See how it reached the target", went: "See how this trade went", levels: "See the levels on the chart", seeChart: "See the full chart", seeStocks: "See each chart and target",
      none: () => "Nothing is posted yet on ", empty: "No published trades yet.", failed: "Report temporarily unavailable", updated: "Updated: "
    },
    te: {
      total: n => "ఇప్పటివరకు " + n + " ట్రేడ్లు ప్రచురించాం.", running: n => n + " యాక్టివ్", hit: n => n + " టార్గెట్ హిట్", closed: n => n + " క్లోజ్డ్", lost: n => n + " స్టాప్ లాస్",
      openedToday: "ఈరోజు ప్రారంభం, యాక్టివ్", runningFor: n => n + (n === 1 ? " రోజుగా" : " రోజులుగా") + " యాక్టివ్",
      ended: { target_hit_closed: n => n ? n + (n === 1 ? " రోజులో" : " రోజుల్లో") + " టార్గెట్ హిట్" : "అదే రోజు టార్గెట్ హిట్", stop_loss: n => n ? n + (n === 1 ? " రోజు" : " రోజుల") + " తర్వాత స్టాప్ లాస్" : "అదే రోజు స్టాప్ లాస్" },
      closedOn: (date, n) => date + "న ముగిసింది" + (n ? ", " + n + (n === 1 ? " రోజు" : " రోజులు") : ""), exitedOn: (date, n) => date + "న ముందుగానే ఎగ్జిట్" + (n ? ", " + n + (n === 1 ? " రోజు" : " రోజులు") : ""),
      updates: n => n + " అప్‌డేట్లు", latest: note => "తాజా: " + note, buy: "కొనుగోలు ట్రేడ్", sell: "అమ్మకం ట్రేడ్", target: "టార్గెట్", stop: "స్టాప్ లాస్", entry: "ఎంట్రీ",
      now: price => "ప్రస్తుతం " + price, exit: price => "ముగింపు " + price, which: "ముందుగా ఏ వైపు చేరుతుంది?", waiting: "ప్రస్తుత ధర కోసం ఎదురుచూస్తోంది.",
      stocks: (n, up, down) => n + " యాక్టివ్ ట్రేడ్లు: " + up + " లాభంలో, " + down + " నష్టంలో", stocksClosed: "ఇటీవల ముగిసిన ట్రేడ్లు",
      chart: date => date + " చార్ట్", support: "సపోర్ట్", resistance: "రెసిస్టెన్స్", whereTo: (market, date) => date + " నాటికి " + market + " ఎక్కడికి వెళ్లవచ్చు?", holdToday: "ఈ స్థాయిలు ఈరోజు నిలుస్తాయా?", held: "ఈ స్థాయిలు నిలిచాయా?",
      open: market => market + " పేజీ తెరవండి", follow: "ఈ ట్రేడ్‌ను ఫాలో అవ్వండి", reached: "టార్గెట్ ఎలా చేరిందో చూడండి", went: "ఈ ట్రేడ్ ఎలా సాగిందో చూడండి", levels: "చార్ట్‌లో స్థాయిలు చూడండి", seeChart: "పూర్తి చార్ట్ చూడండి", seeStocks: "ప్రతి చార్ట్, టార్గెట్ చూడండి",
      none: () => "ఇంకా పోస్టులు లేని పేజీలు: ", empty: "ఇంకా ప్రచురించిన ట్రేడ్లు లేవు.", failed: "నివేదిక తాత్కాలికంగా అందుబాటులో లేదు", updated: "చివరి అప్‌డేట్: "
    },
    hi: {
      total: n => "अब तक " + n + " ट्रेड प्रकाशित हुए।", running: n => n + " सक्रिय", hit: n => n + " लक्ष्य पूरा", closed: n => n + " बंद", lost: n => n + " स्टॉप लॉस",
      openedToday: "आज शुरू, सक्रिय", runningFor: n => n + " दिन से सक्रिय",
      ended: { target_hit_closed: n => n ? n + " दिन में लक्ष्य पूरा" : "उसी दिन लक्ष्य पूरा", stop_loss: n => n ? n + " दिन बाद स्टॉप लॉस" : "उसी दिन स्टॉप लॉस" },
      closedOn: (date, n) => date + " को बंद" + (n ? ", " + n + " दिन" : ""), exitedOn: (date, n) => date + " को समय से पहले निकास" + (n ? ", " + n + " दिन" : ""),
      updates: n => n + " अपडेट", latest: note => "नया: " + note, buy: "खरीद ट्रेड", sell: "बिक्री ट्रेड", target: "लक्ष्य", stop: "स्टॉप लॉस", entry: "एंट्री",
      now: price => "अभी " + price, exit: price => "बंद भाव " + price, which: "पहले किस तरफ़ पहुँचेगा?", waiting: "अभी के भाव का इंतज़ार है।",
      stocks: (n, up, down) => n + " सक्रिय ट्रेड: " + up + " फ़ायदे में, " + down + " नुकसान में", stocksClosed: "हाल में बंद हुए ट्रेड",
      chart: date => date + " का चार्ट", support: "सपोर्ट", resistance: "रेज़िस्टेंस", whereTo: (market, date) => date + " तक " + market + " कहाँ जा सकता है?", holdToday: "क्या ये स्तर आज टिकेंगे?", held: "क्या ये स्तर टिके?",
      open: market => market + " पेज खोलें", follow: "इस ट्रेड को फ़ॉलो करें", reached: "देखें लक्ष्य कैसे पूरा हुआ", went: "देखें यह ट्रेड कैसा रहा", levels: "चार्ट पर स्तर देखें", seeChart: "पूरा चार्ट देखें", seeStocks: "हर चार्ट और लक्ष्य देखें",
      none: () => "इन पेजों पर अभी कोई पोस्ट नहीं: ", empty: "अभी कोई प्रकाशित ट्रेड नहीं है।", failed: "रिपोर्ट अस्थायी रूप से उपलब्ध नहीं है", updated: "अंतिम अपडेट: "
    }
  };
  const DAY = 86400000;
  const lang = () => TEXT[document.documentElement.lang] ? document.documentElement.lang : "en";
  const make = (tag, className, text) => { const el = document.createElement(tag); if (className) el.className = className; if (text !== undefined) el.textContent = text; return el; };
  const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);   // the date in India
  const between = (from, to) => Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / DAY)) || 0;
  const dateText = value => new Date(value.slice(0, 10) + "T00:00:00Z").toLocaleDateString(lang() + "-IN", { day: "numeric", month: "long", timeZone: "UTC" });
  const signed = (value, text) => (value > 0 ? "+" : value < 0 ? "−" : "") + text;
  const rupees = value => signed(value, "₹" + Math.abs(value).toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 }));
  const percent = value => signed(value, Math.abs(value).toFixed(2) + "%");
  const dollars = value => "$" + value.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: value < 20 ? 3 : 2 });   // copper needs the third digit
  const tone = value => value > 0 ? " is-up" : value < 0 ? " is-down" : "";
  const own = (item, key) => item[key + "_" + lang()] || item[key] || "";
  // "NIfty-January-OptionSelling" reads better as "Nifty January Option Selling".
  function titleOf(category, item) {
    const title = own(item, "title");
    if (!/nifty|sensex/.test(category) || !/[a-z]/.test(title)) return title;
    return title.replace(/\bNIfty\b/g, "Nifty").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([A-Za-z])-(?=[A-Za-z])/g, "$1 ");
  }
  const link = (category, slug, className, text) => { const a = make("a", className, text); a.href = MARKETS[category].page + (slug ? "#" + encodeURIComponent(slug) : ""); return a; };

  function statusText(trade) {
    const t = TEXT[lang()];
    if (trade.status === "active") { const n = between(trade.opened, today()); return n ? t.runningFor(n) : t.openedToday; }
    const n = between(trade.opened, trade.closed);
    if (t.ended[trade.status]) return t.ended[trade.status](n);
    return (trade.status === "early_exit" ? t.exitedOn : t.closedOn)(dateText(trade.closed), n);
  }
  const DOTS = { active: "running", target_hit_closed: "hit", stop_loss: "lost" };
  function status(kind, text) { const el = make("span", "market-story-status"); el.append(make("i", "is-" + kind), text); return el; }

  function card(category, className) {
    const el = make("section", "market-story" + (className ? " " + className : ""));
    el.append(make("h2", "", MARKETS[category][lang()]));
    return el;
  }
  // The price's place between stop loss and target, lowest price on the left.
  function track(trade, price, amount) {
    const t = TEXT[lang()];
    const ends = [[trade.stop, t.stop], [trade.target, t.target]].sort((a, b) => a[0] - b[0]);
    const place = value => Math.min(100, Math.max(0, (value - ends[0][0]) / (ends[1][0] - ends[0][0]) * 100));
    const box = make("div", "market-story-track"), line = make("div", "market-story-line");
    line.setAttribute("aria-hidden", "true");
    const add = (name, left, width) => { const el = make("span", name); el.style.left = left.toFixed(1) + "%"; if (width !== undefined) el.style.width = width.toFixed(1) + "%"; line.append(el); };
    const entry = place(trade.entry);
    if (price) { const now = place(price); add("is-fill" + tone(amount), Math.min(entry, now), Math.abs(now - entry)); add("is-entry", entry); add("is-now" + tone(amount), now); }
    else add("is-entry", entry);
    const labels = make("div", "market-story-ends");
    for (const [value, name] of ends) { const el = make("span", "", name); el.append(make("b", "", dollars(value))); labels.append(el); }
    box.append(line, labels);
    return box;
  }
  function globalTrade(category, trade) {
    const pnl = window.NBGlobalPnl, details = trade.pnl === null && pnl ? pnl.readTrade(trade.posts || [], category) : null;
    if (!details) return { details: null, result: null };
    return { details, result: pnl.calculate(details, pnl.quoteFor(category, window.NBLiveFeed)) };
  }
  function tradeCard(category, trade) {
    const t = TEXT[lang()], el = card(category), { details, result } = globalTrade(category, trade);
    el.append(make("p", "market-story-name", titleOf(category, trade) + (details ? ", " + (details.side > 0 ? t.buy : t.sell) : "")));
    el.append(status(DOTS[trade.status] || "closed", statusText(trade)));
    if (result) {
      const value = make("strong", "market-story-value" + tone(result.amount), signed(result.amount, "$" + Math.abs(result.amount).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: result.digits || 2 })) + " ");
      value.append(make("small", "", percent(result.percent)));
      el.append(value);
    } else if (trade.pnl !== null) el.append(make("strong", "market-story-value" + tone(trade.pnl), rupees(trade.pnl)));
    if (details) {
      if (details.target && details.stop && details.target !== details.stop) el.append(track(details, result?.price, result?.amount));
      const active = trade.status === "active";
      let line = t.entry + " " + dollars(details.entry);
      line += result ? ", " + (active ? t.now : t.exit)(dollars(result.price)) + "." : ".";
      if (active) line += " " + (result ? (details.target && details.stop ? t.which : "") : t.waiting);
      el.append(make("p", "market-story-text", line.trim()));
    } else {
      const parts = [trade.updates > 1 ? t.updates(trade.updates) : "", own(trade, "note") ? t.latest(own(trade, "note")) : ""].filter(Boolean);
      if (parts.length) el.append(make("p", "market-story-text", parts.join(". ")));
    }
    el.append(link(category, trade.slug, "market-story-button", trade.status === "active" ? t.follow : trade.status === "target_hit_closed" ? t.reached : t.went));
    return el;
  }
  // Kept between redraws, so a new live price does not make the charts blink.
  const pictures = new Map();
  function picture(chart, name) {
    const kept = pictures.get(chart.image);
    if (kept) { kept.alt = name; return kept; }
    const img = make("img");
    pictures.set(chart.image, img);
    img.src = chart.image; img.alt = name; img.loading = "lazy"; img.decoding = "async";
    img.addEventListener("error", () => { img.hidden = true; });
    return img;
  }
  function chartWords(category, chart) {
    const t = TEXT[lang()], levels = chart.support && chart.resistance ? t.support + " " + chart.support + ", " + t.resistance.toLowerCase() + " " + chart.resistance + "." : "";
    const ahead = chart.day && chart.day > today();
    const question = !levels || !chart.day ? "" : ahead ? t.whereTo(MARKETS[category][lang()], dateText(chart.day)) : chart.day === today() ? t.holdToday : t.held;
    return { name: chart.day ? t.chart(dateText(chart.day)) : titleOf(category, chart) + ", " + dateText(chart.updated_at), levels, question, text: levels || own(chart, "text") };
  }
  function chartCard(category, chart) {
    const t = TEXT[lang()], words = chartWords(category, chart), el = card(category, "has-picture");
    el.prepend(picture(chart, words.name));
    el.append(make("p", "market-story-name", words.name));
    const text = [words.text, words.question].filter(Boolean).join(" ");
    if (text) el.append(make("p", "market-story-text", text));
    el.append(link(category, chart.slug, "market-story-button", words.levels ? t.levels : t.seeChart));
    return el;
  }
  function stocksCard(market) {
    const t = TEXT[lang()], el = card("stocks", "is-stocks"), running = market.trades.filter(trade => trade.status === "active");
    const known = running.filter(trade => trade.change_percent !== null);
    el.append(make("p", "market-story-name", running.length ? t.stocks(market.running, known.filter(trade => trade.change_percent > 0).length, known.filter(trade => trade.change_percent < 0).length) : t.stocksClosed));
    const change = trade => trade.change_percent === null ? -Infinity : trade.change_percent;
    for (const trade of [...market.trades].sort((a, b) => change(b) - change(a) || 0)) {
      const row = link("stocks", trade.slug, "market-story-row"), name = make("span", "", own(trade, "title"));
      const levels = [trade.entry ? t.entry + " ₹" + trade.entry.toLocaleString("en-IN") : "", trade.target ? t.target.toLowerCase() + " ₹" + trade.target.toLocaleString("en-IN") : ""].filter(Boolean).join(", ");
      name.append(make("small", "", trade.status === "active" ? levels : statusText(trade)));
      row.append(name);
      if (trade.change_percent !== null) row.append(make("strong", tone(trade.change_percent).trim(), percent(trade.change_percent)));
      el.append(row);
    }
    el.append(link("stocks", "", "market-story-button", t.seeStocks));
    return el;
  }
  function leadCard(market) {
    const t = TEXT[lang()], el = make("section", "market-lead"), list = make("div", "market-lead-trades");
    list.append(make("h2", "", MARKETS.nifty[lang()]));
    for (const trade of market.trades) {
      const row = link("nifty", trade.slug, "market-lead-row"), name = make("span"), note = own(trade, "note");
      name.append(make("b", "", titleOf("nifty", trade)), make("small", "", [statusText(trade), trade.updates > 1 ? t.updates(trade.updates) : ""].filter(Boolean).join(", ") + (note ? ". " + t.latest(note) : "")));
      row.append(name);
      if (trade.pnl !== null) row.append(make("strong", tone(trade.pnl).trim(), rupees(trade.pnl)));
      list.append(row);
    }
    list.append(link("nifty", "", "market-story-button", t.open(MARKETS.nifty[lang()])));
    el.append(list);
    if (market.chart) {
      const words = chartWords("nifty", market.chart), chart = link("nifty", market.chart.slug, "market-lead-chart"), caption = make("span");
      caption.append(make("b", "", words.question || words.name), make("small", "", [words.text, t.seeChart].filter(Boolean).join(" ")));
      chart.append(picture(market.chart, words.name), caption);
      el.append(chart);
    } else el.classList.add("is-single");
    return el;
  }

  let data = null, failed = false, drawn = "";
  function draw() {
    if (!root || (!data && !failed)) return;
    const t = TEXT[lang()];
    if (!data) { root.replaceChildren(make("p", "market-stories-message", t.failed)); if (updated) updated.textContent = t.failed; return; }
    if (updated) updated.textContent = t.updated + new Date(data.generated_at).toLocaleTimeString(lang() === "en" ? "en-AE" : lang() + "-IN", { hour: "2-digit", minute: "2-digit" });
    // A price refresh that changes nothing must not redraw under the visitor's finger.
    const key = JSON.stringify([lang(), today(), data, window.NBLiveFeed?.enabled, window.NBLiveFeed?.prices]);
    if (key === drawn) return;
    drawn = key;
    const markets = data.markets || {}, totals = data.totals || {}, number = name => Number(totals[name]) || 0;
    const filled = Object.keys(MARKETS).filter(category => markets[category]?.trades?.length || markets[category]?.chart);
    if (!filled.length) { root.replaceChildren(make("p", "market-stories-message", t.empty)); return; }

    const summary = make("p", "market-stories-summary");
    summary.append(make("b", "", t.total(number("total_trades"))), status("running", t.running(number("active"))), status("hit", t.hit(number("target_hit_closed"))),
      status("closed", t.closed(["profit_5_10k", "profit_10_15k", "profit_15_20k", "trade_closed", "early_exit"].reduce((sum, name) => sum + number(name), 0))), status("lost", t.lost(number("stop_loss"))));
    const grid = make("div", "market-stories-grid"), cards = [];
    for (const category of filled) {
      const market = markets[category], trade = market.trades[0], chart = market.chart;
      if (category === "nifty" && trade) { grid.append(leadCard(market)); continue; }
      if (category === "stocks" && trade) continue;
      // A running trade comes first; otherwise whichever is newer, the last trade or the chart.
      const useTrade = trade && (trade.status === "active" || !chart || trade.updated_at >= chart.updated_at);
      cards.push({ at: useTrade ? trade.updated_at : chart.updated_at, el: useTrade ? tradeCard(category, trade) : chartCard(category, chart) });
    }
    cards.sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const stocks = markets.stocks?.trades?.length ? stocksCard(markets.stocks) : null;
    if (stocks) { grid.classList.add("has-stocks"); stocks.style.setProperty("--rows", Math.max(1, Math.ceil(cards.length / 2))); }
    cards.forEach(({ el }, index) => { if (stocks && index === cards.length - 1 && index % 2 === 0) el.classList.add("is-wide"); grid.append(el); });
    // After the first two cards, so phones and screen readers meet the markets in a sensible order.
    if (stocks) grid.insertBefore(stocks, cards[2]?.el || null);
    const parts = [summary, grid], empty = Object.keys(MARKETS).filter(category => !filled.includes(category));
    if (empty.length) {
      const line = make("p", "market-stories-none", t.none());
      empty.forEach((category, index) => line.append(index ? ", " : "", link(category, "", "", MARKETS[category][lang()])));
      line.append(lang() === "en" ? "." : "");
      parts.push(line);
    }
    const focused = root.contains(document.activeElement) ? document.activeElement.getAttribute("href") : null;
    root.replaceChildren(...parts);
    if (focused) [...root.querySelectorAll("a")].find(a => a.getAttribute("href") === focused)?.focus({ preventScroll: true });
  }

  async function load() {
    try {
      const response = await fetch(window.NB_API + "/market-highlights");
      if (!response.ok) throw new Error("Market highlights unavailable");
      data = await response.json(); failed = false;
      // Trades with posts are calculated from them (global-pnl.js), never from a saved rupee figure.
      for (const market of Object.values(data.markets || {})) for (const trade of market.trades || []) if (trade.posts) trade.pnl = null;
    } catch (error) { failed = true; }   // an earlier answer stays on the page
    draw();
  }
  if (!root) return;
  document.addEventListener("nb:languagechange", draw);
  document.addEventListener("nb:livefeed", draw);
  load();
  window.setInterval(() => { if (document.visibilityState === "visible") load(); }, 20 * 60 * 1000);
})();

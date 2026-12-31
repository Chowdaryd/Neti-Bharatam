(() => {
  let currentLanguage = ['en','te','hi'].includes(document.documentElement.lang) ? document.documentElement.lang : 'en';
  document.addEventListener('nb:languagechange', (event) => {
    currentLanguage = event.detail?.language || document.documentElement.lang || 'en';
    // Fetch language-specific headline translations; the translation cache
    // prevents repeat model calls for headlines already translated.
    loadHomepageNews();
    loadLiveMarketFeed();
    loadTradePerformance();
  });

  // Logo click: smooth-scroll to the top instead of reloading the page.
  document.getElementById('homeLink')?.addEventListener('click', (event) => {
    event.preventDefault();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  document.getElementById('currentYear').textContent = new Date().getFullYear();

  // News articles now live on the dedicated News page; the homepage does not request them.
  const NEWS_API = window.NB_API + '/posts?category=news&view=headlines';
  const PERFORMANCE_API = window.NB_API + '/trade-performance';
  async function loadHomepageAnnouncement() {
    const box = document.getElementById('homeAnnouncement');
    const text = document.getElementById('homeAnnouncementText');
    if (!box || !text) return;
    try {
      const response = await fetch(window.NB_API + '/announcement');
      if (!response.ok) throw new Error('Announcement unavailable');
      const data = await response.json();
      const content = String(data.announcement?.content || '').trim();
      text.textContent = content;
      box.hidden = !content;
    } catch (error) {
      box.hidden = true;
    }
  }
  // The redesigned dashboard no longer has the legacy tradePerformanceGrid ID.
  // Gate loading on the actual dashboard container so the API request always runs.
  const performancePanel = document.querySelector('.digital-performance');
  async function loadTradePerformance() {
    if (!performancePanel) return;
    const updated = document.getElementById('tradePerformanceUpdated');
    try {
      const response = await fetch(PERFORMANCE_API);
      if (!response.ok) throw new Error('Trading performance unavailable');
      const data = await response.json();
      const rows = document.getElementById('tradePerformanceRows');
      const totals = data.totals || {};
      const categories = Array.isArray(data.categories) ? data.categories : [];
      const keys = ['total_trades','active','profit_5_10k','profit_10_15k','profit_15_20k','target_hit_closed','stop_loss','trade_closed','early_exit'];
      const names = {
        nifty:{en:'Nifty',te:'నిఫ్టీ',hi:'निफ्टी'},
        'bank-nifty':{en:'Bank Nifty',te:'బ్యాంక్ నిఫ్టీ',hi:'बैंक निफ्टी'},
        sensex:{en:'Sensex',te:'సెన్సెక్స్',hi:'सेंसेक्स'},
        stocks:{en:'Stocks',te:'స్టాక్స్',hi:'स्टॉक्स'},
        bitcoin:{en:'Bitcoin',te:'బిట్‌కాయిన్',hi:'बिटकॉइन'},
        gold:{en:'Gold',te:'బంగారం',hi:'सोना'},
        'crude-oil':{en:'Crude Oil',te:'ముడి చమురు',hi:'कच्चा तेल'}
      };
      const groups = [
        {key:'indian',label:{en:'INDIAN MARKETS',te:'భారత మార్కెట్లు',hi:'भारतीय बाज़ार'}},
        {key:'global',label:{en:'GLOBAL MARKETS',te:'ప్రపంచ మార్కెట్లు',hi:'वैश्विक बाज़ार'}}
      ];
      const number=(value)=>Number(value||0).toLocaleString(currentLanguage==='te'?'te-IN':currentLanguage==='hi'?'hi-IN':'en-IN');
      // On phones each row is a small card, so every value carries its column name (see styles.css).
      // is-zero is hidden on phones; is-empty is only shown quietly on laptops.
      const labels=Array.from(document.querySelectorAll('.performance-table thead th:not([colspan])')).slice(1).map(th=>th.dataset[currentLanguage]||th.dataset.en);
      const escapeAttribute=text=>String(text||'').replace(/&/g,'&amp;').replace(/"/g,'&quot;');
      const cell=(value,kind,column)=>'<td class="'+kind+(Number(value)?'':column>1?' is-empty is-zero':' is-empty')+'" data-label="'+escapeAttribute(labels[column])+'">'+number(value)+'</td>';
      const html=groups.map(group=>{
        const subset=categories.filter(item=>item.group===group.key);
        if(!subset.length)return '';
        return '<tr class="performance-group-row"><th colspan="10">'+group.label[currentLanguage]+'</th></tr>'+
          subset.map(item=>{
            const name=names[item.category]?.[currentLanguage]||item.name;
            const href={'nifty':'nifty.html','bank-nifty':'bank-nifty.html','sensex':'sensex.html','stocks':'stocks.html','bitcoin':'bitcoin.html','gold':'gold.html','crude-oil':'crude-oil.html'}[item.category];
            if(!href)return '';
            return '<tr><th scope="row"><a class="performance-page-link" href="'+href+'">'+name+' <span aria-hidden="true">↗</span></a></th>'+
              cell(item.total_trades,'',0)+cell(item.active,'active-value',1)+
              cell(item.profit_5_10k,'profit-value',2)+cell(item.profit_10_15k,'profit-value',3)+
              cell(item.profit_15_20k,'profit-value',4)+cell(item.target_hit_closed,'closed-value',5)+
              cell(item.stop_loss,'loss-value',6)+cell(item.trade_closed,'closed-value',7)+cell(item.early_exit,'early-value',8)+'</tr>';
          }).join('');
      }).join('');
      if(rows)rows.innerHTML=html||'<tr><td colspan="10" class="performance-loading">No published trade data yet.</td></tr>';
      const totalRow=document.getElementById('tradePerformanceTotals');
      if(totalRow)totalRow.innerHTML='<tr><th scope="row">'+(currentLanguage==='te'?'మొత్తం':currentLanguage==='hi'?'कुल':'TOTAL')+'</th>'+keys.map((key,index)=>cell(totals[key],index===1?'active-value':index>=2&&index<=5?'profit-value':index===6?'loss-value':index===7?'closed-value':index===8?'early-value':'',index)).join('')+'</tr>';
      if (updated) updated.textContent = (currentLanguage === 'te' ? 'చివరి అప్‌డేట్: ' : currentLanguage === 'hi' ? 'अंतिम अपडेट: ' : 'Updated: ') + new Date().toLocaleTimeString(currentLanguage === 'te' ? 'te-IN' : currentLanguage === 'hi' ? 'hi-IN' : 'en-AE', { hour: '2-digit', minute: '2-digit' });
    } catch (error) {
      const rows=document.getElementById('tradePerformanceRows');
      if(rows)rows.innerHTML='<tr><td colspan="10" class="performance-loading">'+(currentLanguage==='te'?'నివేదిక తాత్కాలికంగా అందుబాటులో లేదు':currentLanguage==='hi'?'रिपोर्ट अस्थायी रूप से उपलब्ध नहीं है':'Report temporarily unavailable')+'</td></tr>';
      if (updated) updated.textContent = currentLanguage === 'te' ? 'నివేదిక అందుబాటులో లేదు' : currentLanguage === 'hi' ? 'रिपोर्ट उपलब्ध नहीं है' : 'Report temporarily unavailable';
    }
  }
  const newsList = document.getElementById('latestNewsList');
  const breakingBox = document.getElementById('breakingNews');
  const breakingLink = document.getElementById('breakingLink');
  const breakingMeta = document.getElementById('breakingMeta');
  const breakingLabel = document.getElementById('breakingLabel');
  const newsUpdated = document.getElementById('newsUpdated');

  // Homepage Live Feed: the Worker caches the upstream spot feed and its visibility setting.
  const LIVE_FEED_API = window.NB_API+'/live-feed';
  const liveMarketPanel = document.getElementById('liveMarketFeed');
  const liveMarketBadge = document.getElementById('liveMarketBadge');
  function formatMarketPrice(value, currency, locale) {
    return new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 2 }).format(Number(value));
  }
  // Shows "▲ 1.25%" or "▼ 0.40%" beside a price, and nothing when the Worker has no change for it.
  function showMarketChange(id, percent, over24Hours) {
    const box = document.getElementById(id);
    if (!box) return;
    const known = typeof percent === 'number' && Number.isFinite(percent);
    box.hidden = !known;
    if (!known) return;
    const direction = percent > 0 ? 'up' : percent < 0 ? 'down' : '';
    box.className = 'live-market-change ' + direction;
    box.textContent = (percent > 0 ? '▲ ' : percent < 0 ? '▼ ' : '') + Math.abs(percent).toFixed(2) + '%'
      + (over24Hours ? (currentLanguage === 'te' ? ' · 24 గం' : currentLanguage === 'hi' ? ' · 24 घंटे' : ' · 24h') : '');
    box.title = over24Hours
      ? (currentLanguage === 'te' ? 'గత 24 గంటల్లో మార్పు' : currentLanguage === 'hi' ? 'पिछले 24 घंटों में बदलाव' : 'Change over the last 24 hours')
      : (currentLanguage === 'te' ? 'మునుపటి ముగింపు ధర నుండి మార్పు' : currentLanguage === 'hi' ? 'पिछले बंद भाव से बदलाव' : 'Change from the previous close');
  }
  async function loadLiveMarketFeed() {
    if (!liveMarketPanel) return;
    try {
      const response = await fetch(LIVE_FEED_API);
      if (!response.ok) throw new Error('Live market feed unavailable');
      const data = await response.json();
      if (!data.enabled || !data.prices) { liveMarketPanel.hidden = true; return; }
      const p = data.prices;
      document.getElementById('liveUae24').textContent = formatMarketPrice(p.uae_24k_aed_g, 'AED', 'en-AE');
      document.getElementById('liveUae22').textContent = formatMarketPrice(p.uae_22k_aed_g, 'AED', 'en-AE');
      document.getElementById('liveBitcoin').textContent = formatMarketPrice(p.bitcoin_usd, 'USD', 'en-US');
      document.getElementById('liveGoldSpot').textContent = formatMarketPrice(p.gold_usd_oz, 'USD', 'en-US');
      const us10y = document.getElementById('liveUs10Y');
      const crudeOil = document.getElementById('liveCrudeOil');
      const us10yAvailable = p.us_10y_yield_pct != null && Number.isFinite(Number(p.us_10y_yield_pct)) && Number(p.us_10y_yield_pct) > 0;
      const crudeOilAvailable = p.crude_oil_usd_bbl != null && Number.isFinite(Number(p.crude_oil_usd_bbl)) && Number(p.crude_oil_usd_bbl) > 0;
      if (us10y) {
        us10y.textContent = us10yAvailable ? Number(p.us_10y_yield_pct).toFixed(2) + '%' : 'Unavailable';
        us10y.title = (data.additional_sources?.us_10y_yield || 'US Treasury / FRED') + (p.us_10y_yield_as_of ? ' · As of ' + p.us_10y_yield_as_of : '') + (us10yAvailable ? '' : ' · Provider quote unavailable; see feed diagnostics');
        us10y.setAttribute('aria-label', us10y.title);
      }
      if (crudeOil) {
        crudeOil.textContent = crudeOilAvailable ? formatMarketPrice(p.crude_oil_usd_bbl, 'USD', 'en-US') : 'Unavailable';
        crudeOil.title = (data.additional_sources?.crude_oil || 'WTI market data providers') + (p.crude_oil_as_on ? ' · As of ' + p.crude_oil_as_on : '') + (crudeOilAvailable ? '' : ' · Provider quote unavailable; see feed diagnostics');
        crudeOil.setAttribute('aria-label', crudeOil.title);
      }
      showMarketChange('liveBitcoinChange', p.bitcoin_change_24h_pct, true);
      showMarketChange('liveGoldSpotChange', p.gold_change_pct);
      showMarketChange('liveUs10YChange', us10yAvailable ? p.us_10y_yield_change_pct : null);
      showMarketChange('liveCrudeOilChange', crudeOilAvailable ? p.crude_oil_change_pct : null);
      const freshness = String(data.data_state?.status || 'unknown').toLowerCase();
      liveMarketBadge.textContent = freshness === 'fresh' ? (currentLanguage === 'hi' ? 'लाइव' : currentLanguage === 'te' ? 'లైవ్' : 'LIVE') : freshness === 'stale' ? (currentLanguage === 'hi' ? 'विलंबित' : currentLanguage === 'te' ? 'ఆలస్యం' : 'DELAYED') : (currentLanguage === 'hi' ? 'जाँचें' : currentLanguage === 'te' ? 'పరిశీలించండి' : 'CHECK');
      liveMarketBadge.classList.toggle('stale', freshness !== 'fresh');
      const stamp = data.price_as_of || data.updated_at;
      document.getElementById('liveMarketUpdated').textContent = stamp
        ? (currentLanguage === 'te' ? 'ధర సమయం: ' : currentLanguage === 'hi' ? 'कीमत का समय: ' : 'Price time: ') + new Date(stamp).toLocaleTimeString(currentLanguage === 'te' ? 'te-IN' : currentLanguage === 'hi' ? 'hi-IN' : 'en-AE', { hour: '2-digit', minute: '2-digit' })
        : (currentLanguage === 'te' ? 'ధర సమయం అందుబాటులో లేదు' : currentLanguage === 'hi' ? 'कीमत का समय उपलब्ध नहीं है' : 'Price time unavailable');
      liveMarketPanel.dataset.loaded = 'true';
      liveMarketPanel.hidden = false;
    } catch (error) {
      // Keep the panel hidden until a valid, enabled feed is received.
      if (!liveMarketPanel.dataset.loaded) liveMarketPanel.hidden = true;
    }
  }


  // Keep displayed headlines compact without inventing or changing reported facts.
  // The current PIB RSS feed supplies headlines and links only, not article text.
  function compactHeadline(value, maxLength = 145) {
    const headline = String(value || '').replace(/\s+/g, ' ').trim();
    if (headline.length <= maxLength) return headline;
    const shortened = headline.slice(0, maxLength - 1);
    const boundary = shortened.lastIndexOf(' ');
    return (boundary > 90 ? shortened.slice(0, boundary) : shortened).trimEnd() + '…';
  }

  function formatNewsDate(value) {
    if (!value) return '';
    const date = new Date(String(value).replace(' ', 'T') + (String(value).includes('Z') ? '' : 'Z'));
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString(currentLanguage === 'hi' ? 'hi-IN' : currentLanguage === 'te' ? 'te-IN' : 'en-IN', {
      day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit'
    });
  }

  function displayHeadline(item) {
    // A headline without a stored translation is shown in English.
    return (currentLanguage !== 'en' && item['title_' + currentLanguage]) || item.title;
  }

  // The current page lives in the URL (?page=N) so refresh and Back keep it.
  let homepageNewsPage = Math.max(1, Number(new URLSearchParams(location.search).get('page')) || 1);
  window.addEventListener('popstate', () => {
    homepageNewsPage = Math.max(1, Number(new URLSearchParams(location.search).get('page')) || 1);
    if (window.__nbHomepageNewsItems) renderHomepageNews(window.__nbHomepageNewsItems);
  });
  const HOMEPAGE_NEWS_PAGE_SIZE = 25;

  function publishedTimestamp(item) { const raw=String(item?.created_at||"").trim(); if(!raw)return 0; const normalized=/Z$|[+-][0-9]{2}:[0-9]{2}$/.test(raw)?raw:raw.replace(" ","T")+"Z"; const value=Date.parse(normalized); return Number.isFinite(value)?value:0; }

  function renderHomepageNews(items, updatedAt) {
    if (!newsList) return;
    newsList.replaceChildren();
    const latest = Array.isArray(items) ? items.slice().sort((a,b)=>publishedTimestamp(b)-publishedTimestamp(a)||Number(b.id||0)-Number(a.id||0)) : [];
    window.__nbHomepageNewsItems = latest;
    if (!latest.length) {
      const empty = document.createElement('p');
      empty.className = 'news-loading';
      empty.textContent = currentLanguage === 'te' ? 'ప్రస్తుతం తాజా వార్తలు అందుబాటులో లేవు.' : currentLanguage === 'hi' ? 'अभी कोई नया अपडेट उपलब्ध नहीं है।' : 'No latest updates are available right now.';
      newsList.append(empty);
      if (breakingBox) breakingBox.hidden = true;
      return;
    }

    const newestDate = latest[0].created_at ? new Date(String(latest[0].created_at).replace(' ', 'T') + 'Z') : null;
    const ageMs = newestDate ? Date.now() - newestDate.getTime() : NaN;
    const isRecent = newestDate && !Number.isNaN(newestDate.getTime()) && ageMs >= 0 && ageMs <= 2 * 60 * 60 * 1000;
    if (breakingBox && breakingLink && breakingMeta) {
      breakingBox.hidden = false;
      breakingLabel.textContent = isRecent
        ? (currentLanguage === 'te' ? 'బ్రేకింగ్ న్యూస్' : currentLanguage === 'hi' ? 'ब्रेकिंग न्यूज़' : 'BREAKING NEWS')
        : (currentLanguage === 'te' ? 'తాజా అప్‌డేట్' : currentLanguage === 'hi' ? 'ताज़ा अपडेट' : 'LATEST UPDATE');
      breakingLink.href = 'news-article.html?slug=' + encodeURIComponent(latest[0].slug);
      breakingLink.textContent = displayHeadline(latest[0]);
      breakingLink.title = latest[0].title;
      breakingMeta.textContent = '';
    }

    // The newest headline is already in the Breaking/Latest banner, so the list starts from the second one.
    const listed = latest.slice(1);
    const totalPages = Math.max(1, Math.ceil(listed.length / HOMEPAGE_NEWS_PAGE_SIZE));
    homepageNewsPage = Math.min(Math.max(1, homepageNewsPage), totalPages);
    const pageItems = listed.slice((homepageNewsPage - 1) * HOMEPAGE_NEWS_PAGE_SIZE, homepageNewsPage * HOMEPAGE_NEWS_PAGE_SIZE);
    pageItems.forEach((item, index) => {
      const article = document.createElement('article');
      article.className = 'latest-news-item';
      const number = document.createElement('span');
      number.className = 'latest-news-number';
      number.textContent = String((homepageNewsPage - 1) * HOMEPAGE_NEWS_PAGE_SIZE + index + 1).padStart(2, '0');
      const content = document.createElement('div');
      content.className = 'latest-news-copy';
      const link = document.createElement('a');
      link.href = 'news-article.html?slug=' + encodeURIComponent(item.slug);
      link.textContent = displayHeadline(item);
      link.title = item.title;
      content.append(link);
      article.append(number, content);
      newsList.append(article);
    });

    const pagination = document.getElementById('newsPagination');
    if (pagination) {
      pagination.replaceChildren();
      if (totalPages > 1) {
        const makePageButton = (label, page, disabled, active = false) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = label;
          button.disabled = disabled;
          if (active) button.setAttribute('aria-current', 'page');
          button.addEventListener('click', () => {
            homepageNewsPage = page;
            const next = new URL(location.href);
            if (page > 1) next.searchParams.set('page', String(page)); else next.searchParams.delete('page');
            history.pushState(null, '', next);
            renderHomepageNews(latest);
            document.getElementById('homeNewsTitle')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          });
          pagination.append(button);
        };
        makePageButton(currentLanguage === 'te' ? 'మునుపటి' : currentLanguage === 'hi' ? 'पिछला' : 'Previous', homepageNewsPage - 1, homepageNewsPage === 1);
        for (let page = 1; page <= totalPages; page++) makePageButton(String(page), page, false, page === homepageNewsPage);
        makePageButton(currentLanguage === 'te' ? 'తర్వాత' : currentLanguage === 'hi' ? 'अगला' : 'Next', homepageNewsPage + 1, homepageNewsPage === totalPages);
      }
    }

    const ticker = document.getElementById('trendingTicker');
    if (ticker) {
      ticker.replaceChildren();
      const track = document.createElement('div');
      track.className = 'trending-track';
      const headlines = latest.map(item => displayHeadline(item));
      [0, 1].forEach(() => headlines.forEach((headline, index) => {
        const link = document.createElement('a');
        link.href = 'news-article.html?slug=' + encodeURIComponent(latest[index].slug);
        link.textContent = headline;
        track.append(link);
      }));
      ticker.append(track);
      if (window.NBTickerFit) window.NBTickerFit(track);
    }
  }
  async function translateHomepageHeadlines(items, language) {
    if (language === 'en') return;
    const pending = items.filter(item => item.title && !item['title_' + language]).slice(0, 30);
    if (!pending.length) return;
    let response;
    try {
      response = await fetch(window.NB_API + '/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ texts: pending.map(item => item.title), target_lang: language })
      });
    } catch { return; }
    if (!response.ok) return;
    const data = await response.json();
    const translations = Array.isArray(data.translations) ? data.translations : [];
    pending.forEach((item, index) => {
      const translated = String(translations[index] || '').trim();
      if (translated) item['title_' + language] = translated;
    });
  }

  async function loadHomepageNews(event) {
    const fresh = Boolean(event && event.type === 'click');
    const requestedLanguage = currentLanguage;
    const sequence = (window.__nbHomepageNewsLoadSequence || 0) + 1;
    window.__nbHomepageNewsLoadSequence = sequence;
    if (!newsList) return;
    const refreshButton = document.getElementById('refreshNews');
    if (refreshButton) refreshButton.disabled = true;
    try {
      const response = await fetch(NEWS_API, { cache: fresh ? 'no-cache' : 'default' });
      if (!response.ok) throw new Error('News service unavailable');
      const data = await response.json();
      if (!Array.isArray(data.posts)) throw new Error('Invalid news response');
      // Show the headlines at once; missing translations are filled in when they arrive.
      if (sequence === window.__nbHomepageNewsLoadSequence) renderHomepageNews(data.posts);
      await translateHomepageHeadlines(data.posts, requestedLanguage);
      if (sequence !== window.__nbHomepageNewsLoadSequence || requestedLanguage !== currentLanguage) return;
      renderHomepageNews(data.posts);
      const newest = data.posts[0] || {};
      const stamp = newest.updated_at || newest.created_at || '';
      if (newsUpdated) { newsUpdated.dataset.timestamp = stamp; newsUpdated.textContent = (currentLanguage === 'te' ? 'చివరిగా అప్‌డేట్: ' : currentLanguage === 'hi' ? 'अंतिम अपडेट: ' : 'Last updated: ') + formatNewsDate(stamp); }
    } catch (error) {
      if (sequence !== window.__nbHomepageNewsLoadSequence) return;
      if (!newsList.children.length || newsList.querySelector('.news-loading')) {
        const message = document.createElement('p');
        message.className = 'news-loading';
        message.textContent = currentLanguage === 'te' ? 'వార్తలను ఇప్పుడే లోడ్ చేయలేకపోయాం. కొద్దిసేపటి తర్వాత మళ్లీ ప్రయత్నించండి.' : currentLanguage === 'hi' ? 'समाचार अभी लोड नहीं हो सके। कृपया थोड़ी देर बाद फिर प्रयास करें।' : 'Could not load news right now. Please try again shortly.';
        newsList.replaceChildren(message);
      }
    } finally {
      if (refreshButton && sequence === window.__nbHomepageNewsLoadSequence) refreshButton.disabled = false;
    }
  }

  window.__nbRefreshHomepageNewsLanguage = () => {
    if (window.__nbHomepageNewsItems) renderHomepageNews(window.__nbHomepageNewsItems);
    if (newsUpdated) newsUpdated.textContent = (currentLanguage === 'te' ? 'చివరిగా అప్‌డేట్: ' : currentLanguage === 'hi' ? 'अंतिम अपडेट: ' : 'Last updated: ') + formatNewsDate(newsUpdated.dataset.timestamp);
  };
  const refreshNewsButton = document.getElementById('refreshNews');
  if (refreshNewsButton) refreshNewsButton.addEventListener('click', loadHomepageNews);
  if (performancePanel) {
    loadTradePerformance();
    window.setInterval(() => { if (document.visibilityState === 'visible') loadTradePerformance(); }, 20 * 60 * 1000);
  }
  if (liveMarketPanel) {
    loadLiveMarketFeed();
    window.setInterval(() => { if (document.visibilityState === 'visible') loadLiveMarketFeed(); }, 20 * 60 * 1000);
  }
  loadHomepageAnnouncement();
  // Homepage news is intentionally removed; the dedicated News page retains the archive.


})();
(function(){
"use strict";
const API=window.NB_API;
const css=`
.nb-post-browser{display:grid;grid-template-columns:minmax(220px,30%) minmax(0,1fr);gap:16px;align-items:start;margin:18px 0}
.nb-post-browser-items{min-width:0}
.nb-post-browser-thumb{display:none}
.nb-post-browser-pagination{display:none}
.nb-post-browser-list{position:sticky;top:12px;max-height:calc(100vh - 28px);overflow:auto;border:1px solid #dce7e0;border-radius:11px;background:#f8faf8;padding:9px}
.nb-post-browser-list h3{font-size:1rem;margin:5px 7px 10px;color:#245b3d}
.nb-post-browser-item{display:block;width:100%;text-align:left;padding:11px 10px;margin:0 0 6px;border:1px solid transparent;border-radius:8px;background:#fff;color:#26382e;cursor:pointer;font:inherit;line-height:1.4;overflow-wrap:anywhere}
.nb-post-browser-item-stocks{display:grid;grid-template-columns:56px minmax(0,1fr) auto;align-items:center;column-gap:9px}.nb-post-browser-item-stocks>.nb-post-browser-performance{grid-column:3;grid-row:1;align-self:center;margin:0;min-width:0;padding-left:6px;align-items:flex-end;text-align:right;white-space:nowrap}.nb-post-browser-item-stocks>.nb-post-browser-item-copy{grid-column:2;grid-row:1;min-width:0}.nb-post-browser-item-stocks>.nb-post-browser-thumb{grid-column:1;grid-row:1}
.nb-post-browser-item small{display:block;margin-top:5px;color:#718078;font-size:.78rem}
.nb-post-browser-item{position:relative}
.nb-post-browser-item[aria-current=true]{background:#edf5ef;font-weight:700}
.nb-post-browser-performance{margin-left:auto;display:flex;flex-direction:column;align-items:flex-end;justify-content:center;gap:1px;min-width:88px;padding-left:8px;text-align:right;white-space:nowrap;line-height:1.2}
.nb-post-browser-performance-label{font-size:.66rem;font-weight:700;letter-spacing:.02em;color:#53665b}
.nb-post-browser-performance-value{font-size:.92rem;font-weight:900;color:#168044;font-variant-numeric:tabular-nums}
.nb-post-browser-performance-value.is-negative{color:#c0393b}.nb-post-browser-performance-secondary{font-size:.74rem;font-weight:800;color:#33483a;font-variant-numeric:tabular-nums}.nb-post-browser-performance-detail{font-size:.66rem;color:#66766c;font-weight:600;white-space:normal}
@media(max-width:1000px){.nb-post-browser-item-stocks{grid-template-columns:minmax(0,1fr) auto;column-gap:8px}.nb-post-browser-item-stocks>.nb-post-browser-thumb{display:none}.nb-post-browser-item-stocks>.nb-post-browser-item-copy{grid-column:1;grid-row:1}.nb-post-browser-item-stocks>.nb-post-browser-performance{grid-column:2;grid-row:1;min-width:0;padding-left:4px;align-items:flex-end;text-align:right}}@media(max-width:700px){.nb-post-browser-performance{min-width:76px;padding-left:4px}.nb-post-browser-performance-value{font-size:.84rem}.nb-post-browser-performance-label{font-size:.6rem}}
.nb-post-browser-reader{min-width:0}
.nb-post-browser-reader>.nifty-post,.nb-post-browser-reader>.nb-post-thread{margin:0}
.nb-post-browser-empty{padding:18px;border:1px solid #dce7e0;border-radius:10px;background:#fff;color:#68776f}
@media(max-width:700px){.nb-post-browser{grid-template-columns:minmax(0,1fr);gap:12px}.nb-post-browser-list{position:static;max-height:none;overflow:visible}.nb-post-browser-more{display:block;width:100%;min-height:44px;padding:9px 12px;border:1px solid #b9cbbf;border-radius:8px;background:#fff;color:#17613b;font:inherit;font-weight:700;cursor:pointer}.nb-post-browser-more[hidden]{display:none}.nb-post-browser-reader{min-width:0}}
/* Desktop rules come after the base rules above: with equal specificity the later
   rule wins, so placed first they were cancelled and the page buttons stayed hidden. */
@media(min-width:1001px){
 .nb-post-browser{grid-template-columns:minmax(270px,31%) minmax(0,1fr);gap:22px;margin:24px 0}
 .nb-post-browser-list{display:flex;flex-direction:column;position:sticky;top:14px;height:calc(100vh - 28px);max-height:calc(100vh - 28px);min-height:420px;overflow:hidden;padding:12px}
 .nb-post-browser-list h3{flex:0 0 auto;font-size:1.12rem;margin:4px 8px 12px}
 .nb-post-browser-items{display:flex;flex:1 1 auto;flex-direction:column;gap:8px;min-height:0;overflow-y:auto;padding:1px 4px 2px 1px}
 .nb-post-browser-item{display:grid;grid-template-columns:82px minmax(0,1fr);align-items:center;gap:10px;flex:0 0 auto;padding:8px;margin:0;font-size:.92rem;line-height:1.35}
 .nb-post-browser-item-stocks{grid-template-columns:82px minmax(0,1fr) auto;column-gap:10px}
 .nb-post-browser-item small{font-size:.76rem}
 .nb-post-browser-thumb{display:block;width:82px;aspect-ratio:4/3;overflow:hidden;border-radius:6px;background:linear-gradient(135deg,#e6eee4,#f5e8d7);color:#245b3d;font-weight:800;font-size:1.05rem;letter-spacing:.04em;display:grid;place-items:center}
 .nb-post-browser-thumb img{display:block;width:100%;height:100%;object-fit:cover}
 .nb-post-browser-item-copy{display:block;min-width:0}
 .nb-post-browser-item-copy [data-post-title-line]{align-items:flex-start}
 .nb-post-browser-item-copy [data-post-title-line]>span:first-child{overflow-wrap:anywhere}
 .nb-post-browser-pagination{display:flex;flex:0 0 auto;align-items:center;justify-content:center;gap:5px;padding:10px 0 0}
 .nb-post-browser-pagination button{min-width:30px;height:30px;padding:4px 7px;border:1px solid #d5e1d8;border-radius:6px;background:#fff;color:#245b3d;font:inherit;font-size:.8rem;cursor:pointer}
 .nb-post-browser-pagination button[aria-current=true]{background:#245b3d;border-color:#245b3d;color:#fff;font-weight:800}
 .nb-post-browser-pagination button:disabled{opacity:.4;cursor:not-allowed}
 .nb-post-browser-reader>.nifty-post,.nb-post-browser-reader>.nb-post-thread{width:100%}
}
/* The open post: dark frame and a dark left bar with an arrow. Rows get their trade status
   colours as inline styles, so the frame needs !important; the status background stays. */
.nb-post-browser-item[aria-current=true]{border-color:#12352a!important;border-left-width:5px!important;padding-left:25px;box-shadow:inset 0 0 0 2px #12352a,0 3px 10px rgba(18,53,42,.28)}
.nb-post-browser-item[aria-current=true]::before{content:"";position:absolute;top:0;bottom:0;left:0;width:13px;background:#12352a}
.nb-post-browser-item[aria-current=true]::after{content:"";position:absolute;top:50%;left:1px;margin-top:-6px;border:6px solid transparent;border-left:8px solid #fff;border-right:0}
/* News archive desktop reader: use the available viewport width and keep
   the list independently scrollable without squeezing the article column. */
.news-archive{box-sizing:border-box;width:min(1500px,100%);max-width:1500px;margin-left:auto;margin-right:auto}
.news-archive .nb-post-browser{box-sizing:border-box;width:100%;grid-template-columns:minmax(260px,30%) minmax(0,1fr);gap:20px;align-items:start}
.news-archive .nb-post-browser-list{box-sizing:border-box;min-width:0;max-height:calc(100vh - 28px);height:calc(100vh - 28px);min-height:360px;display:flex;flex-direction:column;overflow:hidden}
.news-archive .nb-post-browser-news-items{display:flex;flex:1 1 auto;flex-direction:column;gap:7px;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:1px 4px 2px 1px}
.news-archive .nb-post-browser-news-items .nb-post-browser-item{flex:0 0 auto;margin:0}
.news-archive .nb-post-browser-reader{box-sizing:border-box;min-width:0;width:100%;padding:clamp(20px,2.5vw,34px)}
.news-archive .nb-post-browser-reader h2{max-width:none;width:100%;margin:0 0 12px;font-size:clamp(22px,2.1vw,30px);line-height:1.35;overflow-wrap:anywhere}
.news-archive .nb-post-browser-reader>small{display:block;margin:0 0 20px;color:var(--muted);font-size:13px}
.news-archive .nb-post-browser-reader .news-reader-body{max-width:none;width:100%;font-size:16px;line-height:1.8;overflow-wrap:anywhere}
@media(max-width:1000px){
 .news-archive .nb-post-browser{grid-template-columns:minmax(0,1fr);gap:14px}
 .news-archive .nb-post-browser-list{position:static;height:auto;min-height:0;max-height:280px}
 .news-archive .nb-post-browser-reader{width:100%}
}
@media(max-width:600px){
 .news-archive .nb-post-browser-reader{padding:18px}
 .news-archive .nb-post-browser-reader h2{font-size:23px}
}
/* Stories on phones and tablets: page buttons under the list, as on laptops. */
.nb-post-browser-pagination.is-compact{display:flex;align-items:center;justify-content:center;gap:14px;padding:12px 0 4px;font-weight:700;color:#245b3d}
.nb-post-browser-pagination.is-compact button{min-width:96px;min-height:44px;padding:8px 12px;border:1px solid #b9cbbf;border-radius:8px;background:#fff;color:#17613b;font:inherit;cursor:pointer}
.nb-post-browser-pagination.is-compact button:disabled{opacity:.4;cursor:not-allowed}
/* Trading pages: the list is split into sections, each with its own page buttons. */
.nb-post-browser-section{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;flex:0 0 auto;margin:0 0 10px}
.nb-post-browser-section[hidden],.nb-post-browser-section [hidden]{display:none!important}
.nb-post-browser-section h4{margin:0}
.nb-post-browser-section .nb-post-browser-item{margin:0}
.nb-post-browser-section-toggle{display:flex;align-items:center;gap:8px;width:100%;min-height:36px;padding:6px 8px;border:0;border-radius:7px;background:#e6eee8;color:#1f3d2c;font:inherit;font-size:.92rem;font-weight:800;text-align:left;cursor:pointer}
.nb-post-browser-section-toggle::before{content:"";flex:0 0 auto;width:10px;height:10px;border-radius:50%;background:var(--section-color)}
.nb-post-browser-section-toggle::after{content:"";flex:0 0 auto;width:7px;height:7px;margin:0 4px 0 auto;border:solid #1f3d2c;border-width:0 2px 2px 0;transform:rotate(-45deg)}
.nb-post-browser-section-toggle[aria-expanded=true]::after{transform:translateY(-2px) rotate(45deg)}
.nb-post-browser-section-count{padding:1px 8px;border-radius:10px;background:#fff;font-size:.8rem}
.nb-post-browser-section-pages{display:flex;align-items:center;justify-content:center;gap:12px;font-size:.88rem;font-weight:700;color:#245b3d}
.nb-post-browser-section-pages button{min-width:40px;min-height:32px;border:1px solid #b9cbbf;border-radius:7px;background:#fff;color:#17613b;font:inherit;font-size:1.1rem;cursor:pointer}
.nb-post-browser-section-pages button:disabled{opacity:.4;cursor:not-allowed}
@media(max-width:700px){.nb-post-browser-section-toggle,.nb-post-browser-section-pages button{min-height:44px}.nb-post-browser-section-pages button{min-width:56px}}
/* Phones: every update in a long trade thread carries a disclaimer and a comment form.
   The disclaimer keeps its full text in a smaller size; the form opens with a tap. */
.nb-comment-open-button{display:none}
@media(max-width:700px){
 .post-market-disclaimer{margin:12px 0 2px!important;padding:10px 12px!important}
 .post-market-disclaimer strong{margin-bottom:3px!important;font-size:13px!important}
 .post-market-disclaimer p{font-size:13px!important;font-weight:500!important;line-height:1.5!important}
 .nb-comments.is-compact:not(.is-writing)>form{display:none!important}
 .nb-comments.is-compact:not(.is-writing)>.nb-comment-open-button{display:block;min-height:42px;margin-top:10px;padding:8px 14px;border:1px solid #a8c5b1;border-radius:7px;background:#fff;color:#176b45;font:inherit;font-weight:700;cursor:pointer}
}
`;


const style=document.createElement("style");style.textContent=css;document.head.append(style);
function labelFor(article,category){
 const h=article.querySelector(".nb-original-entry h3,.nb-original-entry h4,h3,h4");
 const title=h?(h.textContent||"").trim():"Update";
 const d=article.querySelector(".post-date");
 const entries=Array.from(article.querySelectorAll(".nb-original-entry,.nb-continuation-entry"));
 // The thread renderer orders entries newest-first. Use the newest status, not a status-priority guess.
 const tradeStatus=String(entries.find(entry=>entry.dataset.tradeStatus)?.dataset.tradeStatus||article.dataset.tradeStatus||"").toLowerCase();
 const allowedStatuses=["active","trade_closed","completed","target_hit_closed"];
 // Saved Total P&L is in rupees: only for the index trades. global-pnl.js calculates the Global Markets trades.
 const latestValueEntry=["nifty","sensex","bank-nifty"].includes(category)?entries.find(entry=>entry.dataset.tradeDisplayValue!==undefined&&entry.dataset.tradeDisplayValue!==""):null;
 const rawValue=latestValueEntry?Number(latestValueEntry.dataset.tradeDisplayValue):NaN;const rootEntry=article.querySelector(".nb-original-entry");const stockValue=(key)=>rootEntry?.dataset[key]!==undefined&&rootEntry.dataset[key]!==""?Number(rootEntry.dataset[key]):NaN;const stockPoints=stockValue("stockPoints"),stockPnlAmount=stockValue("stockPnlAmount"),stockChangePercent=stockValue("stockChangePercent"),stockEntryPrice=stockValue("stockEntryPrice"),stockCurrentPrice=stockValue("stockCurrentPrice"),stockQuantity=stockValue("stockQuantity");const showStockPerformance=category==="stocks"&&["active","trade_closed","completed","target_hit_closed","stop_loss","early_exit"].includes(tradeStatus)&&Number.isFinite(stockPoints)&&Number.isFinite(stockPnlAmount)&&Number.isFinite(stockChangePercent);
 const showPerformance=category==="stocks"?showStockPerformance:(allowedStatuses.includes(tradeStatus)&&Number.isFinite(rawValue)&&["nifty","sensex","bank-nifty","bitcoin","gold","silver","copper","crude-oil"].includes(category));
 const tradeDates=Array.from(article.querySelectorAll(".trade-date-details [data-trade-date-type]")).map(el=>(el.textContent||"").trim());
 // Bitcoin, Gold, Silver, Copper and Crude Oil: global-pnl.js puts the calculated P&L on the thread.
 const globalPnl=!showPerformance&&article.dataset.globalPnl?JSON.parse(article.dataset.globalPnl):null;
 return {globalPnl,title:title||"Update",date:d?(d.textContent||"").trim():"",tradeStatus,tradeDates,performanceValue:showPerformance?(category==="stocks"&&showStockPerformance?stockPoints:rawValue):null,performanceKind:category==="stocks"?"points":"total",stockPnlAmount:showStockPerformance?stockPnlAmount:null,stockChangePercent:showStockPerformance?stockChangePercent:null,stockEntryPrice:Number.isFinite(stockEntryPrice)?stockEntryPrice:null,stockCurrentPrice:Number.isFinite(stockCurrentPrice)?stockCurrentPrice:null,stockQuantity:Number.isFinite(stockQuantity)&&stockQuantity>0?stockQuantity:50};
}
function formatPerformance(meta){
 if(meta.globalPnl)return {label:"P&L",...meta.globalPnl};
 if(meta.performanceValue===null||meta.performanceValue===undefined||!Number.isFinite(Number(meta.performanceValue)))return null;
 const value=Number(meta.performanceValue),negative=value<0,sign=value>0?"+":value<0?"−":"";
 const formatted=Math.abs(value).toLocaleString("en-IN",{maximumFractionDigits:2});
 const te=document.documentElement.lang==="te",hi=document.documentElement.lang==="hi";
 if(meta.performanceKind==="points"){
  const pnl=Number(meta.stockPnlAmount),pnlSign=pnl>0?"+":pnl<0?"−":"";
  const percent=(meta.stockChangePercent>0?"+":meta.stockChangePercent<0?"−":"")+Math.abs(meta.stockChangePercent).toFixed(2)+"%";
  return {label:te?"P&L":hi?"P&L":"P&L",value:pnlSign+"₹"+Math.abs(pnl).toLocaleString("en-IN",{minimumFractionDigits:Number.isInteger(pnl)?0:2,maximumFractionDigits:2})+" · "+percent,negative:pnl<0};
 }
 const label=te?"మొత్తం P&L":hi?"कुल P&L":"TOTAL P&L";return {label,value:sign+"₹"+formatted,negative};
}
function fillPerformanceMetric(metric,performance){metric.replaceChildren();const label=document.createElement("small");label.className="nb-post-browser-performance-label";label.textContent=performance.label;const value=document.createElement("strong");value.className="nb-post-browser-performance-value"+(performance.negative?" is-negative":"");value.textContent=performance.value;metric.append(label,value);if(performance.secondary){const secondary=document.createElement("span");secondary.className="nb-post-browser-performance-secondary";secondary.textContent=performance.secondary+"  •  "+performance.percent;metric.append(secondary);}if(performance.detail){const detail=document.createElement("span");detail.className="nb-post-browser-performance-detail";detail.textContent=performance.detail;metric.append(detail);}}
const commentButtonText=()=>document.documentElement.lang==="te"?"వ్యాఖ్య రాయండి":document.documentElement.lang==="hi"?"टिप्पणी लिखें":"Write a comment";
// Forms opened by the visitor stay open when prices refresh or the language changes.
const openCommentSlugs=new Set();
function compactComments(root){
 root.querySelectorAll(".nb-comments:not(.is-compact)").forEach(section=>{
  const form=section.querySelector(":scope > form");if(!form)return;
  const button=document.createElement("button");button.type="button";button.className="nb-comment-open-button";button.textContent=commentButtonText();
  const open=()=>{section.classList.add("is-writing");openCommentSlugs.add(section.dataset.postSlug);};
  // The first input of the form can be the hidden spam trap, so name the visitor's box.
  button.addEventListener("click",()=>{open();form.querySelector(".nb-comment-fields input")?.focus();});
  form.before(button);section.classList.add("is-compact");if(openCommentSlugs.has(section.dataset.postSlug))open();
  // A comment kept from before a refresh must stay visible.
  form.addEventListener("focusin",open);
  setTimeout(()=>{if(Array.from(form.querySelectorAll(".nb-comment-fields input,.nb-comment-fields textarea")).some(field=>field.value))open();},60);
 });
}
new MutationObserver(()=>document.querySelectorAll(".nb-comment-open-button").forEach(button=>{button.textContent=commentButtonText();})).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
// Trading pages split the list into sections. Active trades are always all listed; the
// other sections show five posts at a time. Every post is already in the page, so
// changing a page never asks the Worker for anything.
const sectionCategories=["nifty","stocks","sensex","bank-nifty","bitcoin","gold","silver","copper","crude-oil"];
const sectionPageSize=5;
const sectionTypes=[
 {key:"active",color:"#16834a",en:"Active trades",te:"యాక్టివ్ ట్రేడ్‌లు",hi:"सक्रिय ट्रेड",statuses:["active"],showAll:true},
 {key:"educational",color:"#477fc4",en:"Educational charts",te:"విద్యా చార్ట్‌లు",hi:"शैक्षिक चार्ट",statuses:["educational_chart"]},
 {key:"market",color:"#8060b5",en:"Market view",te:"మార్కెట్ వీక్షణ",hi:"बाज़ार का नज़रिया",statuses:["market_view"]},
 {key:"closed",color:"#737d86",en:"Closed trades",te:"ముగిసిన ట్రేడ్‌లు",hi:"बंद ट्रेड",statuses:["trade_closed","completed","target_hit_closed","stop_loss","early_exit"]},
 {key:"other",color:"#b9cbbf",en:"Other posts",te:"ఇతర పోస్టులు",hi:"अन्य पोस्ट",statuses:[]}
];
const sectionTypeFor=status=>{const found=sectionTypes.findIndex(type=>type.statuses.includes(status));return found<0?sectionTypes.length-1:found;};
// Pages and folded sections survive a price refresh or a language change, which rebuild the list.
const sectionState={pages:{},open:{}};
const articleTime=article=>Math.max(0,...Array.from(article.querySelectorAll(".post-date"),el=>{const raw=String(el.dataset.createdAt||"").trim();return Date.parse(/Z$|[+-]\d{2}:\d{2}$/.test(raw)?raw:raw.replace(" ","T")+"Z")||0;}));
function enhance(root){
 if(!root||root.querySelector(":scope > .nb-post-browser"))return;
 let articles=Array.from(root.querySelectorAll("article.nb-post-thread"));
 if(!articles.length)return;
 const listCategory=root.dataset.category||location.pathname.split("/").pop().replace(/\.html?$/,"");
 const useSections=sectionCategories.includes(listCategory);
 // Section order first, newest first inside a section. sectionOf[i] belongs to articles[i] and buttons[i].
 let sectionOf=[];
 if(useSections){
  const sorted=articles.map(article=>({article,type:sectionTypeFor(labelFor(article,listCategory).tradeStatus),time:articleTime(article)})).sort((a,b)=>a.type-b.type||b.time-a.time);
  articles=sorted.map(item=>item.article);sectionOf=sorted.map(item=>item.type);
 }
 const sections=[];
 const empty=root.querySelector(".posts-message");
 const shell=document.createElement("div");shell.className="nb-post-browser";
 const side=document.createElement("aside");side.className="nb-post-browser-list";side.setAttribute("aria-label","Post list");
 const heading=document.createElement("h3");heading.textContent=document.documentElement.lang==="te"?"పోస్టుల జాబితా":document.documentElement.lang==="hi"?"पोस्ट सूची":"Posts";side.append(heading);
 const filter=document.createElement("input");filter.type="search";
 // The box names its page, such as "Search Stocks posts", because it covers only this page's posts.
 const labelFilter=()=>{const page=(document.querySelector("main h1")?.textContent||"").trim(),lang=document.documentElement.lang;filter.placeholder=(lang==="te"?page+" పోస్టుల్లో వెతకండి":lang==="hi"?page+" पोस्ट खोजें":"Search "+page+" posts").replace(/\s+/g," ").trim();filter.setAttribute("aria-label",filter.placeholder);};
 labelFilter();filter.style.cssText="box-sizing:border-box;width:100%;min-height:44px;flex:0 0 auto;padding:9px 10px;margin:0 0 9px;border:1px solid #cbd9cf;border-radius:7px;font:inherit";side.append(filter);
 // Nifty keeps this list on a language change, so its labels are updated here.
 new MutationObserver(()=>{const te=document.documentElement.lang==="te",hi=document.documentElement.lang==="hi";heading.textContent=te?"పోస్టుల జాబితా":hi?"पोस्ट सूची":"Posts";labelFilter();}).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
 const itemsWrap=document.createElement("div");itemsWrap.className="nb-post-browser-items";side.append(itemsWrap);
 const moreButton=document.createElement("button");moreButton.type="button";moreButton.className="nb-post-browser-more";moreButton.hidden=true;side.append(moreButton);
 const pagination=document.createElement("nav");pagination.className="nb-post-browser-pagination";pagination.setAttribute("aria-label","Post pages");side.append(pagination);
 const reader=document.createElement("div");reader.className="nb-post-browser-reader";
 // Stories used to group older stories inside details; flatten those cards into the same selectable list.
 articles.forEach(article=>reader.append(article));
 root.replaceChildren(shell);shell.append(side,reader);
 compactComments(reader);new MutationObserver(()=>compactComments(reader)).observe(reader,{subtree:true,childList:true});
 const noMatch=document.createElement("p");noMatch.className="nb-post-browser-empty";noMatch.setAttribute("role","status");noMatch.hidden=true;noMatch.style.margin="0 0 9px";side.insertBefore(noMatch,itemsWrap);
 const buttons=[];
 const pagedOnPhone=listCategory==="stories";const pageSize=7;let currentPage=Number(root.dataset.listPage)||0;let selectedIndex=0;let missingNotice=null;
 const isDesktop=()=>window.matchMedia("(min-width:1001px)").matches;
 // Phones show the newest few posts and a "Show all" button instead of a small scrolling box.
 const phoneQuery=window.matchMedia("(max-width:700px)"),phoneCount=4;let showAllPosts=root.dataset.showAllPosts==="1";
 moreButton.addEventListener("click",()=>{showAllPosts=!showAllPosts;root.dataset.showAllPosts=showAllPosts?"1":"";renderPagination();if(!showAllPosts)side.scrollIntoView({block:"start"});});
 // Search the list row (title, status, date) and the text of the post and its updates. The
 // disclaimer, comments and buttons are left out: they would match on nearly every post.
 const searchText=index=>[buttons[index],...articles[index].querySelectorAll(".nb-original-entry h3,.nb-original-entry h4,.nb-continuation-entry h3,.nb-continuation-entry h4,.post-body>:not(.nb-translation-note)")].map(el=>el.textContent).join(" ").replace(/\s+/g," ").toLocaleLowerCase();
 const filteredIndexes=()=>{const term=filter.value.trim().replace(/\s+/g," ").toLocaleLowerCase();return buttons.map((button,index)=>index).filter(index=>!term||searchText(index).includes(term));};
 const sectionMatches=section=>filteredIndexes().filter(index=>sectionOf[index]===section.type);
 // Opens the section, and the page in it, that holds the selected post.
 function revealSelected(){
  const section=sections.find(item=>item.type===sectionOf[selectedIndex]);if(!section)return;
  const position=sectionMatches(section).indexOf(selectedIndex);if(position<0)return;
  sectionState.open[section.key]=true;sectionState.pages[section.key]=section.showAll?0:Math.floor(position/sectionPageSize);
 }
 function renderSections(){
  const lang=document.documentElement.lang,searching=Boolean(filter.value.trim());let total=0;
  sections.forEach(section=>{
   const matches=sectionMatches(section),pages=section.showAll?1:Math.max(1,Math.ceil(matches.length/sectionPageSize));total+=matches.length;
   const page=Math.max(0,Math.min(sectionState.pages[section.key]||0,pages-1));sectionState.pages[section.key]=page;
   // Phones start with only the selected post's section and Active trades open, so the post itself stays near.
   const open=searching||(sectionState.open[section.key]??(section.key==="active"||!phoneQuery.matches));
   section.box.hidden=!matches.length;section.name.textContent=section[lang]||section.en;section.count.textContent=String(matches.length);
   section.toggle.setAttribute("aria-expanded",String(open));
   const shown=new Set(!open?[]:section.showAll?matches:matches.slice(page*sectionPageSize,(page+1)*sectionPageSize));
   buttons.forEach((button,index)=>{if(sectionOf[index]===section.type)button.hidden=!shown.has(index);});
   section.pager.hidden=!open||pages<2;section.pageText.textContent=(page+1)+" / "+pages;
   section.prev.disabled=page===0;section.next.disabled=page===pages-1;
   section.prev.setAttribute("aria-label",lang==="te"?"ముందు పేజీ":lang==="hi"?"पिछला पेज":"Previous page");section.next.setAttribute("aria-label",lang==="te"?"తర్వాత పేజీ":lang==="hi"?"अगला पेज":"Next page");
  });
  noMatch.hidden=total>0;noMatch.textContent=lang==="te"?"సరిపోలిన పోస్టులు లేవు.":lang==="hi"?"कोई मिलती-जुलती पोस्ट नहीं मिली।":"No matching posts.";
  moreButton.hidden=true;pagination.hidden=true;
 }
 function renderPagination(){
  if(useSections){renderSections();return;}
  const matches=filteredIndexes(),totalPages=Math.max(1,Math.ceil(matches.length/pageSize));
  noMatch.hidden=matches.length>0;noMatch.textContent=document.documentElement.lang==="te"?"సరిపోలిన పోస్టులు లేవు.":document.documentElement.lang==="hi"?"कोई मिलती-जुलती पोस्ट नहीं मिली।":"No matching posts.";
  currentPage=Math.max(0,Math.min(currentPage,totalPages-1));
  root.dataset.listPage=String(currentPage);pagination.classList.toggle("is-compact",!isDesktop());
  if(!isDesktop()&&!pagedOnPhone){const canShorten=phoneQuery.matches&&!filter.value.trim()&&matches.length>phoneCount+1;const shorten=canShorten&&!showAllPosts;buttons.forEach((button,index)=>{const position=matches.indexOf(index);button.hidden=position<0||(shorten&&position>=phoneCount&&index!==selectedIndex);});moreButton.hidden=!canShorten;if(canShorten){const te=document.documentElement.lang==="te",hi=document.documentElement.lang==="hi";moreButton.setAttribute("aria-expanded",String(showAllPosts));moreButton.textContent=showAllPosts?(te?"తక్కువ చూపించండి":hi?"कम दिखाएँ":"Show fewer"):(te?"అన్ని పోస్టులు చూపించండి ("+matches.length+")":hi?"सभी पोस्ट दिखाएँ ("+matches.length+")":"Show all posts ("+matches.length+")");}pagination.hidden=true;pagination.replaceChildren();return;}
  moreButton.hidden=true;
  const start=currentPage*pageSize,shown=new Set(matches.slice(start,start+pageSize));
  buttons.forEach((button,index)=>{button.hidden=!shown.has(index);});
  pagination.replaceChildren();pagination.hidden=matches.length<=pageSize;
  if(pagination.hidden)return;
  const makePageButton=(label,page,aria)=>{const b=document.createElement("button");b.type="button";b.textContent=label;b.setAttribute("aria-label",aria);b.setAttribute("aria-current",String(page===currentPage));b.disabled=page===currentPage;b.addEventListener("click",()=>goToPage(page));return b;};
  const prev=document.createElement("button");prev.type="button";prev.textContent=document.documentElement.lang==="te"?"‹ ముందు":document.documentElement.lang==="hi"?"‹ पिछला":"‹ Prev";prev.disabled=currentPage===0;prev.setAttribute("aria-label","Previous page");prev.addEventListener("click",()=>goToPage(currentPage-1));pagination.append(prev);
  if(isDesktop())for(let page=0;page<totalPages;page++){pagination.append(makePageButton(String(page+1),page,"Page "+(page+1)));}
  else{const position=document.createElement("span");position.setAttribute("aria-live","polite");position.textContent=(currentPage+1)+" / "+totalPages;pagination.append(position);}
  const next=document.createElement("button");next.type="button";next.textContent=document.documentElement.lang==="te"?"తర్వాత ›":document.documentElement.lang==="hi"?"अगला ›":"Next ›";next.disabled=currentPage===totalPages-1;next.setAttribute("aria-label","Next page");next.addEventListener("click",()=>goToPage(currentPage+1));pagination.append(next);
 }
 function goToPage(page){
  const matches=filteredIndexes(),totalPages=Math.max(1,Math.ceil(matches.length/pageSize));
  currentPage=Math.max(0,Math.min(Number(page)||0,totalPages-1));
  // Phones only turn the page: the open story stays open, so no comments are fetched for another one.
  if(!isDesktop()){renderPagination();if(side.getBoundingClientRect().top<0)side.scrollIntoView({block:"start"});return;}
  const pageItems=matches.slice(currentPage*pageSize,(currentPage+1)*pageSize);
  if(pageItems.length&&!pageItems.includes(selectedIndex))select(pageItems[0],true);else renderPagination();
 }
 // scrollToReader is true only when the visitor picked a post. Drawing the list on
 // page load, on a language switch or on a refresh must never move the page.
 function select(index,updateHash,scrollToReader=false,reveal=true){
  if(!articles.length)return;
  index=Math.max(0,Math.min(index,articles.length-1));selectedIndex=index;
  if(useSections){if(reveal)revealSelected();}
  else if(isDesktop()||(pagedOnPhone&&reveal)){const position=filteredIndexes().indexOf(index);if(position>=0)currentPage=Math.floor(position/pageSize);}
  articles.forEach((article,i)=>{article.hidden=i!==index;});
  buttons.forEach((button,i)=>button.setAttribute("aria-current",i===index?"true":"false"));
  if(updateHash&&missingNotice){missingNotice.remove();missingNotice=null;}
  renderPagination();
  if(updateHash&&articles[index].id&&location.hash!=="#"+encodeURIComponent(articles[index].id))history.pushState(null,"",location.pathname+location.search+"#"+encodeURIComponent(articles[index].id)); // pushState so Back returns to the previous post
  if(scrollToReader&&window.matchMedia("(max-width:700px)").matches)reader.scrollIntoView({behavior:"smooth",block:"start"});
 }
 if(useSections)[...new Set(sectionOf)].forEach(type=>{
  const make=(tag,className)=>{const el=document.createElement(tag);if(tag==="button")el.type="button";if(className)el.className=className;return el;};
  const section={...sectionTypes[type],type,box:make("section","nb-post-browser-section"),toggle:make("button","nb-post-browser-section-toggle"),name:make("span"),count:make("span","nb-post-browser-section-count"),pager:make("div","nb-post-browser-section-pages"),prev:make("button"),pageText:make("span"),next:make("button")};
  section.box.style.setProperty("--section-color",section.color);section.toggle.append(section.name,section.count);
  const sectionHeading=make("h4");sectionHeading.append(section.toggle);
  section.prev.textContent="‹";section.next.textContent="›";section.pageText.setAttribute("aria-live","polite");section.pager.append(section.prev,section.pageText,section.next);
  section.toggle.addEventListener("click",()=>{if(filter.value.trim())return;sectionState.open[section.key]=section.toggle.getAttribute("aria-expanded")!=="true";renderSections();});
  const turn=step=>{sectionState.pages[section.key]+=step;renderSections();};
  section.prev.addEventListener("click",()=>turn(-1));section.next.addEventListener("click",()=>turn(1));
  section.box.append(sectionHeading,section.pager);itemsWrap.append(section.box);sections.push(section);
 });
 articles.forEach((article,index)=>{
  const category=root.dataset.category||location.pathname.split("/").pop().replace(/\.html?$/,"");const meta=labelFor(article,category),button=document.createElement("button");button.type="button";button.className="nb-post-browser-item"+(category==="stocks"?" nb-post-browser-item-stocks":"");
  const thumb=document.createElement("span");thumb.className="nb-post-browser-thumb";thumb.setAttribute("aria-hidden","true");
  const sourceImage=article.querySelector(".nb-original-entry .post-body img,.post-body img,img");
  if(sourceImage&&(sourceImage.currentSrc||sourceImage.src)){const image=document.createElement("img");image.src=sourceImage.currentSrc||sourceImage.src;image.alt="";image.loading="lazy";image.decoding="async";thumb.append(image);}else{thumb.textContent=meta.title.split(/\s+/).filter(Boolean).slice(0,2).map(word=>word[0]).join("").toUpperCase()||"NB";}
  button.append(thumb);
  const copy=document.createElement("span");copy.className="nb-post-browser-item-copy";
  const titleLine=document.createElement("span");titleLine.dataset.postTitleLine="true";titleLine.style.cssText="display:flex;align-items:center;flex-wrap:wrap;gap:6px";const title=document.createElement("span");title.textContent=meta.title;titleLine.append(title);copy.append(titleLine);const statusMap={active:{label:document.documentElement.lang==="hi"?"सक्रिय / जारी":document.documentElement.lang==="te"?"యాక్టివ్ / కొనసాగుతోంది":"ACTIVE / RUNNING",border:"#16834a",bg:"#e8f5ec"},target_hit_closed:{label:document.documentElement.lang==="hi"?"लक्ष्य प्राप्त • ट्रेड बंद":document.documentElement.lang==="te"?"టార్గెట్ చేరింది • ట్రేడ్ ముగిసింది":"TARGET HIT & TRADE CLOSED",border:"#d69a19",bg:"#fff4d6"},stop_loss:{label:document.documentElement.lang==="hi"?"स्टॉप लॉस":document.documentElement.lang==="te"?"స్టాప్ లాస్":"STOP LOSS",border:"#d34b4b",bg:"#fdeaea"},trade_closed:{label:document.documentElement.lang==="hi"?"ट्रेड बंद":document.documentElement.lang==="te"?"ట్రేడ్ ముగిసింది":"TRADE CLOSED",border:"#737d86",bg:"#e1e4e8"},completed:{label:document.documentElement.lang==="hi"?"ट्रेड बंद":document.documentElement.lang==="te"?"ట్రేడ్ ముగిసింది":"TRADE CLOSED",border:"#737d86",bg:"#e1e4e8"},educational_chart:{label:document.documentElement.lang==="hi"?"शैक्षिक चार्ट":document.documentElement.lang==="te"?"విద్యా చార్ట్":"EDUCATIONAL CHART",border:"#477fc4",bg:"#dceafe"},market_view:{label:document.documentElement.lang==="hi"?"बाज़ार का नज़रिया":document.documentElement.lang==="te"?"మార్కెట్ వీక్షణ":"MARKET VIEW",border:"#8060b5",bg:"#e8defa"}};const status=statusMap[meta.tradeStatus];if(status){button.style.borderColor=status.border;button.style.borderLeft="5px solid "+status.border;button.style.background=status.bg;const chip=document.createElement("span");chip.dataset.tradeStatusChip="true";chip.textContent=status.label;chip.style.cssText="display:inline-block;padding:3px 7px;border-radius:12px;background:"+status.border+";color:#fff;font-size:.68rem;font-weight:800;white-space:normal";titleLine.append(chip);}const performance=formatPerformance(meta);if(performance){const metric=document.createElement("span");metric.className="nb-post-browser-performance";metric.dataset.tradePerformance="true";fillPerformanceMetric(metric,performance);button.append(metric);}
  const date=document.createElement("small");date.dataset.postDate="true";date.textContent=meta.date;date.hidden=!meta.date;copy.append(date);const tradeDates=document.createElement("span");tradeDates.dataset.tradeDatesSummary="true";tradeDates.style.cssText="display:grid;gap:3px;margin-top:5px;color:#46564c;font-size:.76rem;font-weight:500";meta.tradeDates.forEach(value=>{const line=document.createElement("small");line.textContent=value;line.style.cssText="display:block;color:#46564c;font-size:.76rem";tradeDates.append(line);});tradeDates.hidden=!meta.tradeDates.length;copy.append(tradeDates);button.append(copy);
  button.addEventListener("click",()=>select(index,true,true));if(useSections){const section=sections.find(item=>item.type===sectionOf[index]);section.box.insertBefore(button,section.pager);}else itemsWrap.append(button);buttons.push(button);
 });
 // Post timestamps may be populated just after the browser list is built.
 // Keep each sidebar date synchronized with its article instead of taking a one-time snapshot.
 const syncPostDates=()=>articles.forEach((article,index)=>{
  const category=root.dataset.category||location.pathname.split("/").pop().replace(/\.html?$/,"");const meta=labelFor(article,category),button=buttons[index];if(!button)return;const date=button.querySelector("[data-post-date]");if(date){date.textContent=meta.date;date.hidden=!meta.date;}let tradeDates=button.querySelector("[data-trade-dates-summary]");if(!tradeDates){tradeDates=document.createElement("span");tradeDates.dataset.tradeDatesSummary="true";tradeDates.style.cssText="display:grid;gap:3px;margin-top:5px;color:#46564c;font-size:.76rem;font-weight:500";(button.querySelector(".nb-post-browser-item-copy")||button).append(tradeDates);}tradeDates.replaceChildren();meta.tradeDates.forEach(value=>{const line=document.createElement("small");line.textContent=value;line.style.cssText="display:block;color:#46564c;font-size:.76rem";tradeDates.append(line);});tradeDates.hidden=!meta.tradeDates.length;let metric=button.querySelector("[data-trade-performance]");const performance=formatPerformance(meta);if(performance){if(!metric){metric=document.createElement("span");metric.className="nb-post-browser-performance";metric.dataset.tradePerformance="true";}const metricHost=button.classList.contains("nb-post-browser-item-stocks")?button:(button.querySelector(".nb-post-browser-item-copy")||button);if(metric.parentElement!==metricHost)metricHost.append(metric);fillPerformanceMetric(metric,performance);}else if(metric)metric.remove();const statusMap={active:{label:document.documentElement.lang==="hi"?"सक्रिय / जारी":document.documentElement.lang==="te"?"యాక్టివ్ / కొనసాగుతోంది":"ACTIVE / RUNNING",border:"#16834a",bg:"#e8f5ec"},target_hit_closed:{label:document.documentElement.lang==="hi"?"लक्ष्य प्राप्त • ट्रेड बंद":document.documentElement.lang==="te"?"టార్గెట్ చేరింది • ట్రేడ్ ముగిసింది":"TARGET HIT & TRADE CLOSED",border:"#d69a19",bg:"#fff4d6"},stop_loss:{label:document.documentElement.lang==="hi"?"स्टॉप लॉस":document.documentElement.lang==="te"?"స్టాప్ లాస్":"STOP LOSS",border:"#d34b4b",bg:"#fdeaea"},trade_closed:{label:document.documentElement.lang==="hi"?"ट्रेड बंद":document.documentElement.lang==="te"?"ట్రేడ్ ముగిసింది":"TRADE CLOSED",border:"#737d86",bg:"#e1e4e8"},completed:{label:document.documentElement.lang==="hi"?"ट्रेड बंद":document.documentElement.lang==="te"?"ట్రేడ్ ముగిసింది":"TRADE CLOSED",border:"#737d86",bg:"#e1e4e8"},educational_chart:{label:document.documentElement.lang==="hi"?"शैक्षिक चार्ट":document.documentElement.lang==="te"?"విద్యా చార్ట్":"EDUCATIONAL CHART",border:"#477fc4",bg:"#dceafe"},market_view:{label:document.documentElement.lang==="hi"?"बाज़ार का नज़रिया":document.documentElement.lang==="te"?"మార్కెట్ వీక్షణ":"MARKET VIEW",border:"#8060b5",bg:"#e8defa"}};const status=statusMap[meta.tradeStatus];let chip=button.querySelector("[data-trade-status-chip]");if(status){button.style.borderColor=status.border;button.style.borderLeft="5px solid "+status.border;button.style.background=status.bg;if(!chip){chip=document.createElement("span");chip.dataset.tradeStatusChip="true";chip.style.cssText="display:inline-block;padding:3px 7px;border-radius:12px;color:#fff;font-size:.68rem;font-weight:800;white-space:normal";const titleLine=button.querySelector("[data-post-title-line]");(titleLine||button).append(chip);}chip.textContent=status.label;chip.style.background=status.border;}else if(chip){chip.remove();button.style.borderColor="transparent";button.style.borderLeft="1px solid transparent";button.style.background="#fff";}
 });
 new MutationObserver(syncPostDates).observe(reader,{subtree:true,childList:true,characterData:true});
 syncPostDates();
 if(root.id==="categoryPosts"&&root.dataset.category==="stories"){
  const section=root.closest(".news-section");
  const info=section?Array.from(section.querySelectorAll(".nb-schedule-bulletin > .news-placeholder")):[];
  if(info.length){
   // This script can run again after posts.js rebuilds the story list on a language change.
   // Reuse one heading instead of adding another copy on every rebuild.
   let infoHeading=section.querySelector('[data-nb-schedule-heading="true"]');
   if(!infoHeading){
    infoHeading=document.createElement("h3");infoHeading.dataset.nbScheduleHeading="true";infoHeading.dataset.en="Schedule & Quiz";infoHeading.dataset.te="షెడ్యూల్ & క్విజ్";infoHeading.dataset.hi="समय-सारणी और क्विज़";infoHeading.style.cssText="margin:16px 0 9px;font-size:1.1rem;color:#245b3d";
    info[0].parentNode.insertBefore(infoHeading,info[0]);
   }
   infoHeading.textContent=infoHeading.dataset[document.documentElement.lang]||infoHeading.dataset.en;
   // Keep the schedule cards in the normal page flow, outside the scrollable story list.
   info.forEach(card=>{card.style.cssText+=";display:flex;margin:8px 0;padding:11px;background:#fff;border:1px solid #e1e9e3;border-radius:8px;font-size:.9rem";});
  }
 }
 filter.addEventListener("input",()=>{currentPage=0;if(useSections){sectionState.pages={};if(!filter.value.trim())revealSelected();}else if(pagedOnPhone&&!filter.value.trim())currentPage=Math.floor(selectedIndex/pageSize);const matches=filteredIndexes();if(isDesktop()&&matches.length&&!matches.includes(selectedIndex))select(matches[0],false);else renderPagination();});
 const layoutQuery=window.matchMedia("(min-width:1001px)");if(layoutQuery.addEventListener)layoutQuery.addEventListener("change",renderPagination);else if(layoutQuery.addListener)layoutQuery.addListener(renderPagination);
 if(phoneQuery.addEventListener)phoneQuery.addEventListener("change",renderPagination);
 new MutationObserver(renderPagination).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
 let chosen=0;
 if(location.hash){const id=decodeURIComponent(location.hash.slice(1));const found=articles.findIndex(a=>a.id===id||a.querySelector("#"+CSS.escape(id)));if(found>=0)chosen=found;
  // An old link to a post that no longer exists: say so instead of silently showing another post.
  else if(!document.getElementById(id)){const gone=document.createElement("p");gone.className="nb-post-browser-empty";gone.setAttribute("role","status");gone.style.margin="0 0 12px";gone.textContent=document.documentElement.lang==="te"?"మీరు తెరిచిన పోస్ట్ ఇప్పుడు అందుబాటులో లేదు. తాజా పోస్ట్ చూపిస్తున్నాం.":document.documentElement.lang==="hi"?"आपने जो पोस्ट खोली वह अब उपलब्ध नहीं है। नवीनतम पोस्ट दिखाई जा रही है।":"The post you opened is no longer available. Showing the latest post.";reader.prepend(gone);missingNotice=gone;}}
 select(chosen,false,Boolean(location.hash)&&chosen>0&&!root.dataset.browserReady,!root.dataset.browserReady);root.dataset.browserReady="1";
 window.addEventListener("popstate",()=>{const id=decodeURIComponent(location.hash.slice(1));const found=id?articles.findIndex(a=>a.id===id||a.querySelector("#"+CSS.escape(id))):0;if(found>=0)select(found,false);});
}
function watchPostRoot(root){
 if(!root)return;
 let scheduled=false;
 const run=()=>{scheduled=false;if(!root.querySelector(":scope > .nb-post-browser"))enhance(root);};
 new MutationObserver(()=>{if(scheduled)return;scheduled=true;queueMicrotask(run);}).observe(root,{childList:true});
 run();
}
watchPostRoot(document.getElementById("categoryPosts"));
watchPostRoot(document.getElementById("niftyPosts"));
const newsRoot=document.getElementById("newsArchiveList");
if(newsRoot){
 let newsShell=null,newsPosts=[],newsRecords=new Map(),chooseNews=null;
 const renderNews=()=>{
  const cards=Array.from(newsRoot.querySelectorAll(".news-archive-card"));
  if(!cards.length||newsRoot.querySelector(".nb-post-browser"))return;
  newsPosts=cards.map(a=>({slug:(new URL(a.href,location.href)).searchParams.get("slug"),title:a.querySelector("strong")?.textContent||a.textContent,title_te:a.dataset.titleTe||"",title_hi:a.dataset.titleHi||"",date:a.querySelector("small")?.textContent||""}));newsPosts.forEach(post=>newsRecords.set(post.slug,post));
  newsShell=document.createElement("div");newsShell.className="nb-post-browser";
  const side=document.createElement("aside");side.className="nb-post-browser-list";
  const heading=document.createElement("h3");heading.textContent=document.documentElement.lang==="te"?"వార్తల జాబితా":document.documentElement.lang==="hi"?"समाचार सूची":"News list";side.append(heading);
  const itemsWrap=document.createElement("div");itemsWrap.className="nb-post-browser-news-items";side.append(itemsWrap);
  const reader=document.createElement("article");reader.className="news-reader-card nb-post-browser-reader";reader.innerHTML="<p>"+(document.documentElement.lang==="te"?"వార్తను ఎంచుకోండి":document.documentElement.lang==="hi"?"समाचार लेख चुनें":"Select a news article")+"</p>";
  const buttons=[];let selectedNewsIndex=0;
  const choose=async(index,push=false)=>{selectedNewsIndex=index;
   buttons.forEach((b,i)=>b.setAttribute("aria-current",i===index?"true":"false"));
   reader.replaceChildren();const loading=document.createElement("p");loading.textContent=document.documentElement.lang==="te"?"వార్త లోడ్ అవుతోంది…":document.documentElement.lang==="hi"?"लेख लोड हो रहा है…":"Loading article…";reader.append(loading);
   try{
    const r=await fetch(API+"/posts/"+encodeURIComponent(newsPosts[index].slug)+"?lang="+encodeURIComponent(document.documentElement.lang||"en"));const data=await r.json();if(!r.ok||!data.post)throw new Error();
    const post=data.post,followups=data.followups||[],lang=document.documentElement.lang||"en";newsRecords.set(post.slug,post);refreshNewsLabels();
    const h=document.createElement("h2");h.textContent=lang==="hi"?(post.title_hi||"अनुवाद तैयार किया जा रहा है।"):lang==="te"?(post.title_te||"అనువాదం సిద్ధమవుతోంది."):(post.title||newsPosts[index].title);
    const meta=document.createElement("small");const cleanDate=String(newsPosts[index].date||"").replace(/^(?:Published|प्रकाशित|ప్రచురణ):\s*/i,"");meta.textContent=(lang==="te"?"ప్రచురణ: ":lang==="hi"?"प्रकाशित: ":"Published: ")+cleanDate;
    const body=document.createElement("div");body.className="news-reader-body";
    const addText=(source)=>String(source||"").split(/\r?\n/).filter(x=>x.trim()).forEach(line=>{const p=document.createElement("p");p.textContent=line;body.append(p);});
    addText(lang==="hi"?(post.body_hi||"पूरा अनुवाद अभी उपलब्ध नहीं है।"):lang==="te"?(post.body_te||"పూర్తి అనువాదం ఇంకా అందుబాటులో లేదు."):(post.body||""));
    followups.forEach(f=>{const fh=document.createElement("h3");fh.textContent=lang==="hi"?(f.title_hi||"अनुवाद तैयार किया जा रहा है।"):lang==="te"?(f.title_te||"అనువాదం సిద్ధమవుతోంది."):(f.title||"Follow-up");body.append(fh);addText(lang==="hi"?(f.body_hi||"अनुवाद तैयार किया जा रहा है।"):lang==="te"?(f.body_te||"అనువాదం సిద్ధమవుతోంది."):(f.body||""));});
    reader.replaceChildren(h,meta,body);
    if(push&&location.hash!=="#"+encodeURIComponent(post.slug))history.pushState(null,"",location.pathname+location.search+"#"+encodeURIComponent(post.slug));
   }catch{reader.textContent=document.documentElement.lang==="te"?"ఈ వార్తను లోడ్ చేయలేకపోయాం.":document.documentElement.lang==="hi"?"यह समाचार लेख लोड नहीं हो सका। कृपया फिर प्रयास करें।":"This article could not be loaded. Please try again.";}
  };
  newsPosts.forEach((post,index)=>{const b=document.createElement("button");b.type="button";b.className="nb-post-browser-item";b.dataset.slug=post.slug;const t=document.createElement("span");t.textContent=post.title;const d=document.createElement("small");d.textContent=post.date;b.append(t,d);b.addEventListener("click",()=>choose(index,true));itemsWrap.append(b);buttons.push(b);});
  // Archive cards already contain news titles; avoid fetching the full feed a second time.
  function refreshNewsLabels(){const lang=document.documentElement.lang||"en";buttons.forEach(b=>{const p=newsRecords.get(b.dataset.slug),t=b.querySelector("span");if(p&&t)t.textContent=lang==="hi"?(p.title_hi||"अनुवाद तैयार किया जा रहा है।"):lang==="te"?(p.title_te||"అనువాదం సిద్ధమవుతోంది."):(p.title||t.textContent);});const h=side.querySelector("h3");if(h)h.textContent=lang==="te"?"వార్తల జాబితా":lang==="hi"?"समाचार सूची":"News list";}
  newsShell.append(side,reader);newsRoot.replaceChildren(newsShell);
  let initial=0;if(location.hash){const id=decodeURIComponent(location.hash.slice(1));const found=newsPosts.findIndex(p=>p.slug===id);if(found>=0)initial=found;}chooseNews=choose;choose(initial);
 };
 window.addEventListener("popstate",()=>{if(!newsShell)return;const id=decodeURIComponent(location.hash.slice(1));const found=newsPosts.findIndex(p=>p.slug===id);if(chooseNews)chooseNews(found>=0?found:0);});
 new MutationObserver(()=>queueMicrotask(renderNews)).observe(newsRoot,{childList:true});
 new MutationObserver(()=>{if(newsShell){refreshNewsLabels();choose(selectedNewsIndex);}}).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
 new MutationObserver(()=>{if(!newsShell)renderNews();}).observe(newsRoot,{childList:true});
}
})();
// Every minute during NSE hours, read the open strategy's Total P&L and hand it
// to the background worker. Only a changed value is sent to NetiBharatam.
(function () {
  "use strict";
  let lastSent = "";
  function check() {
    if (!window.NBOpstra.nseMarketOpen()) return;
    const reading = window.NBOpstra.parseOpstraText(document.body ? document.body.innerText : "");
    if (reading.total_pnl === null || !reading.underlying) return;
    const key = [reading.underlying, reading.expiry_month, reading.total_pnl].join("|");
    if (key === lastSent) return;
    chrome.runtime.sendMessage({ type: "opstra-pnl", reading }, response => {
      if (chrome.runtime.lastError) return;
      if (response && response.ok) lastSent = key;
    });
  }
  setTimeout(check, 5000);
  setInterval(check, 60000);
})();

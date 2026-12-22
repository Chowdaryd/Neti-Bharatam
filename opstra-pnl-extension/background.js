// Posts readings to the NetiBharatam Worker with the sync key saved in Options.
const ENDPOINT = "https://netibharatam-api.vmadhu430.workers.dev/opstra/pnl";
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "opstra-pnl") return false;
  (async () => {
    const { syncKey = "" } = await chrome.storage.local.get("syncKey");
    if (!syncKey) { sendResponse({ ok: false, error: "Add the sync key in the extension Options." }); return; }
    try {
      const response = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Opstra-Key": syncKey },
        body: JSON.stringify(message.reading)
      });
      const data = await response.json().catch(() => ({}));
      await chrome.storage.local.set({ lastResult: { at: new Date().toISOString(), status: response.status, ...data, reading: message.reading } });
      sendResponse({ ok: response.ok, data });
    } catch (error) {
      await chrome.storage.local.set({ lastResult: { at: new Date().toISOString(), error: String(error?.message || error) } });
      sendResponse({ ok: false, error: String(error?.message || error) });
    }
  })();
  return true;
});

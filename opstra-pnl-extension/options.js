const $ = id => document.getElementById(id);
chrome.storage.local.get(["syncKey", "lastResult"]).then(({ syncKey = "", lastResult }) => {
  $("key").value = syncKey;
  if (lastResult) $("last").textContent = JSON.stringify(lastResult, null, 2);
});
$("save").addEventListener("click", async () => {
  await chrome.storage.local.set({ syncKey: $("key").value.trim() });
  $("saved").textContent = "Saved.";
});

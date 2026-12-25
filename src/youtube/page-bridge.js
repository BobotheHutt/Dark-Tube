// Connects the extension to the scripts in page/, which run inside YouTube's own page.
// Those can reach YouTube's player but not extension storage, so the two sides talk
// through DOM events and data attributes.

async function publishSettings() {
  document.documentElement.dataset.darkTubeSettings = JSON.stringify(await getYouTubeSettings());
  document.dispatchEvent(new Event("dark-tube-settings"));
}

// Remember which account YouTube is using, so the import can open the same one.
document.addEventListener("dark-tube-account", (event) => {
  const { index, brand } = JSON.parse(event.detail);
  if (/^\d+$/.test(index) && /^\d*$/.test(brand)) {
    chrome.storage.local.set({ youtubeAccount: { index, brand } });
  }
});

// Sends a request to page/feedback.js and resolves with its reply.
let lastRequestId = 0;
function askPage(action, params) {
  return new Promise((resolve) => {
    const requestId = ++lastRequestId;
    const onReply = (event) => {
      const reply = JSON.parse(event.detail);
      if (reply.requestId !== requestId) return;
      document.removeEventListener("dark-tube-reply", onReply);
      resolve(reply);
    };
    document.addEventListener("dark-tube-reply", onReply);
    document.dispatchEvent(new CustomEvent("dark-tube-request", {
      detail: JSON.stringify({ requestId, action, ...params })
    }));
  });
}

onYouTubeSettingsChanged(publishSettings);
publishSettings();

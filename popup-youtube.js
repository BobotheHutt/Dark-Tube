// YouTube section of the popup. Only shown while you're on youtube.com.
const DEFAULTS = { quality: "hd1080", theater: true, convertShorts: true, blockButton: true };

chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
  let host = "";
  try { host = new URL(tab.url).hostname; } catch { return; }
  if (host !== "www.youtube.com") return;
  document.getElementById("youtube").hidden = false;

  chrome.storage.local.get(["youtubeSettings", "blockedChannels"], (r) => {
    const settings = { ...DEFAULTS, ...r.youtubeSettings };
    for (const name of Object.keys(DEFAULTS)) {
      const input = document.getElementById("yt-" + name);
      const prop = input.type === "checkbox" ? "checked" : "value";
      input[prop] = settings[name];
      input.addEventListener("change", () => {
        settings[name] = input[prop];
        chrome.storage.local.set({ youtubeSettings: settings });
      });
    }
    const open = document.getElementById("open-blocked");
    open.textContent = `Not recommended (${(r.blockedChannels || []).length})`;
    open.addEventListener("click", () => {
      chrome.windows.create({ url: chrome.runtime.getURL("blocked.html"), type: "popup", width: 460, height: 640 });
    });
  });
});

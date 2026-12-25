// The toolbar popup: dark mode for the current site, plus YouTube options on YouTube.

const site = document.getElementById("site");
const darkModeToggle = document.getElementById("dark-mode");

async function setUpDarkMode(tab, hostname) {
  site.textContent = hostname;
  const saved = await chrome.storage.local.get(hostname);
  darkModeToggle.checked = saved[hostname] === true;

  darkModeToggle.addEventListener("change", async () => {
    const enabled = darkModeToggle.checked;
    await chrome.storage.local.set({ [hostname]: enabled });
    try {
      await chrome.tabs.sendMessage(tab.id, { action: "set-dark-mode", enabled });
    } catch {
      // The page was open before the extension was installed or reloaded.
      site.textContent = "Refresh this page to apply the change.";
    }
  });
}

async function setUpYouTubeOptions() {
  const settings = await getYouTubeSettings();
  for (const input of document.querySelectorAll("[data-setting]")) {
    const name = input.dataset.setting;
    const property = input.type === "checkbox" ? "checked" : "value";
    input[property] = settings[name];
    input.addEventListener("change", () => {
      settings[name] = input[property];
      saveYouTubeSettings(settings);
    });
  }

  const openChannels = document.getElementById("open-channels");
  openChannels.textContent = `Not recommended (${(await getChannels()).length})`;
  openChannels.addEventListener("click", () => {
    chrome.windows.create({
      url: chrome.runtime.getURL("src/channels/channels.html"),
      type: "popup",
      width: 460,
      height: 640
    });
  });

  document.getElementById("youtube").hidden = false;
}

async function start() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url ? new URL(tab.url) : null;
  if (!url || !["http:", "https:"].includes(url.protocol)) {
    site.textContent = "Not available on this page";
    darkModeToggle.disabled = true;
    return;
  }

  await setUpDarkMode(tab, url.hostname);
  if (url.hostname === "www.youtube.com") await setUpYouTubeOptions();
}

start();

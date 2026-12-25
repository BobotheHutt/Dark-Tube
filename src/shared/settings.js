// YouTube settings, shared by the popup and the YouTube content scripts.

const DEFAULT_YOUTUBE_SETTINGS = {
  quality: "hd1080",
  theater: true,
  convertShorts: true,
  blockButton: true // shows the "Don't recommend" buttons
};

async function getYouTubeSettings() {
  const { youtubeSettings } = await chrome.storage.local.get("youtubeSettings");
  return { ...DEFAULT_YOUTUBE_SETTINGS, ...youtubeSettings };
}

function saveYouTubeSettings(settings) {
  return chrome.storage.local.set({ youtubeSettings: settings });
}

function onYouTubeSettingsChanged(callback) {
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.youtubeSettings) callback();
  });
}

// This script runs in the background and listens for when the extension is installed
chrome.runtime.onInstalled.addListener(() => {
  console.log("Dark Tube is successfully installed and active!");
});

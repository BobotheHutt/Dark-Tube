// This script runs in the background and listens for when the extension is installed
chrome.runtime.onInstalled.addListener(() => {
  console.log("My Custom Dark Mode Extension is successfully installed and active!");
});

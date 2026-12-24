// Get current tab info
chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
  const activeTab = tabs[0]; 
  if (!activeTab || !activeTab.url) {
    document.getElementById('domain').innerText = "Cannot read tab info";
    return;
  }

  try {
    const url = new URL(activeTab.url);
    const domain = url.hostname;
    document.getElementById('domain').innerText = domain;

    const toggle = document.getElementById('toggle');

    // Check if dark mode is saved as enabled for this site
    chrome.storage.local.get([domain], (result) => {
      toggle.checked = result[domain] === true;
    });

    // When user flips the toggle
    toggle.addEventListener('change', () => {
      const isEnabled = toggle.checked;
      
      // Save preference
      chrome.storage.local.set({ [domain]: isEnabled });

      // Send immediate message to active tab to update styles
      chrome.tabs.sendMessage(activeTab.id, { 
        action: "toggle_dark_mode", 
        enabled: isEnabled 
      }).catch(() => {
        alert("Please refresh this webpage to apply changes.");
      });
    });
  } catch (e) {
    document.getElementById('domain').innerText = "Cannot use on this page";
    document.getElementById('toggle').disabled = true;
  }
});

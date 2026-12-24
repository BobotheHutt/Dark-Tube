// Function to inject or remove dark mode styles
function applyDarkMode(isEnabled) {
  let styleEl = document.getElementById("custom-dark-mode-style");
  
  if (isEnabled) {
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = "custom-dark-mode-style";
      styleEl.innerHTML = `
        /* Invert by 90% to turn white into dark grey and boost brightness slightly for text legibility */
        html { 
          filter: invert(0.9) hue-rotate(180deg) brightness(1.05) !important; 
          background-color: #fff !important; /* Forces a baseline color for transparent sites */
        }

        /* Fully re-invert media tags so photos and videos look 100% normal */
        img, video, iframe, [style*="background-image"] { 
          filter: invert(1.11) hue-rotate(180deg) !important; 
        }

        /* Fullscreen content skips the page-wide invert, so it must skip the re-invert too */
        :fullscreen:is(img, video, iframe, [style*="background-image"]),
        :fullscreen :is(img, video, iframe, [style*="background-image"]) {
          filter: none !important;
        }
      `;
      document.documentElement.appendChild(styleEl);
    }
  } else {
    if (styleEl) styleEl.remove();
  }
}

// Check saved settings for the current domain on load
const currentDomain = window.location.hostname;
chrome.storage.local.get([currentDomain], (result) => {
  if (result[currentDomain] === true) {
    if (document.documentElement) {
      applyDarkMode(true);
    } else {
      const observer = new MutationObserver(() => {
        if (document.documentElement) {
          applyDarkMode(true);
          observer.disconnect();
        }
      });
      observer.observe(document, { childList: true, subtree: true });
    }
  }
});

// Listen for instant updates from the popup toggle
chrome.runtime.onMessage.addListener((request) => {
  if (request.action === "toggle_dark_mode") {
    applyDarkMode(request.enabled);
  }
});

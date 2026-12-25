// Applies dark mode to sites it has been turned on for. Runs on every page.

const STYLE_ID = "dark-tube-dark-mode";

const DARK_MODE_CSS = `
  /* Slightly less than a full invert turns white into dark grey instead of black. */
  html {
    filter: invert(0.9) hue-rotate(180deg) brightness(1.05) !important;
    background-color: #fff !important; /* gives transparent pages something to invert */
  }

  /* Invert media a second time so photos and videos look normal. */
  img, video, iframe, [style*="background-image"] {
    filter: invert(1.11) hue-rotate(180deg) !important;
  }

  /* Fullscreen content skips the page-wide invert, so it must skip the second one too. */
  :fullscreen:is(img, video, iframe, [style*="background-image"]),
  :fullscreen :is(img, video, iframe, [style*="background-image"]) {
    filter: none !important;
  }
`;

function setDarkMode(enabled) {
  const existing = document.getElementById(STYLE_ID);
  if (!enabled) {
    existing?.remove();
  } else if (!existing) {
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = DARK_MODE_CSS;
    document.documentElement.append(style);
  }
}

// Each site's choice is saved under its hostname.
chrome.storage.local.get(location.hostname).then((saved) => {
  if (saved[location.hostname] === true) setDarkMode(true);
});

chrome.runtime.onMessage.addListener((message) => {
  if (message.action === "set-dark-mode") setDarkMode(message.enabled);
});

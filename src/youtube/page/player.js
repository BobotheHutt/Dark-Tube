// Default quality, theater mode, and opening Shorts in the normal player.
// Runs inside YouTube's own page, where its player controls can be reached.
(() => {
  // YouTube's quality names, best first.
  const QUALITIES = ["highres", "hd2880", "hd2160", "hd1440", "hd1080", "hd720", "large", "medium", "small", "tiny"];
  const SETUP_INTERVAL_MS = 300;
  const MAX_SETUP_ATTEMPTS = 600; // about 3 minutes, enough to outlast ads
  const NAVIGATION_TIMEOUT_MS = 1000;

  // Published by page-bridge.js. Undefined until it has loaded them.
  function getSettings() {
    const json = document.documentElement.dataset.darkTubeSettings;
    return json && JSON.parse(json);
  }

  // --- Shorts in the normal player ---

  const shortIdFrom = (path) => path.match(/^\/shorts\/([\w-]{11})/)?.[1];
  const watchPath = (videoId) => `/watch?v=${videoId}`;

  function redirectShortsPage() {
    const videoId = shortIdFrom(location.pathname);
    if (videoId && getSettings()?.convertShorts) location.replace(watchPath(videoId));
  }

  // Uses YouTube's own navigation to avoid a full page load, with a normal load as backup.
  function openVideo(videoId) {
    const startUrl = location.href;
    const url = watchPath(videoId);
    document.querySelector("ytd-app")?.dispatchEvent(new CustomEvent("yt-navigate", {
      bubbles: true,
      composed: true,
      detail: {
        endpoint: {
          commandMetadata: { webCommandMetadata: { url, webPageType: "WEB_PAGE_TYPE_WATCH", rootVe: 3832 } },
          watchEndpoint: { videoId }
        }
      }
    }));
    setTimeout(() => {
      if (location.href === startUrl) location.assign(url);
    }, NAVIGATION_TIMEOUT_MS);
  }

  function onClick(event) {
    const opensElsewhere = event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey;
    if (opensElsewhere || !(event.target instanceof Element) || !getSettings()?.convertShorts) return;

    const link = event.target.closest('a[href*="/shorts/"]');
    const videoId = link && shortIdFrom(new URL(link.href).pathname);
    if (!videoId) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    openVideo(videoId);
  }

  // --- Quality and theater mode ---
  // Both return true once applied, or false if the player isn't ready yet.

  function applyTheater() {
    const page = document.querySelector("ytd-watch-flexy");
    const button = document.querySelector("#movie_player .ytp-size-button");
    if (!page || !button) return false;
    if (page.hasAttribute("theater") || document.fullscreenElement) return true;
    button.click();
    return page.hasAttribute("theater");
  }

  function applyQuality(videoId, wanted) {
    const player = document.getElementById("movie_player");
    if (!player?.getAvailableQualityLevels || player.classList.contains("ad-showing")) return false;
    if (player.getVideoData().video_id !== videoId) return false;

    const available = player.getAvailableQualityLevels().filter((level) => QUALITIES.includes(level));
    if (available.length === 0) return false;

    // The best level that isn't above the wanted one, or else the lowest there is.
    const limit = QUALITIES.indexOf(wanted);
    const level = available.find((name) => QUALITIES.indexOf(name) >= limit) ?? available.at(-1);

    // "1080p Premium" has the same level as plain 1080p. Only its format sets it apart.
    const premium = player.getAvailableQualityData?.()
      .find((data) => data.quality === level && data.isPlayable && /premium/i.test(data.qualityLabel));
    if (premium?.formatId) {
      player.setPlaybackQualityRange(level, level, premium.formatId);
    } else {
      player.setPlaybackQualityRange(level, level);
    }
    return true;
  }

  // Applied once per video, so changes made by hand afterwards stick.
  let setupVideoId = null;
  let setupTimer = null;

  function setUpVideo() {
    const videoId = location.pathname === "/watch" ? new URLSearchParams(location.search).get("v") : null;
    if (videoId === setupVideoId) return;
    setupVideoId = videoId;
    clearInterval(setupTimer);
    if (!videoId) return;

    let theaterDone = false;
    let qualityDone = false;
    let attempts = 0;
    setupTimer = setInterval(() => {
      const settings = getSettings();
      if (document.hidden || !settings) return;
      theaterDone ||= !settings.theater || applyTheater();
      qualityDone ||= settings.quality === "auto" || applyQuality(videoId, settings.quality);
      attempts++;
      if ((theaterDone && qualityDone) || attempts >= MAX_SETUP_ATTEMPTS) clearInterval(setupTimer);
    }, SETUP_INTERVAL_MS);
  }

  function onNavigate() {
    redirectShortsPage();
    setUpVideo();
  }

  window.addEventListener("click", onClick, true);
  document.addEventListener("dark-tube-settings", redirectShortsPage);
  document.addEventListener("yt-navigate-finish", onNavigate);
  onNavigate();
})();

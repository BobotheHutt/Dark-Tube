// Runs inside YouTube's own page context, because the player controls and
// YouTube's in-page navigation can't be reached from a normal content script.
// Settings arrive from youtube.js through a data attribute on <html>.
(() => {
  const QUALITIES = ["highres", "hd2880", "hd2160", "hd1440", "hd1080", "hd720", "large", "medium", "small", "tiny"];
  const settings = () => {
    try { return JSON.parse(document.documentElement.dataset.ytxSettings); } catch { return null; }
  };
  const shortsId = (path) => (/^\/shorts\/([\w-]{11})/.exec(path) || [])[1];
  const watchUrl = (id) => "/watch?v=" + id;

  // --- Shorts open in the normal player ---
  function redirectShortsPage() {
    const id = shortsId(location.pathname);
    if (id && settings()?.convertShorts) location.replace(watchUrl(id));
  }

  window.addEventListener("click", (e) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    if (!settings()?.convertShorts || !(e.target instanceof Element)) return;
    const link = e.target.closest('a[href*="/shorts/"]');
    const id = link && shortsId(new URL(link.href, location.href).pathname);
    if (!id) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    // Ask YouTube to navigate without a full reload; do a normal load if it doesn't.
    document.querySelector("ytd-app")?.dispatchEvent(new CustomEvent("yt-navigate", {
      bubbles: true, composed: true,
      detail: { endpoint: {
        commandMetadata: { webCommandMetadata: { url: watchUrl(id), webPageType: "WEB_PAGE_TYPE_WATCH", rootVe: 3832 } },
        watchEndpoint: { videoId: id }
      } }
    }));
    setTimeout(() => {
      if (new URLSearchParams(location.search).get("v") !== id) location.assign(watchUrl(id));
    }, 1000);
  }, true);

  // --- Quality and theater mode, applied once per video so manual changes stick ---
  let timer;
  let lastId;
  function setUpVideo() {
    const id = location.pathname === "/watch" && new URLSearchParams(location.search).get("v");
    if (id === lastId) return;
    lastId = id;
    clearInterval(timer);
    if (!id) return;
    let qualityDone = false, theaterDone = false, tries = 0;
    const started = timer = setInterval(() => {
      if (document.hidden) return;
      const s = settings();
      if (!s) return;
      if (!theaterDone) theaterDone = !s.theater || applyTheater();
      if (!qualityDone) qualityDone = s.quality === "auto" || applyQuality(id, s.quality);
      if ((qualityDone && theaterDone) || ++tries > 600) clearInterval(started);
    }, 300);
  }

  function applyTheater() {
    const page = document.querySelector("ytd-watch-flexy");
    const button = document.querySelector("#movie_player .ytp-size-button");
    if (!page || !button) return false;
    if (page.hasAttribute("theater") || document.fullscreenElement) return true;
    button.click();
    return page.hasAttribute("theater");
  }

  function applyQuality(id, wanted) {
    const player = document.getElementById("movie_player");
    if (!player?.getAvailableQualityLevels || player.classList.contains("ad-showing")) return false;
    if (player.getVideoData?.().video_id !== id) return false;
    const levels = player.getAvailableQualityLevels().filter((q) => QUALITIES.includes(q));
    if (!levels.length) return false;
    // Best level that isn't above the chosen one, or the lowest there is.
    const best = levels.find((q) => QUALITIES.indexOf(q) >= QUALITIES.indexOf(wanted)) || levels[levels.length - 1];
    // "1080p Premium" shares its level with plain 1080p and is only told apart by its format.
    const premium = player.getAvailableQualityData?.()
      .find((q) => q.quality === best && q.isPlayable && /premium/i.test(q.qualityLabel));
    if (premium?.formatId) player.setPlaybackQualityRange(best, best, premium.formatId);
    else player.setPlaybackQualityRange(best, best);
    return true;
  }

  // Tell youtube.js which account YouTube is using, so the import opens the same one.
  function shareAccount() {
    const get = (name) => window.ytcfg?.get?.(name);
    if (!get("LOGGED_IN")) return;
    document.documentElement.dataset.ytxAccount = JSON.stringify({
      index: String(get("SESSION_INDEX") ?? "0"), brand: String(get("DELEGATED_SESSION_ID") || "")
    });
    document.dispatchEvent(new Event("ytx-account"));
  }
  document.addEventListener("DOMContentLoaded", shareAccount);

  function onPage() { redirectShortsPage(); setUpVideo(); }
  document.addEventListener("ytx-settings", redirectShortsPage);
  document.addEventListener("yt-navigate-finish", onPage);
  onPage();
})();

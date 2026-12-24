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

  // --- YouTube's own "Don't recommend channel" ---
  // YouTube attaches a one-use token to that menu item, mostly on the home page and in
  // the Shorts player. Remember the ones it sends so the video page can use them too.
  const LABEL = /don.t recommend (this )?channel/i;
  const STORE = "darkTubeTokens";
  const cookie = (name) => (new RegExp("(?:^|; )" + name + "=([^;]+)").exec(document.cookie) || [])[1];
  const cfg = (name) => window.ytcfg?.get?.(name);

  function findKey(node, key) {
    if (!node || typeof node !== "object") return undefined;
    if (typeof node[key] === "string") return node[key];
    for (const child of Object.values(node)) {
      const hit = findKey(child, key);
      if (hit) return hit;
    }
  }
  // Calls found(videoId, { token, undo }) for every "Don't recommend channel" item in the data.
  function eachToken(node, found, videoId) {
    if (!node || typeof node !== "object") return;
    videoId = [node.contentId, node.videoId].find((v) => typeof v === "string") || videoId;
    for (const key of ["listItemViewModel", "menuServiceItemRenderer"]) {
      const item = node[key];
      if (!item || !LABEL.test(JSON.stringify(item.title || item.text || ""))) continue;
      const token = findKey(item, "feedbackToken");
      if (token) found(videoId, { token, undo: findKey(item, "undoToken") });
    }
    for (const child of Object.values(node)) eachToken(child, found, videoId);
  }
  function savedTokens() {
    try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; }
  }
  function remember(data) {
    try {
      const fresh = {};
      eachToken(data, (id, t) => { if (id) fresh[id] = t; });
      if (!Object.keys(fresh).length) return;
      const all = Object.entries({ ...savedTokens(), ...fresh }).slice(-300);
      localStorage.setItem(STORE, JSON.stringify(Object.fromEntries(all)));
    } catch { /* never get in YouTube's way */ }
  }
  const pageFetch = window.fetch;
  window.fetch = function (...args) {
    const result = pageFetch.apply(this, args);
    const url = String(args[0]?.url || args[0]);
    if (/\/youtubei\/v1\/(browse|next)\b/.test(url)) {
      result.then((r) => r.clone().json()).then(remember).catch(() => {});
    }
    return result;
  };
  document.addEventListener("DOMContentLoaded", () => remember(window.ytInitialData));

  // Same kind of signed-in request YouTube's own page makes, for the account in use.
  async function callYouTube(path, body) {
    const secret = cookie("SAPISID") || cookie("__Secure-3PAPISID");
    if (!cfg("LOGGED_IN") || !secret) throw new Error("signed-out");
    const now = Math.floor(Date.now() / 1000);
    const bytes = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(`${now} ${secret} ${location.origin}`));
    const hash = [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
    const headers = {
      "Content-Type": "application/json",
      "Authorization": `SAPISIDHASH ${now}_${hash}`,
      "X-Origin": location.origin,
      "X-Goog-AuthUser": String(cfg("SESSION_INDEX") ?? "0")
    };
    if (cfg("DELEGATED_SESSION_ID")) headers["X-Goog-PageId"] = String(cfg("DELEGATED_SESSION_ID"));
    const res = await pageFetch(`/youtubei/v1/${path}?prettyPrint=false`, {
      method: "POST", headers, body: JSON.stringify({ context: cfg("INNERTUBE_CONTEXT"), ...body })
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.json();
  }

  // The Shorts player offers the option. `mustMention` makes sure it's the right channel or video.
  async function shortsToken(videoId, mustMention) {
    const data = await callYouTube("reel/reel_item_watch", { playerRequest: { videoId }, disablePlayerResponse: true });
    if (!JSON.stringify(data).includes(mustMention)) return null;
    let hit = null;
    eachToken(data, (_, t) => { hit ??= t; });
    return hit;
  }
  function channelIdOf(videoId) {
    const details = document.getElementById("movie_player")?.getPlayerResponse?.()?.videoDetails;
    return details?.videoId === videoId ? details.channelId : undefined;
  }
  async function findToken(videoId, channelId) {
    const direct = await shortsToken(videoId, channelId || videoId).catch((e) => {
      if (e.message === "signed-out") throw e;
      return null;
    });
    if (direct || !channelId) return direct;
    // A regular video with no token of its own: use one of the same channel's Shorts.
    const html = await (await pageFetch(`/channel/${channelId}/shorts`)).text();
    const short = /"\/shorts\/([\w-]{11})"/.exec(html);
    return short ? shortsToken(short[1], channelId) : null;
  }
  // YouTube answers whether it accepted the feedback, so success is never assumed.
  async function sendFeedback(token) {
    const data = await callYouTube("feedback", { feedbackTokens: [token], isFeedbackTokenUnencrypted: false, shouldMerge: false });
    return data.feedbackResponses?.[0]?.isProcessed === true;
  }
  document.addEventListener("ytx-request", async (e) => {
    const { n, videoId, undo, identify } = JSON.parse(e.detail);
    const reply = { n, ok: false };
    try {
      if (identify) {
        Object.assign(reply, { ok: true, channelId: channelIdOf(identify) });
      } else if (undo) {
        reply.ok = await sendFeedback(undo);
      } else {
        reply.channelId = channelIdOf(videoId);
        // A remembered token can be stale (or from another account), so fall back to a fresh one.
        let used = savedTokens()[videoId];
        reply.ok = !!used && await sendFeedback(used.token).catch(() => false);
        if (!reply.ok) {
          used = await findToken(videoId, reply.channelId);
          if (used) reply.ok = await sendFeedback(used.token);
          else reply.reason = "none";
        }
        if (reply.ok) reply.undo = used.undo;
        const rest = savedTokens();
        delete rest[videoId];
        localStorage.setItem(STORE, JSON.stringify(rest));
      }
    } catch (err) {
      reply.reason = err.message;
    }
    document.dispatchEvent(new CustomEvent("ytx-reply", { detail: JSON.stringify(reply) }));
  });

  function onPage() { redirectShortsPage(); setUpVideo(); }
  document.addEventListener("ytx-settings", redirectShortsPage);
  document.addEventListener("yt-navigate-finish", onPage);
  onPage();
})();

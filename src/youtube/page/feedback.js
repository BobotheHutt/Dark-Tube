// Sends YouTube's own "Don't recommend channel" feedback.
// Runs inside YouTube's own page, where the signed-in account's details can be reached.
//
// YouTube attaches a feedback token to each "Don't recommend channel" menu item. It only
// includes that item in some places, mostly the home page and the Shorts player, so this
// remembers the tokens it sees and can look one up through the Shorts player.
(() => {
  const MENU_LABEL = /don.t recommend (this )?channel/i;
  const TOKENS_KEY = "darkTubeTokens";
  const MAX_SAVED_TOKENS = 300;

  const originalFetch = window.fetch;
  const getConfig = (name) => window.ytcfg?.get?.(name);
  const getCookie = (name) => document.cookie.match(`(?:^|; )${name}=([^;]+)`)?.[1];

  // --- Finding tokens in YouTube's data ---

  // Finds the first string stored under `key`, at any depth.
  function findString(node, key) {
    if (!node || typeof node !== "object") return undefined;
    if (typeof node[key] === "string") return node[key];
    for (const child of Object.values(node)) {
      const match = findString(child, key);
      if (match) return match;
    }
    return undefined;
  }

  // Lists every "Don't recommend channel" menu item as { videoId, token, undoToken }.
  function findMenuItems(node, videoId, items = []) {
    if (!node || typeof node !== "object") return items;
    const ownVideoId = [node.contentId, node.videoId].find((id) => typeof id === "string") ?? videoId;

    for (const item of [node.listItemViewModel, node.menuServiceItemRenderer]) {
      const label = JSON.stringify(item?.title ?? item?.text ?? "");
      const token = MENU_LABEL.test(label) && findString(item, "feedbackToken");
      if (token) items.push({ videoId: ownVideoId, token, undoToken: findString(item, "undoToken") });
    }
    for (const child of Object.values(node)) findMenuItems(child, ownVideoId, items);
    return items;
  }

  // --- Remembering tokens ---

  function getSavedTokens() {
    try {
      return new Map(JSON.parse(localStorage.getItem(TOKENS_KEY)));
    } catch {
      return new Map(); // unreadable or saved by an older version
    }
  }

  function saveTokens(tokens) {
    const newest = [...tokens].slice(-MAX_SAVED_TOKENS);
    localStorage.setItem(TOKENS_KEY, JSON.stringify(newest));
  }

  function rememberTokens(data) {
    const items = findMenuItems(data).filter((item) => item.videoId);
    if (items.length === 0) return;
    const tokens = getSavedTokens();
    for (const { videoId, token, undoToken } of items) {
      tokens.delete(videoId); // so that it moves to the newest end
      tokens.set(videoId, { token, undoToken });
    }
    saveTokens(tokens);
  }

  function forgetToken(videoId) {
    const tokens = getSavedTokens();
    if (tokens.delete(videoId)) saveTokens(tokens);
  }

  async function readResponse(responsePromise) {
    try {
      const response = await responsePromise;
      rememberTokens(await response.clone().json());
    } catch {
      // Nothing to learn from this response. YouTube handles its own errors.
    }
  }

  // Watches the video lists YouTube loads, without changing them.
  window.fetch = function (...args) {
    const responsePromise = originalFetch.apply(this, args);
    const url = String(args[0]?.url ?? args[0]);
    if (/\/youtubei\/v1\/(browse|next)\b/.test(url)) readResponse(responsePromise);
    return responsePromise;
  };

  // --- Talking to YouTube ---

  class SignedOutError extends Error {}

  async function sha1(text) {
    const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(text));
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  // Makes the same kind of signed-in request YouTube's page makes, for the account in use.
  async function callYouTube(endpoint, body) {
    const secret = getCookie("SAPISID") ?? getCookie("__Secure-3PAPISID");
    if (!getConfig("LOGGED_IN") || !secret) throw new SignedOutError();

    const timestamp = Math.floor(Date.now() / 1000);
    const headers = {
      "Content-Type": "application/json",
      "Authorization": `SAPISIDHASH ${timestamp}_${await sha1(`${timestamp} ${secret} ${location.origin}`)}`,
      "X-Origin": location.origin,
      "X-Goog-AuthUser": String(getConfig("SESSION_INDEX") ?? "0")
    };
    const brandAccount = getConfig("DELEGATED_SESSION_ID");
    if (brandAccount) headers["X-Goog-PageId"] = String(brandAccount);

    const response = await originalFetch(`/youtubei/v1/${endpoint}?prettyPrint=false`, {
      method: "POST",
      headers,
      body: JSON.stringify({ context: getConfig("INNERTUBE_CONTEXT"), ...body })
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }

  // Resolves to whether YouTube says it accepted the feedback.
  async function sendFeedback(token) {
    const result = await callYouTube("feedback", {
      feedbackTokens: [token],
      isFeedbackTokenUnencrypted: false,
      shouldMerge: false
    });
    return result.feedbackResponses?.[0]?.isProcessed === true;
  }

  // Gets the menu item from the Shorts player. `expectedId` is the video or channel ID that
  // must appear in the answer, so that feedback never goes to the wrong channel.
  async function getShortsMenuItem(videoId, expectedId) {
    const data = await callYouTube("reel/reel_item_watch", {
      playerRequest: { videoId },
      disablePlayerResponse: true
    });
    return JSON.stringify(data).includes(expectedId) ? findMenuItems(data)[0] : undefined;
  }

  async function findShortByChannel(channelId) {
    const response = await originalFetch(`/channel/${channelId}/shorts`);
    return (await response.text()).match(/"\/shorts\/([\w-]{11})"/)?.[1];
  }

  async function fetchMenuItem(videoId, channelId) {
    try {
      const item = await getShortsMenuItem(videoId, channelId ?? videoId);
      if (item) return item;
    } catch (error) {
      if (error instanceof SignedOutError) throw error;
      // Regular videos may not work in the Shorts player. Try one of the channel's Shorts.
    }
    const shortId = channelId && await findShortByChannel(channelId);
    return shortId ? getShortsMenuItem(shortId, channelId) : undefined;
  }

  // --- Requests from page-bridge.js ---

  function getChannelId(videoId) {
    const details = document.getElementById("movie_player")?.getPlayerResponse?.()?.videoDetails;
    return details?.videoId === videoId ? details.channelId : undefined;
  }

  async function dismissChannel(videoId) {
    const channelId = getChannelId(videoId);

    const saved = getSavedTokens().get(videoId);
    if (saved) {
      forgetToken(videoId);
      // It can be out of date or from another account. If so, get a fresh one below.
      const accepted = await sendFeedback(saved.token).catch(() => false);
      if (accepted) return { ok: true, channelId, undoToken: saved.undoToken };
    }

    const item = await fetchMenuItem(videoId, channelId);
    if (!item) return { ok: false, reason: "unavailable" };
    return { ok: await sendFeedback(item.token), channelId, undoToken: item.undoToken };
  }

  const ACTIONS = {
    identify: ({ videoId }) => ({ ok: true, channelId: getChannelId(videoId) }),
    dismiss: ({ videoId }) => dismissChannel(videoId),
    undo: async ({ undoToken }) => ({ ok: await sendFeedback(undoToken) })
  };

  document.addEventListener("dark-tube-request", async (event) => {
    const { requestId, action, ...params } = JSON.parse(event.detail);
    let result;
    try {
      result = await ACTIONS[action](params);
    } catch (error) {
      result = { ok: false, reason: error instanceof SignedOutError ? "signed-out" : error.message };
    }
    document.dispatchEvent(new CustomEvent("dark-tube-reply", {
      detail: JSON.stringify({ requestId, ...result })
    }));
  });

  function shareAccount() {
    if (!getConfig("LOGGED_IN")) return;
    document.dispatchEvent(new CustomEvent("dark-tube-account", {
      detail: JSON.stringify({
        index: String(getConfig("SESSION_INDEX") ?? "0"),
        brand: String(getConfig("DELEGATED_SESSION_ID") ?? "")
      })
    }));
  }

  document.addEventListener("DOMContentLoaded", () => {
    shareAccount();
    rememberTokens(window.ytInitialData);
  });
})();

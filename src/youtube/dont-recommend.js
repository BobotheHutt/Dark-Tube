// Adds "Don't recommend channel" where YouTube leaves it out: on the video page and
// on Shorts tiles. page/feedback.js sends the actual feedback to YouTube.

const VIDEO_BUTTON = "dark-tube-video-button";
const SHORT_BUTTON = "dark-tube-short-button";
const CHANNEL_LINK = "ytd-watch-metadata ytd-channel-name a[href]";
const REFRESH_DELAY_MS = 300;

let channels = [];

const currentVideoId = () => new URLSearchParams(location.search).get("v");

function shortIdIn(tile) {
  const link = tile.querySelector('a[href*="/shorts/"]');
  return link?.href.match(/\/shorts\/([\w-]{11})/)?.[1];
}

// --- Channel lookup ---

async function lookUpChannel(videoId) {
  const videoUrl = encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`);
  try {
    const response = await fetch(`/oembed?format=json&url=${videoUrl}`);
    if (!response.ok) return null; // for example, the video doesn't allow embedding
    const { author_url, author_name } = await response.json();
    return { key: channelKey(new URL(author_url).pathname), name: author_name };
  } catch {
    return null;
  }
}

function readChannelFromPage(videoId) {
  const link = document.querySelector(CHANNEL_LINK);
  if (!link || currentVideoId() !== videoId) return null;
  return { key: channelKey(new URL(link.href).pathname), name: link.textContent.trim() };
}

// --- Sending feedback ---

function failureMessage(reason, name) {
  switch (reason) {
    case "unavailable":
      return `YouTube doesn't offer "Don't recommend" for ${name} here. Nothing was sent.`;
    case "signed-out":
      return "Sign in to YouTube first. Nothing was sent.";
    default:
      return `YouTube didn't accept that for ${name}. ${reason ?? ""}`.trim();
  }
}

async function dontRecommend(videoId) {
  if (!videoId) {
    showToast("Couldn't tell which video this is.");
    return;
  }

  showToast("Telling YouTube…");
  const [found, reply] = await Promise.all([lookUpChannel(videoId), askPage("dismiss", { videoId })]);
  const channel = found ?? readChannelFromPage(videoId);
  const name = channel?.name ?? "this channel";

  if (!reply.ok) {
    showToast(failureMessage(reply.reason, name));
    return;
  }

  let undo;
  if (reply.undoToken) undo = () => undoDismissal(channel, reply.undoToken);
  showToast(`YouTube won't recommend ${name}`, undo);

  if (channel) {
    if (reply.channelId) channel.id = reply.channelId;
    channel.at = Date.now();
    await updateChannels((list) => [...list.filter((other) => !isSameChannel(other, channel)), channel]);
  }
}

async function undoDismissal(channel, undoToken) {
  const { ok } = await askPage("undo", { undoToken });
  if (ok && channel) {
    await updateChannels((list) => list.filter((other) => !isSameChannel(other, channel)));
  }
  showToast(ok ? "Undone" : "YouTube didn't accept the undo.");
}

// --- Buttons ---

function createButton(className, text, getVideoId) {
  const button = document.createElement("button");
  button.className = className;
  button.textContent = text;
  button.title = "Don't recommend channel";
  button.setAttribute("aria-label", "Don't recommend channel");
  button.addEventListener("click", async (event) => {
    event.preventDefault();
    event.stopPropagation();
    button.disabled = true;
    try {
      await dontRecommend(getVideoId());
    } finally {
      button.disabled = false;
    }
  });
  return button;
}

function setDismissed(button, dismissed) {
  const text = dismissed ? "Not recommended" : "Don't recommend";
  if (button.textContent === text) return; // changing it would trigger another refresh
  button.textContent = text;
  button.title = dismissed
    ? "You told YouTube not to recommend this channel. Click to send it again."
    : "Don't recommend channel";
  button.setAttribute("aria-label", dismissed ? "Not recommended" : "Don't recommend channel");
}

// The video on screen, with what is known about its channel so far.
let shown = {};

async function updateVideoButton() {
  const button = document.querySelector(`.${VIDEO_BUTTON}`);
  const videoId = currentVideoId();
  if (!button || !videoId) return;

  // Match the channel name's color so the text is readable in any theme.
  const channelLink = document.querySelector(CHANNEL_LINK);
  if (channelLink) button.style.color = getComputedStyle(channelLink).color;

  if (shown.videoId !== videoId) {
    shown = { videoId, lookup: lookUpChannel(videoId) };
    setDismissed(button, false);
  }
  const video = shown;
  video.channelId ??= (await askPage("identify", { videoId })).channelId;
  const channel = { ...(await video.lookup), id: video.channelId };
  if (shown !== video) return; // another video opened in the meantime

  setDismissed(button, channels.some((other) => isSameChannel(other, channel)));
}

function addButtons() {
  const owner = document.querySelector("ytd-watch-metadata #owner");
  if (owner && !document.querySelector(`.${VIDEO_BUTTON}`)) {
    owner.append(createButton(VIDEO_BUTTON, "Don't recommend", currentVideoId));
  }
  for (const tile of document.querySelectorAll("ytm-shorts-lockup-view-model")) {
    if (!tile.querySelector(`.${SHORT_BUTTON}`)) {
      tile.append(createButton(SHORT_BUTTON, "🚫", () => shortIdIn(tile)));
    }
  }
}

function removeButtons() {
  document.querySelectorAll(`.${VIDEO_BUTTON}, .${SHORT_BUTTON}`).forEach((button) => button.remove());
}

// --- Keeping up with the page ---
// YouTube builds and rebuilds its page constantly, so refresh shortly after any change.

let settings = null;
let refreshTimer = null;

function refresh() {
  refreshTimer = null;
  if (!settings) return;
  if (settings.blockButton) {
    addButtons();
    updateVideoButton();
  } else {
    removeButtons();
  }
}

function scheduleRefresh() {
  refreshTimer ??= setTimeout(refresh, REFRESH_DELAY_MS);
}

async function loadSettings() {
  settings = await getYouTubeSettings();
  scheduleRefresh();
}

async function start() {
  onYouTubeSettingsChanged(loadSettings);
  onChannelsChanged((list) => {
    channels = list;
    scheduleRefresh();
  });
  document.addEventListener("yt-navigate-finish", scheduleRefresh);
  new MutationObserver(scheduleRefresh).observe(document, { childList: true, subtree: true });
  // YouTube switches theme by changing this attribute.
  new MutationObserver(scheduleRefresh).observe(document.documentElement, { attributeFilter: ["dark"] });

  channels = await getChannels();
  await loadSettings();
}

start();

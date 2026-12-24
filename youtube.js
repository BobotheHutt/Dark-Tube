// Saves/loads YouTube settings, and adds "Don't recommend channel" where YouTube
// leaves it out: on the video page and on Shorts tiles.
const YT_DEFAULTS = { quality: "hd1080", theater: true, convertShorts: true, blockButton: true };
let ytSettings = null;
let scanTimer = null;

function loadSettings() {
  chrome.storage.local.get(["youtubeSettings"], (r) => {
    ytSettings = { ...YT_DEFAULTS, ...r.youtubeSettings };
    document.documentElement.dataset.ytxSettings = JSON.stringify(ytSettings);
    document.dispatchEvent(new Event("ytx-settings"));
    queueScan();
  });
}
chrome.storage.onChanged.addListener((c) => {
  if (c.youtubeSettings) loadSettings();
  if (c.blockedChannels) labelButton();
});

document.addEventListener("ytx-account", () => {
  try {
    const { index, brand } = JSON.parse(document.documentElement.dataset.ytxAccount);
    if (/^\d+$/.test(index) && /^\d*$/.test(brand)) chrome.storage.local.set({ youtubeAccount: { index, brand } });
  } catch { /* the import falls back to Google's default account */ }
});

// --- Asking YouTube not to recommend a channel (youtube-page.js talks to YouTube) ---
let requests = 0;
function askYouTube(request) {
  return new Promise((done) => {
    const n = ++requests;
    const listen = (e) => {
      const reply = JSON.parse(e.detail);
      if (reply.n !== n) return;
      document.removeEventListener("ytx-reply", listen);
      done(reply);
    };
    document.addEventListener("ytx-reply", listen);
    document.dispatchEvent(new CustomEvent("ytx-request", { detail: JSON.stringify({ n, ...request }) }));
  });
}

async function channelOf(videoId, readPage = true) {
  try {
    const video = encodeURIComponent("https://www.youtube.com/watch?v=" + videoId);
    const data = await (await fetch(`/oembed?format=json&url=${video}`)).json();
    return { key: decodeURIComponent(new URL(data.author_url).pathname).toLowerCase(), name: data.author_name };
  } catch {
    // Lookup fails for videos that don't allow embedding, so read the page instead.
    const link = document.querySelector("ytd-watch-metadata ytd-channel-name a[href]");
    if (!readPage || !link || new URLSearchParams(location.search).get("v") !== videoId) return null;
    return { key: decodeURIComponent(new URL(link.href).pathname).toLowerCase(), name: link.textContent.trim() };
  }
}

// The list is only a record for the "Not recommended" window. Nothing is filtered with it.
let saving = Promise.resolve();
function saveList(change) {
  saving = saving.then(async () => {
    const { blockedChannels = [] } = await chrome.storage.local.get(["blockedChannels"]);
    await chrome.storage.local.set({ blockedChannels: change(blockedChannels) });
  });
}

async function dontRecommend(videoId) {
  if (!videoId) return toast("Couldn't tell which video this is.");
  toast("Telling YouTube…");
  const [channel, reply] = await Promise.all([channelOf(videoId), askYouTube({ videoId })]);
  const name = channel?.name || "this channel";
  if (!reply.ok) {
    return toast(reply.reason === "none" ? `YouTube doesn't offer "Don't recommend" for ${name} here. Nothing was sent.`
      : reply.reason === "signed-out" ? "Sign in to YouTube first. Nothing was sent."
      : `YouTube didn't accept that for ${name}. ${reply.reason || ""}`);
  }
  const id = reply.channelId;
  const same = (c) => (id && c.id === id) || c.key === channel?.key;
  if (channel) saveList((list) => [...list.filter((c) => !same(c)), { ...channel, ...(id && { id }), at: Date.now() }]);
  toast(`YouTube won't recommend ${name}`, reply.undo && (async () => {
    const undone = await askYouTube({ undo: reply.undo });
    if (undone.ok && channel) saveList((list) => list.filter((c) => !same(c)));
    toast(undone.ok ? "Undone" : "YouTube didn't accept the undo.");
  }));
}
function toast(text, undo) {
  document.getElementById("ytx-toast")?.remove();
  const el = document.createElement("div");
  el.id = "ytx-toast";
  el.textContent = text;
  if (undo) {
    const b = document.createElement("button");
    b.textContent = "Undo";
    b.onclick = undo;
    el.append(b);
  }
  document.body.append(el);
  setTimeout(() => el.remove(), 6000);
}
function makeButton(className, text, getVideoId) {
  const b = document.createElement("button");
  b.className = className;
  b.textContent = text;
  b.title = "Don't recommend channel";
  b.setAttribute("aria-label", "Don't recommend channel");
  b.addEventListener("click", async (e) => {
    e.preventDefault();
    e.stopPropagation();
    b.disabled = true;
    await dontRecommend(getVideoId());
    b.disabled = false;
  });
  return b;
}

const currentVideo = () => new URLSearchParams(location.search).get("v");
const shortIn = (card) => (/\/shorts\/([\w-]{11})/.exec(card.querySelector('a[href*="/shorts/"]')?.href) || [])[1];

// Show "Not recommended" when this video's channel is already on the list.
let current = {};
async function labelButton() {
  const button = document.querySelector(".ytx-block-watch");
  const videoId = currentVideo();
  if (!button || !videoId) return;
  if (current.videoId !== videoId) {
    current = { videoId, channel: channelOf(videoId, false) };
    setLabel(button, false);
  }
  const video = current;
  video.id ??= (await askYouTube({ identify: videoId })).channelId;
  const channel = await video.channel;
  const { blockedChannels = [] } = await chrome.storage.local.get(["blockedChannels"]);
  if (current !== video) return; // moved on to another video
  setLabel(button, blockedChannels.some((c) => (video.id && c.id === video.id) || c.key === channel?.key));
}
function setLabel(button, done) {
  const text = done ? "Not recommended" : "Don't recommend";
  if (button.textContent === text) return;
  button.textContent = text;
  button.title = done ? "You told YouTube not to recommend this channel. Click to send it again." : "Don't recommend channel";
  button.setAttribute("aria-label", done ? "Not recommended" : "Don't recommend channel");
}

// --- Keeping the page up to date ---
function scan() {
  scanTimer = null;
  if (!ytSettings) return;
  const on = ytSettings.blockButton;

  const owner = document.querySelector("ytd-watch-metadata #owner");
  const ownerButton = document.querySelector(".ytx-block-watch");
  if (!on) document.querySelectorAll(".ytx-block-watch, .ytx-block-short").forEach((b) => b.remove());
  else if (owner && !ownerButton) owner.append(makeButton("ytx-block-watch", "Don't recommend", currentVideo));

  if (!on) return;
  // Match the channel name's color, so the text is readable in any theme.
  const name = document.querySelector("ytd-watch-metadata ytd-channel-name a[href]");
  const button = document.querySelector(".ytx-block-watch");
  if (name && button) button.style.color = getComputedStyle(name).color;
  labelButton();

  for (const card of document.querySelectorAll("ytm-shorts-lockup-view-model")) {
    if (!card.querySelector(".ytx-block-short")) {
      card.append(makeButton("ytx-block-short", "🚫", () => shortIn(card)));
    }
  }
}
function queueScan() {
  scanTimer ??= setTimeout(scan, 300);
}

loadSettings();
new MutationObserver(queueScan).observe(document, { childList: true, subtree: true });
document.addEventListener("yt-navigate-finish", queueScan);
new MutationObserver(queueScan).observe(document.documentElement, { attributes: true, attributeFilter: ["dark"] });

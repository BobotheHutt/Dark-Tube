// Saves/loads YouTube settings, and adds "Don't recommend channel" where YouTube
// leaves it out: on the video page and on Shorts tiles.
const YT_DEFAULTS = { quality: "hd1080", theater: true, convertShorts: true, blockButton: true };
const CARDS = "ytd-rich-item-renderer, yt-lockup-view-model, ytd-compact-video-renderer, ytm-shorts-lockup-view-model";
let ytSettings = null;
let blocked = [];
let scanTimer = null;

function loadSettings() {
  chrome.storage.local.get(["youtubeSettings", "blockedChannels"], (r) => {
    ytSettings = { ...YT_DEFAULTS, ...r.youtubeSettings };
    blocked = r.blockedChannels || [];
    document.documentElement.dataset.ytxSettings = JSON.stringify(ytSettings);
    document.dispatchEvent(new Event("ytx-settings"));
    queueScan();
  });
}
chrome.storage.onChanged.addListener((c) => {
  if (c.youtubeSettings || c.blockedChannels) loadSettings();
});

document.addEventListener("ytx-account", () => {
  try {
    const { index, brand } = JSON.parse(document.documentElement.dataset.ytxAccount);
    if (/^\d+$/.test(index) && /^\d*$/.test(brand)) chrome.storage.local.set({ youtubeAccount: { index, brand } });
  } catch { /* the import falls back to Google's default account */ }
});

// --- Finding out which channel a video belongs to ---
const channelKey = (url) => {
  const path = new URL(url, location.origin).pathname.replace(/\/$/, "");
  try { return decodeURIComponent(path).toLowerCase(); } catch { return path.toLowerCase(); }
};
const channelCache = new Map();
const waiting = [];
let running = 0;

function lookUpChannel(id) {
  if (!channelCache.has(id)) {
    channelCache.set(id, new Promise((done) => { waiting.push({ id, done }); runLookups(); }));
  }
  return channelCache.get(id);
}
async function runLookups() {
  if (running >= 4 || !waiting.length) return;
  running++;
  const { id, done } = waiting.shift();
  let channel = null;
  try {
    const video = encodeURIComponent("https://www.youtube.com/watch?v=" + id);
    const res = await fetch(`/oembed?format=json&url=${video}`);
    if (res.ok) {
      const data = await res.json();
      channel = { key: channelKey(data.author_url), name: data.author_name };
    }
  } catch { /* treated as unknown */ }
  done(channel);
  running--;
  runLookups();
}

function videoIn(card) {
  const link = card.querySelector('a[href*="/watch?v="], a[href*="/shorts/"]');
  if (!link) return null;
  const url = new URL(link.href, location.href);
  if (url.searchParams.has("list")) return null; // mixes and playlists
  return url.searchParams.get("v") || (/^\/shorts\/([\w-]{11})/.exec(url.pathname) || [])[1] || null;
}

// --- Blocking ---
let saving = Promise.resolve();
function saveBlocked(change) {
  saving = saving.then(async () => {
    const r = await chrome.storage.local.get(["blockedChannels"]);
    await chrome.storage.local.set({ blockedChannels: change(r.blockedChannels || []) });
  });
}

// Imported channels come with an ID (/channel/UC...), but YouTube shows videos under a
// handle (/@name). When the names match, look up the ID's handle once to be sure.
const handleCache = new Map();
function lookUpHandle(id) {
  if (!handleCache.has(id)) {
    handleCache.set(id, fetch("/channel/" + id).then((r) => r.text()).then((html) => {
      const m = /"vanityChannelUrl":("[^"]+")/.exec(html);
      return m && channelKey(JSON.parse(m[1]));
    }).catch(() => null));
  }
  return handleCache.get(id);
}
async function isBlocked(channel) {
  if (!channel) return false;
  if (blocked.some((c) => c.key === channel.key)) return true;
  for (const c of blocked.filter((c) => c.id && c.key.startsWith("/channel/") && c.name === channel.name)) {
    const handle = await lookUpHandle(c.id);
    if (handle?.startsWith("/@")) {
      saveBlocked((list) => list.filter((x) => x.key !== handle || x.id === c.id)
        .map((x) => (x.id === c.id ? { ...x, key: handle } : x)));
    }
    if (!handle || handle === channel.key) return true; // no handle found: trust the name
  }
  return false;
}
function blockChannel(channel) {
  if (!channel) return toast("Couldn't find this video's channel.");
  saveBlocked((list) => [...list.filter((c) => c.key !== channel.key), channel]);
  toast(`Won't recommend ${channel.name}`, () => {
    saveBlocked((list) => list.filter((c) => c.key !== channel.key));
  });
}
function toast(text, undo) {
  document.getElementById("ytx-toast")?.remove();
  const el = document.createElement("div");
  el.id = "ytx-toast";
  el.textContent = text;
  if (undo) {
    const b = document.createElement("button");
    b.textContent = "Undo";
    b.onclick = () => { undo(); el.remove(); };
    el.append(b);
  }
  document.body.append(el);
  setTimeout(() => el.remove(), 6000);
}
function makeButton(className, text, getChannel) {
  const b = document.createElement("button");
  b.className = className;
  b.textContent = text;
  b.title = "Don't recommend channel";
  b.setAttribute("aria-label", "Don't recommend channel");
  b.addEventListener("click", async (e) => {
    e.preventDefault();
    e.stopPropagation();
    blockChannel(await getChannel());
  });
  return b;
}

async function currentChannel() {
  const found = await lookUpChannel(new URLSearchParams(location.search).get("v"));
  if (found) return found;
  // Lookup fails for videos that don't allow embedding, so read the page instead.
  const link = document.querySelector("ytd-watch-metadata ytd-channel-name a[href]");
  return link ? { key: channelKey(link.href), name: link.textContent.trim() } : null;
}

// --- Keeping the page up to date ---
function scan() {
  scanTimer = null;
  if (!ytSettings) return;
  const on = ytSettings.blockButton;

  const owner = document.querySelector("ytd-watch-metadata #owner");
  const ownerButton = document.querySelector(".ytx-block-watch");
  if (!on) document.querySelectorAll(".ytx-block-watch, .ytx-block-short").forEach((b) => b.remove());
  else if (owner && !ownerButton) owner.append(makeButton("ytx-block-watch", "Don't recommend", currentChannel));

  // Only recommendations are hidden. Search, subscriptions and channel pages are left alone.
  const recommending = on && (location.pathname === "/" || location.pathname === "/watch");
  for (const card of document.querySelectorAll(CARDS)) {
    if (on && card.matches("ytm-shorts-lockup-view-model") && !card.querySelector(".ytx-block-short")) {
      card.append(makeButton("ytx-block-short", "🚫", () => lookUpChannel(videoIn(card))));
    }
    if (card.parentElement.closest(CARDS)) continue;
    checkCard(card, recommending && blocked.length > 0);
  }
}
async function checkCard(card, active) {
  const id = active && videoIn(card);
  if (!id) return card.removeAttribute("data-ytx-hidden");
  const link = card.querySelector('a[href^="/@"], a[href^="/channel/"]');
  const hide = (link && blocked.some((c) => c.key === channelKey(link.href))) || await isBlocked(await lookUpChannel(id));
  if (videoIn(card) !== id) return; // YouTube reused this tile for another video
  card.toggleAttribute("data-ytx-hidden", hide);
}
function queueScan() {
  scanTimer ??= setTimeout(scan, 300);
}

loadSettings();
new MutationObserver(queueScan).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ["href"] });
document.addEventListener("yt-navigate-finish", queueScan);

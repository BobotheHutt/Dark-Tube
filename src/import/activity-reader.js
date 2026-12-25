// Reads dismissed channels from Google's "YouTube feedback" activity page. An entry there
// is "Dismissed <channel link>" followed by its time, under a heading for the day.
// This relies on the page being in English.

const cleanText = (text) => text.replace(/open_in_new/g, "").replace(/\s+/g, " ").trim();

// Turns "Today", "Yesterday", "December 19" or "December 19, 2025" into that day's midnight.
function parseDay(text) {
  const now = new Date();
  const daysAgo = { Today: 0, Yesterday: 1 }[text];
  if (daysAgo !== undefined) return new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo);

  const match = text.match(/^([A-Z][a-z]+ \d{1,2})(?:, (\d{4}))?$/);
  if (!match) return null;
  const [, monthAndDay, year] = match;
  const day = new Date(`${monthAndDay}, ${year ?? now.getFullYear()}`);
  if (Number.isNaN(day.getTime())) return null;
  if (!year && day > now) day.setFullYear(day.getFullYear() - 1);
  return day;
}

// Turns "1:17 AM" into the number of milliseconds since midnight.
function parseTime(text) {
  const match = text.match(/^(\d{1,2}):(\d{2}) ([AP])M/);
  if (!match) return null;
  const [, hours, minutes, half] = match;
  const hours24 = (Number(hours) % 12) + (half === "P" ? 12 : 0);
  return (hours24 * 60 + Number(minutes)) * 60_000;
}

// Returns "/channel/UC..." or "/@handle" if the link goes to a channel.
function getChannelPath(link) {
  let url = new URL(link.href);
  if (/(^|\.)google\.com$/.test(url.hostname)) { // a redirect that carries the real address
    const target = url.searchParams.get("q") ?? url.searchParams.get("url");
    if (!URL.canParse(target)) return undefined;
    url = new URL(target);
  }
  return url.pathname.match(/^\/(channel\/[\w-]+|@[^/]+)/)?.[0];
}

// True for "Dismissed <channel>", but not for a channel named below a dismissed video.
function isDismissal(link, name) {
  let container = link.parentElement;
  for (let level = 0; level < 3 && container && cleanText(container.textContent) === name; level++) {
    container = container.parentElement;
  }
  return Boolean(container) && cleanText(container.textContent).startsWith(`Dismissed ${name}`);
}

function readChannel(link, day) {
  const path = getChannelPath(link);
  const name = cleanText(link.textContent);
  if (!path || !name || !isDismissal(link, name)) return null;

  const channel = { key: channelKey(path), name };
  if (path.startsWith("/channel/")) channel.id = path.slice("/channel/".length);
  if (day) channel.at = day.getTime();
  return channel;
}

// Adds the channels now on the page to `found`, by key. Returns the last YouTube link.
function readActivity(found, ignoredElement) {
  let day = null;
  let channel = null; // the entry being read, until its time comes up
  let lastLink = null;

  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const node = texts.currentNode;
    const text = cleanText(node.data);
    if (!text || ignoredElement.contains(node)) continue;

    const link = node.parentElement.closest('a[href*="youtube.com"]');
    if (link) {
      if (link === lastLink) continue; // more text inside the same link
      lastLink = link;
      channel = readChannel(link, day);
      // Newest entries come first, so keep the first one seen for each channel.
      if (channel && found.has(channel.key)) channel = null;
      if (channel) found.set(channel.key, channel);
      continue;
    }

    day = parseDay(text) ?? day;
    const time = parseTime(text);
    if (time !== null) {
      if (channel?.at) channel.at += time;
      channel = null;
    }
  }
  return lastLink;
}

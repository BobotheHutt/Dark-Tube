// The "Not recommended" window: a searchable, sortable view of the saved channels.

const ACTIVITY_URL = "https://myactivity.google.com/page?page=youtube_user_feedback";

const title = document.getElementById("title");
const search = document.getElementById("search");
const sort = document.getElementById("sort");
const list = document.getElementById("list");
const empty = document.getElementById("empty");

const byName = (a, b) => a.name.localeCompare(b.name);

// Channels without a date go last in either direction.
const byDate = (direction) => (a, b) => {
  if (a.at && b.at) return direction * (a.at - b.at) || byName(a, b);
  if (a.at || b.at) return a.at ? -1 : 1;
  return byName(a, b);
};

const SORT_ORDERS = {
  newest: byDate(-1),
  oldest: byDate(1),
  az: byName,
  za: (a, b) => byName(b, a)
};

let channels = [];

function channelUrl({ key, id }) {
  // Channel IDs are case-sensitive, and keys are lowercase.
  const path = id && key.startsWith("/channel/") ? `/channel/${id}` : key;
  return `https://www.youtube.com${path}`;
}

function createRow(channel) {
  const link = document.createElement("a");
  link.href = channelUrl(channel);
  link.target = "_blank";
  link.textContent = channel.name;

  const date = document.createElement("time");
  date.textContent = channel.at
    ? new Date(channel.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })
    : "No date";

  const row = document.createElement("div");
  row.className = "row";
  row.append(link, date);
  return row;
}

function render() {
  const query = search.value.trim().toLowerCase();
  const matches = channels
    .filter(({ name, key }) => name.toLowerCase().includes(query) || key.includes(query))
    .sort(SORT_ORDERS[sort.value]);

  title.textContent = `Not recommended (${channels.length})`;
  list.replaceChildren(...matches.map(createRow));
  empty.hidden = matches.length > 0;
  empty.textContent = channels.length > 0 ? "No channels match your search." : "No channels yet.";
}

function showChannels(newChannels) {
  channels = newChannels;
  render();
}

// Opens Google's activity page, where import.js adds the import button. Uses the account
// last imported from, or else the one YouTube is using.
async function openImport() {
  const { importUrl, youtubeAccount } = await chrome.storage.local.get(["importUrl", "youtubeAccount"]);
  const url = new URL(importUrl ?? ACTIVITY_URL);
  if (!importUrl && youtubeAccount) {
    url.searchParams.set("authuser", youtubeAccount.index);
    if (youtubeAccount.brand) url.searchParams.set("pageId", youtubeAccount.brand);
  }
  window.open(url);
}

search.addEventListener("input", render);
sort.addEventListener("change", render);
document.getElementById("import").addEventListener("click", openImport);
onChannelsChanged(showChannels);
getChannels().then(showChannels);

// Searchable record of the channels you told YouTube not to recommend.
const search = document.getElementById("search");
const sort = document.getElementById("sort");
let channels = [];

const byName = (a, b) => a.name.localeCompare(b.name);
// Channels without a date always go last.
const byDate = (direction) => (a, b) => (!a.at - !b.at) || direction * ((a.at || 0) - (b.at || 0)) || byName(a, b);
const SORTS = { newest: byDate(-1), oldest: byDate(1), az: byName, za: (a, b) => byName(b, a) };

function load() {
  chrome.storage.local.get(["blockedChannels"], (r) => {
    channels = r.blockedChannels || [];
    render();
  });
}

function render() {
  const text = search.value.trim().toLowerCase();
  const matches = channels.filter((c) => c.name.toLowerCase().includes(text) || c.key.includes(text)).sort(SORTS[sort.value]);
  document.getElementById("title").textContent = `Not recommended (${channels.length})`;
  const empty = document.getElementById("empty");
  empty.hidden = matches.length > 0;
  empty.textContent = channels.length ? "No channels match your search." : "No channels yet.";
  document.getElementById("list").replaceChildren(...matches.map((channel) => {
    const row = document.createElement("div");
    row.className = "row";
    const link = document.createElement("a");
    link.href = "https://www.youtube.com" + (channel.key.startsWith("/channel/") && channel.id ? "/channel/" + channel.id : channel.key);
    link.target = "_blank";
    link.textContent = channel.name;
    const date = document.createElement("span");
    date.textContent = channel.at ? new Date(channel.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "No date";
    row.append(link, date);
    return row;
  }));
}

document.getElementById("import").onclick = () => {
  // import.js adds the import button on this page.
  // Reopen the account last imported from, or else the one YouTube is using.
  chrome.storage.local.get(["importUrl", "youtubeAccount"], ({ importUrl, youtubeAccount: account }) => {
    const url = new URL("https://myactivity.google.com/page?page=youtube_user_feedback");
    if (account) url.searchParams.set("authuser", account.index);
    if (account?.brand) url.searchParams.set("pageId", account.brand);
    window.open(importUrl || url.href);
  });
};
search.addEventListener("input", render);
sort.addEventListener("change", render);
chrome.storage.onChanged.addListener((c) => { if (c.blockedChannels) load(); });
load();

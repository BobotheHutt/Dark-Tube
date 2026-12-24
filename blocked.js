// Searchable window listing the channels you chose not to be recommended.
const search = document.getElementById("search");
let channels = [];

function load() {
  chrome.storage.local.get(["blockedChannels"], (r) => {
    channels = (r.blockedChannels || []).sort((a, b) => a.name.localeCompare(b.name));
    render();
  });
}

function render() {
  const text = search.value.trim().toLowerCase();
  const matches = channels.filter((c) => c.name.toLowerCase().includes(text) || c.key.includes(text));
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
    const allow = document.createElement("button");
    allow.textContent = "Allow";
    allow.setAttribute("aria-label", `Allow ${channel.name}`);
    allow.onclick = () => chrome.storage.local.get(["blockedChannels"], (r) => {
      chrome.storage.local.set({ blockedChannels: (r.blockedChannels || []).filter((c) => c.key !== channel.key) });
    });
    row.append(link, allow);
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
chrome.storage.onChanged.addListener((c) => { if (c.blockedChannels) load(); });
load();

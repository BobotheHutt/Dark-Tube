// Adds an import button to Google's "YouTube feedback" activity page. It only reads
// and scrolls the page. It never clicks anything there, so nothing gets deleted.
(() => {
  if (new URLSearchParams(location.search).get("page") !== "youtube_user_feedback") return;

  const found = new Map(); // channel path -> { id, key, name }
  let running = false;
  const clean = (text) => text.replace(/open_in_new/g, "").replace(/\s+/g, " ").trim();

  // "Today", "Yesterday", "December 19" or "December 19, 2025" -> midnight that day
  function readDay(text) {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (text === "Today") return today;
    if (text === "Yesterday") return new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    if (!/^[A-Z][a-z]+ \d{1,2}(, \d{4})?$/.test(text)) return null;
    const hasYear = text.includes(",");
    const day = new Date(hasYear ? text : `${text}, ${now.getFullYear()}`);
    if (isNaN(day)) return null;
    if (!hasYear && day > now) day.setFullYear(day.getFullYear() - 1);
    return day;
  }

  function collect() {
    let last = null, day = null, entry = null;
    const seen = new Set();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = clean(walker.currentNode.data);
      if (!text || panel.contains(walker.currentNode)) continue;
      const link = walker.currentNode.parentElement.closest('a[href*="youtube.com"]');
      if (!link) {
        day = readDay(text) || day;
        const time = /^(\d{1,2}):(\d{2}) ([AP])M/.exec(text);
        if (time && entry && day) {
          entry.at = new Date(day).setHours((time[1] % 12) + (time[3] === "P" ? 12 : 0), +time[2]);
        }
        if (time) entry = null;
        continue;
      }
      if (seen.has(link)) continue;
      seen.add(link);
      last = link;
      entry = null;
      let url = new URL(link.href);
      if (/(^|\.)google\.com$/.test(url.hostname)) { // Google redirect link
        try { url = new URL(url.searchParams.get("q") || url.searchParams.get("url")); } catch { continue; }
      }
      const path = (/^\/(channel\/[\w-]+|@[^/]+)/.exec(url.pathname) || [])[0];
      const name = clean(link.textContent);
      if (!path || !name || found.has(path)) continue;
      // Only "Dismissed <channel>" entries, not the channel named under a dismissed video.
      let box = link.parentElement;
      for (let i = 0; i < 3 && box && clean(box.textContent) === name; i++) box = box.parentElement;
      if (!box || !clean(box.textContent).startsWith("Dismissed " + name)) continue;
      const id = path.startsWith("/channel/") ? path.slice(9) : undefined;
      let key = path;
      try { key = decodeURIComponent(path); } catch { /* keep as is */ }
      entry = { key: key.toLowerCase(), name, ...(id && { id }), ...(day && { at: day.getTime() }) };
      found.set(path, entry);
    }
    return last;
  }

  function loadMore(last) {
    window.scrollTo(0, document.documentElement.scrollHeight);
    for (let el = last; el; el = el.parentElement) {
      if (el.scrollHeight > el.clientHeight) el.scrollTop = el.scrollHeight;
    }
  }

  async function run() {
    running = true;
    chrome.storage.local.set({ importUrl: location.href }); // open this same account next time
    button.textContent = "Stop and save";
    // Keep scrolling until nothing new has loaded for about 6 seconds.
    let quiet = 0, before = "";
    while (running && quiet < 12) {
      const last = collect();
      status.textContent = `Reading your list… ${found.size} channels so far`;
      loadMore(last);
      await new Promise((r) => setTimeout(r, 500));
      const now = found.size + ":" + document.querySelectorAll("a").length + ":" + document.documentElement.scrollHeight;
      quiet = now === before ? quiet + 1 : 0;
      before = now;
    }
    collect();
    running = false;
    const { blockedChannels = [] } = await chrome.storage.local.get(["blockedChannels"]);
    const list = [...blockedChannels];
    let added = 0;
    for (const c of found.values()) {
      const i = list.findIndex((x) => (c.id && x.id === c.id) || x.key === c.key || (!x.id && x.name === c.name));
      if (i < 0) { list.push(c); added++; } else list[i] = { ...list[i], ...c, at: c.at || list[i].at };
    }
    await chrome.storage.local.set({ blockedChannels: list });
    status.textContent = found.size
      ? `Found ${found.size} channels, ${added} new. You can close this tab.`
      : "No dismissed channels found on this page.";
    button.textContent = "Import again";
  }

  const panel = document.createElement("div");
  panel.style.cssText = "position:fixed;right:24px;bottom:24px;z-index:99999;width:260px;padding:16px;border-radius:12px;background:#1a1a1e;color:#fff;font:14px Roboto,Arial,sans-serif;box-shadow:0 4px 20px rgba(0,0,0,.6)";
  const status = document.createElement("div");
  status.id = "dark-tube-status";
  status.textContent = "Copy your dismissed channels into Dark Tube.";
  // Show whose list this is, so the wrong account is obvious before importing.
  const account = document.createElement("div");
  account.id = "dark-tube-account";
  account.style.cssText = "margin-top:8px;font-weight:500;overflow-wrap:anywhere";
  function showAccount() {
    const label = document.querySelector('a[aria-label^="Google Account:"], button[aria-label^="Google Account:"]')?.getAttribute("aria-label");
    const text = label ? "Account: " + clean(label.slice("Google Account:".length)) : "Check that the right account is selected at the top.";
    if (account.textContent !== text) account.textContent = text;
  }
  setInterval(showAccount, 1000);
  showAccount();
  const button = document.createElement("button");
  button.id = "dark-tube-import";
  button.textContent = "Import to Dark Tube";
  button.style.cssText = "width:100%;margin-top:12px;padding:10px;border:0;border-radius:8px;background:#007aff;color:#fff;font:inherit;cursor:pointer";
  button.onclick = () => { if (running) running = false; else run(); };
  panel.append(status, account, button);
  const show = () => document.body.append(panel);
  if (document.body) show(); else document.addEventListener("DOMContentLoaded", show);
})();

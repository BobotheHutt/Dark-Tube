// Adds an import button to Google's "YouTube feedback" activity page. It only reads and
// scrolls the page. It never clicks anything there, so nothing gets deleted.
(() => {
  if (new URLSearchParams(location.search).get("page") !== "youtube_user_feedback") return;

  const ACCOUNT_LABEL = "Google Account:";
  const SCROLL_INTERVAL_MS = 500;
  const MAX_IDLE_ROUNDS = 12; // about 6 seconds without anything new

  const panel = document.createElement("div");
  panel.id = "dark-tube-panel";
  const status = document.createElement("div");
  status.id = "dark-tube-status";
  status.textContent = "Copy your dismissed channels into Dark Tube.";
  const account = document.createElement("div");
  account.id = "dark-tube-account";
  const button = document.createElement("button");
  button.id = "dark-tube-import";
  button.textContent = "Import to Dark Tube";
  panel.append(status, account, button);

  // Shows whose list this is, so the wrong account is obvious before importing.
  function showAccount() {
    const label = document.querySelector(`[aria-label^="${ACCOUNT_LABEL}"]`)?.getAttribute("aria-label");
    account.textContent = label
      ? `Account: ${cleanText(label.slice(ACCOUNT_LABEL.length))}`
      : "Check that the right account is selected at the top.";
  }

  // Scrolls everything around the last entry to its end, which makes Google load more.
  function scrollToEnd(lastLink) {
    window.scrollTo(0, document.documentElement.scrollHeight);
    for (let element = lastLink; element; element = element.parentElement) {
      element.scrollTop = element.scrollHeight;
    }
  }

  // Adds the found channels to the saved list, and returns how many were new.
  async function saveChannels(found) {
    let added = 0;
    await updateChannels((saved) => {
      const list = [...saved];
      for (const channel of found) {
        const index = list.findIndex((other) => isSameChannel(other, channel)
          || (!other.id && other.name === channel.name)); // saved before its ID was known
        if (index === -1) {
          list.push(channel);
          added++;
        } else {
          list[index] = { ...list[index], ...channel };
        }
      }
      return list;
    });
    return added;
  }

  let running = false;

  async function runImport() {
    running = true;
    button.textContent = "Stop and save";
    chrome.storage.local.set({ importUrl: location.href }); // opens this same account next time

    const found = new Map();
    let idleRounds = 0;
    let previousSize = "";
    while (running && idleRounds < MAX_IDLE_ROUNDS) {
      const lastLink = readActivity(found, panel);
      status.textContent = `Reading your list… ${found.size} channels so far`;
      scrollToEnd(lastLink);
      await new Promise((resolve) => setTimeout(resolve, SCROLL_INTERVAL_MS));

      const size = `${found.size} ${document.links.length}`;
      idleRounds = size === previousSize ? idleRounds + 1 : 0;
      previousSize = size;
    }
    readActivity(found, panel);

    const added = await saveChannels(found.values());
    status.textContent = found.size > 0
      ? `Found ${found.size} channels, ${added} new. You can close this tab.`
      : "No dismissed channels found on this page.";
    button.textContent = "Import again";
    running = false;
  }

  button.addEventListener("click", () => {
    if (running) {
      running = false;
    } else {
      runImport();
    }
  });

  document.body.append(panel);
  showAccount();
  setInterval(showAccount, 1000); // the page fills in the account after loading
})();

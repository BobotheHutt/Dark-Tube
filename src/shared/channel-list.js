// The record of channels YouTube was told not to recommend. It is only a record:
// YouTube does the actual filtering.
//
// A channel looks like { key, name, id?, at? }:
//   key   lowercase path, "/@handle" or "/channel/uc..."
//   id    YouTube's channel ID ("UC..."), when known
//   at    when it was dismissed, in milliseconds, when known
//
// The storage key is from an early version. Renaming it would lose saved lists.
const CHANNELS_KEY = "blockedChannels";

async function getChannels() {
  const saved = await chrome.storage.local.get(CHANNELS_KEY);
  return saved[CHANNELS_KEY] ?? [];
}

// Updates run one at a time so that quick clicks can't overwrite each other.
let lastUpdate = Promise.resolve();
function updateChannels(change) {
  const update = lastUpdate.then(async () => {
    await chrome.storage.local.set({ [CHANNELS_KEY]: change(await getChannels()) });
  });
  lastUpdate = update.catch(() => {});
  return update;
}

function onChannelsChanged(callback) {
  chrome.storage.onChanged.addListener((changes) => {
    if (changes[CHANNELS_KEY]) callback(changes[CHANNELS_KEY].newValue ?? []);
  });
}

function isSameChannel(a, b) {
  return a.key === b.key || (a.id !== undefined && a.id === b.id);
}

function channelKey(path) {
  try {
    return decodeURIComponent(path).toLowerCase();
  } catch {
    return path.toLowerCase(); // not valid percent-encoding, so use it as written
  }
}

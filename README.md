# Dark Tube

A personal browser extension for Brave (and other Chromium browsers).

## Dark mode
Turn dark mode on or off for any site from the popup. Each site is remembered.

## YouTube options
Shown in the popup while you're on youtube.com.

- **Quality**: default quality for every video, or the next best available (1080p Premium is preferred over 1080p when you have it)
- **Theater mode**: open videos in theater mode
- **Shorts as normal videos**: open Shorts in the regular player, with its fullscreen button
- **Don't recommend button**: on the video page and on Shorts tiles. Sends YouTube's own "Don't recommend channel" feedback for the account you're using, and tells you if YouTube didn't accept it.
- **Not recommended**: a searchable, sortable record of those channels. **Import from YouTube** opens your Google activity page, where a Dark Tube button copies in the ones already there. To remove one, delete it on that Google page.

## Install
1. Open `brave://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose this folder.

After changing files, click the reload arrow on the extension and refresh open tabs.

## Code layout
There is no build step. Everything in `src/` runs as written.

| Path | What it does |
| --- | --- |
| `dark-mode.js` | Dark mode on every site |
| `popup/` | The toolbar popup |
| `channels/` | The "Not recommended" window |
| `import/` | Reads dismissed channels from Google's activity page |
| `youtube/` | The "Don't recommend" buttons, and the bridge to the page scripts |
| `youtube/page/` | Scripts that run inside YouTube's own page: player settings and sending feedback |
| `shared/` | Saved settings and the channel list, used by several parts |

YouTube has no public way to do most of this, so a change on YouTube's side can break a feature. `youtube/page/` and the selectors in `youtube/dont-recommend.js` are the places to look first.

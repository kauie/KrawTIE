<h1 align="center"><img src="public/logo.svg" width="32" alt=""> KrawTIE</h1>

<p align="center">
  Read manga and manhwa in English. Translate Korean and Japanese speech bubbles offline.
</p>

<p align="center">
  <a href="https://github.com/kauie/KrawTIE/releases/latest"><img src="https://img.shields.io/github/v/release/kauie/KrawTIE?color=ff754d" alt="Latest release"></a>
  <a href="https://github.com/kauie/KrawTIE/releases"><img src="https://img.shields.io/github/downloads/kauie/KrawTIE/total?color=ffad80" alt="Total downloads"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-59636e" alt="MIT license"></a>
</p>

<p align="center"><img src="public/rail.svg" width="720" alt="A train crossing a bridge at sunset"></p>

<p align="center">
  <strong><a href="https://github.com/kauie/KrawTIE/releases/latest">Download the desktop ZIP</a></strong> ·
  <a href="#installation">Install</a> ·
  <a href="#shortcuts">Shortcuts</a> ·
  <a href="https://github.com/kauie/KrawTIE/issues">Report a bug</a>
</p>

KrawTIE is a free, open-source browser extension. Open a comic and press **Alt+Q** to translate the dialogue on screen. Hold **Alt** to see the original.

## Installation

1. Download the desktop ZIP from [GitHub Releases](https://github.com/kauie/KrawTIE/releases/latest) and extract it to a folder you plan to keep.
2. Open your browser's extensions page and turn on **Developer mode**.
3. Click **Load unpacked** and select the folder containing `manifest.json`.

| Desktop browser | Extensions page |
| --- | --- |
| Brave | `brave://extensions` |
| Google Chrome | `chrome://extensions` |
| Microsoft Edge | `edge://extensions` |
| Opera GX | `opera://extensions` |

**Updating?** Extract the new ZIP into the same folder, then click **Reload** on the KrawTIE card and refresh your comic tabs. Keep the extension installed to retain your saved data.

Korean and Japanese come with the extension. For Chinese or a different output language, open **Settings → Languages**.

## Reading

<table>
<tr>
<td align="center" width="39%"><img src="docs/popup.png" width="280" alt="KrawTIE popup with language, speed and text size controls"></td>
<td width="61%">
<p><strong>Translate screen</strong> reads the visible part of the tab. Scroll to the next panel and press <kbd>Alt</kbd> + <kbd>Q</kbd> again.</p>
<p><strong>Auto-translate on scroll</strong> is off by default. Turn on KrawTIE in the comic tab, then enable this switch to keep reading hands-free.</p>
<p><strong>Entire chapter</strong> loads missing panels before translating. Keep the tab active. Use the on-page controls to pause or resume, or press <kbd>Esc</kbd> to cancel.</p>
<p>Turning KrawTIE off stops all readers, including those in other windows.</p>
</td>
</tr>
</table>

<details>
<summary>See a translated speech bubble</summary>

<p align="center"><img src="docs/overlay.png" width="480" alt="A sample Korean bubble translated to Let's meet again"></p>

</details>

## Shortcuts

| Default | Action |
| --- | --- |
| **Alt+Q** | Translate the visible screen |
| **Alt+T** | Start in this tab or stop all readers |
| **Alt+R** | Scan the screen again |
| **Alt+S** | Select an area to translate |
| Hold **Alt** | Show the original text |
| **Esc** | Cancel a chapter scan |

To change a shortcut or assign a missing one, open **Settings → Reading → Change shortcuts**.

Double-click a missed bubble to retry. Shift-click a translation to compare it with the original, or right-click to correct it.

## Performance

| Mode | How it works |
| --- | --- |
| Adaptive (default) | Balances speed and battery use. |
| Battery saver | Waits until you stop scrolling. |
| Maximum speed | Scans while you scroll. |
| Turbo | Reads ahead and runs scans in parallel when possible. Uses more CPU and memory. |

<details>
<summary>Chapter scanning and zoom</summary>

KrawTIE reads comic images directly when the site allows it. Otherwise, it scrolls through the chapter and takes temporary screenshots. Some sites unload panels as you scroll, so KrawTIE checks them again before capture.

In Turbo, **Automatic compact scanning** can zoom out to fit more panels on screen. KrawTIE rechecks uncertain text at 100% and restores your view when you finish or cancel. You can disable compact scanning under **Settings → Reading**.

If you change the zoom yourself, translations follow the panels as long as KrawTIE can still identify them. To resume an interrupted scan, choose **Entire chapter** again on the same page.

</details>

<details>
<summary>Reading preferences and glossary</summary>

Settings save automatically across tabs and windows in the same browser profile.

Under **Settings → Reading**, you can remember your place, mark uncertain text with dotted outlines or enable the **Performance monitor**. The monitor is off by default. It shows processing time, worker count and cache hits.

To keep character names consistent within a series, enter the same series name under **Reading** and **Dictionary**. Leave it blank for entries that apply everywhere.

</details>

## Privacy and saved data

Recognition and translation run on your device. KrawTIE never saves screenshots. It can reuse text and bubble positions from up to 160 image sections for seven days.

- **Settings → Languages → Clear** removes cached translations.
- **Settings → Reading → Clear reading positions** removes saved places.
- **Settings → Reading → Reset to defaults** restores preferences and the system theme. It keeps your language packs, glossary, corrections, cached translations, reading positions and shortcuts.

Made by [@kauie](https://github.com/kauie) · [MIT License](LICENSE)

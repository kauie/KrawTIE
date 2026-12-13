# KrawTIE

KrawTIE is a free, open-source desktop browser extension for reading manga and manhwa. Korean and Japanese translation into English works offline from the first page. Images and dialogue stay on your device.

[Download the desktop ZIP from GitHub Releases](https://github.com/kauie/KrawTIE/releases/latest)

## Installation

| Browser | Extensions page |
| --- | --- |
| Brave | `brave://extensions` |
| Google Chrome | `chrome://extensions` |
| Microsoft Edge | `edge://extensions` |
| Opera GX | `opera://extensions` |

1. Extract the desktop ZIP.
2. Open your browser’s extensions page and turn on **Developer mode**.
3. Click **Load unpacked** and select the folder containing `manifest.json`.

## Reading

Press **Alt+Q** or click **Translate screen** to translate the visible part of the active tab. Scroll to the next panel and press it again. You can change the shortcut at `brave://extensions/shortcuts` in Brave.

Use the **KrawTIE** switch to turn the reader on or off for this tab. **Auto-translate on scroll** is off by default. Turn it on for hands-free reading. **Alt+T** toggles the reader, **Alt+R** retries the visible screen and **Alt+S** selects an area.

**Entire chapter** loads missing panels before it starts translating. On sites that discard images as you scroll, it checks each panel again before capture. Pause or resume with the on-page controls. Press **Esc** to cancel.

Hold **Alt** to see the original text. Shift-click a translation to compare both versions or retry that bubble. Double-click a missed bubble to try again or right-click a translation to correct it.

To add Chinese or change the language you read in, open **Settings → Languages**.

## Performance

Choose **Turbo** in the popup for fast reading. It reads ahead, runs several scans at once on capable devices and checks uncertain text. It uses more CPU and memory. **Adaptive** is the default. **Maximum speed** scans while you scroll. **Battery saver** waits until you stop.

**Entire chapter** reads loaded images directly when the site allows it. Otherwise it scrolls through the page and takes screenshots. Keep the tab active. In Turbo, **Automatic compact scanning** temporarily zooms out to fit more panels into each screenshot. KrawTIE checks uncertain text at 100% and restores your view when the scan finishes or you cancel. You can turn this off under **Settings → Reading**.

You can zoom in or out after scanning. Translations follow the comic panels as long as KrawTIE can identify them. If you interrupt a scan, choose **Entire chapter** again to resume on the same page.

The **Performance monitor** is off by default, even in Turbo. Turn it on in **Settings → Reading** to see processing time, worker count and cache hits. You can also enable confidence markers and reading position memory there. Dotted outlines flag uncertain text recognition. For a series glossary, enter the same series name under **Reading** and **Dictionary**. Leave it blank for global entries.

KrawTIE can reuse translations for up to 160 image sections for seven days. It saves text and bubble positions locally. It never saves screenshots. To remove saved translations, open **Settings → Languages** and click **Clear**. You can clear reading positions separately under **Reading**.

Made by [@kauie](https://github.com/kauie). KrawTIE is available under the [MIT License](LICENSE).

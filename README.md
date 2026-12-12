# KrawTIE

KrawTIE is an open-source translator for manga and manhwa. It comes as a **desktop browser extension** and an **Android app**. Both translate Korean and Japanese into English offline. Your images and dialogue stay on your device.

[Download KrawTIE from GitHub Releases](https://github.com/kauie/KrawTIE/releases/latest)

| Platform | Choose this file under **Assets** |
| --- | --- |
| Android app (preview) | The `.apk` file |
| Desktop extension | The ZIP starting with `KrawTIE-Desktop` |

## Android app (preview)

Download the APK on your phone and open it to install KrawTIE. The app still needs testing on a physical device.

**Screenshots and chapters (Android 10+)**

Tap **Open images or chapter** and select a long screenshot or several images. KrawTIE scans them in sections. You can pause and resume the scan or tap a panel to see the original. You can also share a screenshot directly to KrawTIE.

**Live translation (Android 10+, starting with v0.0.2)**

Tap **Start live translation** and allow KrawTIE to display over other apps. Approve screen sharing, then open your comic in any app that allows screen capture and overlays. Scroll normally. Translation starts when the page settles.

- **Android 10–13, including Android 11** shares the entire screen. Other apps and notifications are visible to KrawTIE. Stop sharing before opening anything private.
- **Android 14 and newer** can share just your reader. Choose **One app** when available.

Tap the floating **K** to select a reading area, retry or pause. **Pause** leaves screen sharing active. Choose **Stop KrawTIE** to end it. Locking the phone or rotating the screen also ends the session.

## Desktop extension

| Browser | Extensions page |
| --- | --- |
| Brave | `brave://extensions` |
| Google Chrome | `chrome://extensions` |
| Microsoft Edge | `edge://extensions` |
| Opera GX | `opera://extensions` |

1. Extract the desktop ZIP.
2. Open your browser’s extensions page and turn on **Developer mode**.
3. Click **Load unpacked** and select the folder containing `manifest.json`.

Open a comic, click KrawTIE and choose **Start translating**. Scroll to read or select **Entire chapter** to scan the current page. You can pause and resume a scan. Press **Esc** to cancel it.

Hold **Alt** to see the original text. Double-click a missed bubble to try again or right-click a translation to correct it.

To add Chinese or change the language you read in, open **Settings → Languages**.

## Performance

Both versions offer **Adaptive** for everyday reading, **Battery saver** for longer sessions and **Maximum speed** for faster scans.

Made by [@kauie](https://github.com/kauie). KrawTIE is available under the [MIT License](LICENSE).

# KrawTIE for Android (preview)

Install the KrawTIE Android APK on Android 10 or newer. Keep Android System WebView up to date.

Take a screenshot in your reader. Tap **Share**, then **KrawTIE**, or open the app and tap **Open images or chapter**. Select one long screenshot or several images. KrawTIE scans them in sections and lets you pause and resume. Tap the panel to see the original. Korean and Japanese translate to English offline.

For live translation on Android 10 or newer, tap **Start live translation**. Allow display over other apps and approve screen sharing. Open your reader, then pause briefly after scrolling. Some apps block screen capture or overlays.

Android 10–13 shares your entire screen, including notifications. On Android 14 and newer, choose **One app** when available. Stop sharing before you open anything private. Selecting a reading area limits text recognition, but Android still shares the screen you approved.

Tap the floating **K** to pause, retry or change speed. Choose **Select area** and drag around the reading area. Tap instead of dragging to clear it. Pausing leaves screen sharing active. **Stop KrawTIE**, locking the phone or rotating the screen ends the session. You can also stop from the notification if notifications are enabled.

The APK is a locally signed preview. The sample panels passed in a mobile browser simulation. Android installation, screen sharing and overlay placement still need testing on a phone.

## Build on Windows

Use JDK 17, Android SDK Platform 36 and Build Tools 36.0.0. Set ANDROID_HOME to the SDK folder. Run `npm ci` and `npm run release` from the source root. The APK and local preview key are in android/build. Use your own signing key before distributing the app.

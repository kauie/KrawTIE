# KrawTIE for Android (preview)

Install the KrawTIE Android APK on Android 10 or newer. Keep Android System WebView up to date.

Take a screenshot in Brave or Chrome. Tap **Share**, then **KrawTIE**, or open the app and tap **Open images or chapter**. Select one long screenshot or several images. KrawTIE scans them in sections and lets you pause and resume. Tap the panel to see the original. Korean and Japanese translate to English offline.

On Android 14 or newer, **Start live translation** asks for permission to display translations over your browser. Choose **One app** in the screen sharing prompt, then select Brave or Chrome. Sharing the whole screen also exposes other apps and notifications to the reader. Tap the floating K to pause, retry or change speed. Tap **Stop KrawTIE** to end sharing. Rotating the screen ends the session.

The APK is a locally signed preview. The sample panels passed in a mobile browser simulation. Android installation, screen sharing and overlay placement still need testing on a phone.

## Build on Windows

Use JDK 17, Android SDK Platform 36 and Build Tools 36.0.0. Set ANDROID_HOME to the SDK folder. Run `npm ci` and `npm run release` from the source root. The APK and local preview key are in android/build. Use your own signing key before distributing the app.

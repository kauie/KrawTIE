# Build and verify KrawTIE

## Desktop

Use the source folder with Node 26 and npm. The packaged extension runs without Node. From the project root run the following commands.

```sh
npm ci
npm run check
npm test
npm run build
npm run pack

```

The build reads Korean.ktpack and Japanese.ktpack from PACKS or the sibling Language packs folder, or retrieves the pinned files. It downloads the common PaddleOCR detector and checks its SHA-256 fingerprint. The build copies the local WASM runtimes, generates the icons and writes third-party notices. The unpacked extension and install ZIP are in .output. The pack script checks that no persistent reader host permissions or static content scripts slipped into the manifest, then compares each archived entry with its original bytes.


## Build both packages on Windows

Install JDK 17, Android SDK Platform 36 and Build Tools 36.0.0. Set ANDROID_HOME to your SDK directory. After installing dependencies, run `npm run release` to build the extension and locally signed Android preview. The script verifies both version numbers against package.json and saves both files under .output/release-v<version>.

For the next patch, run `npm run release:patch` once, even if only one platform changed. If the build fails, retry with `npm run release` to keep that number. Neither command publishes files.

Run **npm run test:frames** with JDK 17 to check scroll timing, masks, stale frames, blank screens and speed limits. After building, run **node tests/mobile.mjs** to check the live reader bridge, translation cache, forced retry, images and batches in a browser.

On Android 10 and 11, deny and then grant overlay and capture permissions. Start full-screen sharing, switch between a browser and a comic reader, then scroll quickly and stop. Check that bubbles align, remain still and never translate themselves. Verify pause, retry, area selection and clearing. A protected screen should show no captured dialogue. Lock or rotate the phone to end the session. Check that the overlay and sharing indicator disappear and that restarting requires consent. Repeat with single-app sharing on Android 14+ and check that switching away hides overlays. Test the notification stop action separately.

## Browser tests

The tests use temporary browser profiles. Set PACKS to the folder containing Korean.ktpack, Japanese.ktpack, Chinese-Simplified.ktpack, Chinese-Traditional.ktpack and Spanish.ktpack. On Windows with Brave installed in the usual location, run these commands from the extracted source folder.

```powershell
$env:BRAVE = 'C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe'
$env:PACKS = (Resolve-Path '../Language packs').Path
npm run browser
node tests/auto.mjs
node tests/chapter.mjs
node tests/packs.mjs
npm run benchmark
node tests/download.mjs
```

Alternatively set only CHROME=1, EDGE or GX, with the latter two pointing to the browser executable. If none is set, run `npx playwright install chromium` for the Playwright build. CJK fonts must be installed for the synthetic panels.

- The unit tests cover source scripts, English dialogue vs. menus, name precedence, full corrections, line grouping, vertical columns, confidence thresholds and screen coordinates.
- The reader test uses a local canvas and activates the real toolbar action. It checks an offline overlay, scrolling, a selected area, zoom from 80% to 150%, chapter return, correction, double-click and English auto-stop.
- The pack tests cover corrupted imports, export integrity, the Spanish translation step, a dictionary entry, theme, reading preferences, removal and offline first use. The detection test adds the two Chinese packs.
- The download test uses a disposable build with the model host already granted because the headless browser cannot accept the permission dialog. It cancels, retries, downloads the Spanish files, cuts the network and tests the sample. It requires a connection for the first part. The release asks for access only when needed.
- To test the normal permission dialog, start with an empty profile, decline the first request and verify you can still import. Then allow a download and check that Read panel works with the network off.
- On two different sites, enable Remember site for only one, change font size or reading mode and reopen both. Check that the second site still uses defaults. Forget the first site in Reading and verify that its preferences reset.

## Results and limits

In the Windows test environment the Brave benchmark found dialogue and produced a translation on 32 of 32 generated samples. The Korean group had one character error in 53 characters. Japanese and both Chinese groups matched the test strings. Mean warm processing time ranged from about 0.32 to 0.40 seconds by group, excluding tab capture. These samples use rendered text and simple backgrounds. They cannot predict results on real artwork or score translation quality.

A separate check downloaded and verified all 57 English-to-destination models, then translated one English sentence with each in a Brave worker. It checked that the models could run. A sample Korean-to-Spanish translation showed repeated syllables. Proofread important dialogue, especially when translating through English.

The browser tests use synthetic local pages. Complex readers, decorative lettering, delayed image loads and browser shortcuts still need hands-on testing. 

## Model files

The exact model URLs, byte counts, versions and hashes are in lib/catalog.json. A .ktpack starts with an ASCII line containing `KrawTIE/1 ` followed by comma-separated catalog keys and a newline. Raw model files follow in key and catalog order. The importer checks every payload and rejects unknown keys or trailing bytes before saving. The extension never runs code from a pack.

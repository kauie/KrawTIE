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


## Release

Run **npm run release** to type-check, run unit tests, build and verify the desktop ZIP. **npm run release:patch** increments the version first. Neither command publishes files.

To check an upgrade in Brave, set `PREVIOUS_BUILD` to the extracted v0.0.7 folder. Run `node tests/upgrade.mjs` after packaging v1.0.0. The test uses a temporary copy, enables developer mode in a test profile and reloads the extension.

## Browser tests

The tests use temporary browser profiles. Set PACKS to the folder containing Korean.ktpack, Japanese.ktpack, Chinese-Simplified.ktpack, Chinese-Traditional.ktpack and Spanish.ktpack. On Windows with Brave installed in the usual location, run these commands from the extracted source folder.

```powershell
$env:BRAVE = 'C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe'
$env:PACKS = (Resolve-Path '../Language packs').Path
npm run browser
node tests/auto.mjs
node tests/dialogue.mjs
node tests/chapter.mjs
node tests/packs.mjs
npm run benchmark
$env:TURBO = "1"
node tests/chapter.mjs
npm run benchmark
$env:FALLBACK = "1"
node tests/chapter.mjs
node tests/download.mjs
```

Alternatively set only CHROME=1, EDGE or GX, with the latter two pointing to the browser executable. If none is set, run `npx playwright install chromium` for the Playwright build. CJK fonts must be installed for the synthetic panels.

- The unit tests cover source scripts, English dialogue vs. menus, name precedence, full corrections, line grouping, vertical columns, confidence thresholds and screen coordinates.
- The reader test uses a local canvas and activates the real toolbar action. It checks an offline overlay, scrolling, a selected area, zoom from 80% to 150%, chapter return, correction, double-click, manual scans and continued reading on English pages.
- The pack tests cover corrupted imports, export integrity, the Spanish translation step, a dictionary entry, theme, reading preferences, removal and offline first use. The detection test adds the two Chinese packs.
- The download test uses a disposable build with the model host already granted because the headless browser cannot accept the permission dialog. It cancels, retries, downloads the Spanish files, cuts the network and tests the sample. It requires a connection for the first part. The release asks for access only when needed.
- To test the normal permission dialog, start with an empty profile, decline the first request and verify you can still import. Then allow a download and check that Read panel works with the network off.
- Open two sites in separate windows. Change the speed in one window and the font in the other. Both readers should pick up both changes. Turn off either reader and check that both stop.

## Results and limits

The chapter fixture uses ten generated Korean bubbles on one locally readable canvas. Use JAPANESE=1 for Japanese. Set TURBO=1, LAZY=1 and CHECK_TEXT=1 to verify that every panel loads before the first screenshot on a reader that unloads offscreen panels. With TURBO=1 and FALLBACK=1, set CHECK_TEXT=1 to compare every recognized bubble with the fixture. Run RESIZE=1 on the Korean fixture to check zoom from 25% through 150% and a change to the comic width. Use INTERRUPT=1 separately to check cancellation and manual zoom during a scan. NO_COMPACT=1 disables automatic zoom. Unset these flags between cases. Compare the first run with the repeat in the same session. Set TURBO=1 and RESTART=1 to close the offscreen reader between scans and verify the monitor toggle and persistent cache. Unset RESTART before testing other modes. Run node tests/sites.mjs to check global settings, reset, position history and reading mode. Run `node tests/shortcuts.mjs` in Brave to test remapping and restart persistence. On Windows, `node tests/reader-perf.mjs` measures Turbo scans and the browser’s working set before and after stopping. Set LIVE=1 to time visible dialogue while scrolling. FALLBACK=1 forces viewport capture with a CSS transform. Set EXTENDED=1 to expand the recognition set from 32 to 44 samples. The recognition benchmark counts character edits on synthetic panels, ignoring spaces. Selected keyword checks can catch obvious translation mistakes but cannot grade meaning or fluency.

A separate check downloaded and verified all 57 English-to-destination models, then translated one English sentence with each in a Brave worker. It checked that the models could run. A sample Korean-to-Spanish translation showed repeated syllables. Proofread important dialogue, especially when translating through English.

The browser tests use synthetic local pages. Complex readers, decorative lettering, delayed image loads and browser shortcuts still need hands-on testing.

## Model files

The exact model URLs, byte counts, versions and hashes are in lib/catalog.json. A .ktpack starts with an ASCII line containing `KrawTIE/1 ` followed by comma-separated catalog keys and a newline. Raw model files follow in key and catalog order. The importer checks every payload and rejects unknown keys or trailing bytes before saving. The extension never runs code from a pack.

import { readFileSync, copyFileSync, existsSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { unzipSync } from "fflate";
import assert from "node:assert/strict";
const version = JSON.parse(readFileSync("package.json")).version;
const folder = ".output/release-v" + version;
const zip = ".output/KrawTIE-Desktop-v" + version + ".zip";
const apk = "android/build/KrawTIE.apk";
const bt =
  process.env.BUILD_TOOLS ||
  join(process.env.ANDROID_HOME, "build-tools", "36.0.0");
const manifest = JSON.parse(
  Buffer.from(
    unzipSync(readFileSync(zip), { filter: (f) => f.name === "manifest.json" })[
      "manifest.json"
    ],
  ),
);
assert.equal(manifest.version_name || manifest.version, version);
const info = execFileSync(join(bt, "aapt.exe"), ["dump", "badging", apk], {
  encoding: "utf8",
});
assert.equal(info.match(/versionName='([^']+)'/)[1], version);
assert(
  !info.includes("android.permission.INTERNET") &&
    !info.includes("BIND_ACCESSIBILITY_SERVICE"),
);
assert.equal(JSON.parse(readFileSync("package-lock.json")).version, version);
mkdirSync(folder, { recursive: true });
copyFileSync(zip, folder + "/KrawTIE-Desktop-v" + version + ".zip");
copyFileSync(apk, folder + "/KrawTIE-Android-v" + version + ".apk");
console.log("Verified both packages at v" + version);

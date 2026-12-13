import {
  readFileSync,
  writeFileSync,
  readdirSync,
  copyFileSync,
  mkdirSync,
  renameSync,
} from "node:fs";
import { join } from "node:path";
import { zipSync, unzipSync } from "fflate";
const dir = ".output/chrome-mv3";
const manifest = JSON.parse(readFileSync(dir + "/manifest.json"));
if (
  (manifest.version_name || manifest.version) !==
  JSON.parse(readFileSync("package.json", "utf8")).version
)
  throw Error("Package version mismatch");
// Give each release its own worker URL. Chromium can reuse an older
// worker after the files of an unpacked installation are replaced.
const worker = "background-" + manifest.version + ".js";
if (manifest.background.service_worker !== worker) {
  renameSync(join(dir, manifest.background.service_worker), join(dir, worker));
  manifest.background.service_worker = worker;
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest));
}
const out = ".output/KrawTIE-Desktop.zip";
if (manifest.host_permissions?.length || manifest.content_scripts?.length)
  throw Error("Unexpected persistent site access");
for (const name of ["LICENSE", "README.md", "TESTING.md"])
  copyFileSync(name, join(dir, name));
mkdirSync(join(dir, "docs"), { recursive: true });
for (const name of ["popup.png", "overlay.png"])
  copyFileSync(join("docs", name), join(dir, "docs", name));
const files = {};
function walk(root) {
  for (const entry of readdirSync(join(dir, root), { withFileTypes: true })) {
    const name = root + entry.name;
    if (entry.isDirectory()) walk(name + "/");
    else if (entry.isFile()) files[name] = readFileSync(join(dir, name));
  }
}
walk("");
const archive = zipSync(files, { level: 6 });
const unpacked = unzipSync(archive);
for (const [name, data] of Object.entries(files))
  if (!data.equals(unpacked[name]))
    throw Error("Archive verification failed: " + name);
writeFileSync(out, archive);
console.log("Verified", Object.keys(files).length, "files in " + out);

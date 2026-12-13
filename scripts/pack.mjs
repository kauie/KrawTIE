import {
  readFileSync,
  writeFileSync,
  readdirSync,
  copyFileSync,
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
const out =
  ".output/KrawTIE-Desktop-v" +
  (manifest.version_name || manifest.version) +
  ".zip";
if (manifest.host_permissions?.length || manifest.content_scripts?.length)
  throw Error("Unexpected persistent site access");
for (const name of ["LICENSE", "README.md", "TESTING.md"])
  copyFileSync(name, join(dir, name));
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

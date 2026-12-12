import { zipSync, unzipSync } from "fflate";
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import { copyFileSync, mkdirSync, readdirSync, existsSync } from "node:fs";
const version = JSON.parse(readFileSync("package.json", "utf8")).version;
const [major, minor, patch] = version.split(".").map(Number);
if (
  !/^\d+\.\d+\.\d+$/.test(version) ||
  major > 2000 ||
  minor > 999 ||
  patch > 999
)
  throw Error("Invalid shared version");
const sdk = process.env.ANDROID_HOME;
const tools = process.env.BUILD_TOOLS || join(sdk, "build-tools", "36.0.0");
const jar = join(sdk, "platforms/android-36/android.jar");
const dir = "android/build",
  key = resolve(process.env.KRAW_KEY || dir + "/preview.p12");
const run = (bin, ...args) => execFileSync(bin, args, { stdio: "inherit" });
const bt = (b) => join(tools, b + ".exe");
const lib = (b) => join(tools, "lib", b + ".jar");
mkdirSync(dir + "/classes", { recursive: true });
copyFileSync("public/icon/128.png", "android/res/drawable/icon.png");
run(bt("aapt2"), "compile", "--dir", "android/res", "-o", dir + "/res.zip");
run(
  bt("aapt2"),
  "link",
  "-I",
  jar,
  "--version-code",
  String(major * 1000000 + minor * 1000 + patch + 5),
  "--version-name",
  version,
  "--manifest",
  "android/AndroidManifest.xml",
  "--java",
  dir,
  "-o",
  dir + "/unsigned.apk",
  dir + "/res.zip",
);
run(
  "javac",
  "-encoding",
  "UTF-8",
  "-source",
  "8",
  "-target",
  "8",
  "-bootclasspath",
  jar + ";" + join(tools, "core-lambda-stubs.jar"),
  "-d",
  dir + "/classes",
  dir + "/io/github/kauie/krawtie/R.java",
  ...readdirSync("android/src").map((n) => "android/src/" + n),
);
run("jar", "cf", dir + "/code.jar", "-C", dir + "/classes", ".");
run(
  "java",
  "-cp",
  lib("d8"),
  "com.android.tools.r8.D8",
  "--lib",
  jar,
  "--min-api",
  "29",
  "--output",
  dir,
  dir + "/code.jar",
);
const contents = unzipSync(readFileSync(dir + "/unsigned.apk"));
contents["classes.dex"] = readFileSync(dir + "/classes.dex");
contents["resources.arsc"] = [contents["resources.arsc"], { level: 0 }];
for (const file of readdirSync(dir + "/www", {
  recursive: true,
  withFileTypes: true,
})) {
  if (file.isFile()) {
    const path = join(file.parentPath, file.name).replaceAll("\\", "/");
    contents["assets/" + path.split("/www/")[1]] = readFileSync(path);
  }
}
writeFileSync(dir + "/unsigned.apk", zipSync(contents, { level: 6 }));
run(bt("zipalign"), "-f", "4", dir + "/unsigned.apk", dir + "/aligned.apk");
const pass = process.env.KRAW_PASSWORD || "android";
if (!existsSync(key))
  run(
    "keytool",
    "-genkeypair",
    "-keystore",
    key,
    "-keyalg",
    "RSA",
    "-keysize",
    "2048",
    "-validity",
    "10000",
    "-alias",
    "preview",
    "-dname",
    "CN=KrawTIE Local Preview",
    "-storepass",
    pass,
  );
run(
  "java",
  "-jar",
  lib("apksigner"),
  "sign",
  "--ks",
  key,
  "--ks-pass",
  "pass:" + pass,
  "--out",
  dir + "/KrawTIE.apk",
  dir + "/aligned.apk",
);
run(
  "java",
  "-jar",
  lib("apksigner"),
  "verify",
  "--verbose",
  dir + "/KrawTIE.apk",
);

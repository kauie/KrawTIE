import "./builtins.mjs";
import {
  readFileSync,
  writeFileSync,
  existsSync,
  mkdirSync,
  copyFileSync,
  readdirSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { Resvg } from "@resvg/resvg-js";
const hashes = {
  "PP-OCRv5_mobile_det":
    "781056046C9ED77A15C94681605DB6A0F62317C2E9CCE6931C71DA2478D4BC30",
};
for (const dir of ["ort", "models", "icon"])
  mkdirSync("public/" + dir, { recursive: true });
for (const [name, hash] of Object.entries(hashes)) {
  const dest = "public/models/" + name + ".tar";
  let data;
  if (existsSync(dest)) data = readFileSync(dest);
  else {
    const url =
      "https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/" +
      name +
      "_onnx_infer.tar";
    const res = await fetch(url);
    if (!res.ok) throw new Error(url + " " + res.status);
    data = new Uint8Array(await res.arrayBuffer());
  }
  if (createHash("sha256").update(data).digest("hex").toUpperCase() !== hash)
    throw new Error("Model checksum mismatch " + dest);
  if (!existsSync(dest)) writeFileSync(dest, data);
}
for (const ext of ["mjs", "wasm"]) {
  const file = "ort-wasm-simd-threaded." + ext;
  copyFileSync(
    "node_modules/onnxruntime-web/dist/" + file,
    "public/ort/" + file,
  );
}
for (const width of [16, 32, 48, 128]) {
  const svg = readFileSync("public/logo.svg");
  writeFileSync(
    "public/icon/" + width + ".png",
    new Resvg(svg, { fitTo: { mode: "width", value: width } }).render().asPng(),
  );
}
let notices = readFileSync("NOTICE", "utf8");
for (const dep of [
  "@paddleocr/paddleocr-js",
  "@techstark/opencv-js",
  "clipper-lib",
  "js-yaml",
  "react",
  "react-dom",
  "scheduler",
  "onnxruntime-web",
  "onnxruntime-common",
  "lucide-react",
  "wxt",
  "@wxt-dev/browser",
  "webextension-polyfill",
]) {
  const path = "node_modules/" + dep + "/";
  if (!existsSync(path)) continue;
  const pkg = JSON.parse(readFileSync(path + "package.json"));
  notices +=
    "\n\n" + dep + " " + pkg.version + " " + JSON.stringify(pkg.license) + "\n";
  const license = readdirSync(path).find((f) => /^licen[cs]e(\.|$)/i.test(f));
  if (license) notices += readFileSync(path + license, "utf8");
}
writeFileSync("public/THIRD_PARTY.txt", notices);
const mt = "public/mt/";
mkdirSync(mt, { recursive: true });
for (const file of [
  "translator-worker.js",
  "bergamot-translator-worker.js",
  "bergamot-translator-worker.wasm",
]) {
  copyFileSync(
    "node_modules/@browsermt/bergamot-translator/worker/" + file,
    mt + file,
  );
}

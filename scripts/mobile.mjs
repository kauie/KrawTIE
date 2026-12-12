import { build } from "vite";
import { resolve } from "node:path";
import { copyFileSync, cpSync } from "node:fs";
import { staticBindings } from "./opencv.ts";
const dir = resolve("android/build/www");
await build({
  root: resolve("android/web"),
  publicDir: false,
  configFile: false,
  plugins: [
    { name: "opencv-static", enforce: "pre", transform: staticBindings },
  ],
  resolve: {
    alias: [
      {
        find: /^onnxruntime-web$/,
        replacement: resolve(
          "node_modules/onnxruntime-web/dist/ort.wasm.min.mjs",
        ),
      },
    ],
  },
  build: {
    target: "es2022",
    outDir: dir,
    emptyOutDir: true,
    chunkSizeWarningLimit: 15000,
  },
});
for (const p of [
  "mt",
  "ort",
  "models",
  "builtin",
  "logo.svg",
  "rail.svg",
  "kauie.jpg",
  "THIRD_PARTY.txt",
])
  cpSync("public/" + p, dir + "/" + p, { recursive: true });
copyFileSync("LICENSE", dir + "/LICENSE.txt");

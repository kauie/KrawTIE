import { version } from "./package.json";
import { staticBindings } from "./scripts/opencv";
import { defineConfig } from "wxt";
import { resolve } from "node:path";

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  vite: () => ({
    plugins: [
      { name: "opencv-static", enforce: "pre", transform: staticBindings },
    ],
    worker: {
      format: "es",
      plugins: () => [
        { name: "worker-opencv", enforce: "pre", transform: staticBindings },
      ],
    },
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
    build: { chunkSizeWarningLimit: 13000 },
  }),
  manifest: () => ({
    version: version === "0.0.0" ? "0.0.0.1" : version,
    version_name: version,
    minimum_chrome_version: "138",
    name: "KrawTIE",
    description:
      "Read Korean and Japanese comics offline from the first page. Add Chinese and other languages in Settings.",
    optional_host_permissions: [
      "https://firefox-settings-attachments.cdn.mozilla.net/*",
    ],
    permissions: [
      "activeTab",
      "scripting",
      "offscreen",
      "declarativeNetRequestWithHostAccess",
      "storage",
      "unlimitedStorage",
    ],
    content_security_policy: {
      extension_pages:
        "script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; connect-src 'self' data: https://firefox-settings-attachments.cdn.mozilla.net;",
    },
    commands: {
      scanNow: {
        suggested_key: { default: "Alt+Q" },
        description: "Translate the visible part of this tab",
      },
      toggle: {
        suggested_key: { default: "Alt+T" },
        description: "Start or stop reading",
      },
      retry: {
        suggested_key: { default: "Alt+R" },
        description: "Translate again",
      },
      select: {
        suggested_key: { default: "Alt+S" },
        description: "Select a region",
      },
    },
  }),
});

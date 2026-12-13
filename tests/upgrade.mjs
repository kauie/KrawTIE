import { launch } from "./launch.mjs";
import { install } from "./import.mjs";
import { mkdtemp, cp, rm } from "node:fs/promises";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const dir = await mkdtemp(resolve("../v1-profile-"));
process.env.PROFILE = dir + "/profile";
process.env.BUILD = dir + "/extension";
assert(
  process.env.PREVIOUS_BUILD,
  "Set PREVIOUS_BUILD to the extracted v0.0.7 extension",
);
await cp(process.env.PREVIOUS_BUILD, process.env.BUILD, { recursive: true });
let { context, page, base } = await launch();
try {
  await install(page, ["Spanish"]);
  const data = {
    prefs: { speed: "turbo", monitor: true, lang: "ja" },
    theme: "dark",
    rules: [
      { kind: "line", src: "ko", to: "en", from: "안녕", value: "Hello" },
    ],
    "position:test": 150,
  };
  async function assets(p) {
    return p.evaluate(
      () =>
        new Promise((ok, fail) => {
          const req = indexedDB.open("KrawTIE-models");
          req.onsuccess = () => {
            const keys = req.result
              .transaction("assets")
              .objectStore("assets")
              .getAllKeys();
            keys.onsuccess = () => ok(keys.result);
            keys.onerror = fail;
          };
          req.onerror = fail;
        }),
    );
  }
  const keys = await assets(page);
  assert(keys.length > 0);
  await page.evaluate(
    (d) =>
      chrome.storage.local.set({
        ...d,
        "site:https://example.com": { speed: "eco" },
      }),
    data,
  );
  console.log(
    "Upgrading",
    await page.evaluate(() => chrome.runtime.getManifest().version),
  );
  await cp(".output/chrome-mv3", process.env.BUILD, {
    recursive: true,
    force: true,
  });
  const manager = await context.newPage();
  await manager.goto("chrome://extensions/");
  const item = manager
    .locator("extensions-item")
    .filter({ hasText: "KrawTIE" });
  const dev = manager.locator("extensions-toolbar #devMode");
  if (!(await dev.evaluate((el) => el.checked)))
    await dev.click({ timeout: 5000 });
  await manager.waitForTimeout(600);
  await item.locator("#dev-reload-button").click({ timeout: 5000 });
  await item
    .getByText("1.0.0", { exact: false })
    .first()
    .waitFor({ timeout: 12000 });
  page = await context.newPage();
  await page.goto(base + "setup.html");
  assert(page.url().startsWith(base));
  await page.waitForFunction(
    async () =>
      (await chrome.storage.local.get("globalPreferencesMigrated"))
        .globalPreferencesMigrated,
    null,
    { timeout: 6000 },
  );
  assert.equal(
    await page.evaluate(() => chrome.runtime.getManifest().version),
    "1.0.0",
  );
  assert.deepEqual(
    await page.evaluate((k) => chrome.storage.local.get(k), Object.keys(data)),
    data,
  );
  assert.deepEqual(
    await page.evaluate(() =>
      chrome.runtime.sendMessage({
        type: "savePreferences",
        patch: { speed: "eco" },
      }),
    ),
    { ok: true },
  );
  assert.equal(
    await page.evaluate(
      async () => (await chrome.storage.local.get("prefs")).prefs.speed,
    ),
    "eco",
  );
  assert.deepEqual(await assets(page), keys);
  assert.deepEqual(
    await page.evaluate(() =>
      chrome.storage.local.get("site:https://example.com"),
    ),
    {},
  );
  console.log(
    "Upgrade passed, preserved settings, theme, correction, reading position, Spanish pack and removed obsolete site override.",
  );
} finally {
  await context.close();
  await rm(dir, { recursive: true, force: true });
}

import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const browser = await chromium.launch(
  process.env.BRAVE
    ? { executablePath: process.env.BRAVE }
    : { channel: "chrome" },
);
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 800 },
    isMobile: true,
    hasTouch: true,
  });
  page.on("pageerror", (e) => console.log(e.message));
  let sample;
  await page.route("**/*", (r) => {
    const path = new URL(r.request().url()).pathname;
    if (path.includes("..")) return r.abort();
    try {
      const body =
        path.startsWith("/tile/") || path.startsWith("/shot/")
          ? sample
          : readFileSync("android/build/www" + path);
      return r.fulfill({
        body,
        contentType:
          path.endsWith(".mjs") || path.endsWith(".js")
            ? "application/javascript"
            : path.endsWith(".wasm")
              ? "application/wasm"
              : path.endsWith(".html")
                ? "text/html"
                : path.endsWith(".svg")
                  ? "image/svg+xml"
                  : path.endsWith(".css")
                    ? "text/css"
                    : "application/octet-stream",
      });
    } catch {
      return r.abort();
    }
  });
  await page.addInitScript(() => {
    window.NativeReader = {
      ready() {
        window.Kraw.liveState(30, false);
      },
      start(json) {
        window.settings = JSON.parse(json);
      },
      stop() {
        window.stopped = true;
      },
      complete(json) {
        window.result = JSON.parse(json);
      },
    };
  });
  await page.goto("https://appassets.androidplatform.net/index.html");
  for (const api of [29, 30, 31, 32, 33, 34, 35]) {
    await page.evaluate((api) => window.Kraw.liveState(api, false), api);
    assert(await page.isVisible("#live"));
    assert.match(
      await page.innerText("#intro"),
      api < 34 ? /entire screen, including notifications/ : /One app/,
    );
  }
  await page.evaluate(() => window.Kraw.liveState(30, false));
  await page.tap("#live");
  await page.waitForFunction(() => !!window.settings);
  assert.equal(await page.evaluate(() => window.settings.history), false);
  await page.evaluate(() => window.Kraw.liveState(30, true));
  await page.tap("#live");
  assert(await page.evaluate(() => window.stopped));
  console.log("Android 10–15 sharing instructions, start and stop passed");
  for (const lang of ["ko", "ja"]) {
    await page.tap("[data-lang=" + lang + "]");
    await page.tap("#demo");
    await page.waitForFunction(
      () => document.querySelector("#status").innerText !== "Reading dialogue…",
      null,
      { timeout: 45000 },
    );
    console.log(await page.locator("body").innerText());
    assert((await page.locator("article strong").count()) > 0);
    sample = Buffer.from(
      (await page.locator("#image").getAttribute("src")).split(",")[1],
      "base64",
    );
    await page.tap("#flip");
    await page.tap("#back");
  }
  for (const serial of [1, 2, 3]) {
    await page.evaluate(
      (serial) =>
        window.Kraw.scan(
          serial,
          true,
          JSON.stringify({
            auto: false,
            lang: "ja",
            retry: serial === 3,
          }),
        ),
      serial,
    );
    await page.waitForFunction((s) => window.result?.serial === s, serial, {
      timeout: 45000,
    });
    const result = await page.evaluate(() => window.result);
    assert(result.blocks?.length, JSON.stringify(result));
    assert.equal(result.hits > 0, serial === 2);
  }
  console.log("Live translation bridge, cache and forced retry passed");
  await page.selectOption("#speed", "fast");
  await page.reload();
  await page.waitForFunction(
    () => document.querySelector("#speed").value === "fast",
  );
  await page.evaluate(() => {
    window.Kraw.chapter(3);
  });
  await page.getByText(/3 sections · 3 bubbles/).waitFor({ timeout: 40000 });
  await page.tap("#next");
  console.log("Batch and speed settings passed");
} finally {
  await browser.close();
}

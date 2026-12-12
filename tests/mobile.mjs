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
      const body = path.startsWith("/tile/")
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
  await page.goto("https://appassets.androidplatform.net/index.html");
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

import { launch } from "./launch.mjs";

import http from "node:http";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
const { context, worker, base, page } = await launch();
const server = http.createServer((req, res) => {
  res.setHeader("Content-Type", "text/html;charset=UTF-8");
  res.end(
    '<nav>Navigation</nav><div class="sidebar">Menu</div><canvas width="800" height="2500"></canvas>',
  );
});
try {
  await page.getByText("Built in · Ready offline").waitFor();
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const comic = await context.newPage();
  await comic.goto("http://127.0.0.1:" + server.address().port);
  const cdp = await context.browser().newBrowserCDPSession();
  const { targetInfos } = await cdp.send("Target.getTargets", {
    filter: [{ type: "tab" }],
  });
  await cdp.send("Extensions.triggerAction", {
    id: new URL(base).host,
    targetId: targetInfos.find((t) => t.url === comic.url()).targetId,
  });
  await sleep(400);
  const tab = await worker.evaluate(
    async () =>
      (await chrome.tabs.query({ active: true, currentWindow: true }))[0],
  );
  await page.goto(base + "popup.html");
  await page.getByText("Remember site").waitFor({ timeout: 5000 });
  const enable = page.getByRole("switch", { name: "Enable KrawTIE" });
  const auto = page.getByRole("switch", { name: "Auto-translate on scroll" });
  assert(!(await enable.isChecked()) && !(await auto.isChecked()));
  await page.screenshot({
    path: ".test-results/popup-manual.png",
    fullPage: true,
  });
  await enable.check();
  await enable.uncheck();
  await auto.check();
  await page.waitForFunction(
    async () =>
      (await chrome.storage.local.get("prefs")).prefs?.autoScroll === true,
  );
  await page.reload();
  await auto.waitFor();
  assert(await auto.isChecked());
  await auto.uncheck();
  await page.getByText("Remember site").click();
  await page.getByText("Reading mode").click();
  await page.getByLabel("Performance").selectOption("eco");
  await page.getByRole("button", { name: "Use dark mode" }).click();
  await page.reload();
  await page.getByText("Remember site").waitFor();
  assert(await page.getByLabel("Reading mode").isChecked());
  assert.equal(await page.getByLabel("Performance").inputValue(), "eco");
  assert(await page.getByLabel("Remember site").isChecked());
  await page.getByRole("button", { name: "Use light mode" }).waitFor();
  const control = (action) =>
    page.evaluate(
      ([action, id]) =>
        chrome.runtime.sendMessage({ type: "control", id, action }),
      [action, tab.id],
    );
  const started = await control("start");
  assert(started.options.reading);
  await comic.waitForFunction(
    () =>
      getComputedStyle(document.querySelector("nav")).visibility === "hidden",
  );
  assert.equal(
    await comic
      .locator(".sidebar")
      .evaluate((e) => getComputedStyle(e).visibility),
    "hidden",
  );
  await page.goto(base + "setup.html");
  await page.getByText("Reading", { exact: true }).click();
  assert.equal(
    await page.getByLabel("Performance", { exact: true }).inputValue(),
    "adaptive",
  );
  await page.getByText("Forget", { exact: true }).click();
  await comic.waitForFunction(
    () =>
      getComputedStyle(document.querySelector("nav")).visibility === "visible",
  );
  const monitor = page.getByLabel(/Performance monitor/);
  assert(!(await monitor.isChecked()));
  await monitor.check();
  await page.getByLabel(/Resume at my last/).check();
  await sleep(300);
  await comic.evaluate(() => scrollTo(0, 600));
  await sleep(550);
  await control("stop");
  await comic.evaluate(() => scrollTo(0, 0));
  assert((await control("start")).options.monitor);
  await comic.waitForFunction(() => scrollY === 600);
  await page.getByText("Clear reading positions").click();
  await page.getByText("Positions cleared").waitFor();
  await sleep(400);
  assert(
    !(await worker.evaluate(async () =>
      Object.keys(await chrome.storage.local.get(null)).some((k) =>
        k.startsWith("position:"),
      ),
    )),
  );
  await control("stop");
  console.log(
    "Passed popup theme, site preferences, defaults, reading mode and forget.",
  );
} finally {
  await context.close();
  server.close();
}

import { launch } from "./launch.mjs";

import http from "node:http";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
const { context, worker, base, page } = await launch();
const server = http.createServer((req, res) => {
  res.setHeader("Content-Type", "text/html;charset=UTF-8");
  res.end('<nav>Navigation</nav><canvas width="800" height="500"></canvas>');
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
  await page.goto(base + "setup.html");
  await page.getByText("Reading", { exact: true }).click();
  assert.equal(await page.getByLabel("Performance").inputValue(), "adaptive");
  await page.getByText("Forget", { exact: true }).click();
  await comic.waitForFunction(
    () =>
      getComputedStyle(document.querySelector("nav")).visibility === "visible",
  );
  await control("stop");
  console.log(
    "Passed popup theme, site preferences, defaults, reading mode and forget.",
  );
} finally {
  await context.close();
  server.close();
}

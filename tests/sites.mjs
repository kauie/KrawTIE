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
  await page.getByText("Reading mode").waitFor({ timeout: 5000 });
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

  await page.getByText("Reading mode").click();
  await page.getByLabel("Performance").selectOption("eco");
  await page.getByRole("button", { name: "Use dark mode" }).click();
  await page.reload();
  await page.getByText("Reading mode").waitFor();
  assert(await page.getByLabel("Reading mode").isChecked());
  assert.equal(await page.getByLabel("Performance").inputValue(), "eco");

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
  const ids = [tab.id];
  for (let i = 1; i < 5; i++) {
    const extra = await context.newPage();
    await extra.goto(comic.url() + "?chapter=" + i);
    const { targetInfos } = await cdp.send("Target.getTargets", {
      filter: [{ type: "tab" }],
    });
    await cdp.send("Extensions.triggerAction", {
      id: new URL(base).host,
      targetId: targetInfos.find((t) => t.url === extra.url()).targetId,
    });
    await sleep(150);
    ids.push(
      await worker.evaluate(
        async () =>
          (await chrome.tabs.query({ active: true, currentWindow: true }))[0]
            .id,
      ),
    );
  }
  assert.equal(new Set(ids).size, 5);
  await worker.evaluate(
    (tabId) => chrome.windows.create({ tabId, focused: false }),
    ids[4],
  );
  const action = (id, action) =>
    page.evaluate(
      ([id, action]) =>
        chrome.runtime.sendMessage({ type: "control", id, action }),
      [id, action],
    );
  assert(!(await action(ids[1], "status")).running);
  for (const id of ids.slice(1)) assert((await action(id, "start")).running);
  await page.goto(base + "setup.html");
  await page.getByText("Reading", { exact: true }).click();
  const speed = page.getByLabel("Performance", { exact: true });
  assert.equal(await speed.inputValue(), "eco");
  await page.getByText("Alt+Q", { exact: true }).waitFor({ timeout: 3000 });
  const second = await context.newPage();
  await second.goto(base + "popup.html");
  await second.getByLabel("Reading mode").waitFor();
  await Promise.all([
    speed.selectOption("turbo"),
    second.getByLabel("Reading mode").uncheck(),
  ]);
  await sleep(350);
  for (const id of ids) {
    const state = await action(id, "status");
    assert(state.running);
    assert.equal(state.options.speed, "turbo");
    assert.equal(state.options.reading, false);
  }
  assert.equal(await second.getByLabel("Performance").inputValue(), "turbo");
  await second.close();
  await comic.waitForFunction(
    () =>
      getComputedStyle(document.querySelector("nav")).visibility === "visible",
  );
  console.log("Five tabs in two windows synchronized.");
  const monitor = page.getByLabel(/Performance monitor/);
  assert(!(await monitor.isChecked()));
  await monitor.check();
  await page.getByLabel(/Resume at my last/).check();
  await sleep(300);
  await comic.evaluate(() => scrollTo(0, 600));
  await sleep(550);
  await control("stop");
  for (const id of ids) assert(!(await action(id, "status")).running);
  await comic.bringToFront();
  await comic.evaluate(() => scrollTo(0, 0));
  assert((await control("start")).options.monitor);
  await comic.waitForFunction(() => scrollY === 600);
  const preserved = await page.evaluate(async () => {
    const rules = ["line", "name"].map((kind) => ({
      kind,
      src: "ko",
      to: "en",
      from: "안녕",
      value: "Hello",
    }));
    await chrome.storage.local.set({ rules, theme: "dark" });
    const data = await chrome.storage.local.get(null);
    return Object.fromEntries(
      Object.entries(data).filter(([k]) => k !== "theme" && k !== "prefs"),
    );
  });
  assert(Object.keys(preserved).some((k) => k.startsWith("position:")));
  const reset = page.getByText("Reset to defaults");
  page.once("dialog", (d) => d.dismiss());
  await reset.click();
  assert.equal(await speed.inputValue(), "turbo");
  page.once("dialog", (d) => d.accept());
  await reset.click();
  await page.getByText("Settings reset.").waitFor();
  assert.equal(await speed.inputValue(), "adaptive");
  assert(!(await monitor.isChecked()));
  const { prefs, theme, ...rest } = await page.evaluate(() =>
    chrome.storage.local.get(null),
  );
  assert.equal(theme, "system");
  assert.deepEqual(rest, preserved);
  assert.equal(prefs.autoScroll, false);
  assert.equal((await control("status")).options.monitor, false);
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
    "Passed popup theme, global preferences, reset, reading mode, positions and global stop.",
  );
} finally {
  await context.close();
  server.close();
}

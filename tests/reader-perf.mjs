import { launch } from "./launch.mjs";
import http from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";

const { context, worker, base, page } = await launch();
const server = http.createServer((_, res) => {
  res.setHeader("Content-Type", "text/html;charset=utf-8");
  res.end(
    '<style>body{margin:0}canvas{display:block}</style><canvas width="930" height="2800"></canvas>',
  );
});
try {
  await page.getByText("Built in · Ready offline").waitFor();
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const comic = await context.newPage();
  await comic.goto("http://127.0.0.1:" + server.address().port);
  await comic.evaluate(() => {
    const ctx = document.querySelector("canvas").getContext("2d");
    for (const [i, t] of [
      "안녕하세요",
      "다시 만나자",
      "행복한 하루",
    ].entries()) {
      ctx.fillStyle = "#bcd";
      ctx.fillRect(10, 10 + i * 900, 910, 880);
      ctx.beginPath();
      ctx.ellipse(410, i * 900 + 300, 170, 90, 0, 0, Math.PI * 2);
      ctx.strokeStyle = "black";
      ctx.lineWidth = 4;
      ctx.fillStyle = "white";
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.font = "bold 35px Malgun Gothic";
      ctx.fillStyle = "black";
      ctx.fillText(t, 410, 310 + i * 900);
    }
  });
  const cdp = await context.newCDPSession(comic);
  const browser = await context.browser().newBrowserCDPSession();
  const targets = await browser.send("Target.getTargets", {
    filter: [{ type: "tab" }],
  });
  const targetInfo = targets.targetInfos.find((t) => t.url === comic.url());
  await browser.send("Extensions.triggerAction", {
    id: new URL(base).host,
    targetId: targetInfo.targetId,
  });
  await sleep(400);
  const tab = await worker.evaluate(
    async () =>
      (await chrome.tabs.query({ active: true, currentWindow: true }))[0],
  );
  assert.equal(tab.url, comic.url());
  const act = (action) =>
    page.evaluate(
      ([action, id]) =>
        chrome.runtime.sendMessage({ type: "control", action, id }),
      [action, tab.id],
    );
  const rendered = async () => {
    const {
      documents: [doc],
      strings,
    } = await cdp.send("DOMSnapshot.captureSnapshot", {
      computedStyles: ["visibility"],
    });
    return doc.layout.text
      .map((i, k) => ({
        text: strings[doc.layout.styles[k][0]] === "hidden" ? "" : strings[i],
        rect: doc.layout.bounds[k],
      }))
      .filter((x) => x.text);
  };
  async function until(check) {
    const deadline = Date.now() + 25000;
    while (Date.now() < deadline) {
      const result = await check();
      if (result) return result;
      await sleep(25);
    }
    throw Error(JSON.stringify([await act("status"), await rendered()]));
  }
  // Only already loaded pages are tested offline. No network fallback is possible.
  await worker.evaluate((id) => chrome.tabs.setZoom(id, 1), tab.id);
  await context.setOffline(true);
  const { execFileSync } = await import("node:child_process");
  async function memory() {
    const { processInfo } = await browser.send("SystemInfo.getProcessInfo");
    const ids = processInfo.map((p) => Number(p.id)).join(",");
    return Math.round(
      Number(
        execFileSync("powershell.exe", [
          "-NoProfile",
          "-Command",
          "(Get-Process -Id " +
            ids +
            " -ErrorAction SilentlyContinue|Measure-Object WorkingSet64 -Sum).Sum/1MB",
        ]).toString(),
      ),
    );
  }
  await chromePrefs();
  async function chromePrefs() {
    await page.evaluate(() =>
      chrome.storage.local.set({ prefs: { speed: "turbo" } }),
    );
  }
  await act("start");
  await sleep(600);
  const times = [];
  for (let i = 0; i < 4; i++) {
    const start = Date.now();
    await act("scanNow");
    await until(async () =>
      (await act("status")).status?.includes("translated"),
    );
    times.push(Date.now() - start);
  }
  const activeMiB = await memory();
  await comic.evaluate(() => scrollTo(0, 160));
  const start = Date.now();
  await act("scanNow");
  await until(async () => (await act("status")).status?.includes("translated"));
  assert((await rendered()).some((x) => /hello|^hi$/i.test(x.text)));
  console.log("Overlapping scan ms", Date.now() - start);
  await act("stop");
  await sleep(1500);
  console.log({ times, activeMiB, stoppedMiB: await memory() });
} finally {
  await context.close();
  server.close();
}

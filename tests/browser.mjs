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
  const popup = await context.newPage();
  await popup.goto(base + "popup.html");
  await popup.setViewportSize({ width: 362, height: 480 });
  await popup.waitForTimeout(350);
  await popup.screenshot({ path: ".test-results/popup.png", fullPage: true });
  assert.equal(await popup.title(), "KrawTIE");
  assert.equal(await popup.locator(".brand").innerText(), "KrawTIE");
  assert.equal(await page.title(), "KrawTIE settings");
  await popup.close();
  await page.getByText("Built in · Ready offline").waitFor();
  await page.getByLabel("Original language").selectOption("ko");
  await page.waitForTimeout(400);

  const clear = page.getByRole("button", { name: /Clear/ });
  if (await clear.isEnabled()) await clear.click();
  await page.getByText("Read panel").click();
  await page.locator(".line strong").waitFor();
  const translated = await page.locator(".line strong").first().innerText();
  assert.match(translated, /[a-z]/i);
  console.log("Sample translated:", translated);
  await page.getByText("Read panel").click();
  await page.getByText(/1 cached/).waitFor();
  await page.screenshot({ path: ".test-results/setup.png", fullPage: true });
  await clear.click();
  await page.getByText("Clear (0)").waitFor();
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
  const dialogue = async () =>
    until(async () =>
      (await rendered()).find(
        (a) =>
          /[a-z]/i.test(a.text) &&
          !a.text.includes("translated ·") &&
          a.text !== "Reading dialogue…",
      ),
    );
  // Only already loaded pages are tested offline. No network fallback is possible.
  await worker.evaluate((id) => chrome.tabs.setZoom(id, 1), tab.id);
  await context.setOffline(true);
  const command = await worker.evaluate(async () =>
    (await chrome.commands.getAll()).find((c) => c.name === "scanNow"),
  );
  console.log("Screen command", command);
  assert.equal(command?.shortcut, "Alt+Q");
  const start = await act("start");
  assert(start.running && !start.options.autoScroll);
  await sleep(450);
  assert.equal((await act("status")).count, 0);
  await act("scanNow");
  const first = await dialogue();
  console.log("Offline capture", first);
  await comic.evaluate(() => scrollTo(0, 900));
  await sleep(950);
  assert.equal((await act("status")).count, 1);
  assert(!(await rendered()).some((b) => b.text === translated));
  await act("scanNow");
  await until(async () =>
    (await rendered()).some((b) => b.text === translated),
  );
  await comic.evaluate(() => scrollTo(0, 0));
  await sleep(200);
  await worker.evaluate(async () => {
    const { prefs } = await chrome.storage.local.get("prefs");
    await chrome.storage.local.set({ prefs: { ...prefs, autoScroll: true } });
  });
  await until(async () => (await act("status")).options.autoScroll);
  console.log("Manual screen translation and auto-scroll switch passed");
  assert.equal((await act("status")).options.monitor, false);
  assert(!(await rendered()).some((b) => b.text.includes("cached")));
  await comic.keyboard.down("Shift");
  await comic.mouse.click(first.rect[0] + 3, first.rect[1] + 3);
  await comic.keyboard.up("Shift");
  for (const text of ["Original", "Translation", "Retry", "Correct"])
    assert(
      (await rendered()).some((b) => b.text === text),
      text,
    );
  await comic.keyboard.press("Enter");

  assert.match(first.text, /hi|hello/i);
  await comic.evaluate(() => {
    const ctx = document.querySelector("canvas").getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(270, 464, 280, 90);
    ctx.fillStyle = "black";
    ctx.fillText("다시 만나자", 410, 518);
  });
  await comic.mouse.dblclick(410, 510);
  await until(async () =>
    (await rendered()).some((a) => a.text === translated),
  );
  console.log("Double-click retry passed");
  await comic.evaluate(() => {
    const ctx = document.querySelector("canvas").getContext("2d");
    ctx.fillStyle = "#bcd";
    ctx.fillRect(270, 464, 280, 90);
  });
  await comic.keyboard.down("Alt");
  assert.equal((await rendered()).length, 0);
  await comic.keyboard.up("Alt");
  assert.equal((await dialogue()).text, first.text);
  await comic.evaluate(() => scrollTo(0, 1800));
  await sleep(460);
  await comic.evaluate(() => scrollTo(0, 900));
  await until(async () =>
    (await rendered()).some((a) => a.text === translated),
  );
  await comic.screenshot({ path: ".test-results/overlay.png" });
  console.log("Rapid scroll", await rendered());
  await act("select");
  await comic.mouse.move(260, 230);
  await comic.mouse.down();
  await comic.mouse.move(560, 360);
  await comic.mouse.up();
  await until(async () =>
    (await rendered()).some((a) => a.text === translated),
  );
  console.log("Manual region", await rendered());
  await sleep(850);
  await comic.evaluate(() => scrollTo(0, 0));
  await dialogue();
  for (const zoom of [0.8, 1, 1.25, 1.5]) {
    await worker.evaluate(
      ([id, z]) => chrome.tabs.setZoom(id, z),
      [tab.id, zoom],
    );
    await sleep(560);
    const item = await until(async () =>
      (await rendered()).find((b) => b.text === first.text),
    );
    console.log(
      "Zoom",
      zoom,
      item,
      await comic.evaluate(() => [
        innerWidth,
        innerHeight,
        scrollX,
        scrollY,
        devicePixelRatio,
      ]),
    );
    await comic.screenshot({ path: ".test-results/z" + zoom + ".png" });
    assert(Math.abs(item.rect[0] + item.rect[2] / 2 - 410 * zoom) < 12);
    assert(Math.abs(item.rect[1] + item.rect[3] / 2 - 300 * zoom) < 20);
  }
  await worker.evaluate((id) => chrome.tabs.setZoom(id, 1), tab.id);
  await sleep(1400);
  await act("chapter");
  await until(async () => !(await act("status")).chapter);
  const finished = await act("status");
  console.log("Chapter", finished);
  assert(finished.count >= 3);
  assert.equal(await comic.evaluate(() => scrollY), 0);
  const before = Date.now();
  await comic.evaluate(() => scrollTo(0, 900));
  await until(async () =>
    (await rendered()).some((i) => i.text === translated),
  );
  console.log("Cached page ms", Date.now() - before);
  await comic.mouse.dblclick(410, 294);
  assert(!(await rendered()).some((i) => i.text === translated));
  await sleep(2600);
  await comic.mouse.click(410, 294, { button: "right" });
  await comic.keyboard.press("Control+a");
  await comic.keyboard.type("See you again");
  await comic.keyboard.press("Enter");
  await until(async () =>
    (await rendered()).some((i) => i.text === "See you again"),
  );
  console.log("Correction applied");
  await comic.evaluate(() => {
    scrollTo(0, 0);
    const ctx = document.querySelector("canvas").getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 930, 2800);
    ctx.fillStyle = "black";
    ctx.font = "bold 32px Arial";
    ctx.fillText("What are you doing here?", 410, 245);
    ctx.fillText("I want to go home now.", 410, 319);
  });
  await act("retry");
  await until(async () =>
    (await act("status")).status.includes("No new dialogue"),
  );
  assert((await act("status")).running);
  console.log("English text leaves the reader enabled");
  await act("retry");
  await act("stop");
  await sleep(850);
  assert(!(await act("status")).running);
  assert.equal((await rendered()).length, 0);
  console.log("All reader tests passed.");
} finally {
  server.close();
  await context.close();
}

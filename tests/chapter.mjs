import { launch } from "./launch.mjs";
import http from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";

const { context, worker, base, page } = await launch();
context.on("console", (m) => {
  if (m.type() === "warning") console.log(m.text().slice(0, 260));
});
const server = http.createServer((_, res) => {
  res.setHeader("Content-Type", "text/html;charset=utf-8");
  res.end(
    '<style>body{margin:0}canvas{display:block}</style><canvas width="930" height="8700"></canvas>',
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
  await comic.evaluate((ja) => {
    const ctx = document.querySelector("canvas").getContext("2d");
    for (const [i, t] of ["안녕하세요", "다시 만나자", "행복한 하루"]
      .concat(
        Array.from(
          { length: 7 },
          (_, i) => ["감사합니다", "안녕하세요"][i % 2],
        ),
      )
      .entries()) {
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
      ctx.fillText(
        ja ? ["こんにちは", "ありがとう", "また会おう"][i % 3] : t,
        410,
        310 + i * 900,
      );
    }
  }, !!process.env.JAPANESE);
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
  if (process.env.TURBO)
    await worker.evaluate(
      async ([monitor, ja, compact, live]) => {
        const { prefs } = await chrome.storage.local.get("prefs");
        await chrome.storage.local.set({
          prefs: {
            ...prefs,
            speed: "turbo",
            auto: true,
            autoScroll: live,
            monitor,
            lang: ja ? "ja" : "ko",
            compact,
          },
        });
      },
      [
        !process.env.RESTART,
        !!process.env.JAPANESE,
        !process.env.NO_COMPACT,
        !!process.env.LIVE,
      ],
    );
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
    const deadline = Date.now() + (process.env.LIVE ? 20000 : 60000);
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

  await worker.evaluate((id) => {
    globalThis.zoomLog = [];
    chrome.tabs.onZoomChange.addListener((e) => {
      if (e.tabId === id) globalThis.zoomLog.push(e.newZoomFactor);
    });
  }, tab.id);
  const zoomLog = () => worker.evaluate(() => globalThis.zoomLog);
  if (process.env.LIVE) {
    const times = [];
    await act("start");
    for (const i of [0, 3, 4, 6, 8]) {
      const before = Date.now();
      await comic.evaluate((y) => {
        scrollTo(0, y);
        return new Promise((resolve) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => resolve(true)),
          ),
        );
      }, 900 * i);
      await until(async () =>
        (await rendered()).some(
          (b) =>
            /hello|thank/i.test(b.text) &&
            Math.abs(b.rect[1] - (300 + 900 * i)) < 80,
        ),
      );
      times.push(Date.now() - before);
    }
    console.log("Visible dialogue after scroll, ms", times);
    await act("stop");
    await comic.evaluate(() => scrollTo(0, 0));
  }
  if (process.env.CANCEL) {
    await act("chapter");
    await until(async () => (await rendered()).some((b) => b.text === "Pause"));
    await act("cancelChapter");
    assert.equal((await act("status")).chapter, false);
    console.log("Canceled scan");
  }
  if (process.env.FALLBACK)
    await comic.evaluate(() => {
      document.querySelector("canvas").style.transform = "translateX(0px)";
    });
  if (process.env.LAZY)
    await comic.evaluate(() => {
      const original = document.querySelector("canvas");
      original.remove();
      window.loaded = new Set();
      const observer = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          const el = entry.target;
          if (!entry.isIntersecting) {
            el.replaceChildren();
            continue;
          }
          setTimeout(() => {
            if (
              el.getBoundingClientRect().bottom <= 0 ||
              el.getBoundingClientRect().top >= innerHeight
            )
              return;
            const i = Number(el.dataset.cutIndex);
            const canvas = document.createElement("canvas");
            canvas.width = 930;
            canvas.height = 900;
            canvas.style.width = "100%";
            canvas.getContext("2d").drawImage(original, 0, -900 * i);
            el.replaceChildren(canvas);
            window.loaded.add(i);
          }, 80);
        }
      });
      for (let i = 0; i < 10; i++) {
        const el = document.createElement("div");
        el.dataset.cutIndex = i;
        el.style.cssText = "width:930px;height:900px";
        document.body.append(el);
        observer.observe(el);
      }
    });
  if (process.env.INTERRUPT) {
    const set = (z) =>
      worker.evaluate(([id, z]) => chrome.tabs.setZoom(id, z), [tab.id, z]);
    const get = () => worker.evaluate((id) => chrome.tabs.getZoom(id), tab.id);
    await set(1.25);
    await comic.evaluate(() => scrollTo(0, 900));
    await sleep(450);
    await act("chapter");
    await until(async () => (await get()) === 0.67);
    await sleep(280);
    const setup = await page.evaluate(
      async () => (await chrome.tabs.getCurrent()).id,
    );
    await worker.evaluate(
      (id) => chrome.tabs.update(id, { active: true }),
      setup,
    );
    await until(async () => (await get()) === 1.25);
    assert.equal((await act("status")).chapter, false);
    await worker.evaluate(
      (id) => chrome.tabs.update(id, { active: true }),
      tab.id,
    );
    await sleep(400);
    assert.equal(await comic.evaluate(() => scrollY), 900);
    await act("chapter");
    await until(async () => (await get()) === 0.67);
    await sleep(350);
    await act("stop");
    await until(async () => (await get()) === 1.25);
    assert(!(await act("status")).running);
    await act("chapter");
    await until(async () => (await get()) === 0.67);
    await sleep(350);
    await set(0.75);
    await sleep(800);
    await until(async () => !(await act("status")).chapter);
    assert.equal(await get(), 0.75);
    assert.equal((await act("status")).count, 10);
    console.log(
      "Cancel restored starting zoom and position. Manual zoom took priority and scan resumed.",
    );
    await act("stop");
    await set(1);
    await comic.evaluate(() => scrollTo(0, 0));
    await sleep(400);
  }
  for (let i = 0; !process.env.LIVE && !process.env.INTERRUPT && i < 2; i++) {
    if (i && process.env.RESTART) {
      await worker.evaluate(async () => {
        await chrome.offscreen.closeDocument();
        const { prefs } = await chrome.storage.local.get("prefs");
        await chrome.storage.local.set({ prefs: { ...prefs, monitor: true } });
      });
      await until(async () => (await act("status")).options.monitor);
    }
    const start = Date.now();
    await act("chapter");
    if (process.env.LAZY && !i) {
      await until(async () =>
        (await act("status")).status.startsWith("Loading panels"),
      );
      await until(async () => {
        if (await comic.evaluate(() => window.loaded.size === 10)) return true;
        assert.equal((await act("status")).count, 0);
        assert.equal(
          await worker.evaluate(
            async () => (await chrome.storage.session.get("lastShot")).lastShot,
          ),
          undefined,
        );
      });
      console.log("All ten lazy panels loaded before first capture");
    }
    await until(async () => !(await act("status")).chapter);
    const state = await act("status");
    console.log(
      "chapter",
      i,
      Date.now() - start,
      state.status,
      state.count,
      state.metrics,
      state.options.speed,
    );
    console.log("Zoom", await zoomLog());
    if (!process.env.CHECK_TEXT || i) assert.equal(state.count, 10);
    if (process.env.FALLBACK && process.env.TURBO && !process.env.BUILD)
      assert.equal(
        (await zoomLog()).some((z) => z === 0.67),
        !process.env.NO_COMPACT,
      );
    if (process.env.CHECK_TEXT && !i) {
      const texts = [];
      for (let j = 0; j < 10; j++) {
        await comic.evaluate((y) => scrollTo(0, y), 900 * j);
        await sleep(140);
        const y = await comic.evaluate(() => scrollY);
        await comic.keyboard.down("Shift");
        await comic.mouse.click(410, 900 * j + 300 - y);
        await comic.keyboard.up("Shift");
        const original = (await rendered())
          .map((b) => b.text)
          .find((t) => /[가-힣ぁ-ヿ]/u.test(t));
        texts.push(original?.replaceAll(" ", ""));
        await comic.keyboard.press("Escape");
      }
      console.log("OCR", texts.join("|"));
      assert.equal(state.count, 10);
      assert.deepEqual(
        texts,
        Array.from({ length: 10 }, (_, j) =>
          process.env.JAPANESE
            ? ["こんにちは", "ありがとう", "また会おう"][j % 3]
            : (["안녕하세요", "다시만나자", "행복한하루"][j] ??
              (j % 2 ? "감사합니다" : "안녕하세요")),
        ),
      );
      await comic.evaluate(() => scrollTo(0, 0));
      await sleep(200);
    }
    assert.equal(
      await worker.evaluate((id) => chrome.tabs.getZoom(id), tab.id),
      1,
    );
    if (process.env.RESTART) {
      const visible = async () =>
        (await rendered()).some((b) => /ms .*cached .*worker/.test(b.text));
      assert.equal(await visible(), Boolean(i));
      if (i) {
        assert.match(state.metrics, /cached .*0 workers/);
        await worker.evaluate(async () => {
          const { prefs } = await chrome.storage.local.get("prefs");
          await chrome.storage.local.set({
            prefs: { ...prefs, monitor: false },
          });
        });
        await until(async () => !(await visible()));
        await act("stop");
        await page.reload();
        await page.getByText("Built in · Ready offline").waitFor();
        await clear.click();
        await page.getByText("Clear (0)").waitFor();
        const remaining = await page.evaluate(
          async () =>
            new Promise((resolve, reject) => {
              const request = indexedDB.open("mangalens");
              request.onsuccess = () => {
                const db = request.result;
                const count = db
                  .transaction("pages")
                  .objectStore("pages")
                  .count();
                count.onsuccess = () => {
                  db.close();
                  resolve(count.result);
                };
                count.onerror = () => reject(count.error);
              };
              request.onerror = () => reject(request.error);
            }),
        );
        assert.equal(remaining, 0);
      }
    }
    if (process.env.RESIZE && !i) {
      const setZoom = (z) =>
        worker.evaluate(([id, z]) => chrome.tabs.setZoom(id, z), [tab.id, z]);
      for (const z of [0.25, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 1]) {
        await setZoom(z);
        await sleep(360);
        const status = await act("status");
        assert.equal(status.count, 10, "lost chapter at " + z);
        const first = (await rendered()).find((b) => /hello/i.test(b.text));
        assert(first, "missing first at " + z);
        assert(
          Math.abs((first.rect[0] + first.rect[2] / 2) / z - 410) < 18,
          "misaligned at " + z,
        );
      }
      await comic.evaluate(() => {
        const cuts = document.querySelectorAll("[data-cut-index]");
        for (const cut of cuts) {
          cut.style.width = "70%";
          cut.style.height =
            (900 * cut.getBoundingClientRect().width) / 930 + "px";
        }
        if (!cuts.length) document.querySelector("canvas").style.width = "70%";
      });
      await sleep(480);
      await comic.evaluate(() => scrollTo(0, (900 * 8 * 700) / 930));
      await sleep(260);
      const b = (await rendered()).find(
        (b) =>
          /hello/i.test(b.text) &&
          Math.abs(b.rect[1] - ((900 * 8 + 300) * 700) / 930) < 60,
      );
      assert(b, JSON.stringify(await rendered()));
      assert(Math.abs(b.rect[0] + b.rect[2] / 2 - (410 * 700) / 930) < 12);
      assert.equal((await act("status")).count, 10);
      console.log(
        "Retained all 10 bubbles during browser zoom and comic width change",
      );
      await comic.evaluate(() => {
        scrollTo(0, 0);
        const cuts = document.querySelectorAll("[data-cut-index]");
        for (const cut of cuts) cut.style.cssText = "width:930px;height:900px";
        if (!cuts.length) document.querySelector("canvas").style.width = "";
      });
      await sleep(420);
    }
    assert.equal(await comic.evaluate(() => scrollY), 0);
    await sleep(700);
  }
} finally {
  await context.close();
  server.close();
}

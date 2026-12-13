import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { resolve } from "node:path";
export async function launch() {
  const dir = resolve(process.env.BUILD || ".output/chrome-mv3");
  const brave = process.env.BRAVE || process.env.EDGE || process.env.GX;
  const real = process.env.CHROME === "1" || !!brave;
  const context = await chromium.launchPersistentContext(
    process.env.PROFILE || "",
    {
      executablePath: brave,
      channel: brave ? undefined : real ? "chrome" : "chromium",
      headless: true,
      viewport: { width: 1000, height: 800 },
      args: real
        ? ["--enable-unsafe-extension-debugging"]
        : [
            "--enable-unsafe-extension-debugging",
            "--disable-extensions-except=" + dir,
            "--load-extension=" + dir,
          ],
      ignoreDefaultArgs: [
        "--disable-extensions",
        "--disable-component-update",
        "--disable-background-networking",
      ],
    },
  );
  try {
    let expected;
    if (real) {
      const cdp = await context.browser().newBrowserCDPSession();
      expected = (await cdp.send("Extensions.loadUnpacked", { path: dir })).id;
    }
    const script = JSON.parse(
      readFileSync(resolve(dir, "manifest.json"), "utf8"),
    ).background.service_worker;
    const predicate = (w) =>
      w.url().startsWith("chrome-extension://") &&
      w.url().endsWith("/" + script) &&
      (!expected || w.url().includes(expected));
    const worker =
      context.serviceWorkers().find(predicate) ||
      (await context.waitForEvent("serviceworker", {
        timeout: 8000,
        predicate,
      }));
    const base = new URL(".", worker.url()).href;
    const page = await context.newPage();
    page.on("pageerror", (e) => console.log(e.stack));
    page.on("console", (m) => console.log(m.text().slice(0, 400)));
    await page.goto(base + "setup.html");
    return { context, worker, base, page };
  } catch (e) {
    await context.close();
    throw e;
  }
}

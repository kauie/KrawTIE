import { launch } from "./launch.mjs";
import {
  mkdtempSync,
  cpSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
// Headless builds cannot approve a toolbar prompt. Grant only the optional model source in a temporary copy.
const dir = mkdtempSync(join(tmpdir(), "krawtie-check-"));
try {
  cpSync(resolve(".output/chrome-mv3"), dir, { recursive: true });
  const mf = join(dir, "manifest.json");
  const m = JSON.parse(readFileSync(mf, "utf8"));
  m.host_permissions = m.optional_host_permissions;
  delete m.optional_host_permissions;
  writeFileSync(mf, JSON.stringify(m));
  process.env.BUILD = dir;
  const { context, page } = await launch();
  try {
    page.on("response", async (r) => {
      if (r.url().startsWith("https"))
        console.log(
          r.status(),
          r.url(),
          r.status() >= 400
            ? (await r.text().catch(() => "")).slice(0, 230)
            : "",
        );
    });
    page.on("requestfailed", (r) => console.log(r.url(), r.failure()));
    await page.getByLabel("Translate to").selectOption("es");
    await page.getByText(/Download ·/).click();
    await page.getByText(/Cancel download/).click();
    await page.getByText(/Download canceled/).waitFor({ timeout: 8000 });
    await page.getByText(/Download ·/).click();
    await page.waitForFunction(
      () => document.querySelector("[role=status]").textContent.length > 0,
      null,
      { timeout: 180000 },
    );
    const status = await page.locator("[role=status]").innerText();
    console.log(status);
    assert.match(status, /Ready to read offline/);
    await context.setOffline(true);
    await page.getByText("Read panel").click();
    console.log(
      "Offline test",
      await page.locator(".line strong").first().innerText(),
    );
  } finally {
    await context.close();
  }
} finally {
  rmSync(dir, { force: true, recursive: true });
}

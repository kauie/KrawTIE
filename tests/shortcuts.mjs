import assert from "node:assert/strict";
import { launch } from "./launch.mjs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.PROFILE = await mkdtemp(join(tmpdir(), "kt-restart-"));
let { context, page } = await launch();
try {
  await page.getByText("Reading", { exact: true }).click();
  await page.getByLabel("Performance", { exact: true }).selectOption("turbo");
  const pending = context.waitForEvent("page", { timeout: 6000 });
  await page.getByText("Change shortcuts").click();
  const editor = await pending;
  await editor.waitForTimeout(800);
  await editor
    .getByRole("button", { name: /Edit shortcut Translate the visible/ })
    .click({ timeout: 5000 });
  await editor.waitForTimeout(300);
  await editor.keyboard.press("Alt+U");
  await editor.waitForTimeout(400);
  await editor.close();
  await page.bringToFront();
  await page.getByText("Alt+U", { exact: true }).waitFor({ timeout: 4000 });
  console.log("Native shortcut change reflected in Settings");
  page.once("dialog", (d) => d.accept());
  await page.getByText("Reset to defaults").click();
  await page.getByText("Settings reset.").waitFor();
  await page.reload();
  await page.getByText("Reading", { exact: true }).click();
  await page.getByText("Alt+U", { exact: true }).waitFor({ timeout: 4000 });
  await page.getByLabel("Performance", { exact: true }).selectOption("turbo");
  await page.waitForFunction(
    async () =>
      (await chrome.storage.local.get("prefs")).prefs.speed === "turbo",
  );
  await context.close();
  ({ context, page } = await launch());
  await page.getByText("Reading", { exact: true }).click();
  await page.waitForTimeout(400);
  assert.equal(
    await page.getByLabel("Performance", { exact: true }).inputValue(),
    "turbo",
  );
  await page.getByText("Alt+U", { exact: true }).waitFor({ timeout: 4000 });
  console.log("Turbo and shortcut persisted after restart");
} finally {
  await context.close();
}

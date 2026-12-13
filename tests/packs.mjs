import { launch } from "./launch.mjs";
import { install } from "./import.mjs";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const { context, page } = await launch();
page.setDefaultTimeout(14000);
try {
  await page.locator("h1").waitFor();
  await page.getByLabel("Import language packs").setInputFiles({
    name: "tampered.ktpack",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("KrawTIE/1 kr,ko-en\ninvalid"),
  });
  await page.getByText(/verification failed/i).waitFor();
  await page.getByText("0.0 MB downloaded").waitFor();
  assert.equal(
    await page.getByText("Trusted sources & offline import").count(),
    0,
  );
  await page.getByLabel("Import language packs").setInputFiles({
    name: "test.bin",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("raw"),
  });
  await page.getByText(/Choose a .ktpack/).waitFor();
  await context.setOffline(true);
  await page.getByText("Read panel").click();
  await page.locator(".line strong").first().waitFor();
  await page.getByLabel("Original language").selectOption("ja");
  await page.getByText("Read panel").click();
  await page.locator(".line strong").first().waitFor();
  await page.getByLabel("Original language").selectOption("ko");
  console.log("First use offline, Korean and Japanese passed.");
  const exported = page.waitForEvent("download");
  await page.getByText("Export pack").click();
  assert.deepEqual(
    readFileSync(await (await exported).path()),
    readFileSync(resolve(process.env.PACKS || "../packs", "Korean.ktpack")),
  );
  console.log("Rejected corrupt pack and verified byte-for-byte export.");
  await page.getByLabel("Translate to").selectOption("es");
  await page.getByText(/Download ·/).waitFor();
  await install(page, ["Spanish"]);
  await page.getByText("Read panel").click();
  const answer = await page.locator(".line strong").first().innerText();
  console.log("Korean to Spanish", answer);
  assert(answer.length > 1 && !/[가-힣]/.test(answer));
  await page.getByText("Dictionary", { exact: true }).click();
  await page.getByLabel("Original text", { exact: true }).fill("다시 만나자");
  await page
    .getByLabel("Preferred translation", { exact: true })
    .fill("Mi amigo");
  await page.getByText("Save entry").click();
  await page.getByText("Saved entries (1)").waitFor();
  const search = page.getByRole("searchbox");
  await search.fill("unrelated");
  assert.equal(await page.locator(".entry").count(), 0);
  await search.fill("AMIGO");
  assert.equal(await page.locator(".entry").count(), 1);
  await page.getByText("Languages", { exact: true }).click();
  await page.getByText("Read panel").click();
  await page.getByText("Mi amigo").waitFor();
  await page.getByText("Reading", { exact: true }).click();
  await page.getByLabel("Theme").selectOption("dark");
  await page.locator("html[data-theme=dark]").waitFor();
  await page.getByLabel("Dialogue font").selectOption("bold");
  await page.getByLabel("Performance", { exact: true }).selectOption("fast");
  await page.waitForFunction(
    async () =>
      (await chrome.storage.local.get("prefs")).prefs?.speed === "fast",
  );
  await page.reload();
  await page.waitForFunction(
    () => document.querySelector('[aria-label="Translate to"]')?.value === "es",
  );
  await page.getByText("Reading", { exact: true }).click();
  assert.equal(
    await page.getByLabel("Performance", { exact: true }).inputValue(),
    "fast",
  );
  assert.equal(await page.getByLabel("Dialogue font").inputValue(), "bold");
  page.once("dialog", (d) => d.accept());
  await page.getByText("Reset to defaults").click();
  await page.getByText("Settings reset.").waitFor();
  await page.getByText("Dictionary", { exact: true }).click();
  await page.getByText("Saved entries (1)").waitFor();
  assert.equal(await page.locator(".entry").count(), 1);
  await page.getByText("Languages", { exact: true }).click();
  assert.equal(await page.getByLabel("Translate to").inputValue(), "en");
  await page.getByLabel("Translate to").selectOption("es");
  await page.getByText("Read panel").click();
  await page.getByText("Mi amigo").waitFor();
  console.log("Imported Spanish pack and dictionary still work after reset.");
  await page.getByText("Languages", { exact: true }).click();
  page.on("dialog", (d) => d.accept());
  await page.getByText("Remove downloads").click();
  await page.getByText("0.0 MB downloaded").waitFor();
  await page.getByLabel("Translate to").selectOption("en");
  await page.getByLabel("Original language").selectOption("ja");
  assert.equal(await page.getByLabel("Original language").inputValue(), "ja");
  await page.getByText("Read panel").click();
  await page.locator(".line strong").first().waitFor();
  console.log(
    "Dictionary, theme, settings, removal and built-in availability after removal passed.",
  );
} finally {
  await context.close();
}

import { resolve } from "node:path";
export async function install(page, files) {
  const names = files.map((k) =>
    resolve(process.env.PACKS || "../packs", k + ".ktpack"),
  );
  await page.getByLabel("Import language packs").setInputFiles(names);
  await page
    .getByText(/Files verified and installed/)
    .waitFor({ timeout: 20000 });
}

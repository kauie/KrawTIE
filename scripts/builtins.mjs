import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
const catalog = JSON.parse(readFileSync("lib/catalog.json", "utf8"));
const dir = "public/builtin";
mkdirSync(dir, { recursive: true });
const check = (b, f) =>
  b.length === f.size &&
  createHash("sha256").update(b).digest("hex") === f.hash;
for (const [name, ids] of [
  ["Korean", ["kr", "ko-en"]],
  ["Japanese", ["cjk", "ja-en"]],
]) {
  const files = ids.flatMap((k) => catalog[k].files);
  const pack = [process.env.PACKS, "../Language packs", "../packs"]
    .filter(Boolean)
    .map((v) => join(v, name + ".ktpack"))
    .find((p) => existsSync(p));
  const raw = pack ? readFileSync(pack) : null;
  const header = Buffer.from("KrawTIE/1 " + ids.join(",") + "\n");
  let pos = header.length;
  if (raw && !raw.subarray(0, pos).equals(header))
    throw Error("Unexpected " + name + " pack");
  for (const f of files) {
    const dest = join(dir, f.hash + ".bin");
    let data = raw?.subarray(pos, pos + f.size);
    if (!data && existsSync(dest)) data = readFileSync(dest);
    if (!data) {
      const r = await fetch(f.url, {
        redirect: "error",
        headers: { "user-agent": "KrawTIE/build (+https://github.com/kauie)" },
      });
      if (!r.ok)
        throw Error(
          name + " download failed. Set PACKS to your .ktpack folder.",
        );
      data = Buffer.from(await r.arrayBuffer());
    }
    if (!check(data, f)) throw Error(name + " checksum failed for " + f.type);
    if (!existsSync(dest) || !check(readFileSync(dest), f))
      writeFileSync(dest, data);
    pos += f.size;
  }
  if (raw && raw.length !== pos) throw Error("Unexpected trailing data");
  console.log(name + " built-in files verified");
}

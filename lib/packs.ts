import { resource } from "./paths";
import raw from "./catalog.json";
import { languages, type Lang, type Options } from "./shared";
type Asset = { type: string; url: string; hash: string; size: number };
type Pack = { v: string; files: Asset[] };
export const catalog: Record<string, Pack> = raw;
export const inputIds = Object.keys(languages) as Lang[];
const display = new Intl.DisplayNames(["en"], { type: "language" });
export function label(id: string) {
  return languages[id as Lang] || display.of(id) || id;
}
export const outputs = [
  "en",
  ...Object.keys(catalog)
    .filter((k) => k.startsWith("en-"))
    .map((k) => k.slice(3))
    .sort((a, b) => label(a).localeCompare(label(b))),
];
export function ids(src: Lang, to = "en") {
  return [
    src === "ko" ? "kr" : "cjk",
    src + "-en",
    ...(to === "en" ? [] : ["en-" + to]),
  ];
}
export const size = (a: Asset[]) => a.reduce((n, f) => n + f.size, 0);
export const mb = (n: number) => (n / 1e6).toFixed(1) + " MB";
export const files = (keys: string[]) => [
  ...new Map(
    keys.flatMap((k) => catalog[k].files).map((f) => [f.hash, f]),
  ).values(),
];
export function has(keys: string[], stored: string[]) {
  return files(keys).every((f) => stored.includes(f.hash));
}
export const installed = (stored: string[]) =>
  inputIds.filter((l) => has(ids(l), stored));
export function needs(o: Options, stored: string[]) {
  const active =
    o.auto && installed(stored).length ? installed(stored)[0] : o.lang;
  return files(ids(active, o.to)).filter((f) => !stored.includes(f.hash));
}
export const included = new Set(
  files([...ids("ko"), ...ids("ja")]).map((f) => f.hash),
);
export const builtIn = (keys: string[]) =>
  files(keys).every((f) => included.has(f.hash));
let db: Promise<IDBDatabase> | undefined;
function open() {
  return (db ??= new Promise((resolve, reject) => {
    const req = indexedDB.open("KrawTIE-models", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("assets");
    req.onsuccess = () => {
      const conn = req.result;
      conn.onversionchange = () => {
        conn.close();
        db = undefined;
      };
      // v0.3 stored these bytes in IndexedDB. Drop only exact built-in hashes.
      const t = conn.transaction("assets", "readwrite");
      for (const hash of included) t.objectStore("assets").delete(hash);
      t.oncomplete = () => resolve(conn);
      t.onabort = () => {
        conn.close();
        db = undefined;
        reject(t.error);
      };
    };
    req.onerror = () => reject(req.error);
  }));
}
async function tx<T>(fn: (s: IDBObjectStore) => IDBRequest<T>, write = false) {
  const d = await open();
  return new Promise<T>((ok, fail) => {
    const t = d.transaction("assets", write ? "readwrite" : "readonly");
    const r = fn(t.objectStore("assets"));
    t.oncomplete = () => ok(r.result);
    t.onabort = () => fail(t.error);
  });
}
export const list = async () => [
  ...included,
  ...((await tx((s) => s.getAllKeys())) as string[]),
];
export async function asset(id: string, type: string): Promise<Blob> {
  const file = catalog[id]?.files.find((f) => f.type === type);
  if (!file) throw Error("This language is not available.");
  if (included.has(file.hash)) {
    const r = await fetch(resource("builtin/" + file.hash + ".bin"));
    const b = await r.blob();
    if (!r.ok || b.size !== file.size)
      throw Error("A built-in language file is damaged. Reinstall KrawTIE.");
    return b;
  }
  const data = await tx((s) => s.get(file.hash));
  if (!(data instanceof Blob) || data.size !== file.size)
    throw Error("Open Settings → Languages to install the missing pack.");
  return data;
}
export async function remove(keys: string[]) {
  const stored = await list();
  const keep = new Set(
    files(
      Object.keys(catalog)
        .filter(
          (k) =>
            !keys.includes(k) && k !== "kr" && k !== "cjk" && has([k], stored),
        )
        .flatMap((k) =>
          k.endsWith("-en") ? ids(k.slice(0, -3) as Lang) : [k],
        ),
    ).map((f) => f.hash),
  );
  await tx((s) => {
    for (const f of files(keys))
      if (!included.has(f.hash) && !keep.has(f.hash)) s.delete(f.hash);
    return s.count();
  }, true);
}
async function sha(data: Blob) {
  return Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", await data.arrayBuffer()),
    ),
  )
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("");
}
type Item = [Asset, Blob];
async function commit(items: Item[]) {
  await tx((s) => {
    for (const [f, b] of items) if (!included.has(f.hash)) s.put(b, f.hash);
    return s.count();
  }, true);
}
const marker = "KrawTIE/1 ";
export async function exportPack(keys: string[], name: string) {
  const parts: BlobPart[] = [marker + keys.join(",") + "\n"];
  for (const key of keys)
    for (const f of catalog[key].files) parts.push(await asset(key, f.type));
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(parts));
  a.download = name + ".ktpack";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
export async function importFiles(selected: File[]) {
  const items: Item[] = [];
  const seen = new Set<string>();
  for (const file of selected) {
    const header = (await file.slice(0, 180).text()).split("\n")[0];
    if (/\.ktpack$/i.test(file.name) && header.startsWith(marker)) {
      const keys = header.slice(marker.length).split(",");
      if (
        !keys.length ||
        keys.length > 4 ||
        keys.some((k) => !Object.hasOwn(catalog, k))
      )
        throw Error("Unrecognized pack. Use a KrawTIE export.");
      let pos = header.length + 1;
      for (const k of keys)
        for (const f of catalog[k].files) {
          // Keep an independent copy so a worker can read it after the picker closes.
          const chunk = new Blob([
            await file.slice(pos, pos + f.size).arrayBuffer(),
          ]);
          if (chunk.size !== f.size || (await sha(chunk)) !== f.hash)
            throw Error("Pack verification failed. Download a fresh copy.");
          if (!included.has(f.hash) && !seen.has(f.hash)) {
            items.push([f, chunk]);
            seen.add(f.hash);
          }
          pos += f.size;
        }
      if (pos !== file.size) throw Error("Unexpected pack contents.");
    } else throw Error("Choose a .ktpack file exported by KrawTIE.");
  }
  // Copy file-backed blobs so deleting the original cannot break the pack.
  for (const item of items) item[1] = new Blob([await item[1].arrayBuffer()]);
  await commit(items);
  return items.length;
}
// Mozilla returns 406 for the default Chromium client. Identify the downloader
// by its own name, only on GETs made by this extension for public model data.
async function identifyDownloader(origins: string[]) {
  if (
    !origins.includes("https://firefox-settings-attachments.cdn.mozilla.net/*")
  )
    return;
  const dnr = chrome.declarativeNetRequest;
  await dnr.updateSessionRules({
    removeRuleIds: [1],
    addRules: [
      {
        id: 1,
        priority: 1,
        condition: {
          initiatorDomains: [chrome.runtime.id],
          urlFilter:
            "|https://firefox-settings-attachments.cdn.mozilla.net/main-workspace/translations-models/",
          requestMethods: [dnr.RequestMethod.GET],
          resourceTypes: [dnr.ResourceType.XMLHTTPREQUEST],
        },
        action: {
          type: dnr.RuleActionType.MODIFY_HEADERS,
          requestHeaders: [
            {
              header: "User-Agent",
              operation: dnr.HeaderOperation.SET,
              value:
                "KrawTIE/" +
                chrome.runtime.getManifest().version +
                " (+https://github.com/kauie)",
            },
          ],
        },
      },
    ],
  });
}
export async function download(
  missing: Asset[],
  signal: AbortSignal,
  onProgress: (n: number) => void,
) {
  missing = missing.filter((f) => !included.has(f.hash));
  if (!missing.length) return;
  const origins = [
    ...new Set(missing.map((f) => new URL(f.url).origin + "/*")),
  ];
  if (!(await chrome.permissions.request({ origins })))
    throw Error("Download permission declined. Import a pack instead.");
  await identifyDownloader(origins);
  const items: Item[] = [];
  let done = 0;
  for (const f of missing) {
    const r = await fetch(f.url, {
      signal,
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
    });
    if (!r.ok || !r.body)
      throw Error("Download failed (" + r.status + "). Retry or use Import.");
    const reader = r.body.getReader();
    const data = new Uint8Array(f.size);
    let n = 0;
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      if (n + part.value.length > f.size) {
        await reader.cancel();
        throw Error("File size mismatch.");
      }
      data.set(part.value, n);
      n += part.value.length;
      done += part.value.length;
      onProgress(Math.min(99, Math.floor((done / size(missing)) * 100)));
    }
    const blob = new Blob([data]);
    if (n !== f.size || (await sha(blob)) !== f.hash)
      throw Error("Downloaded file failed verification. Retry the download.");
    items.push([f, blob]);
  }
  signal.throwIfAborted();
  await commit(items);
  onProgress(100);
}

import { catalog } from "./packs";
import type { Lang, Result } from "./shared";
let opening: Promise<IDBDatabase> | undefined;
function database() {
  return (opening ??= new Promise<IDBDatabase>((ok, fail) => {
    // Keep the original database name so in-place upgrades retain translations.
    const request = indexedDB.open("mangalens", 2);
    request.onupgradeneeded = (e) => {
      if (!e.oldVersion) request.result.createObjectStore("translations");
      request.result.createObjectStore("pages").createIndex("saved", "saved");
    };
    request.onsuccess = () => ok(request.result);
    request.onerror = () => fail(request.error);
  }));
}
export async function record<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
  name = "translations",
) {
  const db = await database();
  return new Promise<T>((ok, fail) => {
    const tx = db.transaction(name, mode);
    const result = fn(tx.objectStore(name));
    tx.oncomplete = () => ok(result.result);
    tx.onabort = () => fail(tx.error);
  });
}
const stores = ["pages", "translations"];
export const clearCache = () =>
  Promise.all(
    stores.map((name) => record("readwrite", (s) => s.clear(), name)),
  );
export const countCache = async () =>
  (
    await Promise.all(
      stores.map((name) => record("readonly", (s) => s.count(), name)),
    )
  ).reduce((a, b) => a + b, 0);
export async function readPage(key: string): Promise<Result | undefined> {
  const row = await record("readonly", (s) => s.get(key), "pages");
  if (row?.saved > Date.now() - 7 * 86400000) return row.result;
}
export function savePage(key: string, result: Result) {
  return record(
    "readwrite",
    (s) => {
      const put = s.put({ saved: Date.now(), result }, key);
      const count = s.count();
      count.onsuccess = () => {
        let excess = count.result - 160;
        const cursor = s.index("saved").openCursor();
        cursor.onsuccess = () => {
          const row = cursor.result;
          if (
            row &&
            (excess-- > 0 || row.value.saved < Date.now() - 7 * 86400000)
          ) {
            row.delete();
            row.continue();
          }
        };
      };
      return put;
    },
    "pages",
  );
}
export async function cacheKey(lang: Lang, text: string, to: string) {
  const version =
    "bergamot-0.4.9-" +
    catalog[lang + "-en"].v +
    "-" +
    (catalog["en-" + to]?.v ?? "");
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return ["v1-pp5", version, lang, to, hash];
}

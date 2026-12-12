import { catalog } from "./packs";
import type { Lang } from "./shared";
let opening: Promise<IDBDatabase> | undefined;
function database() {
  return (opening ??= new Promise<IDBDatabase>((ok, fail) => {
    // Keep the original database name so in-place upgrades retain translations.
    const request = indexedDB.open("mangalens", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("translations");
    request.onsuccess = () => ok(request.result);
    request.onerror = () => fail(request.error);
  }));
}
export async function record<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
) {
  const db = await database();
  return new Promise<T>((ok, fail) => {
    const tx = db.transaction("translations", mode);
    const result = fn(tx.objectStore("translations"));
    tx.oncomplete = () => ok(result.result);
    tx.onabort = () => fail(tx.error);
  });
}
export const clearCache = () => record("readwrite", (s) => s.clear());
export const countCache = () => record("readonly", (s) => s.count());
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

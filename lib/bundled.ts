import { resource } from "./paths";
import { asset, catalog } from "./packs";
import type { Engine, Lang } from "./shared";
// The offscreen queue serializes calls. Switching languages releases the WASM heap.
export async function bundled(from: string, to: string): Promise<Engine> {
  const url = (path: string) => resource("mt/" + path);
  const worker = new Worker(url("translator-worker.js"));
  let sequence = 0;
  const pair = { from, to };
  const id = from + "-" + to;
  function call<T>(
    name: string,
    args: unknown[],
    transfer: ArrayBuffer[] = [],
  ): Promise<T> {
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      const timeout = globalThis.setTimeout(
        () => reject(Error("Local translator timed out. Try again.")),
        30000,
      );
      worker.onerror = (e) => {
        globalThis.clearTimeout(timeout);
        reject(Error(e.message || "Translator worker failed to load."));
      };
      worker.onmessage = ({ data }) => {
        if (data.id !== id) return;
        globalThis.clearTimeout(timeout);
        if (data.error)
          reject(Error(data.error.message || "Translation failed."));
        else resolve(data.result);
      };
      worker.postMessage({ name, args, id }, transfer);
    });
  }
  try {
    const names = [
      "model",
      "lex",
      ...(catalog[id].files.some((f) => f.type === "srcvocab")
        ? ["srcvocab", "trgvocab"]
        : ["vocab"]),
    ];
    // Model files and the WASM runtime load independently.
    const [, buffers] = await Promise.all([
      call("initialize", [{ cacheSize: 0, useNativeIntGemm: false }]),
      Promise.all(
        names.map(async (name) => {
          return (await asset(id, name)).arrayBuffer();
        }),
      ),
    ]);
    const [model, shortlist, ...vocabs] = buffers;
    await call(
      "loadTranslationModel",
      [pair, { model, shortlist, vocabs }],
      buffers,
    );
    return {
      async batch(texts: string[]) {
        const result = await call<{ target: { text: string } }[]>("translate", [
          {
            models: [pair],
            texts: texts.map((text) => ({
              text,
              html: false,
              qualityScores: false,
            })),
          },
        ]);
        if (result.length !== texts.length)
          throw Error("Incomplete translation batch");
        return result.map((r) => r.target.text.trim());
      },
      destroy() {
        worker.terminate();
      },
    };
  } catch (e) {
    worker.terminate();
    throw e;
  }
}

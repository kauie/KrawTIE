import { processFrame, release } from "../../lib/engine";
import { errorText, type Frame, type Result } from "../../lib/shared";

type Job = {
  frame: Frame;
  preview: boolean;
  reply: (r: unknown) => void;
  owner?: number;
  generation?: number;
};
const waiting: Job[] = [];
const maxWorkers = Math.min(
  3,
  Math.max(1, Math.floor((navigator.hardwareConcurrency || 2) / 3)),
  ((navigator as any).deviceMemory || 4) < 4 ? 1 : 3,
);
const slots = Array.from({ length: maxWorkers }, () => ({
  worker: undefined as Worker | undefined,
  busy: false,
}));
let idle = 0,
  disabled = false,
  local = false,
  clear = false;
function runWorker(slot: (typeof slots)[number], job: Job) {
  return new Promise<Result>((resolve, reject) => {
    const worker = (slot.worker ??= new Worker(
      new URL("../../lib/reader-worker.ts", import.meta.url),
      { type: "module" },
    ));
    const timer = setTimeout(() => reject(Error("Turbo timed out")), 60000);
    worker.onmessage = (e) => {
      clearTimeout(timer);
      if (e.data.error) reject(Error(e.data.error));
      else
        resolve({ ...e.data, workers: slots.filter((s) => s.worker).length });
    };
    worker.onerror = (e) => {
      clearTimeout(timer);
      reject(Error(e.message));
    };
    worker.postMessage({ frame: job.frame, preview: job.preview });
  });
}
function dispose() {
  slots.forEach((s) => {
    s.worker?.terminate();
    s.worker = undefined;
  });
  return release();
}
function pump() {
  if (clear) {
    if (local || slots.some((s) => s.busy)) return;
    clear = false;
    local = true;
    void dispose().finally(() => {
      local = false;
      pump();
    });
    return;
  }
  while (waiting.length) {
    const job = waiting[0];
    const parallel = !disabled;
    const slot =
      job.frame.options?.speed === "turbo"
        ? slots.find((s) => !s.busy)
        : slots[0].busy
          ? undefined
          : slots[0];
    if ((parallel && !slot) || (!parallel && local)) return;
    waiting.shift();
    if (parallel && slot) {
      slot.busy = true;
      void runWorker(slot, job)
        .then(job.reply, (e) => {
          console.warn("Turbo worker unavailable", errorText(e));
          disabled = true;
          slot.worker?.terminate();
          slot.worker = undefined;
          waiting.unshift(job);
        })
        .finally(() => {
          slot.busy = false;
          pump();
        });
    } else {
      local = true;
      void processFrame(job.frame, job.preview)
        .then(
          (r) => job.reply({ ...r, workers: disabled ? 0 : 1 }),
          (e) => job.reply({ error: errorText(e) }),
        )
        .finally(() => {
          local = false;
          pump();
        });
    }
    clearTimeout(idle);
    idle = window.setTimeout(
      () => {
        tiles.clear();
        epoch++;
        clear = true;
        pump();
      },
      job.frame.options?.speed === "eco" ? 20000 : 300000,
    );
  }
}
// Cache only results and image fingerprints, never the image data.
const tiles = new Map<string, Result>();
let epoch = 0;
async function submit(job: Job) {
  const f = job.frame;
  if (f.direct && !f.force) {
    const generation = epoch;
    const bytes = new TextEncoder().encode(f.image);
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    const o = f.options!;
    const key = JSON.stringify([
      digest.join("."),
      f.width,
      f.height,
      f.lang,
      f.locked,
      o.auto,
      o.to,
      o.speed,
      o.stopEnglish,
      o.series,
      f.rules,
    ]);
    const cached = tiles.get(key);
    if (cached) {
      job.reply({ ...cached, hits: cached.blocks.length, elapsed: 0 });
      return;
    }
    const reply = job.reply;
    job.reply = (r: any) => {
      if (epoch === generation && r.blocks && !r.warning && !r.error) {
        tiles.set(key, r);
        if (tiles.size > 160) tiles.delete(tiles.keys().next().value!);
      }
      reply(r);
    };
  }
  if (f.direct === "ahead") waiting.push(job);
  else waiting.unshift(job);
  pump();
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.to !== "ocr" || sender.id !== chrome.runtime.id || sender.tab) return;
  if (msg.release) {
    epoch++;
    tiles.clear();
    clear = true;
    reply({ ok: true });
    pump();
    return;
  }
  if (msg.cancel !== undefined) {
    for (let i = waiting.length - 1; i >= 0; i--) {
      const q = waiting[i];
      if (q.owner === msg.cancel && q.generation !== msg.generation) {
        waiting.splice(i, 1);
        q.reply({ error: "View changed." });
      }
    }
    reply({ ok: true });
    return;
  }
  const job = { ...msg, reply };
  void submit(job).catch((e) => reply({ error: errorText(e) }));
  return true;
});

import { readPage, savePage } from "../../lib/cache";
import { errorText, type Frame, type Result } from "../../lib/shared";

let fallback: Promise<typeof import("../../lib/engine")> | undefined;

type Job = {
  frame: Frame;
  privateTab?: boolean;
  packTime?: number;
  version: string;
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
  abort: undefined as (() => void) | undefined,
}));
let idle = 0,
  disabled = false,
  local = false,
  clear = false;
function workerFor(slot: (typeof slots)[number]) {
  return (slot.worker ??= new Worker(
    new URL("../../lib/reader-worker.ts", import.meta.url),
    { type: "module" },
  ));
}
function runWorker(slot: (typeof slots)[number], job: Job) {
  return new Promise<Result>((resolve, reject) => {
    const worker = workerFor(slot);
    const timer = setTimeout(() => reject(Error("Turbo timed out")), 60000);
    if (!job.preview)
      slot.abort = () => {
        clearTimeout(timer);
        worker.terminate();
        slot.worker = undefined;
        resolve({ error: "View changed." } as unknown as Result);
      };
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
  return fallback?.then((m) => m.release()) ?? Promise.resolve();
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
          slot.abort = undefined;
          slot.busy = false;
          pump();
        });
    } else {
      local = true;
      void (fallback ??= import("../../lib/engine"))
        .then((m) => m.processFrame(job.frame, job.preview))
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
const hashing = new Set<Job>();
async function submit(job: Job) {
  const f = job.frame;
  if (job.privateTab) delete f.manualTop;
  if (!job.preview && !job.privateTab && !f.force && f.options) {
    const start = performance.now();
    const generation = epoch;
    const bytes = new TextEncoder().encode(f.image);
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    const o = f.options!;
    const signature = JSON.stringify([
      job.version,
      job.packTime,
      !!f.direct,
      f.area,
      f.strip,
      f.compactScan,
      f.band,
      f.dpr,
      digest.join("."),
      f.width,
      f.height,
      f.lang,
      f.locked,
      o.auto,
      o.to,
      o.speed,
      "manual-scan-1",
      o.series,
      f.rules,
    ]);
    const key = new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(signature),
      ),
    ).join(".");
    const cached =
      tiles.get(key) ??
      (f.direct ? await readPage(key).catch(() => undefined) : undefined);
    if (!hashing.has(job)) return;
    if (cached) {
      job.reply({
        ...cached,
        hits: cached.blocks.length,
        elapsed: Math.round(performance.now() - start),
        workers: slots.filter((s) => s.worker).length,
      });
      return;
    }
    const reply = job.reply;
    job.reply = (r: any) => {
      if (epoch === generation && r.blocks && !r.warning && !r.error) {
        tiles.set(key, r);
        if (f.direct && r.blocks.length) void savePage(key, r).catch(() => {});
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
  if (msg.warm) {
    if (!disabled && !clear) {
      const worker = workerFor(slots[0]);
      if (msg.options.speed === "turbo" && msg.options.lang !== msg.options.to)
        worker.postMessage({ warm: msg.options.lang });
      clearTimeout(idle);
      idle = window.setTimeout(() => {
        clear = true;
        pump();
      }, 300000);
    }
    reply({ ok: true });
    return;
  }
  if (msg.shutdown || msg.cancel !== undefined) {
    const stale = (q: Job) =>
      !q.preview &&
      (msg.shutdown ||
        (q.owner === msg.cancel && q.generation !== msg.generation));
    for (const job of hashing)
      if (stale(job)) {
        hashing.delete(job);
        job.reply({ error: "View changed." });
      }
    for (let i = waiting.length - 1; i >= 0; i--)
      if (stale(waiting[i]))
        waiting.splice(i, 1)[0].reply({ error: "View changed." });
    if (msg.shutdown) for (const slot of slots) slot.abort?.();
    else {
      reply({ ok: true });
      return;
    }
  }
  if (msg.release || msg.shutdown) {
    clearTimeout(idle);
    epoch++;
    tiles.clear();
    clear = true;
    reply({ ok: true });
    pump();
    return;
  }
  const job = { ...msg, reply };
  hashing.add(job);
  void submit(job)
    .finally(() => hashing.delete(job))
    .catch((e) => reply({ error: errorText(e) }));
  return true;
});

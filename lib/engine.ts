import { resource } from "./paths";
import { detect, personalize, modelInput } from "./detect";
import { asset, installed, list, ids, has } from "./packs";
import { bundled } from "./bundled";
import { PaddleOCR } from "@paddleocr/paddleocr-js";
import {
  defaults,
  type Frame,
  type Result,
  type Lang,
  type Rect,
  type Engine,
  type Line,
  type Block,
} from "./shared";
import { group, toScreen } from "./geometry";
import { record, cacheKey } from "./cache";

let model: Awaited<ReturnType<typeof PaddleOCR.create>> | undefined;
let currentModel = "";
const hot = new Map<string, NonNullable<typeof model>>();
let translator: Engine | undefined;
let translating: Lang | undefined,
  output: Engine | undefined,
  dest = "";
// Each worker processes one frame at a time. Overlap the first visible
// frame's OCR and translator startup, then reuse that model on a cache miss.
let warming: { lang: Lang; ready: Promise<Engine | undefined> } | undefined;
export function warmTranslator(lang: Lang) {
  if (!translator && !warming && (lang === "ko" || lang === "ja"))
    warming = { lang, ready: bundled(lang, "en").catch(() => undefined) };
}
function discardWarm() {
  if (warming) void warming.ready.then((engine) => engine?.destroy());
  warming = undefined;
}
export async function release() {
  discardWarm();
  translator?.destroy();
  output?.destroy();
  output = translator = undefined;
  const old = new Set([...hot.values(), model]);
  hot.clear();
  model = undefined;
  recent.clear();
  previous = undefined;
  for (const m of old) await m?.dispose();
}

const partial = new WeakSet<Line[]>();
const recent = new Map<string, Line[]>();

async function recognize(
  canvas: HTMLCanvasElement,
  lang: Lang,
  key: string,
  force = false,
  turbo = false,
) {
  if (!force && recent.has(key)) return recent.get(key)!;
  const det = "PP-OCRv5_mobile_det";
  const rec = (lang === "ko" ? "korean_" : "") + "PP-OCRv5_mobile_rec";
  const modelUrl = (id: string) => resource("models/" + id + ".tar");
  if (hot.has(rec)) {
    model = hot.get(rec);
    currentModel = rec;
  }
  if (!model || rec !== currentModel) {
    if (model && !hot.has(currentModel)) await model.dispose();
    model = undefined;
    const data = await asset(lang === "ko" ? "kr" : "cjk", "ocr");
    model = await PaddleOCR.create({
      fetch: async (input, init) =>
        String(input).includes(rec) ? new Response(data) : fetch(input, init),
      textDetectionModelName: det,
      textRecognitionModelName: rec,
      textDetectionModelAsset: { url: modelUrl(det) },
      textRecognitionModelAsset: { url: modelUrl(rec) },
      textDetLimitType: "max",
      textDetLimitSideLen: 1280,
      textRecScoreThresh: 0,
      ortOptions: {
        backend: "wasm",
        numThreads: 1,
        wasmPaths: resource("ort/"),
      },
    });
    currentModel = rec;
  }
  if (turbo) hot.set(rec, model);
  const image = await createImageBitmap(canvas);
  const [data] = await model.predict(image).finally(() => image.close());
  const lines = data.items.map(({ poly, text, score }) => {
    const xs = poly.map((p) => p[0]),
      ys = poly.map((p) => p[1]);
    const x = Math.min(...xs),
      y = Math.min(...ys);
    return {
      text,
      score,
      x,
      y,
      w: Math.max(...xs) - x,
      h: Math.max(...ys) - y,
    };
  });
  if (data.metrics.detectedBoxes > lines.length) partial.add(lines);
  recent.set(key, lines);
  if (recent.size > 64) recent.delete(recent.keys().next().value!);
  return lines;
}

async function translateBatch(
  lang: Lang,
  input: string[],
  to: string,
  force = false,
) {
  const texts = [...new Set(input.map((t) => modelInput(lang, t)))];
  const values = new Map<string, string>();
  let hits = 0;
  if (lang === to)
    return { values: new Map(texts.map((t) => [t, t])), hits: texts.length };
  const entries = await Promise.all(
    texts.map(async (text) => ({ text, key: await cacheKey(lang, text, to) })),
  );
  if (!force)
    await Promise.all(
      entries.map(async ({ text, key }) => {
        const hit = await record("readonly", (s) => s.get(key)).catch(
          () => undefined,
        );
        if (hit) {
          values.set(text, hit);
          hits++;
        }
      }),
    );
  const missing = entries.filter((e) => !values.has(e.text));
  if (missing.length) {
    if (!translator || translating !== lang) {
      translator?.destroy();
      translator = undefined;
      if (warming?.lang !== lang) discardWarm();
      const warm = warming;
      warming = undefined;
      translator = (await warm?.ready) ?? (await bundled(lang, "en"));
      translating = lang;
    }
    if (dest !== to) {
      output?.destroy();
      output = undefined;
      dest = to;
    }
    for (let i = 0; i < missing.length; i += 16) {
      const batch = missing.slice(i, i + 16);
      let results = await translator.batch(batch.map((e) => e.text));
      if (to !== "en") {
        output ??= await bundled("en", to);
        results = await output.batch(results);
      }
      await Promise.all(
        batch.map(async ({ text, key }, i) => {
          const value = results[i];
          values.set(text, value);
          if (value)
            await record("readwrite", (s) => s.put(value, key)).catch(() => {});
        }),
      );
    }
  }
  return { values, hits };
}
function makeCanvas() {
  return typeof document === "undefined"
    ? (new OffscreenCanvas(1, 1) as unknown as HTMLCanvasElement)
    : document.createElement("canvas");
}
function overlap(a: Rect, b: Rect) {
  const intersect = (x: number, w: number, y: number, h: number) =>
    Math.max(0, Math.min(x + w, y + h) - Math.max(x, y));
  return (
    (intersect(a.x, a.w, b.x, b.w) * intersect(a.y, a.h, b.y, b.h)) /
    Math.max(1, Math.min(a.w * a.h, b.w * b.h))
  );
}
// Limit the second pass to small or weak detections. A high-confidence
// candidate must still contain the expected script and fit the same region.
async function refine(
  canvas: HTMLCanvasElement,
  lines: Line[],
  lang: Lang,
  key: string,
  force: boolean,
  turbo: boolean,
) {
  const out = lines.slice();
  const suspect = (l: Line) =>
    !force && l.text.trim().length === 1 && l.w > 2 * l.h && l.score < 0.91;
  const targets = lines
    .filter(
      (l) =>
        l.score >= 0.25 &&
        (suspect(l) ||
          l.score < 0.8 ||
          (Math.min(l.h, l.w) < 18 && l.score < 0.94)) &&
        l.w > 3 &&
        l.h > 3,
    )
    .sort((a, b) => a.score - b.score)
    .slice(0, turbo ? 5 : 2);
  for (const a of targets) {
    const pad = Math.max(6, Math.min(a.w, a.h) * 0.35);
    const x = Math.max(0, Math.floor(a.x - pad)),
      y = Math.max(0, Math.floor(a.y - pad));
    const w = Math.min(canvas.width - x, Math.ceil(a.w + pad * 2)),
      h = Math.min(canvas.height - y, Math.ceil(a.h + pad * 2));
    const scale = Math.min(3, 880 / Math.max(w, h));
    if (scale < 1.15 || w <= 0 || h <= 0) continue;
    const crop = makeCanvas();
    crop.width = Math.round(w * scale);
    crop.height = Math.round(h * scale);
    const c = crop.getContext("2d")!;
    c.filter =
      (background(canvas.getContext("2d")!, a).dark ? "invert(1) " : "") +
      "grayscale(1) contrast(1.5)";
    c.imageSmoothingQuality = "high";
    // Smooth isolated speckles on enlarged, weak text before the second pass.
    if (a.score < 0.65 && scale >= 2.5) c.filter += " blur(0.45px)";
    c.drawImage(canvas, x, y, w, h, 0, 0, crop.width, crop.height);
    const candidates = await recognize(
      crop,
      lang,
      key + ":" + lang + ":" + [x, y, w, h],
      force,
      turbo,
    );
    const improved = candidates
      .map((b) => ({
        ...b,
        x: x + b.x / scale,
        y: y + b.y / scale,
        w: b.w / scale,
        h: b.h / scale,
      }))
      .filter(
        (b) =>
          b.score > Math.max(0.62, a.score + 0.05) &&
          overlap(a, b) > 0.65 &&
          b.text.length >= a.text.length * 0.65 &&
          (lang === "ko" ? /[가-힣]/ : /[ぁ-ヿ一-鿿]/).test(b.text),
      )
      .sort((a, b) => b.score - a.score)[0];
    if (improved)
      out[lines.indexOf(a)] = {
        ...a,
        score: improved.score,
        text: improved.text,
      };
    else if (
      suspect(a) &&
      !candidates.some((b) => b.text.trim() === a.text.trim() && b.score > 0.56)
    )
      out[lines.indexOf(a)] = { ...a, score: 0 };
  }
  return out;
}
function background(ctx: CanvasRenderingContext2D, r: Rect) {
  const x = Math.max(0, Math.floor(r.x) - 2),
    y = Math.max(0, Math.floor(r.y) - 2);
  const w = Math.max(1, Math.min(ctx.canvas.width - x, Math.ceil(r.w) + 4));
  const h = Math.max(1, Math.min(ctx.canvas.height - y, Math.ceil(r.h) + 4));
  const pixels = ctx.getImageData(x, y, w, h).data;
  const samples: number[][] = [];
  for (let j = 0; j < h; j += 2)
    for (let i = 0; i < w; i += 2) {
      if (i > 2 && i < w - 3 && j > 2 && j < h - 3) continue;
      const k = (j * w + i) * 4;
      samples.push([pixels[k], pixels[k + 1], pixels[k + 2]]);
    }
  const rgb = [0, 1, 2].map(
    (c) => samples.map((s) => s[c]).sort((a, b) => a - b)[samples.length >> 1],
  );
  // Center the mask on the lettering when the detector includes excess
  // whitespace. Retain the detector size so longer English text still fits.
  const dark = rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114 < 135;
  const box = { x: r.x, y: r.y, w: r.w, h: r.h };
  if (
    samples.filter((s) => s.every((v, i) => Math.abs(v - rgb[i]) < 15)).length >
    samples.length * 0.9
  ) {
    let left = w,
      right = -1,
      top = h,
      bottom = -1;
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const k = 4 * (j * w + i);
        if (Math.abs(pixels[k + 1] - rgb[1]) > 65) {
          left = Math.min(left, i);
          right = Math.max(right, i);
          top = Math.min(top, j);
          bottom = Math.max(bottom, j);
        }
      }
    if (right - left > w * 0.45 && bottom - top > h * 0.35) {
      box.x = x + (left + right + 1 - r.w) / 2;
      box.y = y + (top + bottom + 1 - r.h) / 2;
    }
  }
  return { color: "rgb(" + rgb.join(",") + ")", dark, box };
}
// Keep one fingerprint per CSS row and translated boxes, never screenshots.
// Require an exact match across the overlap and leave context around the seam.
type Screen = {
  key: string;
  top: number;
  hashes: Map<number, string>;
  blocks: Block[];
  seam?: number;
};
let previous: Screen | undefined;
async function overlapScreen(
  frame: Frame,
  canvas: HTMLCanvasElement,
  scale: number,
) {
  const top = frame.manualTop;
  if (
    top === undefined ||
    !Number.isInteger(top) ||
    !Number.isInteger(scale) ||
    scale < 1
  )
    return;
  const key = JSON.stringify([
    canvas.width,
    canvas.height,
    scale,
    frame.lang,
    frame.options?.auto,
    frame.options?.to,
    frame.options?.series,
    frame.options?.speed,
    frame.rules,
  ]);
  const pixels = canvas
    .getContext("2d")!
    .getImageData(0, 0, canvas.width, canvas.height).data;
  const stride = 4 * canvas.width * scale;
  const screen: Screen = { key, top, hashes: new Map(), blocks: [] };
  const pending = [];
  for (let y = top; y < top + frame.height; y++) {
    const offset = (y - top) * stride;
    pending.push(
      crypto.subtle
        .digest("SHA-256", pixels.subarray(offset, offset + stride))
        .then((d) => screen.hashes.set(y, new Uint8Array(d).join("."))),
    );
  }
  await Promise.all(pending);
  const old = previous;
  if (!old || old.key !== key || top <= old.top) return screen;
  const delta = top - old.top;
  let end = top;
  while (
    screen.hashes.has(end) &&
    screen.hashes.get(end) === old.hashes.get(end)
  )
    end++;
  if (end - top < frame.height * 0.4) return screen;
  const shifted = old.blocks
    .map((b) => ({ ...b, y: b.y - delta }))
    .filter((b) => b.y + b.h > 0);
  let seam = end - top - 128;
  for (const b of shifted.sort((a, b) => b.y - a.y)) {
    if (b.y - 36 < seam && b.y + b.h + 36 > seam) seam = Math.floor(b.y - 36);
  }
  if (seam < frame.height * 0.25 || shifted.some((b) => b.y < 0)) return screen;
  screen.blocks = shifted.filter((b) => b.y + b.h < seam);
  if (!screen.blocks.length) return screen;
  return { ...screen, seam };
}
export async function processFrame(
  frame: Frame,
  preview = false,
): Promise<Result> {
  const start = performance.now();
  const {
    width,
    height,
    image,
    area = { x: 0, y: 0, w: width, h: height },
    force,
  } = frame;
  const o = frame.options ?? { ...defaults, lang: frame.lang, auto: false };
  const stored = await list(),
    choices = installed(stored);
  let lang = frame.lang;
  if (o.auto && !choices.includes(lang) && choices.length) lang = choices[0];
  if (!has(ids(lang, o.to), stored))
    throw Error("Open KrawTIE settings and install the selected languages.");
  const manual = !!frame.area && !frame.strip && !frame.band;
  if (
    !preview &&
    !translator &&
    !warming &&
    o.speed === "turbo" &&
    !frame.locked &&
    !manual &&
    frame.direct !== "ahead" &&
    lang !== o.to &&
    (lang === "ko" || lang === "ja")
  ) {
    warmTranslator(lang);
  }
  const bitmap = await createImageBitmap(await (await fetch(image)).blob());
  // A browser sidebar can crop the bitmap without scaling its content.
  const ratioX = bitmap.width / width,
    ratioY = bitmap.height / height;
  const cropped =
    frame.dpr &&
    Math.abs(ratioX - ratioY) > 0.006 &&
    Math.max(ratioX, ratioY) <= frame.dpr + 0.005;
  const sx = cropped ? frame.dpr! : ratioX,
    sy = cropped ? frame.dpr! : ratioY;
  const canvas = makeCanvas();
  const scale = Math.min(
    1600 / Math.max(area.w, area.h),
    manual ? Math.max(2, sx) : sx,
  );
  canvas.width = Math.round(area.w * scale);
  canvas.height = Math.round(area.h * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(
    bitmap,
    area.x * sx,
    area.y * sy,
    area.w * sx,
    area.h * sy,
    0,
    0,
    canvas.width,
    canvas.height,
  );

  const screen = await overlapScreen(frame, canvas, scale);
  if (screen?.seam) {
    area.y = screen.seam;
    area.h -= screen.seam;
    canvas.height = area.h * scale;
    ctx.drawImage(
      bitmap,
      0,
      area.y * sy,
      width * sx,
      area.h * sy,
      0,
      0,
      canvas.width,
      canvas.height,
    );
  }
  bitmap.close();
  // A blank gutter can have solid margins. Only skip it if the remaining
  // pixel rows are identical, apart from at most two horizontal boundaries.
  if (screen?.seam && scale === 1) {
    let edges = 0;
    for (let y = screen.top + screen.seam + 1; y < screen.top + height; y++) {
      if (screen.hashes.get(y) !== screen.hashes.get(y - 1)) edges++;
      if (edges > 2) break;
    }
    if (edges <= 2) {
      previous = screen;
      return {
        blocks: screen.blocks,
        hits: screen.blocks.length,
        source: screen.blocks[0].source,
        elapsed: Math.round(performance.now() - start),
      };
    }
  }
  const hash = await crypto.subtle.digest(
    "SHA-256",
    ctx.getImageData(0, 0, canvas.width, canvas.height).data,
  );
  const key =
    lang +
    ":" +
    (frame.area ? "crop:" : "full:") +
    canvas.width +
    ":" +
    new Uint8Array(hash).join(".");
  // A selected area can isolate white lettering on a dark balloon.
  if (
    manual &&
    background(ctx, { x: 0, y: 0, w: canvas.width, h: canvas.height }).dark
  ) {
    ctx.globalCompositeOperation = "difference";
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  const turbo = o.speed === "turbo";
  let secondary: Line[] = [],
    secondLang = lang;
  let lines = await recognize(canvas, lang, key, force, turbo);
  let guess = detect(lines, choices, lang);
  const ambiguous =
    (turbo || o.speed === "adaptive") &&
    (partial.has(lines) ||
      lines.some(
        (l) => l.score < 0.82 || (lang === "ko" && !/[가-힣]/.test(l.text)),
      ));
  const alternate = choices.find((l) => (l === "ko") !== (lang === "ko"));
  if (
    o.auto &&
    alternate &&
    !(
      guess.confidence >= 3 &&
      guess.lang === lang &&
      !ambiguous &&
      lines.every((l) => l.score > 0.9) &&
      lines.some(
        (l) =>
          l.score > 0.95 &&
          (lang === "ko" ? /[가-힣]{3}/ : /[ぁ-ヿ]{2}/).test(l.text),
      )
    ) &&
    (!guess.english || partial.has(lines)) &&
    (ambiguous ||
      (turbo && lines.length === 0 && !frame.locked) ||
      (guess.confidence > 0 && guess.confidence < 2) ||
      frame.force ||
      (!frame.strip && !frame.area && !frame.locked) ||
      (turbo && lines.some((l) => l.score < 0.8)) ||
      (!guess.confidence && lines.length > 0))
  ) {
    const extra = await recognize(
      canvas,
      alternate,
      key + alternate,
      force,
      turbo,
    );
    const other = detect(extra, choices, alternate);
    if (other.confidence > guess.confidence) {
      secondary = lines;
      secondLang = lang;
      lines = extra;
      lang = alternate;
      guess = other;
    } else {
      secondary = extra;
      secondLang = alternate;
    }
  }
  if (o.auto && choices.includes(guess.lang)) lang = guess.lang;
  if (
    !manual &&
    !guess.confidence &&
    !guess.english &&
    (canvas.width < 1100 || turbo) &&
    !frame.strip
  ) {
    ctx.globalCompositeOperation = "difference";
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const inverse = await recognize(
      canvas,
      lang,
      key + "negative",
      force,
      turbo,
    );
    if (detect(inverse, choices, lang).confidence > 0) lines = inverse;
  }
  if (ctx.globalCompositeOperation === "difference") {
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = "source-over";
  }
  const dropped = partial.has(lines);
  // Recover dropped detections without replacing already readable lines.
  if (
    partial.has(lines) &&
    (turbo || o.speed === "adaptive") &&
    !guess.english
  ) {
    const retry = makeCanvas();
    retry.width = canvas.width;
    retry.height = canvas.height;
    const c = retry.getContext("2d")!;
    c.filter = "grayscale(1) contrast(1.6)";
    c.drawImage(canvas, 0, 0);
    const recovered = await recognize(
      retry,
      lang,
      key + lang + ":contrast",
      force,
      turbo,
    );
    lines = lines.slice();
    for (const l of recovered)
      if (
        l.score >= 0.88 &&
        (lang === "ko" ? /[가-힣]{2}/ : /[ぁ-ヿ一-鿿]{2}/).test(l.text) &&
        !lines.some((a) => overlap(a, l) > 0.2)
      )
        lines.push(l);
  }
  if (o.speed !== "eco" || force)
    lines = await refine(canvas, lines, lang, key, !!force, turbo);
  const groups = group(lines, lang, manual).map((g) => ({ ...g, lang }));
  if (o.auto && !manual && secondary.length) {
    for (const g of group(secondary, secondLang)) {
      if (
        g.score < 0.84 ||
        !(secondLang === "ko" ? /[가-힣]{2}/u : /[ぁ-ヿ]/u).test(g.text)
      )
        continue;
      const same = groups.findIndex((b) => overlap(b, g) > 0.42);
      if (same < 0) groups.push({ ...g, lang: secondLang });
      else if (groups[same].score + 0.08 < g.score)
        groups[same] = { ...g, lang: secondLang };
    }
  }
  const blocks: Block[] = screen?.blocks ?? [];
  let hits = blocks.length,
    warning: string | undefined;
  for (const src of new Set(groups.map((g) => g.lang))) {
    const subset = groups.filter((g) => g.lang === src);
    const rs = (frame.rules || [])
      .filter(
        (r) =>
          r.src === src &&
          r.to === o.to &&
          (!r.series || r.series === o.series),
      )
      .sort((a, b) => Number(!!b.series) - Number(!!a.series));
    const parts: string[] = [];
    for (const g of subset)
      await personalize(g.text, rs, async (t) => {
        parts.push(t);
        return "";
      });
    let values = new Map<string, string>();
    try {
      const r = await translateBatch(src, parts, o.to, force);
      values = r.values;
      hits += r.hits;
    } catch (e) {
      translator?.destroy();
      translator = undefined;
      output?.destroy();
      output = undefined;
      if (!preview) throw e;
      warning =
        "Translation error. " + (e instanceof Error ? e.message : String(e));
    }
    for (const g of subset) {
      const en = await personalize(
        g.text,
        rs,
        async (t) => values.get(modelInput(src, t)) || "",
      );
      const { box, color, dark } = background(ctx, g);
      blocks.push({
        ...toScreen(box, area, canvas.width, canvas.height),
        source: src,
        text: g.text,
        en,
        color,
        dark,
        score: g.score,
      });
    }
  }
  if (screen && !warning && blocks.every((b) => (b.score ?? 1) >= 0.85))
    previous = screen;
  // Only flag plausible dialogue. Thin strokes and texture in the artwork
  // can produce low-scoring single-symbol detections on almost every panel.
  const retryCenters = frame.compactScan
    ? lines
        .filter(
          (l) =>
            l.score >= 0.25 &&
            (l.score < 0.8 || (Math.min(l.w, l.h) < 13 && l.score < 0.95)) &&
            (lang === "ko" ? /[가-힣]/ : /[ぁ-ヿ一-鿿]/).test(l.text),
        )
        .map((l) => area.y + ((l.y + l.h / 2) * area.h) / canvas.height)
    : undefined;
  return {
    blocks,
    retryCenters,
    largeKorean:
      !!frame.compactScan &&
      blocks.length > 0 &&
      blocks.every((b) => b.source === "ko") &&
      !dropped &&
      lines.length > 0 &&
      lines.every((l) => l.score > 0.94 && Math.min(l.w, l.h) >= 21),
    retryAtFull:
      frame.compactScan &&
      (dropped ||
        blocks.some((b) => (b.score ?? 1) < 0.86) ||
        !!retryCenters?.length),
    hits,
    source: blocks.length ? lang : undefined,
    warning,
    elapsed: Math.round(performance.now() - start),
  };
}

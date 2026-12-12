import { resource, inExtension } from "./paths";
import { detect, personalize } from "./detect";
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
let translator: Engine | undefined;
let translating: Lang | undefined,
  output: Engine | undefined,
  dest = "";
export async function release() {
  translator?.destroy();
  output?.destroy();
  output = translator = undefined;
  const old = model;
  model = undefined;
  recent.clear();
  mobileTranslations.clear();
  await old?.dispose();
}
const mobileTranslations = new Map<string, string>();
const recent = new Map<string, Line[]>();

async function recognize(
  canvas: HTMLCanvasElement,
  lang: Lang,
  key: string,
  force = false,
) {
  if (!force && recent.has(key)) return recent.get(key)!;
  const det = "PP-OCRv5_mobile_det";
  const rec = (lang === "ko" ? "korean_" : "") + "PP-OCRv5_mobile_rec";
  const modelUrl = (id: string) => resource("models/" + id + ".tar");
  if (!model || rec !== currentModel) {
    await model?.dispose();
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
      textRecScoreThresh: 0.2,
      ortOptions: {
        backend: "wasm",
        numThreads: 1,
        wasmPaths: resource("ort/"),
      },
    });
    currentModel = rec;
  }
  const [data] = await model.predict(canvas);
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
  recent.set(key, lines);
  if (recent.size > 64) recent.delete(recent.keys().next().value!);
  return lines;
}

async function translate(lang: Lang, text: string, to: string, force = false) {
  if (lang === to) return { en: text, hit: true };
  const key = inExtension
    ? await cacheKey(lang, text, to)
    : JSON.stringify([lang, to, text]);
  if (typeof key === "string" && !force) {
    const saved = mobileTranslations.get(key);
    if (saved) {
      mobileTranslations.delete(key);
      mobileTranslations.set(key, saved);
      return { en: saved, hit: true };
    }
  }
  if (inExtension && !force) {
    const saved = await record("readonly", (s) => s.get(key)).catch(() => null);
    if (saved) return { en: saved as string, hit: true };
  }
  if (!translator || translating !== lang) {
    translator?.destroy();
    translator = undefined;
    translator = await bundled(lang, "en");
    translating = lang;
  }
  let en = (await translator.translate(text)).trim();
  if (dest !== to) {
    output?.destroy();
    output = undefined;
    dest = to;
  }
  if (to !== "en" && en) {
    output ??= await bundled("en", to);
    en = (await output.translate(en)).trim();
  }
  if (typeof key === "string" && en) {
    mobileTranslations.set(key, en);
    if (mobileTranslations.size > 256)
      mobileTranslations.delete(mobileTranslations.keys().next().value!);
  } else if (en)
    await record("readwrite", (s) => s.put(en, key)).catch(() => {});
  return { en, hit: false };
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
  const manual = !!frame.area && !frame.strip;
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
  const canvas = document.createElement("canvas");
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
  bitmap.close();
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
  let lines = await recognize(canvas, lang, key, force);
  let guess = detect(lines, choices, lang);
  const alternate = choices.find((l) => (l === "ko") !== (lang === "ko"));
  if (
    o.auto &&
    alternate &&
    !(
      guess.confidence >= 3 &&
      guess.lang === "ko" &&
      lang === "ko" &&
      lines.some((l) => l.score > 0.95 && /[가-힣]{3}/.test(l.text))
    ) &&
    !guess.english &&
    ((guess.confidence > 0 && guess.confidence < 2) ||
      frame.force ||
      (!frame.strip && !frame.area && !frame.locked) ||
      (!guess.confidence && lines.length > 0))
  ) {
    const extra = await recognize(canvas, alternate, key + alternate, force);
    const other = detect(extra, choices, alternate);
    if (other.confidence > guess.confidence) {
      lines = extra;
      lang = alternate;
      guess = other;
    }
  }
  if (o.auto && choices.includes(guess.lang)) lang = guess.lang;
  if (!manual && o.stopEnglish && o.to === "en" && guess.english)
    return {
      blocks: [],
      english: true,
      hits: 0,
      elapsed: Math.round(performance.now() - start),
    };
  if (
    !manual &&
    !guess.confidence &&
    !guess.english &&
    canvas.width < 1100 &&
    !frame.strip
  ) {
    ctx.globalCompositeOperation = "difference";
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const inverse = await recognize(canvas, lang, key + "negative", force);
    if (detect(inverse, choices, lang).confidence > 0) lines = inverse;
  }
  if (ctx.globalCompositeOperation === "difference") {
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = "source-over";
  }
  const groups = group(lines, lang, manual);
  const blocks: Block[] = [];
  let hits = 0,
    warning: string | undefined;
  for (const g of groups) {
    let en = "";
    if (!warning) {
      try {
        en = await personalize(
          g.text,
          (frame.rules || []).filter((r) => r.src === lang && r.to === o.to),
          async (value) => {
            const tr = await translate(lang, value, o.to, force);
            if (tr.hit) hits++;
            return tr.en;
          },
        );
      } catch (e) {
        translator?.destroy();
        translator = undefined;
        if (!preview) throw e;
        warning =
          "Translation error. " + (e instanceof Error ? e.message : String(e));
      }
    }
    const { box, color, dark } = background(ctx, g);
    blocks.push({
      ...toScreen(box, area, canvas.width, canvas.height),
      source: lang,
      text: g.text,
      en,
      color,
      dark,
    });
  }
  return {
    blocks,
    hits,
    source: blocks.length ? lang : undefined,
    warning,
    elapsed: Math.round(performance.now() - start),
  };
}

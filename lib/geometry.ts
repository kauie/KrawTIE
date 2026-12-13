import type { Lang, Line, Rect } from "./shared.ts";

const scripts = {
  ko: /[가-힣ㄱ-ㅎㅏ-ㅣ]/u,
  ja: /[ぁ-ヿ一-鿿々]/u,
  zh: /[一-鿿]/u,
  "zh-Hant": /[一-鿿]/u,
};
const vertical = (a: Rect) => a.h > a.w * 1.45;
function adjacent(a: Line, b: Line) {
  const v = vertical(a) || vertical(b);
  const transpose = (r: Rect) => (v ? { x: r.y, y: r.x, w: r.h, h: r.w } : r);
  const l = transpose(a),
    r = transpose(b);
  const size = Math.max(l.h, r.h);
  const gap = Math.max(l.y, r.y) - Math.min(l.y + l.h, r.y + r.h);
  const aligned =
    Math.abs(l.x + l.w / 2 - r.x - r.w / 2) <
    Math.max(size * 0.75, Math.max(l.w, r.w) * 0.36);
  return (
    size < Math.min(l.h, r.h) * 1.85 &&
    gap >= -size * 0.45 &&
    gap < size * 0.78 &&
    aligned
  );
}
export function union(lines: Rect[]): Rect {
  const x = Math.min(...lines.map((a) => a.x)),
    y = Math.min(...lines.map((a) => a.y));
  return {
    x,
    y,
    w: Math.max(...lines.map((a) => a.x + a.w)) - x,
    h: Math.max(...lines.map((a) => a.y + a.h)) - y,
  };
}
export function group(input: Line[], lang: Lang, manual = false) {
  const lines = input.filter(
    (a) =>
      a.score >= (manual ? 0.25 : 0.56) &&
      a.w > 1 &&
      a.h > 1 &&
      a.text.trim() &&
      (manual || scripts[lang].test(a.text)),
  );
  // OCR can split one horizontal line into separate words, especially
  // when a manual selection increases the scale of the image.
  lines.sort((a, b) => a.x - b.x);
  const rows: Line[] = [];
  for (const word of lines) {
    const left = rows.findLast((l) => {
      const gap = word.x - l.x - l.w;
      return (
        !vertical(l) &&
        !vertical(word) &&
        Math.abs(l.y + l.h / 2 - word.y - word.h / 2) <
          Math.min(l.h, word.h) * 0.32 &&
        Math.max(l.h, word.h) < 1.6 * Math.min(l.h, word.h) &&
        gap >= -0.2 * l.h &&
        gap < 0.65 * l.h
      );
    });
    if (left)
      Object.assign(left, union([left, word]), {
        score: Math.min(left.score, word.score),
        text:
          left.text +
          (lang === "ko" &&
          word.x - left.x - left.w > 0.12 * left.h &&
          !/^[!?.,]/.test(word.text)
            ? " "
            : "") +
          word.text,
      });
    else rows.push({ ...word });
  }
  const groups: Line[][] = [];
  for (const line of rows) {
    const close = groups.filter((g) => g.some((a) => adjacent(a, line)));
    const first = close.shift() ?? [];
    if (!first.length) groups.push(first);
    for (const other of close) {
      first.push(...other);
      groups.splice(groups.indexOf(other), 1);
    }
    first.push(line);
  }
  return groups.map((g) => {
    const v = g.some(vertical);
    g.sort((a, b) => (v ? b.x - a.x : a.y - b.y));
    return {
      ...union(g),
      score: Math.min(...g.map((l) => l.score)),
      text: g.map((a) => a.text.trim()).join(lang === "ko" ? " " : ""),
    };
  });
}
export function toScreen(
  r: Rect,
  area: Rect,
  width: number,
  height: number,
): Rect {
  return {
    x: area.x + (r.x * area.w) / width,
    y: area.y + (r.y * area.h) / height,
    w: (r.w * area.w) / width,
    h: (r.h * area.h) / height,
  };
}

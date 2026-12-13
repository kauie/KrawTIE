import type { Block, Rect } from "./shared";
type Art = HTMLElement;
type Panel = Rect & { art: Art; id: string };
type Region = { panel: Panel; start: number; end: number };
export function panels(): Panel[] {
  const out: Panel[] = [];
  for (const art of document.querySelectorAll<Art>(
    "img,canvas,[data-cut-index]",
  )) {
    if (!art.hasAttribute("data-cut-index") && art.closest("[data-cut-index]"))
      continue;
    const r = art.getBoundingClientRect();
    if (r.width < 140 || r.height < 60 || r.right <= 0) continue;
    const img = art instanceof HTMLImageElement;
    const id = art.hasAttribute("data-cut-index")
      ? "cut:" + art.dataset.cutIndex
      : img
        ? art.currentSrc || art.src
        : art instanceof HTMLCanvasElement
          ? art.width + "x" + art.height
          : "";
    if (!id || getComputedStyle(art).visibility === "hidden") continue;
    out.push({
      art,
      id,
      x: scrollX + r.left,
      y: scrollY + r.top,
      w: r.width,
      h: r.height,
    });
  }
  return out;
}
export function project(rect: Rect, from: Rect, to: Rect): Rect {
  return {
    x: to.x + ((rect.x - from.x) * to.w) / from.w,
    y: to.y + ((rect.y - from.y) * to.h) / from.h,
    w: (rect.w * to.w) / from.w,
    h: (rect.h * to.h) / from.h,
  };
}
function resolve(list: Panel[]) {
  const byNode = new Map(list.map((p) => [p.art, p]));
  const byId = new Map<string, Panel | undefined>();
  for (const p of list) byId.set(p.id, byId.has(p.id) ? undefined : p);
  return (old: Panel) => {
    const p = byNode.get(old.art);
    if (p?.id === old.id) return p;
    if (
      !p &&
      (old.art instanceof HTMLImageElement || old.id.startsWith("cut:"))
    )
      return byId.get(old.id);
  };
}
export function bookmark() {
  const x = scrollX,
    y = scrollY;
  const p = panels().find((a) => a.y <= y + 1 && a.y + a.h > y);
  return () => {
    const current = p && resolve(panels())(p);
    window.scrollTo({
      left: x,
      top: current && p ? current.y + ((y - p.y) * current.h) / p.h : y,
      behavior: "instant",
    });
  };
}
export class Layout {
  private anchors = new WeakMap<Block, { panel: Panel; original: Rect }>();
  private ranges: Region[] = [];
  private observed = new Set<Art>();
  private observer: ResizeObserver;
  private sizes = new WeakMap<Element, string>();
  constructor(change: () => void) {
    this.observer = new ResizeObserver((entries) => {
      let changed = false;
      for (const e of entries) {
        const size = e.contentRect.width + "/" + e.contentRect.height;
        if (!this.observed.has(e.target as Art)) continue;
        if (this.sizes.has(e.target) && this.sizes.get(e.target) !== size)
          changed = true;
        this.sizes.set(e.target, size);
      }
      if (changed) change();
    });
  }
  clear() {
    this.ranges = [];
    this.anchors = new WeakMap();
    this.observed.clear();
    this.sizes = new WeakMap();
    this.observer.disconnect();
  }
  record(
    list: Panel[],
    incoming: Block[],
    top: number,
    bottom: number,
    full: boolean,
  ) {
    const relevant = list.filter((p) => p.y < bottom && p.y + p.h > top);
    for (const p of relevant) {
      if (!this.observed.has(p.art)) {
        this.observed.add(p.art);
        this.observer.observe(p.art);
      }
      if (full)
        this.ranges.push({
          panel: p,
          start: Math.max(0, (top - p.y) / p.h),
          end: Math.min(1, (bottom - p.y) / p.h),
        });
    }
    if (this.ranges.length > 4000) this.ranges = this.ranges.slice(-3000);
    for (const b of incoming) {
      const x = b.x + b.w / 2,
        y = b.y + b.h / 2;
      const panel = relevant.find(
        (p) => x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h,
      );
      if (panel)
        this.anchors.set(b, {
          panel,
          original: { x: b.x, y: b.y, w: b.w, h: b.h },
        });
    }
  }
  reflow(blocks: Block[], cover: (start: number, end: number) => void) {
    const find = resolve(panels());
    this.ranges = this.ranges.filter((r) => {
      const p = find(r.panel);
      if (!p) return false;
      cover(p.y + r.start * p.h, p.y + r.end * p.h);
      return true;
    });
    return blocks.filter((b) => {
      const anchor = this.anchors.get(b);
      if (!anchor) return false;
      const p = find(anchor.panel);
      if (!p) return false;
      Object.assign(b, project(anchor.original, anchor.panel, p));
      return true;
    });
  }
}

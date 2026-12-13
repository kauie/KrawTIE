// Only sample pixels the page itself can read. Never re-fetch a private image.
type Art = HTMLImageElement | HTMLCanvasElement;
export type Tile = {
  art: Art;
  url: string;
  left: number;
  top: number;
  width: number;
  height: number;
  offset: number;
  full: number;
};
export function discover(whole: boolean): Tile[] {
  const out: Tile[] = [];
  const elements = document.querySelectorAll<Art>("img,canvas");
  let end = 0;
  for (const art of elements) {
    const r = art.getBoundingClientRect();
    if (
      r.width < Math.min(310, innerWidth * 0.45) ||
      r.height < 150 ||
      r.right < innerWidth * 0.25 ||
      r.left > innerWidth * 0.75
    )
      continue;
    if (!whole && (r.bottom < -innerHeight || r.top > innerHeight * 3.75))
      continue;
    const css = getComputedStyle(art);
    if (css.visibility === "hidden" || css.opacity === "0") continue;
    const img = art instanceof HTMLImageElement;
    const nw = img ? art.naturalWidth : art.width,
      nh = img ? art.naturalHeight : art.height;
    const top = r.top + scrollY;
    if (
      !nw ||
      !nh ||
      css.transform !== "none" ||
      css.position === "fixed" ||
      css.position === "sticky" ||
      Math.abs((nw * r.height) / (nh * r.width) - 1) > 0.025 ||
      (whole && (top - end > innerHeight * 0.72 || top < end - 16))
    )
      return [];
    // Keep source pixels when the reader displays a large image at a small width.
    const density = Math.max(1, nw / r.width);
    const height = Math.max(
      240,
      Math.round(Math.min(Math.max(540, r.width * 1.58), 1500, 1600 / density)),
    );
    for (
      let offset = 0;
      offset < r.height;
      offset += height - Math.min(160, Math.round(height * 0.2))
    ) {
      out.push({
        art,
        url: img ? art.currentSrc : "",
        left: r.left + scrollX,
        top: top + offset,
        width: r.width,
        height: Math.min(height, r.height - offset),
        offset,
        full: r.height,
      });
      if (out.length > 500) return [];
      if (offset + height >= r.height) break;
    }
    end = top + r.height;
  }
  if (whole && end < document.documentElement.scrollHeight - innerHeight * 0.7)
    return [];
  return out;
}
export function validTile(t: Tile) {
  const r = t.art.getBoundingClientRect();
  return (
    t.art.isConnected &&
    (!(t.art instanceof HTMLImageElement) || t.art.currentSrc === t.url) &&
    Math.abs(r.top + scrollY + t.offset - t.top) < 2 &&
    Math.abs(r.left + scrollX - t.left) < 2 &&
    Math.abs(r.width - t.width) < 1 &&
    Math.abs(r.height - t.full) < 1
  );
}
export function pixels(t: Tile) {
  if (!validTile(t)) return;
  const a = t.art;
  const nw = a instanceof HTMLImageElement ? a.naturalWidth : a.width,
    nh = a instanceof HTMLImageElement ? a.naturalHeight : a.height;
  const canvas = document.createElement("canvas");
  const k = Math.min(nw / t.width, 1600 / Math.max(t.height, t.width));
  canvas.width = Math.round(t.width * k);
  canvas.height = Math.round(t.height * k);
  if (!canvas.width || !canvas.height) return;
  try {
    const c = canvas.getContext("2d")!;
    c.fillStyle = "white";
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.drawImage(
      a,
      0,
      (nh * t.offset) / t.full,
      nw,
      (nh * t.height) / t.full,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    return canvas.toDataURL();
  } catch {
    return;
  } finally {
    canvas.width = canvas.height = 0;
  }
}

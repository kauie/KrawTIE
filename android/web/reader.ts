import { setup, prefs, rules, add, history } from "./preferences";
import { processFrame, release } from "../../lib/engine";
import { defaults, type Lang, type Result, errorText } from "../../lib/shared";
type Source = "auto" | Lang;
type NativeReader = {
  ready: () => void;
  choose: () => void;
  start: (s: string) => void;
  stop: () => void;
  profile: () => void;
  complete: (s: string) => void;
};
const native = (window as any).NativeReader as NativeReader | undefined;
const $ = (id: string) => document.getElementById(id)!;
const img = $("image") as HTMLImageElement;
let last: Lang | undefined;
let generation = 0,
  show = true,
  current: Result | undefined;
let processing = Promise.resolve();
setup();
function tell(s: string) {
  $("status").textContent = s;
}
function liveState(api: number, active: boolean) {
  $("live").hidden = false;
  $("live").classList.toggle("running", active);
  $("liveLabel").textContent = active
    ? "Stop live translation"
    : "Start live translation";
  $("live").onclick = async () => {
    if (active) {
      native?.stop();
      return;
    }
    await release();
    native?.start(
      JSON.stringify({
        ...prefs,
        darkTheme: document.documentElement.dataset.theme === "dark",
      }),
    );
  };
  $("intro").textContent = active
    ? "Screen sharing is active. Tap Stop to end sharing."
    : api >= 34
      ? "Choose One app if available, then pick your reader. Sharing the entire screen includes notifications and other apps."
      : "Android shares your entire screen, including notifications. Tap the floating K to stop.";
}
function toggle() {
  $("overlay").hidden = !show;
  $("flip").textContent = show ? "Show original" : "Show translation";
}
function draw() {
  const overlay = $("overlay");
  overlay.replaceChildren();
  if (!current || !img.clientWidth || !show) return;
  const k = img.clientWidth / img.naturalWidth;
  for (const b of current.blocks) {
    const bubble = document.createElement("span");
    bubble.textContent = b.en;
    const w = Math.min(img.clientWidth, Math.max(64, (b.w + 14) * k));
    const h = Math.max(23, (b.h + 10) * k);
    Object.assign(bubble.style, {
      width: w + "px",
      minHeight: h + "px",
      left:
        Math.min(
          img.clientWidth - w,
          Math.max(0, (b.x + b.w / 2) * k - w / 2),
        ) + "px",
      top: (b.y + b.h / 2) * k + "px",
      transform: "translateY(-50%)",
      color: b.dark ? "#fff" : "#111",
      background: b.color,
      fontSize: prefs.size + "px",
      fontFamily: {
        classic: "system-ui",
        comic: "cursive",
        bold: "sans-serif-condensed",
        serif: "serif",
      }[prefs.font],
    });
    overlay.append(bubble);
    for (
      let n = prefs.size - 1;
      n >= 10 && (bubble.offsetHeight > h + 4 || bubble.scrollWidth > w);
      n--
    )
      bubble.style.fontSize = n + "px";
  }
}
function present(res: Result) {
  current = res;
  $("lines").replaceChildren();
  ($("split") as HTMLInputElement).value = "100";
  $("overlay").style.clipPath = "";
  show = true;
  toggle();
  draw();
  $("flip").hidden = !res.blocks.length;
  tell(
    res.english
      ? "This panel is already in English."
      : res.blocks.length
        ? "Tap the image to compare."
        : "No dialogue found. Try cropping closer to a bubble.",
  );
  for (const b of res.blocks) {
    const row = document.createElement("article");
    const a = document.createElement("small"),
      c = document.createElement("strong");
    a.textContent = b.text;
    c.textContent = b.en;
    row.append(a, c);
    row.onclick = () => {
      const value = prompt("Correct this translation", b.en);
      if (!value?.trim()) return;
      add({ kind: "line", src: b.source, to: prefs.to, from: b.text, value });
      b.en = value;
      c.textContent = value;
      draw();
    };
    $("lines").append(row);
  }
}
async function run(
  url: string,
  id: number,
  live: boolean,
  pref: Source,
  serial: number,
) {
  const art = live ? new Image() : img;
  try {
    if (!live) {
      $("home").hidden = true;
      $("viewer").hidden = false;
      $("lines").replaceChildren();
      $("overlay").replaceChildren();
      $("flip").hidden = true;
      current = undefined;
      tell("Reading dialogue…");
      window.scrollTo(0, 0);
    }
    art.src = url;
    await art.decode();
    if (id !== generation) return;
    const lang = pref === "auto" ? last || prefs.lang : pref;
    const result = await processFrame({
      image: url,
      width: art.naturalWidth,
      height: art.naturalHeight,
      lang,
      rules,
      locked: live && !!last,
      force: live && !!(prefs as any).retry,
      area:
        live && (prefs as any).crop
          ? {
              x: (prefs as any).crop.x * art.naturalWidth,
              y: (prefs as any).crop.y * art.naturalHeight,
              w: (prefs as any).crop.w * art.naturalWidth,
              h: (prefs as any).crop.h * art.naturalHeight,
            }
          : undefined,
      options: {
        ...prefs,
        auto: pref === "auto",
        lang,
      },
    });
    if (id !== generation) return;
    if (live) {
      if (result.source) last = result.source;
      history(result.blocks.map((b) => b.en));
      native?.complete(
        JSON.stringify({
          ...result,
          serial,
          width: art.naturalWidth,
          height: art.naturalHeight,
        }),
      );
    } else {
      history(result.blocks.map((b) => b.en));
      present(result);
    }
  } catch (e) {
    if (id !== generation) return;
    if (live) native?.complete(JSON.stringify({ error: errorText(e), serial }));
    else tell("Couldn’t translate this image. " + errorText(e));
  }
}
function scan(
  url: string,
  live = false,
  pref: Source = prefs.auto ? "auto" : prefs.lang,
  serial = 0,
) {
  const id = ++generation;
  processing = processing.then(() => run(url, id, live, pref, serial));
}
function home() {
  generation++;
  tiles = [];
  paused = false;
  $("chapterTools").hidden = true;
  (native as any)?.done?.();
  img.classList.remove("pick");
  current = undefined;
  img.removeAttribute("src");
  $("viewer").hidden = true;
  $("home").hidden = false;
  $("lines").replaceChildren();
  $("overlay").replaceChildren();
  tell("");
  processing = processing.then(() => release());
}
function demo() {
  const c = document.createElement("canvas");
  c.width = 820;
  c.height = 500;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fee6cb";
  ctx.fillRect(0, 0, 820, 500);
  ctx.beginPath();
  ctx.ellipse(410, 230, 315, 135, 0, 0, 2 * Math.PI);
  ctx.fillStyle = "white";
  ctx.fill();
  ctx.strokeStyle = "#1a1813";
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = "#151820";
  ctx.font = 'bold 50px "Malgun Gothic","Yu Gothic",sans-serif';
  ctx.fillText(prefs.lang === "ja" ? "また会おう" : "다시 만나자", 410, 242);
  scan(c.toDataURL());
}
$("demo").onclick = demo;
$("choose").onclick = () => native?.choose();
$("profile").onclick = () => native?.profile();
$("back").onclick = home;
$("flip").onclick = img.onclick = () => {
  if (!current?.blocks.length) return;
  show = !show;
  toggle();
  draw();
};
window.addEventListener("resize", draw);
let tiles: { url: string; result?: Result }[] = [],
  index = 0,
  paused = false;
function move(by: number) {
  const item = tiles[index + by];
  if (!item?.result) return;
  index += by;
  img.src = item.url;
  img.onload = () => {
    if (item.result && tiles[index] === item) present(item.result);
  };
  if (img.complete) present(item.result);
}
async function chapter(count: number) {
  const id = ++generation;
  await processing;
  if (id !== generation) return;
  last = undefined;
  index = 0;
  paused = false;
  current = undefined;
  tiles = Array.from({ length: count }, (_, i) => ({
    url: "/tile/" + i + ".jpg?run=" + id,
  }));
  $("home").hidden = true;
  $("viewer").hidden = false;
  $("chapterTools").hidden = false;
  $("hold").textContent = "Pause";
  $("hold").hidden = count === 1;
  $("prev").onclick = () => move(-1);
  $("next").onclick = () => move(1);
  $("hold").onclick = () => {
    paused = !paused;
    $("hold").textContent = paused ? "Resume" : "Pause";
  };
  let bubbles = 0;
  const start = performance.now();
  for (const [i, t] of tiles.entries()) {
    while (paused && id === generation)
      await new Promise((r) => setTimeout(r, 200));
    if (id !== generation) return;
    $("progress").textContent = "Reading section " + (i + 1) + " of " + count;
    try {
      const art = new Image();
      art.src = t.url;
      await art.decode();
      if (id !== generation) return;
      const r = await processFrame({
        image: t.url,
        width: art.naturalWidth,
        height: art.naturalHeight,
        lang: last || prefs.lang,
        locked: !!last,
        options: { ...prefs },
        rules,
      });
      if (id !== generation) return;
      t.result = r;
      if (r.source) last = r.source;
      history(r.blocks.map((b) => b.en));
      bubbles += r.blocks.length;
      if (!i) move(0);
    } catch {
      if (id === generation)
        tell("Could not read section " + (i + 1) + ". Try a smaller image.");
      return;
    }
  }
  if (id !== generation) return;
  $("hold").hidden = true;
  $("progress").textContent =
    count +
    " sections · " +
    bubbles +
    " bubbles · " +
    ((performance.now() - start) / 1000).toFixed(1) +
    " s";
}
$("split").oninput = () => {
  $("overlay").style.clipPath =
    "inset(0 " +
    (100 - Number(($("split") as HTMLInputElement).value)) +
    "% 0 0)";
};
async function retry(area?: { x: number; y: number; w: number; h: number }) {
  if (!img.naturalWidth) return;
  const id = generation,
    url = img.src;
  tell("Reading dialogue…");
  try {
    const r = await processFrame({
      image: url,
      width: img.naturalWidth,
      height: img.naturalHeight,
      lang: prefs.lang,
      options: { ...prefs },
      rules,
      area,
      force: true,
    });
    if (id !== generation || img.src !== url) return;
    if (area && current)
      r.blocks = [
        ...current.blocks.filter(
          (b) =>
            b.x + b.w < area.x ||
            b.x > area.x + area.w ||
            b.y + b.h < area.y ||
            b.y > area.y + area.h,
        ),
        ...r.blocks,
      ];
    if (tiles[index]) tiles[index].result = r;
    present(r);
  } catch (e) {
    tell(errorText(e));
  }
}
$("retry").onclick = () => void retry();
$("area").onclick = () => {
  img.classList.toggle("pick");
  tell(img.classList.contains("pick") ? "Drag around a speech bubble." : "");
};
let start: number[] = [];
const selection = document.createElement("div");
selection.id = "selection";
img.onpointerdown = (e) => {
  if (!img.classList.contains("pick")) return;
  img.setPointerCapture(e.pointerId);
  start = [e.offsetX, e.offsetY];
  img.parentElement!.append(selection);
};
img.onpointermove = (e) => {
  if (!start.length) return;
  Object.assign(selection.style, {
    left: Math.min(start[0], e.offsetX) + "px",
    top: Math.min(start[1], e.offsetY) + "px",
    width: Math.abs(start[0] - e.offsetX) + "px",
    height: Math.abs(start[1] - e.offsetY) + "px",
  });
};
img.onpointerup = () => {
  if (!start.length) return;
  const k = img.naturalWidth / img.clientWidth;
  const a = {
    x: k * selection.offsetLeft,
    y: k * selection.offsetTop,
    w: k * selection.offsetWidth,
    h: k * selection.offsetHeight,
  };
  start = [];
  selection.remove();
  img.classList.remove("pick");
  if (a.w > 10 && a.h > 10) void retry(a);
};
Object.assign(window, {
  Kraw: {
    liveState,
    chapter,
    move,
    release: () => {
      processing = processing.then(() => release());
    },
    tell,
    home,
    scan: (serial: number, live: boolean, pref: Source) => {
      if (live) {
        Object.assign(
          prefs,
          { crop: undefined, retry: false },
          JSON.parse(pref),
        );
      }
      scan(
        "/shot/" + serial + ".jpg",
        live,
        prefs.auto ? "auto" : prefs.lang,
        serial,
      );
    },
  },
});
native?.ready();

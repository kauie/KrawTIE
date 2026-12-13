import { Layout, panels, bookmark } from "../lib/layout";
import { discover, pixels, validTile, type Tile } from "../lib/pages";
import { defineContentScript } from "wxt/utils/define-content-script";
import {
  defaults,
  saveRule,
  languages,
  errorText,
  send,
  type Options,
  type Rect,
  type Result,
  type Block,
} from "../lib/shared";

export default defineContentScript({
  matches: [],
  registration: "runtime",
  main(ctx) {
    const host = document.createElement("div");
    host.style.cssText =
      "all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;pointer-events:none!important;";
    const root = host.attachShadow({ mode: "closed" });
    const layer = document.createElement("div");
    const style = document.createElement("style");
    style.textContent = `
 *{box-sizing:border-box}
 .bubble{position:absolute;font:600 16px/1.13 system-ui,sans-serif;display:grid;place-items:center;text-align:center;overflow-wrap:anywhere;text-wrap:balance;padding:1px 3px;border-radius:5px;white-space:normal;pointer-events:auto;cursor:help;}
 .more{pointer-events:auto;cursor:zoom-in;overflow:hidden;border:1px solid #7775;}
 .more:hover,.more:focus{z-index:5;overflow:auto;cursor:text;user-select:text;box-shadow:0 3px 10px #0003;padding:6px;}
 .note{position:absolute;bottom:24px;left:50%;transform:translateX(-50%);background:#1d2129;color:white;padding:11px 16px;font:14px/1.35 system-ui;border-radius:9px;max-width:80%}
 .panel{position:absolute;top:12px;left:50%;transform:translateX(-50%);color:#fcf8ef;background:#1d2129;font:14px/1.45 system-ui;display:flex;flex-wrap:wrap;align-items:center;padding:10px 16px;gap:10px;pointer-events:auto;border-radius:10px;box-shadow:0 4px 16px #0003;max-width:95%}
 .panel button{cursor:pointer;border:0;color:#1d2129;background:#ffc5ad;font:600 14px system-ui;padding:6px 12px;border-radius:5px}
 .panel input{width:min(42vw,380px);padding:8px;font:16px system-ui;color:black;background:white}
 .panel span{max-width:200px;max-height:70px;overflow:auto}
 .area{position:absolute;inset:0;pointer-events:auto;cursor:crosshair;touch-action:none;background:#0002}
 .box{position:absolute;outline:2px solid #ff5835;box-shadow:0 0 0 9999px #0005}
 `;
    root.append(style, layer);

    const label = document.createElement("aside");
    label.className = "note";
    label.hidden = true;
    const panel = document.createElement("div");
    root.append(label, panel);
    let running = false,
      options: Options = defaults,
      status = "",
      chapter = false,
      revision = 0,
      serial = 0;
    let busy = 0,
      pending = false,
      timer = 0,
      nt = 0,
      last = 0,
      hidden = "",
      alt = false,
      chapterId = 0;
    let region: Rect | undefined,
      once = false,
      forced = false,
      area: HTMLElement | undefined;
    let blocks: Block[] = [],
      intervals: [number, number][] = [];
    let source: Options["lang"] | undefined;
    let url = location.href,
      previousX = scrollX;
    const info = () => ({
      running,
      status,
      chapter,
      options,
      count: blocks.length,
      metrics: options.monitor ? metrics : "",
    });
    const pause = (ms: number) =>
      new Promise<void>((r) => window.setTimeout(r, ms));
    const draw = () =>
      new Promise<void>((r) =>
        requestAnimationFrame(() => requestAnimationFrame(() => r())),
      );
    const attach = () => {
      if (!host.isConnected) document.documentElement.append(host);
    };
    function notice(text: string, ms = 4000) {
      attach();
      clearTimeout(nt);
      label.textContent = text;
      label.hidden = false;
      if (ms)
        nt = window.setTimeout(() => {
          label.hidden = true;
          if (!running) host.remove();
        }, ms);
    }
    const close = () => {
      panel.replaceChildren();
      panel.className = "";
    };
    function button(text: string, fn: () => void) {
      const b = document.createElement("button");
      b.textContent = text;
      b.onclick = fn;
      panel.append(b);
      return b;
    }
    function retryBubble(b: Block) {
      close();
      const x = Math.max(0, b.x - scrollX - 18),
        y = Math.max(0, b.y - scrollY - 18);
      const w = Math.min(innerWidth, b.x + b.w - scrollX + 18) - x,
        h = Math.min(innerHeight, b.y + b.h - scrollY + 18) - y;
      if (w > 8 && h > 8) schedule(0, true, { x, y, w, h });
      else notice("Scroll back to the bubble to retry.");
    }
    function compare(b: Block) {
      if (chapter) return;
      close();
      panel.className = "panel";
      for (const [heading, value] of [
        ["Original", b.text],
        ["Translation", b.en],
      ]) {
        const field = document.createElement("span");
        field.dir = "auto";
        const label = document.createElement("strong");
        label.textContent = heading;
        field.append(label, document.createElement("br"), value);
        panel.append(field);
      }
      if (options.confidence && b.score != null) {
        const note = document.createElement("span");
        note.textContent = Math.round(b.score * 100) + "% OCR confidence";
        panel.append(note);
      }
      button("Retry", () => retryBubble(b));
      button("Correct", () => correct(b));
      button("Close", close).focus();
    }
    function correct(b: Block) {
      if (chapter) return;
      close();
      panel.className = "panel";
      const title = document.createElement("span");
      title.textContent = b.text;
      const input = document.createElement("input");
      input.value = b.en;
      input.dir = "auto";
      input.maxLength = 1500;
      input.ariaLabel = "Translation correction";
      panel.append(title, input);
      async function save() {
        if (!input.value.trim()) return;
        await saveRule({
          kind: "line",
          series: options.series.trim() || undefined,
          src: b.source,
          to: options.to,
          from: b.text,
          value: input.value.trim(),
        });
        close();
        notice("Correction saved");
      }
      button("Save", save);
      button("Retry", () => retryBubble(b));
      button("Close", close);
      input.onkeydown = (e) => {
        e.stopPropagation();
        if (e.key === "Enter" && !e.isComposing) void save();
        if (e.key === "Escape") close();
      };
      input.focus();
      input.select();
    }
    const font = {
      classic: "system-ui,sans-serif",
      comic: '"Comic Sans MS","Comic Neue",cursive',
      bold: 'Impact,"Arial Narrow",sans-serif',
      serif: "Georgia,serif",
    };
    function bubble(b: Block) {
      const el = document.createElement("div");
      el.className = "bubble";
      el.textContent = b.en;
      el.dir = "auto";
      el.style.fontFamily = font[options.font];
      el.title =
        b.text + " · Shift-click to compare or retry · Right-click to correct";
      if (options.confidence && (b.score ?? 1) < 0.8)
        el.style.outline = "2px dotted #e65d2e";
      const w = Math.min(innerWidth, Math.max(48, b.w + 6)),
        h = Math.min(innerHeight, Math.max(22, b.h + 5));
      const pos = (width: number, height: number) =>
        Object.assign(el.style, {
          width: width + "px",
          height: height + "px",
          left:
            Math.max(
              scrollX,
              Math.min(scrollX + innerWidth - width, b.x + (b.w - width) / 2),
            ) + "px",
          top: b.y + (b.h - height) / 2 + "px",
        });
      Object.assign(el.style, {
        background: b.color,
        color: b.dark ? "white" : "#15161b",
        fontSize: options.size + "px",
      });
      pos(w, h);
      layer.append(el);
      let size = options.size;
      while (size > 11 && (el.scrollHeight > h + 1 || el.scrollWidth > w + 1))
        el.style.fontSize = --size + "px";
      if (el.scrollHeight > h + 1 || el.scrollWidth > w + 1) {
        el.classList.add("more");
        el.tabIndex = 0;
        const expand = () => {
          el.style.fontSize = options.size + "px";
          const width = Math.min(innerWidth, Math.max(w, 225));
          pos(width, h);
          const height = Math.min(innerHeight, el.scrollHeight + 12);
          pos(width, height);
          el.style.top =
            Math.max(
              scrollY,
              Math.min(
                scrollY + innerHeight - height,
                b.y + (b.h - height) / 2,
              ),
            ) + "px";
        };
        const shrink = () => {
          el.style.fontSize = size + "px";
          pos(w, h);
        };
        el.onmouseenter = el.onfocus = expand;
        el.onmouseleave = el.onblur = shrink;
      }
      el.oncontextmenu = (e) => {
        e.preventDefault();
        e.stopPropagation();
        correct(b);
      };
      el.onclick = (e) => {
        e.stopPropagation();
        if (e.shiftKey) {
          e.preventDefault();
          compare(b);
        }
      };
      el.ondblclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        el.style.visibility = "hidden";
        window.setTimeout(() => (el.style.visibility = ""), 2400);
      };
    }
    const elements = new Map<Block, HTMLElement>();
    function render(reset = false) {
      if (reset) {
        elements.clear();
        layer.replaceChildren();
      }
      layer.style.transform =
        "translate(" + -scrollX + "px," + -scrollY + "px)";
      const keep = new Set(
        blocks.filter(
          (b) =>
            b.y + b.h > scrollY - 200 &&
            b.y < scrollY + innerHeight + 200 &&
            b.en,
        ),
      );
      for (const [b, el] of elements)
        if (!keep.has(b)) {
          el.remove();
          elements.delete(b);
        }
      for (const b of keep)
        if (!elements.has(b)) {
          bubble(b);
          elements.set(b, layer.lastElementChild as HTMLElement);
        }
    }
    const distraction = document.createElement("style");
    distraction.textContent =
      'body :is(header,footer,nav,aside,.sidebar,.ad-banner,.advertisement,[data-ad-slot],[role="menubar"],[role="banner"],[role="navigation"],[role="complementary"],[aria-label="Advertisement" i]):not(canvas,img,picture,main,article,[role="main"]):not(:has(canvas,video,picture,main,article,[role="main"],img:not([width]),img[loading="lazy"])){visibility:hidden!important;pointer-events:none!important}';
    function focusMode() {
      if (options.reading && running) {
        if (!distraction.isConnected)
          document.documentElement.append(distraction);
      } else distraction.remove();
    }
    let resizeTimer = 0,
      resumeAfterResize = false,
      compacting = false,
      changingZoom = false,
      interrupted = false;
    let cleanup: Promise<void> = Promise.resolve(),
      restoreView: (() => Promise<void>) | undefined;
    const layout = new Layout(() => {
      if (running && !changingZoom) {
        if (chapter) {
          resumeAfterResize = true;
          cancelChapter();
        }
        reset();
      }
    });
    function reflow() {
      intervals = [];
      blocks = layout.reflow(blocks, cover);
      render(true);
    }
    function invalidate(preserve = false) {
      revision++;
      metrics = "";
      report.textContent = "";
      report.hidden = true;
      void send({ type: "cancel", generation: revision }).catch(() => {});
      serial++;
      clearTimeout(timer);
      pending = false;
      hidden = "";
      host.style.setProperty("visibility", "visible", "important");
      if (!preserve) {
        layout.clear();
        blocks = [];
        intervals = [];
        source = undefined;
        interrupted = false;
      } else reflow();
      region = undefined;
      forced = false;
      once = false;
      render(true);
      close();
      area?.remove();
      area = undefined;
      label.hidden = true;
    }
    function stop(reason = "") {
      clearTimeout(resizeTimer);
      resumeAfterResize = false;
      if (restoreView) cleanup = restoreView();
      running = false;
      chapter = false;
      chapterId++;
      invalidate();
      status = reason;
      alt = false;
      layer.style.visibility = "";
      focusMode();
      host.remove();
      if (reason) notice(reason);
    }
    // Store only translated blocks and covered document ranges, never pixels.
    function cover(y: number, end: number) {
      const next: [number, number][] = [];
      for (const r of [...intervals, [y, end] as [number, number]].sort(
        (a, b) => a[0] - b[0],
      )) {
        const prev = next.at(-1);
        if (prev && r[0] <= prev[1] + 1) prev[1] = Math.max(prev[1], r[1]);
        else next.push(r);
      }
      intervals = next.slice(-128);
    }
    function uncovered(): Rect | null | undefined {
      const y = scrollY,
        h = innerHeight,
        end = y + h;
      const overlap = intervals.find(([a, b]) => a < end && b > y);
      if (!overlap) return;
      const [a, b] = overlap;
      if (a <= y + 1 && b >= end - 1) return null;
      if (a > y && b < end) return;
      const top = a <= y ? Math.max(0, b - y - 120) : 0;
      const bottom = a <= y ? h : Math.min(h, a - y + 120);
      if (bottom - top < h * 0.88)
        return { x: 0, y: top, w: innerWidth, h: bottom - top };
    }
    const report = document.createElement("div");
    report.style.cssText =
      "position:absolute;bottom:8px;right:8px;background:#191d24ed;color:#fff;padding:5px 9px;border-radius:6px;font:12px system-ui";
    report.hidden = true;
    root.append(report);
    let metrics = "";
    function stats(r: Result) {
      metrics =
        Math.round(r.elapsed) +
        " ms · " +
        r.hits +
        " cached · " +
        (r.workers ?? 1) +
        " worker" +
        ((r.workers ?? 1) === 1 ? "" : "s");
      report.textContent = options.monitor ? metrics : "";
      report.hidden = !options.monitor;
    }
    async function positionKey() {
      if (!crypto.subtle) return send<string>({ type: "positionKey" });
      const bytes = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(location.href),
      );
      return "position:" + Array.from(new Uint8Array(bytes)).join(".");
    }
    let savedTimer = 0,
      historyRevision = 0;
    function remember() {
      if (
        !running ||
        chapter ||
        !options.rememberPosition ||
        chrome.extension.inIncognitoContext
      )
        return;
      clearTimeout(savedTimer);
      const y = scrollY,
        page = location.href,
        stamp = historyRevision;
      savedTimer = window.setTimeout(async () => {
        const key = await positionKey();
        if (
          options.rememberPosition &&
          location.href === page &&
          stamp === historyRevision
        )
          await chrome.storage.local.set({ [key]: y });
      }, 300);
    }
    async function resume() {
      const stamp = historyRevision,
        start = scrollY,
        current = location.href,
        key = await positionKey();
      const value = (await chrome.storage.local.get(key))[key];
      for (
        let i = 0;
        i < 12 &&
        running &&
        scrollY === start &&
        stamp === historyRevision &&
        typeof value === "number" &&
        value > document.documentElement.scrollHeight - innerHeight;
        i++
      )
        await pause(150);
      if (
        stamp === historyRevision &&
        running &&
        options.rememberPosition &&
        !chapter &&
        location.href === current &&
        scrollY === start &&
        typeof value === "number"
      )
        window.scrollTo({ top: value, behavior: "instant" });
    }
    const inflight = new Map<string, Promise<boolean>>();
    function covered(t: Tile) {
      return intervals.some(
        ([a, b]) => a <= t.top + 1 && b >= t.top + t.height - 1,
      );
    }
    async function readTile(t: Tile, version: number, ahead: boolean) {
      if (
        version !== revision ||
        !running ||
        document.hidden ||
        location.href !== url
      )
        return false;
      const key = [version, t.left, t.top, t.width, t.height].join("/");
      const pendingTile = inflight.get(key);
      if (pendingTile) return pendingTile;
      const job = processTile(t, version, ahead);
      inflight.set(key, job);
      try {
        return await job;
      } finally {
        inflight.delete(key);
      }
    }
    async function processTile(t: Tile, version: number, ahead: boolean) {
      try {
        const image = pixels(t);
        if (!image) return false;
        const r = await send<Result>({
          type: "tile",
          generation: version,
          frame: {
            width: t.width,
            height: t.height,
            image,
            options,
            lang: source || options.lang,
            locked: !!source,
            direct: ahead ? "ahead" : "visible",
          },
        });
        if (
          version !== revision ||
          !running ||
          document.hidden ||
          location.href !== url ||
          !validTile(t)
        )
          return false;
        if (r.source) source = r.source;
        const incoming = r.blocks.map((b) => ({
          ...b,
          x: b.x + t.left,
          y: b.y + t.top,
        }));
        // Keep the more complete reading when an overlap cuts a bubble in two.
        for (const b of incoming) {
          const i = blocks.findIndex(
            (a) =>
              Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) >
                0.55 * Math.min(a.w, b.w) &&
              Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) >
                0.5 * Math.min(a.h, b.h),
          );
          if (i < 0) blocks.push(b);
          else if (
            blocks[i].text.length < b.text.length ||
            (blocks[i].text.length === b.text.length &&
              (blocks[i].score || 0) < (b.score || 0))
          )
            blocks[i] = b;
        }
        if (blocks.length > 3500) {
          blocks = blocks.slice(-3000);
          intervals = [];
        }
        layout.record(panels(), incoming, t.top, t.top + t.height, true);
        cover(t.top, t.top + t.height);
        if (!ahead || chapter) stats(r);
        render();
        if (!chapter && !ahead)
          status =
            (source ? languages[source] + " · " : "") +
            r.blocks.length +
            " translated";
        return true;
      } catch {
        return false;
      }
    }
    function lookAhead(version: number) {
      if (
        !options.autoScroll ||
        !running ||
        chapter ||
        area ||
        document.hidden ||
        revision !== version ||
        options.speed !== "turbo"
      )
        return;
      const limit = Math.min(
        3,
        Math.max(1, Math.floor(navigator.hardwareConcurrency / 3)),
      );
      if (inflight.size >= limit) return;
      for (const tile of discover(false).sort((a, b) => a.top - b.top)) {
        if (
          tile.top < scrollY + innerHeight ||
          tile.top > scrollY + innerHeight * 3.75 ||
          covered(tile)
        )
          continue;
        void readTile(tile, version, true);
        if (inflight.size >= limit) break;
      }
    }
    async function directView(version: number) {
      const visible = discover(false).filter(
        (t) =>
          t.top + t.height > scrollY &&
          t.top < scrollY + innerHeight &&
          !covered(t),
      );
      if (!visible.length || visible.length > 4) return false;
      const full = visible.find(
        (t) => t.top <= scrollY && t.top + t.height >= scrollY + innerHeight,
      );
      if (full) visible.splice(0, visible.length, full);
      const jobs = visible.map((t) => readTile(t, version, false));
      // Give visible work first choice of worker, then fill idle slots before scrolling.
      if (inflight.size) window.setTimeout(() => lookAhead(version), 35);
      return (await Promise.all(jobs)).every(Boolean);
    }
    async function directChapter(
      gate: () => Promise<boolean>,
      live: () => boolean,
      meter: HTMLElement,
    ) {
      const tiles = discover(true);
      if (!tiles.length) return false;
      const origin = scrollY,
        version = revision,
        begin = performance.now();
      const distance = (t: Tile) =>
        Math.max(t.top - origin - innerHeight, origin - t.top - t.height, 0);
      tiles.sort((a, b) => distance(a) - distance(b));
      let cursor = 0,
        done = 0,
        failed = false;
      const work = async () => {
        while (!failed && (await gate())) {
          const i = cursor++;
          if (i >= tiles.length) return;
          if (
            !covered(tiles[i]) &&
            !(await readTile(tiles[i], version, i > 0))
          ) {
            failed = true;
            return;
          }
          const sec = Math.ceil(
            (((performance.now() - begin) / 1000) * (tiles.length - ++done)) /
              done,
          );
          status = meter.textContent =
            "Scanning · " +
            Math.round((100 * done) / tiles.length) +
            "% · " +
            blocks.length +
            " bubbles" +
            (done < tiles.length ? " · ~" + sec + "s" : "");
        }
      };
      await Promise.all(
        Array.from(
          {
            length:
              options.speed === "turbo"
                ? Math.min(
                    3,
                    Math.max(1, Math.floor(navigator.hardwareConcurrency / 3)),
                  )
                : 1,
          },
          work,
        ),
      );
      return (
        live() &&
        !failed &&
        done === tiles.length &&
        tiles.every(validTile) &&
        Math.max(...tiles.map((t) => t.top + t.height)) >=
          document.documentElement.scrollHeight - innerHeight * 0.7
      );
    }
    function schedule(delay = 0, force = false, box?: Rect, manual = false) {
      if (!manual && !force && !box && (!options.autoScroll || once || forced))
        return;
      once = manual;
      clearTimeout(timer);
      pending = false;
      forced = force;
      region = box;
      if (!running || document.hidden || chapter || area || changingZoom)
        return;
      if (!manual && !force && !box && uncovered() === null) {
        if (!status.startsWith("Chapter")) status = "Ready · saved view";
        if (options.speed === "turbo") {
          const version = revision;
          timer = window.setTimeout(() => lookAhead(version), 45);
        }
        return;
      }
      timer = window.setTimeout(() => {
        pending = true;
        void scan();
      }, delay);
    }
    const retries = new Set<number>();
    let poorFrames = 0,
      largeKorean = false;
    async function scan(whole = false, retry = false) {
      if ((busy && !whole) || !running || document.hidden || area) return false;
      const crop = region,
        manual = once,
        force = forced || whole || manual,
        strip = !crop && !force ? uncovered() : undefined;
      pending = false;
      region = undefined;
      forced = false;
      once = false;
      if (strip === null) return true;
      const snapshot = panels();
      const visible = snapshot.filter(
        (p) => p.y < scrollY + innerHeight && p.y + p.h > scrollY && p.w >= 300,
      );
      const x0 = Math.max(
        0,
        Math.floor(Math.min(...visible.map((p) => p.x)) - scrollX - 8),
      );
      const x1 = Math.min(
        innerWidth,
        Math.ceil(Math.max(...visible.map((p) => p.x + p.w)) - scrollX + 8),
      );
      const band =
        whole && compacting && x1 > x0 && x1 - x0 < innerWidth * 0.94
          ? { x: x0, y: 0, w: x1 - x0, h: innerHeight }
          : undefined;
      const box = crop || strip || band;
      const version = revision,
        id = version + "-" + ++serial,
        x = scrollX,
        y = scrollY;
      busy++;
      last = performance.now();
      if (!chapter) status = "Reading dialogue…";
      const feedback = manual
        ? window.setTimeout(() => {
            if (
              running &&
              version === revision &&
              !alt &&
              !chapter &&
              !document.hidden
            )
              notice("Reading dialogue…", 1400);
          }, 350)
        : undefined;
      try {
        if (!whole && !force && !crop && options.speed === "turbo") {
          if (await directView(version)) return true;
          if (version !== revision || !running) return false;
        }
        const result = await send<Result & { left: number; top: number }>({
          type: "scan",
          generation: version,
          chapter: whole,
          token: id,
          frame: {
            width: innerWidth,
            height: innerHeight,
            dpr: devicePixelRatio,
            lang: source || options.lang,
            locked: !!source,
            options,
            area: box,
            band: !!band,
            manualTop: manual && !box ? y : undefined,
            compactScan: whole && compacting,
            strip: !!strip,
            force: force && !whole && !manual,
          },
        });
        if (
          !running ||
          version !== revision ||
          location.href !== url ||
          result.left !== x ||
          result.top !== y
        )
          return false;
        stats(result);
        if (result.source) source = result.source;
        const start = y + (box?.y || 0),
          end = start + (box?.h || innerHeight);
        const left = x + (box?.x || 0),
          right = left + (box?.w || innerWidth);
        const incoming = result.blocks.map((b) => ({
          ...b,
          x: b.x + x,
          y: b.y + y,
        }));
        if (retry) {
          for (let i = incoming.length - 1; i >= 0; i--) {
            const n = incoming[i];
            if (
              blocks.some(
                (b) =>
                  b.score != null &&
                  b.score > (n.score ?? 0) &&
                  Math.abs(b.y + b.h / 2 - n.y - n.h / 2) <
                    Math.min(b.h, n.h) * 0.5 &&
                  Math.abs(b.x + b.w / 2 - n.x - n.w / 2) <
                    Math.min(b.w, n.w) * 0.5,
              )
            )
              incoming.splice(i, 1);
          }
        }
        layout.record(snapshot, incoming, start, end, !crop);
        if (whole && compacting && result.largeKorean) largeKorean = true;
        if (whole && compacting)
          poorFrames =
            result.retryAtFull &&
            (!incoming.length || incoming.every((b) => (b.score ?? 1) < 0.86))
              ? poorFrames + 1
              : 0;
        if (whole && compacting && result.retryAtFull) {
          const weak = incoming.filter((b) => (b.score ?? 1) < 0.86);
          for (const center of result.retryCenters ?? [])
            retries.add(center + y);
          for (const b of weak) retries.add(b.y + b.h / 2);
          if (!weak.length && !result.retryCenters?.length)
            for (let py = start; py < end; py += innerHeight * 0.45)
              retries.add(Math.min(end - 1, py + innerHeight * 0.22));
        }
        if (!crop || incoming.length) {
          blocks = blocks
            .filter((b) => {
              const mid = b.y + b.h / 2,
                cx = b.x + b.w / 2;
              if (
                incoming.some(
                  (n) =>
                    Math.min(n.x + n.w, b.x + b.w) - Math.max(n.x, b.x) >
                      Math.min(n.w, b.w) * 0.5 &&
                    Math.min(n.y + n.h, b.y + b.h) - Math.max(n.y, b.y) >
                      Math.min(n.h, b.h) * 0.55,
                )
              )
                return false;
              if (whole) return true;
              return !(
                mid >= start + 5 &&
                mid < end - 5 &&
                cx >= left &&
                cx <= right
              );
            })
            .concat(incoming);
        } else notice("No dialogue found. Try a larger selection.");
        if (!crop) cover(start, end);
        if (blocks.length > 3000) {
          blocks = blocks.slice(-2500);
          intervals = [];
        }
        if (!chapter)
          status =
            (source ? languages[source] + " · " : "") +
            (result.blocks.length
              ? result.blocks.length +
                " translated · " +
                (result.elapsed / 1000).toFixed(1) +
                " s"
              : "No new dialogue");
        render();
        if (manual && !alt && result.blocks.length) notice(status, 1100);
        if (manual && !result.blocks.length)
          notice("No dialogue found on this screen.", 1600);
        return true;
      } catch (e) {
        if (version !== revision) return false;
        status = errorText(e);
        if (
          !document.hidden &&
          !["View changed.", "Tab is no longer active."].includes(status)
        )
          notice(status);
        return false;
      } finally {
        clearTimeout(feedback);
        busy--;
        if (pending && !chapter) void scan();
      }
    }
    function select() {
      clearTimeout(timer);
      pending = false;
      revision++;
      close();
      area?.remove();
      area = document.createElement("div");
      area.className = "area";
      root.append(area);
      layer.style.visibility = "hidden";
      notice("Drag around dialogue. Press Esc to cancel.", 0);
      const box = document.createElement("div");
      box.className = "box";
      let start: number[] = [];
      area.onpointerdown = (e) => {
        e.preventDefault();
        area!.setPointerCapture(e.pointerId);
        start = [e.clientX, e.clientY];
        area!.append(box);
      };
      const rect = (e: PointerEvent) => ({
        x: Math.max(0, Math.min(start[0], e.clientX)),
        y: Math.max(0, Math.min(start[1], e.clientY)),
        w: Math.abs(start[0] - e.clientX),
        h: Math.abs(start[1] - e.clientY),
      });
      area.onpointermove = (e) => {
        if (!start.length) return;
        const a = rect(e);
        Object.assign(box.style, {
          left: a.x + "px",
          top: a.y + "px",
          width: a.w + "px",
          height: a.h + "px",
        });
      };
      area.onpointerup = (e) => {
        if (!start.length) return;
        const r = rect(e);
        endSelect();
        if (r.w > 10 && r.h > 10) schedule(0, true, r);
      };
      area.onpointercancel = endSelect;
    }
    function endSelect() {
      area?.remove();
      area = undefined;
      layer.style.visibility = alt ? "hidden" : "";
      label.hidden = true;
    }
    let captured: (() => void) | undefined;
    function cancelChapter() {
      if (!chapter) return;
      interrupted = true;
      if (restoreView) cleanup = restoreView();
      chapter = false;
      chapterId++;
      revision++;
      close();
      void send({ type: "cancel", generation: revision }).catch(() => {});
      status = "Chapter scan canceled";
      schedule(100);
    }
    const verifiedPanels = new WeakMap<Element, string>();
    async function chapterScan(manualResize = false) {
      if (chapter) return;
      invalidate(interrupted);
      interrupted = false;
      retries.clear();
      poorFrames = 0;
      largeKorean = false;
      chapter = true;
      const run = ++chapterId;
      await cleanup;
      if (!chapter || chapterId !== run) return;
      clearTimeout(savedTimer);
      const restorePosition = bookmark(),
        page = location.href;
      panel.className = "panel";
      const meter = document.createElement("span");
      panel.append(meter);
      let paused = false,
        waitMs = 0,
        pausedAt = 0;
      const toggle = button("Pause", () => {
        paused = !paused;
        toggle.textContent = paused ? "Resume" : "Pause";
        if (paused) pausedAt = performance.now();
        else waitMs += performance.now() - pausedAt;
      });
      button("Cancel", cancelChapter);
      const jump = (y: number) =>
        window.scrollTo({ top: y, behavior: "instant" });
      const live = () =>
        run === chapterId &&
        !document.hidden &&
        url === location.href &&
        running;
      const gate = async () => {
        while (live() && paused) await pause(80);
        return live();
      };
      let leased = false;
      const settle = async () => {
        await Promise.race([draw(), pause(120)]);
        await pause(32);
      };
      const zoom = async (target: number) => {
        if (!live()) return false;
        changingZoom = true;
        leased = true;
        try {
          const z = await send<{
            zoom: number;
            manual?: boolean;
            unsupported?: boolean;
          }>({ type: "chapterZoom", run, target });
          await settle();
          if (
            !live() ||
            z.manual ||
            z.unsupported ||
            Math.abs(z.zoom - target) > 0.012
          )
            return false;
          reflow();
          return true;
        } catch {
          return false;
        } finally {
          if (run === chapterId) changingZoom = false;
        }
      };
      const restore = async () => {
        restoreView = undefined;
        changingZoom = true;
        compacting = false;
        try {
          if (leased) {
            await send({ type: "chapterZoom", run }).catch(() =>
              send({ type: "chapterZoom", run }),
            );
            await settle();
          }
          if (location.href === page) {
            restorePosition();
            if (running && leased) reflow();
          }
        } catch {
          notice("Could not restore zoom. Check the browser zoom control.");
        } finally {
          changingZoom = false;
          if (resumeAfterResize && running && !chapter) reset();
        }
      };
      restoreView = restore;
      const initialHeight = innerHeight;
      let allowHalf = false,
        discoveryZoom = false;
      let failure = "";
      const slots = document.querySelectorAll("[data-cut-index]");
      const canZoom =
        !manualResize && options.compact && options.speed === "turbo";

      const compact = async () => {
        if (!canZoom || !live()) return;
        const list = panels().filter((p) => p.w >= 300 && p.h >= 120);
        const largest = list.reduce(
          (a, b) => (!a || b.h > a.h ? b : a),
          undefined as (typeof list)[number] | undefined,
        );
        const pageHeight = document.documentElement.scrollHeight;
        if (
          !largest ||
          pageHeight < innerHeight * 2 ||
          list.reduce((h, p) => h + p.h, 0) < pageHeight * 0.55
        )
          return;
        const initialWidth = largest.w;
        const target = initialWidth >= 650 ? 0.67 : 0.75;
        allowHalf = initialWidth >= 900 && !discoveryZoom && !slots.length;
        if (!(await zoom(target))) {
          if (live() && discoveryZoom)
            throw Error("Could not set a readable zoom level.");
          return;
        }
        if (
          (innerHeight <= initialHeight * 1.08 && initialHeight < 1100) ||
          largest.art.getBoundingClientRect().width > initialWidth * 1.25
        ) {
          await zoom(1);
          return;
        }
        compacting = true;
      };
      const waitingImage = (img: HTMLImageElement) => {
        const lazy =
          img.loading === "lazy" ||
          img.hasAttribute("data-src") ||
          img.hasAttribute("data-srcset");
        if (img.complete && img.naturalWidth > (lazy ? 1 : 0)) return false;
        const r = img.getBoundingClientRect();
        return (
          r.width >= 140 &&
          (r.height >= 60 || lazy) &&
          !img.closest("nav,aside,[data-ad-slot],[role=banner]")
        );
      };
      const waitForPanels = async () => {
        const emptyCuts = () =>
          Array.from(document.querySelectorAll("[data-cut-index]")).some(
            (el) => {
              const r = el.getBoundingClientRect();
              return (
                r.bottom > 8 &&
                r.top < innerHeight - 8 &&
                r.height > 0 &&
                !el.querySelector("img,canvas")
              );
            },
          );
        for (let n = 0; n < 80 && live() && emptyCuts(); n++) await pause(60);
        if (!live() || emptyCuts()) return false;
        const visible = Array.from(document.images).filter((img) => {
          if (!waitingImage(img)) return false;
          const b = img.getBoundingClientRect();
          return b.top < innerHeight && b.bottom >= 0;
        });
        if (visible.length) {
          for (
            let n = 0;
            n < 80 &&
            live() &&
            visible.some((img) => img.isConnected && waitingImage(img));
            n++
          )
            await pause(60);
          if (!live()) return false;
          await draw();
          if (visible.some((img) => img.isConnected && waitingImage(img)))
            return false;
        }
        return live();
      };
      // Visit lazy panels once before starting OCR. Virtual readers may drop
      // offscreen elements, so verify each viewport again before capturing.
      const preload = async () => {
        const pendingImages = () =>
          Array.from(document.images).filter(waitingImage);
        const missing = (el: Element) =>
          !el.querySelector("canvas") && !el.querySelector("img")?.naturalWidth;
        const identity = (el: Element) =>
          JSON.stringify([
            url,
            el.getAttribute("data-cut-index"),
            el.getAttribute("data-src"),
          ]);
        const verified = (el: Element) =>
          verifiedPanels.get(el) === identity(el);
        const virtual = Array.from(slots).some(
          (el) => missing(el) && !verified(el),
        );
        if (!virtual && !pendingImages().length) return live();
        const loading = (n: number) => {
          status = meter.textContent = "Loading panels · " + n + "%";
        };
        loading(0);
        if (!(await gate())) return false;
        jump(0);
        if (virtual && canZoom && slots.length > 4)
          discoveryZoom = await zoom(0.25);
        const seen = new Set<string>(
          Array.from(slots)
            .filter(verified)
            .map((el) => el.getAttribute("data-cut-index")!),
        );
        for (let step = 0; step < 500 && (await gate()); step++) {
          await draw();
          if (!live()) return false;
          if (!(await waitForPanels())) break;
          for (const el of document.querySelectorAll("[data-cut-index]")) {
            if (!missing(el)) {
              verifiedPanels.set(el, identity(el));
              seen.add(el.getAttribute("data-cut-index")!);
            }
          }
          const height = document.documentElement.scrollHeight;
          loading(
            Math.min(99, Math.round((100 * (scrollY + innerHeight)) / height)),
          );
          if (scrollY + innerHeight >= height - 2) {
            await pause(180);
            if (!live()) return false;
            if (document.documentElement.scrollHeight > height + 2) continue;
            const unseen = Array.from(
              document.querySelectorAll("[data-cut-index]"),
            ).find((el) => !seen.has(el.getAttribute("data-cut-index")!));
            const next =
              unseen ||
              pendingImages().find((img) => !img.closest("[data-cut-index]"));
            if (next) {
              if (
                next.getBoundingClientRect().top < innerHeight &&
                next.getBoundingClientRect().bottom >= 0
              )
                break;
              jump(scrollY + next.getBoundingClientRect().top);
              continue;
            }
            loading(100);
            jump(0);
            await draw();
            return await gate();
          }
          jump(scrollY + Math.floor(innerHeight * 0.92));
        }
        if (live()) failure = "A panel didn’t load. Try Entire chapter again.";
        return false;
      };
      const jobs: Promise<boolean>[] = [];
      const begin = performance.now();
      let y = 0,
        complete = false,
        ok = true;
      const drain = async () => {
        while (jobs.length) if (!(await jobs.shift())) ok = false;
      };
      try {
        while (busy && live()) await pause(50);
        if (!(await preload())) return;
        if (discoveryZoom) {
          await compact();
          if (!live()) return;
          if (!compacting && !(await zoom(1)))
            throw Error("Could not set a readable zoom level.");
        }
        if (
          !discoveryZoom &&
          options.speed !== "eco" &&
          (await directChapter(gate, live, meter))
        ) {
          complete = true;
          return;
        }
        if (!live()) return;
        if (!discoveryZoom) await compact();
        if (!live()) return;
        for (let i = 0; i < 500 && live() && ok; i++) {
          if (!(await gate())) break;
          // Skip completed sections when resuming a long lazy-loaded reader.
          const saved = intervals.find(
            ([a, b]) => a <= y + 1 && b >= y + innerHeight,
          );
          if (saved) y = Math.max(y, Math.floor(saved[1] - innerHeight * 0.18));
          jump(y);
          await draw();
          if (!live()) break;
          if (!(await waitForPanels())) break;
          if (!(await gate())) break;
          const height = document.documentElement.scrollHeight;
          const ratio = Math.min(1, (scrollY + innerHeight) / height);
          const eta = Math.ceil(
            (((performance.now() - begin - waitMs) / 1000) * (1 - ratio)) /
              ratio,
          );
          status = meter.textContent =
            "Scanning · " +
            Math.min(99, Math.round(100 * ratio)) +
            "% · " +
            blocks.length +
            " bubbles" +
            (i > 1 && eta ? " · ~" + eta + "s" : "");
          let wake!: () => void;
          const ready = new Promise<void>((resolve) => (wake = resolve));
          captured = wake;
          const job = (
            uncovered() === null ? Promise.resolve(true) : scan(true)
          ).finally(wake);
          jobs.push(job);
          await ready;
          if (captured === wake) captured = undefined;
          if ((!source && options.speed !== "turbo") || options.speed === "eco")
            await drain();
          else if (jobs.length >= 2 && !(await jobs.shift())) ok = false;
          if (!live() || !ok) break;
          if (
            scrollY + innerHeight >=
            document.documentElement.scrollHeight - 2
          ) {
            await Promise.all([drain(), pause(380)]);
            if (
              scrollY + innerHeight >=
              document.documentElement.scrollHeight - 2
            ) {
              complete = ok;
              break;
            }
          }
          const previousHeight = innerHeight;
          if (
            compacting &&
            allowHalf &&
            largeKorean &&
            poorFrames === 0 &&
            i < 3
          ) {
            allowHalf = false;
            await drain();
            if (!live() || !ok) break;
            if (!poorFrames) {
              const nextPosition = bookmark();
              if (await zoom(0.5)) {
                nextPosition();
                await draw();
              }
            }
          }
          if (compacting && poorFrames >= 2) {
            await drain();
            if (!live() || !ok) break;
            const nextPosition = bookmark();
            if (await zoom(1)) {
              compacting = false;
              nextPosition();
              await draw();
            }
          }
          const next = Math.round(
            scrollY + Math.min(previousHeight, innerHeight) * 0.82,
          );
          if (next <= y) break;
          y = next;
        }
        await drain();
        if (complete && live() && retries.size) {
          compacting = false;
          const targets = [...retries].sort((a, b) => a - b);
          if (await zoom(1)) {
            let lastBottom = -1;
            for (const center of targets) {
              if (!(await gate())) break;
              if (center < lastBottom - 75) continue;
              jump(Math.max(0, center - innerHeight / 2));
              await draw();
              if (!(await waitForPanels())) {
                complete = false;
                break;
              }
              meter.textContent = "Checking small text…";
              if (!(await scan(true, true))) {
                complete = false;
                break;
              }
              lastBottom = scrollY + innerHeight;
            }
          }
        }
      } catch (e) {
        failure = errorText(e);
        complete = false;
      } finally {
        if (run === chapterId) {
          cleanup = restore();
          await cleanup;
          if (run !== chapterId) return;
          chapter = false;
          interrupted = !complete;
          close();
          render();
          status = complete
            ? "Chapter ready · " + blocks.length + " bubbles"
            : failure || "Chapter scan interrupted";
          notice(status);
          schedule(180);
        }
      }
    }
    const listener = (
      msg: any,
      _sender: chrome.runtime.MessageSender,
      reply: (v: unknown) => void,
    ) => {
      const valid = () =>
        running && !document.hidden && msg.token === revision + "-" + serial;
      if (msg.action === "captured") {
        if (valid()) captured?.();
        reply(true);
        return;
      }
      if (msg.action === "valid") {
        reply(valid());
        return;
      }
      if (msg.action === "hide") {
        if (!valid()) {
          reply(false);
          return;
        }
        hidden = msg.token;
        host.style.setProperty("visibility", "hidden", "important");
        void draw().then(() => {
          if (!valid() && hidden === msg.token) show();
          reply(valid() ? { top: scrollY, left: scrollX } : false);
        });
        return true;
      }
      if (msg.action === "show") {
        if (hidden === msg.token) show();
        reply(true);
        return;
      }
      if (msg.action === "stop") {
        if (running) stop();
        void cleanup.finally(() => reply(info()));
        return true;
      }
      if (msg.action === "cancelChapter") cancelChapter();
      if (
        ["start", "scanNow", "retry", "select", "resize", "chapter"].includes(
          msg.action,
        )
      ) {
        const changed =
          location.href !== url ||
          ["lang", "auto", "to", "series"].some(
            (k) => msg.options[k] !== options[k as keyof Options],
          );
        const starting = !running,
          wasAuto = options.autoScroll;
        options = { ...defaults, ...msg.options };
        report.textContent = options.monitor ? metrics : "";
        report.hidden = !options.monitor || !metrics;
        running = true;
        attach();
        focusMode();
        url = location.href;
        if (
          starting &&
          options.rememberPosition &&
          !chrome.extension.inIncognitoContext &&
          msg.action === "start"
        )
          void resume();
        if (msg.action === "scanNow" || msg.action === "retry") {
          if (!chapter) {
            if (area) endSelect();
            close();
            label.hidden = true;
            if (changed || starting) invalidate();
            if (options.auto) source = undefined;
            status = "Reading visible dialogue…";
            schedule(
              0,
              msg.action === "retry",
              undefined,
              msg.action === "scanNow",
            );
          }
        } else if (msg.action === "chapter") {
          if (changed) interrupted = false;
          void chapterScan();
        } else if (msg.action === "select") select();
        else if (msg.action === "resize" && !changed) {
          if (wasAuto !== options.autoScroll && !chapter) {
            if (options.autoScroll) schedule(0);
            else if (!once && !forced) {
              clearTimeout(timer);
              pending = false;
              revision++;
              show();
              void send({ type: "cancel", generation: revision }).catch(
                () => {},
              );
              status = "Manual mode";
            }
          }
          render(true);
        } else {
          cancelChapter();
          invalidate();
          status = options.autoScroll ? "" : "Manual mode";
          schedule(0);
        }
      }
      reply(info());
    };
    function show() {
      hidden = "";
      host.style.setProperty("visibility", "visible", "important");
    }
    chrome.runtime.onMessage.addListener(listener);
    const settings = (
      changes: Record<string, chrome.storage.StorageChange>,
    ) => {
      if (changes.positionsCleared) {
        clearTimeout(savedTimer);
        historyRevision++;
      }
      if (!running) return;
      if (changes.prefs)
        listener(
          {
            action: "resize",
            options: {
              ...defaults,
              ...(changes.prefs.newValue as Partial<Options>),
            },
          },
          {},
          () => {},
        );
      if (changes.rules || changes.packTime) {
        cancelChapter();
        invalidate();
        schedule(50, false, undefined, !options.autoScroll);
      }
    };
    chrome.storage.onChanged.addListener(settings);
    ctx.onInvalidated(() => {
      stop();
      chrome.runtime.onMessage.removeListener(listener);
      chrome.storage.onChanged.removeListener(settings);
    });
    function reset() {
      if (!running || chapter || changingZoom) return;
      clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        if (!running || chapter || changingZoom || location.href !== url)
          return;
        revision++;
        serial++;
        show();
        reflow();
        if (resumeAfterResize && !document.hidden) {
          resumeAfterResize = false;
          void chapterScan(true);
        } else schedule(60);
      }, 140);
    }
    // A local retry for a missed bubble on a comic image.
    ctx.addEventListener(document, "dblclick", (event) => {
      const e = event as MouseEvent;
      const target = e.target;
      if (
        !running ||
        area ||
        chapter ||
        e.defaultPrevented ||
        !(target instanceof Element) ||
        !target.matches("img,canvas,svg,image") ||
        target.closest('a,button,[contenteditable],[role="button"]')
      )
        return;
      const w = Math.min(440, innerWidth),
        h = Math.min(325, innerHeight);
      schedule(0, true, {
        x: Math.max(0, Math.min(innerWidth - w, e.clientX - w / 2)),
        y: Math.max(0, Math.min(innerHeight - h, e.clientY - h / 2)),
        w,
        h,
      });
    });
    let raf = 0;
    ctx.addEventListener(
      window,
      "scroll",
      (e) => {
        if (!running) return;
        if (url !== location.href) {
          stop();
          return;
        }
        if (e.target !== document || previousX !== scrollX) {
          previousX = scrollX;
          if (!chapter) reset();
          return;
        }
        if (!raf)
          raf = requestAnimationFrame(() => {
            raf = 0;
            if (running) render();
          });
        if (chapter) return;
        remember();
        if (area) endSelect();
        if (!options.autoScroll || once || forced) return;
        if (
          busy &&
          options.speed === "turbo" &&
          !forced &&
          !region &&
          !document.hidden &&
          performance.now() - last >= 100 &&
          inflight.size === 1 &&
          uncovered() !== null
        ) {
          last = performance.now();
          void directView(revision);
        }
        if (
          (options.speed === "turbo" || options.speed === "fast") &&
          performance.now() - last >= (options.speed === "turbo" ? 80 : 550) &&
          !busy
        ) {
          pending = true;
          void scan();
        } else
          schedule(
            options.speed === "turbo"
              ? 15
              : options.speed === "eco"
                ? 650
                : options.speed === "fast"
                  ? 60
                  : 150,
          );
      },
      true,
    );
    ctx.addEventListener(window, "resize", () => {
      if (changingZoom) return;
      if (chapter) {
        resumeAfterResize = true;
        cancelChapter();
      }
      reset();
    });
    ctx.addEventListener(window, "focus", () => {
      if (running && !area && !chapter) schedule(150);
    });
    ctx.addEventListener(document, "visibilitychange", () => {
      if (!running) return;
      if (document.hidden) {
        cancelChapter();
        clearTimeout(timer);
        pending = false;
        forced = once = false;
        region = undefined;
        revision++;
        void send({ type: "cancel", generation: revision }).catch(() => {});
        show();
      } else schedule(150);
    });
    ctx.addEventListener(
      document,
      "load",
      (e) => {
        if (
          running &&
          !area &&
          !chapter &&
          e.target instanceof HTMLImageElement
        ) {
          const b = e.target.getBoundingClientRect();
          if (b.bottom > 0 && b.top < innerHeight && b.width > 120) reset();
        }
      },
      true,
    );
    ctx.addEventListener(
      window,
      "keydown",
      (event) => {
        const e = event as KeyboardEvent;
        if (!running) return;
        if (e.key === "Escape") {
          if (area) endSelect();
          cancelChapter();
          close();
        }
        if (e.key === "Alt" && !e.repeat) {
          alt = true;
          label.hidden = true;
          layer.style.visibility = "hidden";
        }
        if (
          [
            "ArrowUp",
            "ArrowDown",
            "PageDown",
            "PageUp",
            "Home",
            "End",
            " ",
          ].includes(e.key)
        )
          cancelChapter();
      },
      true,
    );
    ctx.addEventListener(
      window,
      "wheel",
      (e) => {
        if (!(e as WheelEvent).ctrlKey) cancelChapter();
      },
      true,
    );
    ctx.addEventListener(window, "pagehide", () => cancelChapter());
    ctx.addEventListener(window, "touchstart", cancelChapter, true);
    const restore = () => {
      alt = false;
      if (!area) layer.style.visibility = "";
    };
    ctx.addEventListener(
      window,
      "keyup",
      (e) => {
        if ((e as KeyboardEvent).key === "Alt") restore();
      },
      true,
    );
    ctx.addEventListener(window, "blur", restore);
  },
});

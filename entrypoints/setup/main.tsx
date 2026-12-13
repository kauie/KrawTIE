import { usePreferences, Shortcuts } from "../../lib/preferences";
import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { Check, ImagePlus, ScanText, ShieldCheck, Trash2 } from "lucide-react";
import {
  saveRule,
  rules,
  modes,
  fonts,
  type Options,
  type Rule,
  errorText,
  languages,
  send,
  type Lang,
  type Result,
} from "../../lib/shared";
import { Packs } from "./Packs";
import { list, has, ids, label, outputs } from "../../lib/packs";
import { Brand, Language, Theme, Credit, Speed } from "../../lib/ui";
import { clearCache, countCache } from "../../lib/cache";
import "./setup.css";

const samples = {
  ko: "다시 만나자",
  ja: "また会おう",
  zh: "我们再见吧",
  "zh-Hant": "我們再見吧",
};
async function sample(lang: Lang) {
  const canvas = document.createElement("canvas");
  canvas.width = 720;
  canvas.height = 338;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff9ec";
  ctx.fillRect(0, 0, 720, 338);
  const img = new Image();
  img.src = "/rail.svg";
  await img.decode();
  ctx.drawImage(img, 0, 108);
  ctx.fillStyle = "white";
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#181c24";
  ctx.beginPath();
  ctx.ellipse(225, 95, 184, 76, 0, 0.75, Math.PI * 2 + 0.61);
  ctx.lineTo(399, 184);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#181c24";
  ctx.textAlign = "center";
  ctx.font =
    'bold 38px "Malgun Gothic","Yu Gothic","Microsoft YaHei",sans-serif';
  ctx.fillText(samples[lang], 225, 109);
  return canvas.toDataURL();
}
function Preview({
  o,
  onRead,
  ready,
}: {
  o: Options;
  ready: boolean;
  onRead: () => void;
}) {
  const lang = o.lang;
  const [image, setImage] = useState("");
  const [dims, measure] = useState([1, 1]);
  const [result, show] = useState<Result>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  useEffect(() => {
    void sample(lang)
      .then(setImage)
      .catch((e) => fail(errorText(e)));
  }, [lang]);
  async function load(file?: File) {
    if (!file) return;
    try {
      const bitmap = await createImageBitmap(file);
      const c = document.createElement("canvas");
      const k = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
      c.width = bitmap.width * k;
      c.height = bitmap.height * k;
      c.getContext("2d")!.drawImage(bitmap, 0, 0, c.width, c.height);
      bitmap.close();
      setImage(c.toDataURL());
      show(undefined);
      fail("");
    } catch {
      fail("Choose a readable PNG, JPEG or WebP file.");
    }
  }
  async function run() {
    wait(true);
    fail("");
    show(undefined);
    try {
      const img = new Image();
      img.src = image;
      await img.decode();
      const data = await send<Result>({
        type: "preview",
        frame: {
          width: img.width,
          height: img.height,
          image,
          lang,
          options: { ...o, auto: false },
        },
      });
      show(data);
      onRead();
    } catch (e) {
      fail(errorText(e));
    } finally {
      wait(false);
    }
  }
  return (
    <section className="preview">
      <div className="row">
        <h2>Test a panel</h2>
        <label className="upload">
          <ImagePlus size={17} />
          Choose image
          <input
            aria-label="Choose image"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={busy}
            onChange={(e) => load(e.target.files?.[0])}
          />
        </label>
      </div>
      <p>Try the sample or open a screenshot from this device.</p>
      {image && (
        <div className="art">
          <img
            onLoad={(e) =>
              measure([
                e.currentTarget.naturalWidth,
                e.currentTarget.naturalHeight,
              ])
            }
            src={image}
            alt="Comic panel to test"
          />
          {result?.blocks.map((b, i) => (
            <div
              key={i}
              style={{
                left: (100 * b.x) / dims[0] + "%",
                top: (100 * b.y) / dims[1] + "%",
                width: (100 * b.w) / dims[0] + "%",
                height: (100 * b.h) / dims[1] + "%",
              }}
            />
          ))}
        </div>
      )}
      <button
        className="primary"
        onClick={run}
        disabled={busy || !image || !ready}
      >
        <ScanText size={19} />
        {busy ? "Reading…" : ready ? "Read panel" : "Install languages to test"}
      </button>
      <div aria-live="polite">
        {error && <p>{error}</p>}
        {result && (
          <>
            <p>
              {result.warning ||
                (!result.blocks.length
                  ? "No dialogue found. Check the language or try a closer crop."
                  : result.blocks.length +
                    " found · " +
                    result.hits +
                    " cached · " +
                    (result.elapsed / 1000).toFixed(2) +
                    " s")}
            </p>
            {result.blocks.map((b, i) => (
              <div className="line" key={i}>
                <span>{b.text}</span>
                <strong dir="auto">{b.en}</strong>
              </div>
            ))}
          </>
        )}
      </div>
    </section>
  );
}

function Dictionary({ o }: { o: Options }) {
  const [query, search] = useState("");
  const [book, set] = useState<Rule[]>([]);
  const [r, edit] = useState<Rule>({
    kind: "name",
    series: o.series,
    src: o.lang,
    to: o.to,
    from: "",
    value: "",
  });
  const refresh = () => rules().then(set);
  useEffect(() => {
    void refresh();
    const sync = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (changes.rules) void refresh();
    };
    chrome.storage.onChanged.addListener(sync);
    return () => chrome.storage.onChanged.removeListener(sync);
  }, []);
  return (
    <div className="columns">
      <section>
        <h2>Names & corrections</h2>
        <p>
          Keep a character’s name consistent, or save a better translation for a
          whole bubble. Exact corrections take priority.
        </p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!r.value.trim() || !r.from.trim()) return;
            await saveRule({
              ...r,
              series: r.series?.trim(),
              from: r.from.trim(),
              value: r.value.trim(),
            });
            edit({ ...r, from: "", value: "" });
            await refresh();
          }}
        >
          <Language
            o={{ ...o, lang: r.src, to: r.to }}
            auto={false}
            save={(v) => edit({ ...r, src: v.lang, to: v.to })}
          />
          <label className="row">
            Entry type
            <select
              value={r.kind}
              onChange={(e) =>
                edit({ ...r, kind: e.target.value as Rule["kind"] })
              }
            >
              <option value="name">Character name</option>
              <option value="line">Full correction</option>
            </select>
          </label>
          <label>
            Series (optional)
            <input
              maxLength={80}
              placeholder="All series"
              value={r.series || ""}
              onChange={(e) => edit({ ...r, series: e.target.value })}
            />
          </label>
          <label>
            Original text
            <input
              required
              maxLength={1500}
              dir="auto"
              value={r.from}
              onChange={(e) => edit({ ...r, from: e.target.value })}
            />
          </label>
          <label>
            Preferred translation
            <input
              required
              dir="auto"
              maxLength={1500}
              value={r.value}
              onChange={(e) => edit({ ...r, value: e.target.value })}
            />
          </label>
          <button className="primary">Save entry</button>
        </form>
      </section>
      <section>
        <h2>Saved entries ({book.length})</h2>
        {!book.length && (
          <p>
            Right-click a translated bubble to save a correction as you read.
          </p>
        )}
        {!!book.length && (
          <label>
            Search names, dialogue or series
            <input
              type="search"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
        )}
        {book
          .filter((x) =>
            [x.from, x.value, x.series || ""].some((t) =>
              t.toLowerCase().includes(query.trim().toLowerCase()),
            ),
          )
          .map((x, i) => (
            <div key={i} className="row key">
              <button className="entry" onClick={() => edit(x)}>
                <small>
                  {label(x.src)} → {label(x.to)} ·{" "}
                  {x.kind === "line" ? "Correction" : "Name"}
                </small>
                {x.series && "[" + x.series + "] "}
                {x.from} → {x.value}
              </button>
              <button
                className="icon"
                title="Remove entry"
                onClick={() => saveRule({ ...x, value: "" })}
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
      </section>
    </div>
  );
}
function Setup() {
  const { o, save, error } = usePreferences();
  const [message, notify] = useState("");
  const [stored, store] = useState<string[]>([]),
    [busy, lock] = useState(false),
    [count, setCount] = useState(0),
    [tab, select] = useState("Languages");
  const refresh = async () => {
    store(await list());
    setCount(await countCache());
  };
  useEffect(() => {
    void refresh();
    const sync = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (changes.packTime) void refresh();
    };
    chrome.storage.onChanged.addListener(sync);
    return () => chrome.storage.onChanged.removeListener(sync);
  }, []);
  const ready = has(ids(o.lang, o.to), stored);
  return (
    <main className="setup">
      <header>
        <Brand />
        <div className="row">
          <Theme />
          <Credit />
        </div>
      </header>
      <h1>Reader settings</h1>
      <p>Changes save automatically and apply to every tab.</p>
      {error && <p role="alert">{error}</p>}
      <nav>
        {["Languages", "Reading", "Dictionary"].map((t) => (
          <button
            key={t}
            disabled={busy}
            aria-pressed={tab === t}
            onClick={() => select(t)}
          >
            {t}
          </button>
        ))}
      </nav>
      {tab === "Languages" ? (
        <div className="columns">
          <div>
            <Packs
              o={o}
              save={(n) => save({ ...n, auto: o.auto })}
              stored={stored}
              busy={busy}
              lock={lock}
              refresh={refresh}
            />
          </div>
          <div>
            <Preview
              key={o.lang + o.to + ready}
              o={o}
              ready={ready}
              onRead={() => void refresh()}
            />
            <section>
              <div className="row">
                <h2>Saved translations</h2>
                <button
                  className="erase"
                  disabled={!count}
                  onClick={async () => {
                    await clearCache();
                    await chrome.runtime
                      .sendMessage({ to: "ocr", release: true })
                      .catch(() => {});
                    await refresh();
                  }}
                >
                  <Trash2 size={16} />
                  Clear ({count})
                </button>
              </div>
              <p>
                KrawTIE saves text and bubble positions locally for faster
                rereading. Clearing these keeps your dictionary and language
                packs.
              </p>
            </section>
          </div>
        </div>
      ) : tab === "Dictionary" ? (
        <Dictionary o={o} />
      ) : (
        <div className="columns">
          <div>
            <section>
              <h2>Reading preferences</h2>
              <label className="row key">
                Theme
                <Theme full />
              </label>
              <label className="row key">
                Dialogue font
                <select
                  value={o.font}
                  onChange={(e) =>
                    save({ ...o, font: e.target.value as Options["font"] })
                  }
                >
                  {Object.entries(fonts).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <Speed o={o} save={save} />
              <label className="row key">
                Active series
                <input
                  type="text"
                  maxLength={80}
                  placeholder="Global glossary"
                  value={o.series}
                  onChange={(e) => save({ ...o, series: e.target.value })}
                  onBlur={(e) => save({ ...o, series: e.target.value.trim() })}
                />
              </label>
              {(
                [
                  ["auto", "Detect installed languages"],
                  ["autoScroll", "Auto-translate on scroll"],
                  ["reading", "Hide site menus and sidebars"],
                  ["confidence", "Mark uncertain text with a dotted outline"],
                  [
                    "compact",
                    "Automatic compact scanning · Turbo zooms out during Entire chapter and restores your view afterward",
                  ],
                  [
                    "monitor",
                    "Performance monitor · time, workers and cache hits",
                  ],
                  [
                    "rememberPosition",
                    "Resume at my last position on this page",
                  ],
                ] as const
              ).map(([k, text]) => (
                <label key={k} className="key row">
                  {text}
                  <input
                    type="checkbox"
                    checked={o[k]}
                    onChange={(e) => save({ ...o, [k]: e.target.checked })}
                  />
                </label>
              ))}
              <p>
                Choose a specific source in the popup if auto-detect confuses
                Japanese and Chinese.
              </p>
            </section>
            <section>
              <h2>Reading data</h2>
              <button
                className="secondary"
                onClick={async (e) => {
                  const btn = e.currentTarget;
                  const keys = Object.keys(
                    await chrome.storage.local.get(null),
                  ).filter((k) => k.startsWith("position:"));
                  await chrome.storage.local.set({
                    positionsCleared: Date.now(),
                  });
                  await chrome.storage.local.remove(keys);
                  btn.textContent = "Positions cleared";
                }}
              >
                Clear reading positions
              </button>
            </section>
            <section>
              <h2>Reset settings</h2>
              <p>
                Restore reading, language and theme defaults. Keep language
                packs, glossary entries, corrections, cached translations,
                reading positions and shortcuts.
              </p>
              <button
                className="secondary"
                onClick={async () => {
                  if (
                    !confirm(
                      "Reset KrawTIE settings in every tab? Your saved data and keyboard shortcuts will stay.",
                    )
                  )
                    return;
                  try {
                    await send({ type: "resetPreferences" });
                    notify("Settings reset.");
                  } catch (e) {
                    notify(errorText(e));
                  }
                }}
              >
                Reset to defaults
              </button>
              <p role="status">{message}</p>
            </section>
          </div>
          <div>
            <Shortcuts />
            <section>
              <h2>Reading controls</h2>
              {[
                ["Show original", "Hold Alt"],
                ["Retry missed text", "Double-click the image"],
                ["Reveal original text", "Double-click a bubble"],
                ["Edit translation", "Right-click"],
                ["Cancel chapter scan", "Esc"],
              ].map(([a, b]) => (
                <div key={a} className="key row">
                  {a}
                  <kbd>{b}</kbd>
                </div>
              ))}
            </section>
            <section>
              <h2>Entire chapter</h2>
              <p>
                KrawTIE reads loaded comic images directly when possible. On
                other pages it scrolls through the chapter and returns to your
                place. Keep the tab in front and press Esc to cancel.
              </p>
            </section>
          </div>
        </div>
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Setup />);

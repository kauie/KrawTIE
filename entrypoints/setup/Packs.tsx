import { useState, useRef } from "react";
import { Download, Upload, Trash2, Share2, Check } from "lucide-react";
import { type Options, errorText, languages } from "../../lib/shared";
import {
  catalog,
  inputIds,
  builtIn,
  included,
  installed,
  list,
  outputs,
  label,
  files,
  size,
  mb,
  has,
  ids,
  download,
  importFiles,
  exportPack,
  remove,
} from "../../lib/packs";
import { Language } from "../../lib/ui";
export function Packs({
  o,
  save,
  stored,
  refresh,
  busy,
  lock,
}: {
  o: Options;
  save: (n: Options) => void;
  stored: string[];
  refresh: () => Promise<void>;
  busy: boolean;
  lock: (v: boolean) => void;
}) {
  const [query, filter] = useState(""),
    [message, say] = useState(""),
    [pct, progress] = useState(0);
  const abort = useRef<AbortController | null>(null);
  const keys = ids(o.lang, o.to),
    missing = files(keys).filter((f) => !stored.includes(f.hash));
  const available = files(Object.keys(catalog)).filter(
    (f) => stored.includes(f.hash) && !included.has(f.hash),
  );
  async function run(job: () => Promise<unknown>, notice: string) {
    lock(true);
    progress(0);
    say("");
    try {
      await job();
      await chrome.storage.local.set({ packTime: Date.now() });
      await refresh();
      say(notice);
    } catch (e) {
      say(abort.current?.signal.aborted ? "Download canceled." : errorText(e));
    } finally {
      lock(false);
      abort.current = null;
    }
  }
  async function load(a: File[]) {
    await importFiles(a);
    const available = installed(await list());
    if (available.length && !available.includes(o.lang))
      save({ ...o, lang: available[0] });
  }
  function get() {
    const c = (abort.current = new AbortController());
    void run(
      () => download(missing, c.signal, progress),
      "Ready to read offline.",
    );
  }
  const items = [
    ...inputIds.map((k) => ({ name: label(k) + " → English", keys: ids(k) })),
    ...outputs
      .slice(1)
      .map((k) => ({ name: "English → " + label(k), keys: ["en-" + k] })),
  ];
  return (
    <section>
      <div className="row">
        <h2>Language packs</h2>
        <small>{mb(size(available))} downloaded</small>
      </div>
      <p>
        Korean and Japanese are ready offline. Pick the original language on the
        left and your reading language on the right.
      </p>
      <fieldset disabled={busy}>
        <Language o={o} save={save} auto={false} />
      </fieldset>
      {o.to !== "en" && (
        <p>
          Uses English as an intermediate language.{" "}
          {catalog["en-" + o.to].v.startsWith("1")
            ? "This destination is experimental."
            : ""}
        </p>
      )}
      {busy ? (
        <>
          <progress max="100" value={pct} />
          <button
            className="secondary"
            disabled={!abort.current}
            onClick={() => abort.current?.abort()}
          >
            {abort.current
              ? "Cancel download · " + pct + "%"
              : "Checking files…"}
          </button>
        </>
      ) : missing.length ? (
        <button className="primary" onClick={get}>
          <Download size={18} />
          Download · {mb(size(missing))}
        </button>
      ) : (
        <div className="ok">
          <Check size={18} />
          {builtIn(keys) ? "Built in · Ready offline" : "Language pack ready"}
        </div>
      )}
      <div className="tools">
        <label className="upload secondary">
          <Upload size={16} />
          Import pack
          <input
            type="file"
            accept=".ktpack"
            aria-label="Import language packs"
            multiple
            disabled={busy}
            onChange={(e) => {
              const a = Array.from(e.target.files || []);
              e.target.value = "";
              if (a.length)
                void run(() => load(a), "Files verified and installed.");
            }}
          />
        </label>
        <button
          disabled={busy || !!missing.length}
          onClick={() =>
            exportPack(keys, "KrawTIE-" + o.lang + "-" + o.to).catch((e) =>
              say(errorText(e)),
            )
          }
        >
          <Share2 size={16} />
          Export pack
        </button>
      </div>
      <p role="status">{message}</p>

      <h3>Installed languages</h3>

      {items
        .filter((i) => has(i.keys, stored))
        .map((i) => (
          <div className="key row" key={i.name}>
            {i.name}
            {builtIn(i.keys) ? (
              <small className="included">Built in</small>
            ) : (
              <button
                className="erase"
                disabled={busy}
                onClick={() => {
                  if (
                    confirm(
                      "Remove " + i.name + "? Shared files stay installed.",
                    )
                  )
                    void run(() => remove(i.keys), "Pack removed.");
                }}
              >
                <Trash2 size={15} />
                Remove
              </button>
            )}
          </div>
        ))}
      {available.length > 0 && (
        <button
          className="erase removeAll"
          disabled={busy}
          onClick={() => {
            if (
              confirm(
                "Remove downloaded languages? Korean and Japanese will stay available.",
              )
            )
              void run(
                () => remove(Object.keys(catalog)),
                "Downloaded languages removed.",
              );
          }}
        >
          Remove downloads
        </button>
      )}
      <details>
        <summary>Browse {outputs.length} reading languages</summary>
        <input
          type="search"
          value={query}
          onChange={(e) => filter(e.target.value)}
          placeholder="Find a language"
          aria-label="Find a language"
        />
        <div className="destinations">
          {outputs
            .filter((k) => label(k).toLowerCase().includes(query.toLowerCase()))
            .map((k) => (
              <button
                key={k}
                disabled={busy}
                onClick={(e) => {
                  save({ ...o, to: k });
                  e.currentTarget.closest("details")!.open = false;
                  window.scrollTo(0, 0);
                }}
              >
                {label(k)}
                <small>
                  {k === "en" || has(["en-" + k], stored)
                    ? "Ready"
                    : mb(size(files(["en-" + k])))}
                </small>
              </button>
            ))}
        </div>
      </details>
    </section>
  );
}

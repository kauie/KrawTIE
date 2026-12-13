import { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  ScanText,
  Settings,
  RefreshCw,
  Scan,
  BookOpen,
  Download,
} from "lucide-react";
import {
  defaults,
  prefs,
  send,
  errorText,
  siteKey,
  type Options,
} from "../../lib/shared";
import { needs, list } from "../../lib/packs";
import { Brand, Language, Rail, Credit, Theme, Speed } from "../../lib/ui";
type Status = {
  running: boolean;
  status?: string;
  options?: Options;
  chapter?: boolean;
};
function Popup() {
  const [switching, togglePending] = useState(false);
  const [keybind, showKey] = useState("");
  const [o, set] = useState(defaults),
    [state, update] = useState<Status>({ running: false }),
    [id, identify] = useState<number>(),
    [error, fail] = useState("");
  const [site, setSite] = useState(""),
    [remember, keep] = useState(false),
    [stored, ready] = useState<string[]>();
  const setup = () =>
    chrome.tabs.create({
      url:
        chrome.runtime.getURL("setup.html") +
        "?lang=" +
        o.lang +
        "&to=" +
        o.to +
        (remember ? "&site=" + encodeURIComponent(site) : ""),
    });
  const control = (action: string, options?: Options, tab = id) =>
    send<Status>({ type: "control", action, id: tab, options });
  useEffect(() => {
    let timer: number;
    (async () => {
      const shortcut = (await chrome.commands.getAll()).find(
        (c) => c.name === "scanNow",
      );
      showKey(shortcut?.shortcut || "");
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      if (!tab?.id) throw Error("Open a comic tab first.");
      const key = siteKey(tab.url);
      const saved = key && (await chrome.storage.local.get(key))[key];
      const s = await control("status", undefined, tab.id);
      set(s.running && s.options ? s.options : await prefs(key));
      keep(Boolean(saved));
      setSite(key);
      identify(tab.id);
      update(s);
      ready(await list());
      timer = window.setInterval(() => {
        control("status", undefined, tab.id)
          .then(update)
          .catch(() => {});
      }, 900);
    })().catch((e) => fail(errorText(e)));
    return () => clearInterval(timer);
  }, []);
  async function act(action: string, settings = o) {
    fail("");
    const toggling = action === "start" || action === "stop";
    if (toggling) {
      togglePending(true);
      update({ ...state, running: action === "start" });
    }
    try {
      const s = await control(action, settings);
      update(s);
      if (!["start", "stop", "resize", "cancelChapter"].includes(action))
        window.close();
    } catch (e) {
      if (toggling) update(state);
      fail(errorText(e));
    } finally {
      if (toggling) togglePending(false);
    }
  }
  function save(next: Options) {
    set(next);
    fail("");
    void chrome.storage.local.set({ [remember ? site : "prefs"]: next });
    if (state.running && !needs(next, stored || []).length)
      void act("resize", next);
  }
  const missing = stored && needs(o, stored).length > 0;
  return (
    <main className="popup">
      <header>
        <Brand />
        <div className="row">
          <Theme />
          <button
            className="icon"
            title="Settings and languages"
            aria-label="Settings"
            onClick={setup}
          >
            <Settings size={19} />
          </button>
        </div>
      </header>
      <Rail />
      <div className="row switches reader-switches">
        <label>
          <input
            type="checkbox"
            role="switch"
            aria-label="Enable KrawTIE"
            checked={state.running}
            disabled={!id || !stored || switching}
            onChange={() =>
              state.running ? act("stop") : missing ? setup() : act("start")
            }
          />{" "}
          KrawTIE {state.running ? "on" : "off"}
        </label>
        <label>
          <input
            type="checkbox"
            role="switch"
            checked={o.autoScroll}
            disabled={!id || !stored || state.chapter}
            onChange={(e) => save({ ...o, autoScroll: e.target.checked })}
          />{" "}
          Auto-translate on scroll
        </label>
      </div>
      <Language o={o} save={save} />
      <Speed o={o} save={save} />
      <label className="size">
        Text size
        <input
          type="range"
          min="12"
          max="23"
          value={o.size}
          onChange={(e) => save({ ...o, size: Number(e.target.value) })}
        />
        <output>{o.size} px</output>
      </label>
      <div className="row switches">
        <label>
          <input
            type="checkbox"
            checked={o.reading}
            onChange={(e) => save({ ...o, reading: e.target.checked })}
          />
          Reading mode
        </label>
        {site && (
          <label title={site.slice(5)}>
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => {
                keep(e.target.checked);
                if (e.target.checked)
                  void chrome.storage.local.set({ [site]: o });
                else void chrome.storage.local.remove(site);
              }}
            />
            Remember site
          </label>
        )}
      </div>
      {o.series && <p className="message">Series · {o.series}</p>}
      {(error || state.status) && (
        <p className="message" role="status">
          {error || state.status}
        </p>
      )}
      <button
        className="primary"
        disabled={!id || !stored || state.chapter}
        onClick={() => (missing ? setup() : act("scanNow"))}
      >
        {missing ? (
          <>
            <Download size={18} />
            Get language packs
          </>
        ) : (
          <>
            <ScanText size={19} />
            Translate screen {keybind && <kbd>{keybind}</kbd>}
          </>
        )}
      </button>
      <div className="tools">
        <button
          disabled={!stored || missing || state.chapter}
          onClick={() => act("select")}
        >
          <Scan size={16} />
          Select area
        </button>
        <button
          disabled={!stored || missing}
          title="Scroll through this chapter, then return to your place"
          onClick={() => act(state.chapter ? "cancelChapter" : "chapter")}
        >
          <BookOpen size={16} />
          {state.chapter ? "Cancel scan" : "Entire chapter"}
        </button>
        <button
          disabled={!state.running || missing || state.chapter}
          className="again"
          aria-label="Translate again"
          title="Translate again"
          onClick={() => act("retry")}
        >
          <RefreshCw size={16} />
        </button>
      </div>
      <footer>
        <Credit />
        <span>
          Hold <kbd>Alt</kbd> for original
        </span>
      </footer>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Popup />);

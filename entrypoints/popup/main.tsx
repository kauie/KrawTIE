import { usePreferences, useShortcuts } from "../../lib/preferences";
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
import { send, errorText, type Options } from "../../lib/shared";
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
  const keybind = useShortcuts().scanNow;
  const { o, save, error: saveError } = usePreferences();
  const [state, update] = useState<Status>({ running: false }),
    [id, identify] = useState<number>(),
    [error, fail] = useState("");
  const [stored, ready] = useState<string[]>();
  const setup = () =>
    chrome.tabs.create({
      url: chrome.runtime.getURL("setup.html"),
    });
  const control = (action: string, tab = id) =>
    send<Status>({ type: "control", action, id: tab });
  useEffect(() => {
    let timer: number;
    (async () => {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      if (!tab?.id) throw Error("Open a comic tab first.");
      const s = await control("status", tab.id);
      identify(tab.id);
      update(s);
      ready(await list());
      timer = window.setInterval(() => {
        control("status", tab.id)
          .then(update)
          .catch(() => {});
      }, 900);
    })().catch((e) => fail(errorText(e)));
    return () => clearInterval(timer);
  }, []);
  async function act(action: string) {
    fail("");
    const toggling = action === "start" || action === "stop";
    if (toggling) {
      togglePending(true);
      update({ ...state, running: action === "start" });
    }
    try {
      const s = await control(action);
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
        <label title="Start in this tab. Turning off stops every tab.">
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
        <button
          className="secondary"
          disabled={!id || switching}
          onClick={() => act("stop")}
        >
          Stop all tabs
        </button>
      </div>
      {o.series && <p className="message">Series · {o.series}</p>}
      {(saveError || error || state.status) && (
        <p className="message" role="status">
          {saveError || error || state.status}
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
            Translate screen{" "}
            <kbd>{keybind === "" ? "Unassigned" : keybind}</kbd>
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

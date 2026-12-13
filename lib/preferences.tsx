import { useState, useEffect, useRef } from "react";
import { defaults, prefs, send, errorText, type Options } from "./shared";

export function usePreferences() {
  const [o, set] = useState(defaults);
  const [error, fail] = useState("");
  const pending = useRef(new Set<Partial<Options>>());
  useEffect(() => {
    let active = true;
    const apply = (value: Partial<Options>) =>
      set(Object.assign({}, defaults, value, ...pending.current));
    const sync = (
      changes: Record<string, chrome.storage.StorageChange>,
      area: string,
    ) => {
      if (area === "local" && changes.prefs) {
        active = false;
        apply(changes.prefs.newValue ?? {});
      }
    };
    chrome.storage.onChanged.addListener(sync);
    void prefs()
      .then((value) => {
        if (active) apply(value);
      })
      .catch((e) => fail(errorText(e)));
    return () => {
      active = false;
      chrome.storage.onChanged.removeListener(sync);
    };
  }, []);
  function save(next: Options) {
    const patch = Object.fromEntries(
      (Object.keys(defaults) as Array<keyof Options>)
        .filter((k) => next[k] !== o[k])
        .map((k) => [k, next[k]]),
    );
    if (!Object.keys(patch).length) return;
    pending.current.add(patch);
    set((current) => ({ ...current, ...patch }));
    fail("");
    void send({ type: "savePreferences", patch })
      .catch(async (e) => {
        fail(errorText(e));
        pending.current.delete(patch);
        set(Object.assign({}, await prefs(), ...pending.current));
      })
      .finally(() => pending.current.delete(patch));
  }
  return { o, save, error };
}
const commands = {
  scanNow: "Translate screen",
  toggle: "Start here or stop all tabs",
  retry: "Translate again",
  select: "Select area",
};
export function useShortcuts() {
  const [keys, set] = useState<Record<string, string>>({});
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden)
        void chrome.commands
          .getAll()
          .then((all) =>
            set(Object.fromEntries(all.map((c) => [c.name, c.shortcut || ""]))),
          );
    };
    refresh();
    chrome.tabs.onActivated.addListener(refresh);
    chrome.tabs.onRemoved.addListener(refresh);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      chrome.tabs.onActivated.removeListener(refresh);
      chrome.tabs.onRemoved.removeListener(refresh);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return keys;
}
export function Shortcuts() {
  const keys = useShortcuts();
  const [failed, setFailed] = useState(false);
  return (
    <section>
      <h2>Keyboard shortcuts</h2>
      {Object.entries(commands).map(([name, title]) => (
        <div key={name} className="key row">
          {title}
          <kbd>{keys[name] === "" ? "Unassigned" : (keys[name] ?? "…")}</kbd>
        </div>
      ))}
      {Object.keys(commands).some((k) => keys[k] === "") && (
        <p role="status">
          Choose an unused shortcut for each unassigned action.
        </p>
      )}
      <button
        className="secondary"
        onClick={() =>
          chrome.tabs
            .create({ url: "chrome://extensions/shortcuts" })
            .catch(() => setFailed(true))
        }
      >
        Change shortcuts
      </button>
      {failed && (
        <p role="alert">
          Open Keyboard shortcuts in your browser’s Extensions settings.
        </p>
      )}
    </section>
  );
}

import { useState, useEffect } from "react";
import { ArrowRight, Sun, Moon, ChevronDown } from "lucide-react";
import { languages, modes, type Options, type Lang } from "./shared";
import { outputs, label } from "./packs";
import "./style.css";
export function Brand() {
  return (
    <div className="brand">
      <img src="/logo.svg" width="32" height="32" alt="" />
      KrawTIE
    </div>
  );
}
export function Credit() {
  return (
    <a
      href="https://github.com/kauie"
      target="_blank"
      rel="noopener noreferrer"
      className="credit"
      title="Visit kauie on GitHub"
    >
      <img src="/kauie.jpg" width="25" height="25" alt="" />
      @kauie
    </a>
  );
}
export function Theme({ full = false }) {
  const [theme, set] = useState("system"),
    [dark, update] = useState(false);
  useEffect(() => {
    const q = matchMedia("(prefers-color-scheme: dark)");
    const sync = async () => {
      const v = String(
        (await chrome.storage.local.get("theme")).theme || "system",
      );
      set(v);
      const d = v === "dark" || (v === "system" && q.matches);
      update(d);
      document.documentElement.dataset.theme = d ? "dark" : "light";
    };
    sync();
    q.addEventListener("change", sync);
    const changed = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (changes.theme) void sync();
    };
    chrome.storage.onChanged.addListener(changed);
    return () => {
      q.removeEventListener("change", sync);
      chrome.storage.onChanged.removeListener(changed);
    };
  }, []);
  const title = dark ? "Use light mode" : "Use dark mode";
  return full ? (
    <select
      aria-label="Theme"
      value={theme}
      onChange={(e) => chrome.storage.local.set({ theme: e.target.value })}
    >
      <option value="system">System</option>
      <option value="light">Light</option>
      <option value="dark">Dark</option>
    </select>
  ) : (
    <button
      className="icon"
      title={title}
      aria-label={title}
      onClick={() =>
        chrome.storage.local.set({ theme: dark ? "light" : "dark" })
      }
    >
      {dark ? <Sun size={20} /> : <Moon size={19} />}
    </button>
  );
}
export function Language({
  o,
  save,
  auto = true,
}: {
  o: Options;
  save: (o: Options) => void;
  auto?: boolean;
}) {
  return (
    <div className="languages">
      <div className="choice">
        <select
          aria-label="Original language"
          value={auto && o.auto ? "auto" : o.lang}
          onChange={(e) =>
            save({
              ...o,
              auto: e.target.value === "auto",
              lang:
                e.target.value === "auto" ? o.lang : (e.target.value as Lang),
            })
          }
        >
          {auto && <option value="auto">Auto-detect</option>}
          {Object.entries(languages).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <ChevronDown size={16} />
      </div>
      <ArrowRight size={18} />
      <div className="choice">
        <select
          aria-label="Translate to"
          value={o.to}
          onChange={(e) => save({ ...o, to: e.target.value })}
        >
          {outputs.map((k) => (
            <option key={k} value={k}>
              {label(k)}
            </option>
          ))}
        </select>
        <ChevronDown size={16} />
      </div>
    </div>
  );
}
export function Speed({ o, save }: { o: Options; save: (o: Options) => void }) {
  return (
    <div className="speed">
      <label className="row">
        Performance
        <select
          aria-label="Performance"
          value={o.speed}
          onChange={(e) =>
            save({ ...o, speed: e.target.value as Options["speed"] })
          }
        >
          <option value="adaptive">Adaptive</option>
          <option value="fast">Maximum speed</option>
          <option value="turbo">Turbo</option>
          <option value="eco">Battery saver</option>
        </select>
      </label>
      <small>{modes[o.speed]}</small>
    </div>
  );
}
export function Rail() {
  return (
    <div
      className="rail"
      role="img"
      aria-label="Train crossing a mountain valley at sunset"
    >
      <span>
        Almost
        <br />
        there!
      </span>
    </div>
  );
}

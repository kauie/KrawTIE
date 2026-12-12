import { defaults, type Rule, type Lang } from "../../lib/shared";
import {
  importFiles,
  installed,
  outputs,
  label,
  has,
  list,
  ids,
  remove,
} from "../../lib/packs";
const $ = (id: string) => document.getElementById(id) as HTMLInputElement;
const bridge = (window as any).NativeReader;
export const initial = {
  ...defaults,
  volume: false,
  history: false,
  diameter: 52,
  opacity: 90,
  fade: 3,
};
let name = localStorage.getItem("profile") || "Default";
export let prefs = { ...initial };
export let rules: Rule[] = JSON.parse(localStorage.getItem("rules") || "[]");
const fields = [
  "speed",
  "font",
  "to",
  "size",
  "volume",
  "stopEnglish",
  "history",
  "diameter",
  "opacity",
  "fade",
] as const;
const page = () => "preferences-" + name;
function save() {
  localStorage.setItem(page(), JSON.stringify(prefs));
  $("px").textContent = prefs.size + " px";
  bridge?.volume?.(prefs.volume);
}
function update() {
  for (const k of fields) {
    const el = $(k);
    if (el.type === "checkbox") el.checked = Boolean(prefs[k]);
    else el.value = String(prefs[k]);
  }
  document
    .querySelectorAll<HTMLButtonElement>("[data-lang]")
    .forEach((b) =>
      b.setAttribute(
        "aria-pressed",
        String(b.dataset.lang === (prefs.auto ? "auto" : prefs.lang)),
      ),
    );
}
function load() {
  prefs = { ...initial, ...JSON.parse(localStorage.getItem(page()) || "{}") };
  $("profileName").value = name;
  update();
  save();
}
export function pick(value: string) {
  prefs.auto = value === "auto";
  if (!prefs.auto) prefs.lang = value as Lang;
  update();
  save();
}
function showRules() {
  $("book").replaceChildren();
  rules.forEach((r, i) => {
    const b = document.createElement("button");
    b.textContent =
      label(r.src) +
      " → " +
      label(r.to) +
      " · " +
      r.from +
      " → " +
      r.value +
      " ×";
    b.onclick = () => {
      if (confirm("Remove this entry?")) {
        rules.splice(i, 1);
        persist();
      }
    };
    $("book").append(b);
  });
}
function persist() {
  localStorage.setItem("rules", JSON.stringify(rules));
  showRules();
}
export function add(r: Rule) {
  if (!r.value.trim() || !r.from.trim()) return;
  rules = [
    r,
    ...rules.filter(
      (x) =>
        x.src !== r.src ||
        x.to !== r.to ||
        x.kind !== r.kind ||
        x.from !== r.from,
    ),
  ];
  persist();
}
export function history(lines: string[] = []) {
  let past = JSON.parse(localStorage.getItem("past") || "[]") as string[];
  if (prefs.history && lines.length) {
    past = [...lines, ...past].slice(0, 100);
    localStorage.setItem("past", JSON.stringify(past));
  }
  $("past").replaceChildren(
    ...past.map((v) => {
      const p = document.createElement("p");
      p.textContent = v;
      return p;
    }),
  );
}
async function languages() {
  const stored = await list(),
    sources = installed(stored);
  const targets = outputs.filter((k) => k === "en" || has(["en-" + k], stored));
  $("to").replaceChildren(...targets.map((k) => new Option(label(k), k)));
  const root = document.querySelector(".choices")!;
  root.replaceChildren();
  for (const l of ["auto", ...sources]) {
    const b = document.createElement("button");
    b.dataset.lang = l;
    b.textContent = l === "auto" ? "Auto-detect" : label(l);
    b.onclick = () => pick(l);
    root.append(b);
  }
  $("packs").replaceChildren();
  for (const k of [
    ...sources.slice(2).map((l) => l + "-en"),
    ...targets.slice(1).map((l) => "en-" + l),
  ]) {
    const b = document.createElement("button");
    b.textContent =
      "Remove " + label(k.endsWith("-en") ? k.slice(0, -3) : k.slice(3));
    b.onclick = async () => {
      if (confirm("Remove this pack?")) {
        await remove([k]);
        await languages();
      }
    };
    $("packs").append(b);
  }
  if (!targets.includes(prefs.to)) prefs.to = "en";
  if (!sources.includes(prefs.lang)) {
    prefs.lang = "ko";
    prefs.auto = true;
  }
  save();
  update();
}
export function setup() {
  load();
  void languages();
  showRules();
  history();
  for (const k of fields)
    $(k).oninput = () => {
      const el = $(k);
      Object.assign(prefs, {
        [k]:
          el.type === "checkbox"
            ? el.checked
            : typeof initial[k] === "number"
              ? Number(el.value)
              : el.value,
      });
      save();
    };
  $("profileName").onchange = () => {
    name = $("profileName").value;
    localStorage.setItem("profile", name);
    load();
    void languages();
  };
  $("pack").onchange = async () => {
    const chosen = Array.from($("pack").files || []);
    if (!chosen.length) return;
    try {
      await importFiles(chosen);
      await languages();
      $("packStatus").textContent = "Pack ready.";
    } catch (e) {
      $("packStatus").textContent = String(e);
    }
    $("pack").value = "";
  };
  $("clearHistory").onclick = () => {
    localStorage.removeItem("past");
    history();
  };
  $("saveName").onclick = () => {
    if (prefs.auto) {
      alert("Choose the original language first.");
      return;
    }
    add({
      kind: "name",
      src: prefs.lang,
      to: prefs.to,
      from: $("original").value.trim(),
      value: $("preferred").value.trim(),
    });
    $("original").value = $("preferred").value = "";
  };
  $("save").onclick = () => {
    $("backup").value = JSON.stringify({ version: 1, prefs, rules });
    $("backup").select();
  };
  $("restore").onclick = () => {
    try {
      const x = JSON.parse($("backup").value);
      if (
        x.version !== 1 ||
        !Array.isArray(x.rules) ||
        x.rules.length > 2000 ||
        !Object.keys(initial).every(
          (k) => typeof x.prefs[k] === typeof (initial as any)[k],
        ) ||
        !x.rules.every(
          (r: Rule) =>
            ["line", "name"].includes(r.kind) &&
            typeof r.from === "string" &&
            typeof r.value === "string" &&
            ["ko", "ja", "zh", "zh-Hant"].includes(r.src) &&
            outputs.includes(r.to),
        )
      )
        throw Error();
      if (!confirm("Replace this profile and your dictionary?")) return;
      prefs = { ...initial, ...x.prefs };
      rules = x.rules;
      persist();
      save();
      void languages();
    } catch {
      alert("Invalid backup.");
    }
  };
  $("issue").onclick = () => bridge?.issue();
  const theme = (v: string) => {
    document.documentElement.dataset.theme = v;
    $("theme").setAttribute(
      "aria-label",
      v === "dark" ? "Use light mode" : "Use dark mode",
    );
    $("theme").textContent = v === "dark" ? "☀" : "☾";
  };
  theme(
    localStorage.getItem("theme") ||
      (matchMedia("(prefers-color-scheme:dark)").matches ? "dark" : "light"),
  );
  $("theme").onclick = () => {
    const v =
      document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    theme(v);
    localStorage.setItem("theme", v);
  };
}

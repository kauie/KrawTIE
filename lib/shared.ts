export const languages = {
  ko: "Korean",
  ja: "Japanese",
  zh: "Chinese (Simplified)",
  "zh-Hant": "Chinese (Traditional)",
};
export type Lang = keyof typeof languages;
export const modes = {
  turbo: "Reads ahead and checks uncertain text. High power use.",
  adaptive: "Balances speed and battery.",
  fast: "Scans during scrolling. Uses more power.",
  eco: "Waits until scrolling stops.",
};
export const fonts = {
  classic: "Classic",
  comic: "Comic",
  bold: "Manga bold",
  serif: "Book",
};
export type Options = {
  lang: Lang;
  auto: boolean;
  to: string;
  size: number;
  speed: keyof typeof modes;
  font: keyof typeof fonts;
  reading: boolean;
  stopEnglish: boolean;
  confidence: boolean;
  compact: boolean;
  monitor: boolean;
  rememberPosition: boolean;
  series: string;
};
export const defaults: Options = {
  lang: "ko",
  auto: true,
  to: "en",
  size: 16,
  speed: "adaptive",
  font: "classic",
  reading: false,
  stopEnglish: true,
  confidence: false,
  compact: true,
  monitor: false,
  rememberPosition: false,
  series: "",
};
export type Rect = { x: number; y: number; w: number; h: number };
export type Line = Rect & { text: string; score: number };
export type Block = Rect & {
  score?: number;
  text: string;
  en: string;
  color: string;
  dark: boolean;
  source: Lang;
};
export type Rule = {
  series?: string;
  kind: "name" | "line";
  src: Lang;
  to: string;
  from: string;
  value: string;
};
export type Frame = {
  direct?: "ahead" | "visible";
  width: number;
  height: number;
  area?: Rect;
  strip?: boolean;
  compactScan?: boolean;
  band?: boolean;
  locked?: boolean;
  dpr?: number;
  force?: boolean;
  lang: Lang;
  image: string;
  options?: Options;
  rules?: Rule[];
};
export type Result = {
  blocks: Block[];
  workers?: number;
  retryAtFull?: boolean;
  retryCenters?: number[];
  largeKorean?: boolean;
  elapsed: number;
  hits: number;
  warning?: string;
  english?: boolean;
  source?: Lang;
};
export type Engine = {
  batch: (texts: string[]) => Promise<string[]>;
  destroy: () => void;
};
export const errorText = (e: unknown) =>
  e instanceof Error ? e.message : String(e);
export const send = async <T = any>(msg: object): Promise<T> => {
  const res = await chrome.runtime.sendMessage(msg);
  if (res?.error) throw Error(res.error);
  if (!res) throw Error("KrawTIE did not respond. Reopen the extension.");
  return res;
};
export function siteKey(url?: string) {
  try {
    const u = new URL(url!);
    if (/^https?:$/.test(u.protocol)) return "site:" + u.origin;
  } catch {}
  return "";
}
export async function prefs(site = ""): Promise<Options> {
  const data = await chrome.storage.local.get(["prefs", site || "prefs"]);
  return {
    ...defaults,
    ...(data.prefs as Partial<Options>),
    ...(data[site] as Partial<Options>),
  };
}
export async function rules(): Promise<Rule[]> {
  return ((await chrome.storage.local.get("rules")).rules as Rule[]) || [];
}
export async function saveRule(rule: Rule) {
  const list = (await rules()).filter(
    (r) =>
      !(
        (r.series || "") === (rule.series || "") &&
        r.kind === rule.kind &&
        r.src === rule.src &&
        r.to === rule.to &&
        r.from === rule.from
      ),
  );
  await chrome.storage.local.set({
    rules: rule.value ? [rule, ...list] : list,
  });
}

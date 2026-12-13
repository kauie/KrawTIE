import type { Lang, Line, Rule } from "./shared.ts";
export function detect(lines: Line[], choices: Lang[], preferred: Lang) {
  const usable = lines.filter((l) => l.score >= 0.57);
  const text = usable.map((l) => l.text).join(" ");
  const hangul = (text.match(/[가-힣ㄱ-ㅎㅏ-ㅣ]/gu) || []).length;
  const kana = (text.match(/[ぁ-ヿ]/gu) || []).length;
  const han = (text.match(/[一-鿿]/gu) || []).length;
  let lang: Lang = preferred;
  if (hangul > kana) lang = "ko";
  else if (kana) lang = "ja";
  else if (
    han &&
    !(
      preferred === "ja" &&
      choices.includes("ja") &&
      !/[說嗎們這裡麼還個發過從讓誰说见吗们这里谢么还个来时为爱发学过会从让谁无]/u.test(
        text,
      )
    )
  ) {
    if (/[說見嗎們這裡謝麼還個來時為愛發學過會從讓誰無]/u.test(text))
      lang = "zh-Hant";
    else if (/[说见吗们这里谢么还个来时为爱发学过会从让谁无]/u.test(text))
      lang = "zh";
    else if (lang === "ko") lang = choices.find((k) => k !== "ko") || "ja";
  }
  const englishLines = usable.filter(
    (l) =>
      l.score >= 0.76 &&
      l.h >= 13 &&
      /[a-z]/i.test(l.text) &&
      !/(copyright|https?:|www\.|advertisement|^\s*(chapter|menu|next|previous|login|sign up|subscribe|comments|home|settings|bookmark|search|download)\b)/i.test(
        l.text,
      ),
  );
  const words =
    englishLines
      .map((l) => l.text)
      .join(" ")
      .toLowerCase()
      .match(/[a-z]+/g) || [];
  const hits = words.filter((w) =>
    /^(a|an|is|are|am|was|would|the|to|it|what|why|do|did|how|where|when|there|this|for|and|in|that|he|she|my|you|your|we|they|i|me|have|can|with|will|of|not|but|so|no|yes|hello|want|here|go|know|come|out|stop|just|like|don|let|us|all|on|at|now)$/.test(
      w,
    ),
  );
  return {
    lang,
    confidence: usable
      .filter((l) =>
        lang === "ko" ? /[가-힣]/.test(l.text) : /[ぁ-ヿ一-鿿]/.test(l.text),
      )
      .reduce((v, l) => v + l.score ** 3 * Math.min(8, l.text.length), 0),
    english:
      !hangul &&
      !kana &&
      !han &&
      words.length >= 5 &&
      new Set(hits).size >= 3 &&
      (englishLines.length >= 2 || words.length >= 8),
  };
}
// Preserve glossary terms as literal output even if a model would romanize the name.
export async function personalize(
  text: string,
  rs: Rule[],
  translate: (s: string) => Promise<string>,
) {
  const override = rs.find((r) => r.kind === "line" && r.from === text);
  if (override) return override.value;
  const names = rs
    .filter((r) => r.kind === "name" && r.from && text.includes(r.from))
    .sort((a, b) => b.from.length - a.from.length);
  if (!names.length) return translate(text);
  const pattern = new RegExp(
    "(" +
      names
        .map((r) => r.from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
        .join("|") +
      ")",
    "gu",
  );
  const parts = [];
  for (const bit of text.split(pattern)) {
    const s = bit.trim();
    if (s)
      parts.push(
        names.find((r) => r.from === s)?.value ??
          (/^[\p{P}\s]+$/u.test(s) ? s : await translate(s)),
      );
  }
  return parts.join(" ").replace(/\s+([,!.?。，！？])/gu, "$1");
}

// Preserve the original OCR text for corrections. Only normalize model input.
export function modelInput(lang: Lang, text: string) {
  const t = text.normalize("NFC").trim();
  if (lang === "ja")
    return t.replace(/([ぁ-ヿ一-鿿々])\s+(?=[ぁ-ヿ一-鿿々])/gu, "$1");
  if (lang !== "ko") return t;
  // Only split interrogatives before a verb, never names or compound nouns.
  const spaced = t.replace(
    /^(어디|언제|어떻게|왜)(?=(?:가|오|하|왔|갔|했|해|되|돌아|떠나|만나|알)[가-힣])/u,
    "$1 ",
  );
  if (
    /^(어디|언제|어떻게|왜) .+(?:세요|나요|니|십니까|습니까|았어|었어|갈까|할까)$/u.test(
      spaced,
    )
  )
    return spaced + "?";
  return spaced;
}

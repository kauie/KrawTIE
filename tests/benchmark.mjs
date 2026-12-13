import { install } from "./import.mjs";
import { launch } from "./launch.mjs";
import assert from "node:assert/strict";
const { context, page } = await launch();
const sets = {
  ko: [
    "안녕하세요",
    "어디 가세요",
    "감사합니다",
    "잠깐만요",
    "좋은 아침",
    "여기 앉아",
    "다시 만나자",
    "정말이야",
    "조심하세요",
    "사랑해요",
    "괜찮아요",
    "같이 가자",
    ...(process.env.EXTENDED
      ? [
          "내일 만나요",
          "여기서 기다려",
          "누구세요",
          "집에 가자",
          "왜 그러세요",
          "도와주세요",
        ]
      : []),
  ],
  ja: [
    "ありがとう",
    "おはよう",
    "また会おう",
    "大丈夫だよ",
    "おやすみ",
    "明日は晴れ",
    "こんにちは",
    "待ってくれ",
    "大丈夫です",
    "行きましょう",
    ...(process.env.EXTENDED
      ? ["助けて", "急いで", "行こう", "本当に", "待って", "大好き"]
      : []),
  ],
  zh: ["你好世界", "明天再见", "谢谢你", "你去哪儿", "今天真好"],
  "zh-Hant": ["明天見面", "你好嗎", "謝謝你", "不要害怕", "我回來了"],
};
// Conservative checks of meaning for selected lines. These do not grade fluency.
const concepts = new Map([
  ["안녕하세요", /hello|hi\b/i],
  ["어디 가세요", /where.*go/i],
  ["감사합니다", /thank/i],
  ["사랑해요", /love/i],
  ["조심하세요", /careful|watch out|take care/i],
  ["같이 가자", /^(?:let.s|we|come).*together/i],
  ["ありがとう", /thank/i],
  ["おはよう", /morning/i],
  ["また会おう", /(meet|see).*again/i],
  ["待ってくれ", /wait/i],
  ["行きましょう", /let.s go/i],
  ["おやすみ", /night/i],
  ["你去哪儿", /where.*go/i],
  ["謝謝你", /thank/i],
]);
let checked = 0,
  passed = 0;
function diff(a, b) {
  let d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (const c of a) {
    const n = [d[0] + 1];
    for (let j = 1; j <= b.length; j++)
      n[j] = Math.min(
        n[j - 1] + 1,
        d[j] + 1,
        d[j - 1] + (b[j - 1] === c ? 0 : 1),
      );
    d = n;
  }
  return d.at(-1);
}
try {
  await install(page, ["Chinese-Simplified", "Chinese-Traditional"]);
  for (const [lang, examples] of Object.entries(sets)) {
    await page.getByLabel("Original language").selectOption(lang);
    await page.waitForTimeout(450);
    await page
      .getByText(/Language pack ready|Built in · Ready offline/)
      .waitFor({ timeout: 5000 });
    let errors = 0,
      chars = 0,
      found = 0,
      translated = 0,
      ms = [];
    for (const [i, expected] of examples.entries()) {
      const vertical = lang === "ja" && i >= 6 && i < 13;
      const res = await page.evaluate(
        async ({ lang, i, expected, vertical, turbo }) => {
          const c = document.createElement("canvas");
          c.width = 720;
          c.height = 400;
          const ctx = c.getContext("2d");
          const train = new Image();
          train.src = "/rail.svg";
          await train.decode();
          ctx.fillStyle = "#f8f4ed";
          ctx.fillRect(0, 0, c.width, c.height);
          ctx.drawImage(train, 0, 130, 720, 270);
          const x = 190 + 150 * (i % 3),
            y = vertical ? 190 : 105;
          ctx.beginPath();
          ctx.ellipse(
            x,
            y,
            vertical ? 65 : 174,
            vertical ? 156 : 76,
            0,
            0,
            Math.PI * 2,
          );
          ctx.fillStyle = i % 5 === 4 ? "#24242c" : "white";
          ctx.fill();
          ctx.lineWidth = 4;
          ctx.stroke();
          ctx.fillStyle = i % 5 === 4 ? "white" : "#151519";
          ctx.textAlign = "center";
          const size = 24 + (i % 4) * 4;
          ctx.font =
            (i % 2 ? "bold " : "") +
            size +
            "px " +
            (lang === "ko"
              ? "Malgun Gothic"
              : lang === "ja"
                ? "Yu Gothic"
                : "Microsoft YaHei");
          if (vertical)
            Array.from(expected).forEach((s, n) =>
              ctx.fillText(s, x, y + size * (n - expected.length / 2 + 0.85)),
            );
          else ctx.fillText(expected, x, y + size / 3);
          return chrome.runtime.sendMessage({
            type: "preview",
            frame: {
              width: c.width,
              height: c.height,
              lang,
              image: c.toDataURL(),
              options: turbo
                ? { lang, auto: false, to: "en", speed: "turbo" }
                : undefined,
            },
          });
        },
        { lang, i, expected, vertical, turbo: !!process.env.TURBO },
      );
      if (res.error || res.warning) throw Error(res.error || res.warning);
      const text = res.blocks
        .map((b) => b.text)
        .join("")
        .replaceAll(" ", "");
      const test = concepts.get(expected);
      if (test) {
        checked++;
        if (test.test(res.blocks.map((b) => b.en).join(" "))) passed++;
        else console.log("Meaning check missed", expected);
      }
      const clean = expected.replaceAll(" ", "");
      errors += diff(clean, text);
      chars += clean.length;
      if (text) found++;
      if (res.blocks.some((b) => b.en)) translated++;
      if (i) ms.push(res.elapsed);
      console.log(
        lang,
        expected,
        text,
        res.blocks.map((b) => b.en).join(" "),
        res.elapsed,
      );
    }
    const accuracy = 1 - errors / chars;
    console.log({
      lang,
      found,
      total: examples.length,
      translated,
      chars,
      errors,
      accuracy,
      meanWarmMs: ms.reduce((a, b) => a + b) / ms.length,
    });
    assert.equal(found, translated);
    if (lang === "ko" || lang === "ja") {
      assert(accuracy >= 0.9);
      assert(found >= 0.9 * examples.length);
    }
  }
  console.log("Meaning checks", passed, "of", checked);
} finally {
  await context.close();
}

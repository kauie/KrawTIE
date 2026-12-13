import assert from "node:assert/strict";
import { launch } from "./launch.mjs";
import { install } from "./import.mjs";
const { page, context } = await launch();
try {
  await install(page, ["Chinese-Simplified", "Chinese-Traditional"]);
  for (const [lang, text] of [
    ["ko", "다시 만나자"],
    ["ja", "また会おう"],
    ["zh", "我们再见吧"],
    ["zh-Hant", "我們再見吧"],
  ]) {
    const r = await page.evaluate(
      async ([lang, text, turbo]) => {
        const c = document.createElement("canvas");
        c.width = 740;
        c.height = 380;
        const ctx = c.getContext("2d");
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, 740, 380);
        ctx.fillStyle = "black";
        ctx.font =
          "bold 32px " +
          (lang === "ko"
            ? "Malgun Gothic"
            : lang === "ja"
              ? "Yu Gothic"
              : "Microsoft YaHei");
        ctx.fillText(text, 160, 130);
        const r = await chrome.runtime.sendMessage({
          type: "preview",
          frame: {
            image: c.toDataURL(),
            width: 740,
            height: 380,
            lang: "ko",
            options: {
              lang: "ko",
              auto: true,
              to: "en",
              speed: turbo ? "turbo" : "adaptive",
            },
          },
        });
        return [
          r.source,
          r.blocks?.[0]?.text,
          r.blocks?.[0]?.en,
          r.error,
          r.warning,
        ];
      },
      [lang, text, !!process.env.TURBO],
    );
    console.log(lang, r);
    assert.equal(r[0], lang);
    assert(r[2]);
    assert(!r[3]);
  }
} finally {
  await context.close();
}

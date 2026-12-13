import assert from "node:assert/strict";
import { launch } from "./launch.mjs";
const { context, page } = await launch();
try {
  await page.getByText("Built in · Ready offline").waitFor();
  await context.setOffline(true);
  const result = await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 940;
    c.height = 780;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 940, 780);
    ctx.fillStyle = "black";
    ctx.font = "bold 42px Malgun Gothic";
    ctx.fillText("안녕하세요", 100, 140);
    ctx.fillText("감사합니다", 105, 350);
    ctx.font = "bold 42px Yu Gothic";
    ctx.fillText("おはよう", 560, 540);
    const f = {
      type: "preview",
      frame: {
        image: c.toDataURL(),
        width: c.width,
        height: c.height,
        lang: "ko",
        options: { lang: "ko", auto: true, to: "en", speed: "turbo" },
      },
    };
    const reply = await chrome.runtime.sendMessage(f);
    if (reply.error || reply.warning) return { reply };
    await chrome.storage.local.set({
      rules: [
        {
          from: "안녕하세요",
          value: "Greetings",
          kind: "line",
          src: "ko",
          to: "en",
        },
        {
          from: "안녕하세요",
          value: "Welcome back",
          kind: "line",
          src: "ko",
          to: "en",
          series: "Example",
        },
      ],
    });
    const scoped = await chrome.runtime.sendMessage({
      ...f,
      frame: { ...f.frame, options: { ...f.frame.options, series: "Example" } },
    });
    const global = await chrome.runtime.sendMessage(f);
    return {
      reply,
      scoped: scoped.blocks?.map((b) => b.en),
      global: global.blocks?.map((b) => b.en),
    };
  });
  console.log(JSON.stringify(result));
  assert(!result.reply.error && !result.reply.warning);
  assert(result.reply.workers >= 1);
  assert(
    result.reply.blocks.some((b) => b.source === "ko" && /thank/i.test(b.en)),
  );
  assert(
    result.reply.blocks.some((b) => b.source === "ja" && /morning/i.test(b.en)),
  );
  assert(result.scoped.includes("Welcome back"));
  assert(result.global.includes("Greetings"));
  console.log(
    "Offline mixed dialogue, batched translation and scoped corrections passed",
  );
} finally {
  await context.close();
}

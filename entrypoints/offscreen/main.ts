import { processFrame, release } from "../../lib/engine";
import { errorText } from "../../lib/shared";
let queue = Promise.resolve();
let idle = 0;
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.to !== "ocr" || sender.id !== chrome.runtime.id || sender.tab) return;
  window.clearTimeout(idle);
  queue = queue.then(async () => {
    window.clearTimeout(idle);
    try {
      if (msg.release) {
        await release();
        reply({ ok: true });
        return;
      }
      reply(await processFrame(msg.frame, msg.preview));
    } catch (e) {
      reply({ error: errorText(e) });
    } finally {
      idle = window.setTimeout(
        () => {
          if (window.parent === window) window.close();
          else void release();
        },
        msg.frame?.options?.speed === "eco"
          ? 20000
          : msg.frame?.options?.speed === "fast"
            ? 300000
            : 180000,
      );
    }
  });
  return true;
});

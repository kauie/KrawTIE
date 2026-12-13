import { changeZoom } from "../lib/zoom";
import { defineBackground } from "wxt/utils/define-background";
import {
  prefs,
  siteKey,
  rules,
  send,
  errorText,
  type Frame,
  type Options,
} from "../lib/shared";

export default defineBackground(() => {
  let creating: Promise<void> | undefined;
  async function prepare() {
    if (creating) return creating;
    creating = (async () => {
      const url = chrome.runtime.getURL("offscreen.html");
      const contexts = await chrome.runtime.getContexts({
        contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
        documentUrls: [url],
      });
      if (!contexts.length)
        await chrome.offscreen.createDocument({
          url,
          reasons: [
            chrome.offscreen.Reason.BLOBS,
            chrome.offscreen.Reason.WORKERS,
          ],
          justification:
            "Decode visible comic images and run local OCR and translation.",
        });
    })();
    try {
      await creating;
    } finally {
      creating = undefined;
    }
  }
  async function process(
    frame: Frame,
    preview = false,
    owner?: number,
    generation?: number,
    privateTab = false,
  ) {
    const [, { packTime }] = await Promise.all([
      prepare(),
      chrome.storage.local.get("packTime"),
    ]);
    return send({
      to: "ocr",
      frame: { ...frame, rules: await rules() },
      privateTab,
      packTime,
      version: chrome.runtime.getManifest().version,
      preview,
      owner,
      generation,
    });
  }
  const tell = (id: number, action: string, extra: object = {}) =>
    chrome.tabs.sendMessage(id, { action, ...extra }, { frameId: 0 });
  const active = async (tab: chrome.tabs.Tab) => {
    const [now] = await chrome.tabs.query({
      active: true,
      windowId: tab.windowId,
    });
    if (
      !now ||
      now.id !== tab.id ||
      !(await chrome.windows.get(tab.windowId)).focused
    )
      throw Error("Tab is no longer active.");
  };
  let chain = Promise.resolve();
  async function capture(tab: chrome.tabs.Tab, msg: any) {
    await active(tab);
    const { lastShot = 0 } = await chrome.storage.session.get("lastShot");
    await new Promise((r) =>
      setTimeout(
        r,
        Math.max(
          0,
          (msg.frame.options?.speed === "eco" ? 900 : 520) -
            (Date.now() - Number(lastShot)),
        ),
      ),
    );
    await active(tab);
    if (!(await tell(tab.id!, "valid", { token: msg.token })))
      throw Error("View changed.");
    const view = await tell(tab.id!, "hide", { token: msg.token });
    if (!view) throw Error("View changed.");
    let image: string;
    try {
      await active(tab);
      for (let attempt = 0; ; attempt++) {
        await chrome.storage.session.set({ lastShot: Date.now() });
        try {
          image = await chrome.tabs.captureVisibleTab(tab.windowId, {
            format: "png",
          });
          break;
        } catch (e) {
          if (
            attempt ||
            !msg.chapter ||
            !/MAX_CAPTURE_VISIBLE_TAB|quota/i.test(errorText(e))
          )
            throw e;
          await new Promise((r) => setTimeout(r, 560));
          await active(tab);
          if (!(await tell(tab.id!, "valid", { token: msg.token })))
            throw Error("View changed.");
        }
      }
    } finally {
      await tell(tab.id!, "show", { token: msg.token }).catch(() => {});
    }
    await active(tab);
    if (!(await tell(tab.id!, "valid", { token: msg.token })))
      throw Error("View changed.");
    // Release the capture queue once the screenshot is fixed. OCR remains serialized.
    if (msg.chapter) await tell(tab.id!, "captured", { token: msg.token });
    return {
      result: process(
        { ...msg.frame, image },
        false,
        tab.id,
        msg.generation,
        tab.incognito,
      ).then((result) => ({
        ...result,
        top: view.top,
        left: view.left,
      })),
    };
  }
  async function control(id: number, action: string, options?: Options) {
    const status = await tell(id, "status").catch(() => null);
    if (action === "status") return status ?? { running: false };
    if (action === "stop" || (action === "toggle" && status?.running))
      return status ? tell(id, "stop") : { running: false };
    if (action === "scanNow" || options?.speed === "turbo")
      void prepare().catch(() => {});
    if (!status) {
      try {
        await chrome.scripting.executeScript({
          target: { tabId: id },
          files: ["content-scripts/reader.js"],
        });
      } catch {
        throw Error(
          "Open a regular comic webpage, then try again. Your browser blocks access to this page.",
        );
      }
    }
    return tell(id, action === "toggle" ? "start" : action, {
      options:
        options ??
        (status?.running
          ? status.options
          : await prefs(siteKey((await chrome.tabs.get(id)).url))),
    });
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && (changes.packTime || changes.rules)) {
      void chrome.runtime
        .sendMessage({ to: "ocr", release: true })
        .catch(() => {});
    }
  });
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (msg.to === "ocr" || sender.id !== chrome.runtime.id) return;
    const run = async () => {
      if (sender.tab?.id && sender.frameId === 0) {
        if (msg.type === "chapterZoom" && sender.documentId) {
          if (msg.target !== undefined) await active(sender.tab);
          return changeZoom(
            sender.tab.id,
            sender.documentId + ":" + msg.run,
            msg.target,
          );
        }
        if (msg.type === "positionKey" && sender.url) {
          const digest = await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(sender.url),
          );
          return "position:" + new Uint8Array(digest).join(".");
        }
        if (msg.type === "cancel") {
          await chrome.runtime
            .sendMessage({
              to: "ocr",
              cancel: sender.tab.id,
              generation: msg.generation,
            })
            .catch(() => {});
          return { ok: true };
        }
        if (msg.type === "tile") {
          await active(sender.tab);
          if (
            !msg.frame?.image?.startsWith("data:image/png;base64,") ||
            msg.frame.image.length > 16000000
          )
            throw Error("Invalid reader image");
          return process(
            msg.frame,
            false,
            sender.tab.id,
            msg.generation,
            sender.tab.incognito,
          );
        }
      }
      if (msg.type === "scan" && sender.tab?.id && sender.frameId === 0) {
        const work = chain.then(() => capture(sender.tab!, msg));
        chain = work.then(
          () => {},
          () => {},
        );
        return work.then((job) => job.result);
      }
      if (!sender.url?.startsWith(chrome.runtime.getURL("")))
        throw Error("Invalid request.");
      if (msg.type === "preview") return process(msg.frame, true);
      if (msg.type === "control")
        return control(msg.id, msg.action, msg.options);
      throw Error("Unknown request.");
    };
    run().then(reply, (e) => reply({ error: errorText(e) }));
    return true;
  });
  // A busy or backgrounded reader may receive visibilitychange late.
  // Release its temporary zoom even if the content script has gone away.
  chrome.tabs.onActivated.addListener(async ({ tabId, windowId }) => {
    const session = await chrome.storage.session.get(null);
    for (const [key, lease] of Object.entries(session)) {
      if (!key.startsWith("compact:")) continue;
      const id = Number(key.slice(8));
      if (id === tabId) continue;
      const tab = await chrome.tabs.get(id).catch(() => undefined);
      if (!tab || tab.windowId !== windowId || tab.active) continue;
      const { owner } = lease as { owner: string };
      void tell(id, "cancelChapter").catch(() => {});
      void changeZoom(id, owner).catch(() => {});
    }
  });
  chrome.tabs.onRemoved.addListener((id) => {
    void chrome.storage.session.remove("compact:" + id);
  });
  chrome.commands.onCommand.addListener(async (action, tab) => {
    const target = tab?.id
      ? tab
      : (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0];
    if (target?.id) await control(target.id, action).catch(() => {});
  });
});

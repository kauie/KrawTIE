// A temporary per-tab zoom never changes the user's saved zoom for this site.
type Lease = {
  owner: string;
  original: number;
  expected: number;
  scope: chrome.tabs.ZoomSettings["scope"];
};
const queue = new Map<number, Promise<unknown>>();
export function changeZoom(tab: number, owner: string, target?: number) {
  const result = (queue.get(tab) ?? Promise.resolve())
    .catch(() => {})
    .then(async () => {
      const key = "compact:" + tab;
      const read = await chrome.storage.session.get(key);
      let lease = read[key] as Lease | undefined;
      const current = await chrome.tabs.getZoom(tab);
      const settings = await chrome.tabs.getZoomSettings(tab);
      if (lease && lease.owner !== owner) {
        if (target === undefined) return { zoom: current };
        await chrome.storage.session.remove(key);
        lease = undefined;
      }
      if (
        lease &&
        (Math.abs(current - lease.expected) > 0.012 ||
          settings.scope !== "per-tab")
      ) {
        await chrome.storage.session.remove(key);
        return { zoom: current, manual: true };
      }
      const restore = async () => {
        if (!lease) return;
        await chrome.tabs.setZoom(tab, lease.original);
        await chrome.tabs.setZoomSettings(tab, {
          mode: "automatic",
          scope: lease.scope,
        });
        await chrome.storage.session.remove(key);
      };
      if (target === undefined) {
        await restore();
        return { zoom: await chrome.tabs.getZoom(tab) };
      }
      if (
        settings.mode !== "automatic" ||
        ![0.25, 0.5, 0.67, 0.75, 1].includes(target)
      )
        return { zoom: current, unsupported: true };
      if (!lease) {
        lease = {
          owner,
          original: current,
          expected: current,
          scope: settings.scope,
        };
        await chrome.tabs.setZoomSettings(tab, {
          mode: "automatic",
          scope: "per-tab",
        });
      }
      try {
        await chrome.tabs.setZoom(tab, target);
        lease.expected = await chrome.tabs.getZoom(tab);
        await chrome.storage.session.set({ [key]: lease });
        return { zoom: lease.expected, original: lease.original };
      } catch (e) {
        await restore();
        throw e;
      }
    });
  queue.set(tab, result);
  const done = () => {
    if (queue.get(tab) === result) queue.delete(tab);
  };
  result.then(done, done);
  return result;
}

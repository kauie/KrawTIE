// The Android companion serves the same static files on a private WebView origin.
export const inExtension =
  typeof chrome !== "undefined" && typeof chrome.runtime?.getURL === "function";
export const resource = (path: string) =>
  inExtension
    ? chrome.runtime.getURL(path)
    : new URL("/" + path, location.origin).href;

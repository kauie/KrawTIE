import { processFrame } from "./engine";
import { errorText } from "./shared";
self.onmessage = async ({ data }) => {
  try {
    self.postMessage(await processFrame(data.frame, data.preview));
  } catch (e) {
    self.postMessage({ error: errorText(e) });
  }
};

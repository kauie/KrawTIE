import { processFrame, warmTranslator } from "./engine";
import { errorText } from "./shared";
self.onmessage = async ({ data }) => {
  if (data.warm) {
    warmTranslator(data.warm);
    return;
  }
  try {
    self.postMessage(await processFrame(data.frame, data.preview));
  } catch (e) {
    self.postMessage({ error: errorText(e) });
  }
};

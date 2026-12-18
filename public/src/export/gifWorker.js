// Off-main-thread GIF encoding (HD GIFs take seconds; the page stays responsive).
import { encodeGifBytes } from './gif.js';

self.onmessage = (e) => {
  try {
    const { frames, opts } = e.data;
    const bytes = encodeGifBytes(frames, { ...opts, onProgress: (p) => self.postMessage({ progress: p }) });
    self.postMessage({ bytes }, [bytes.buffer]);
  } catch (err) {
    self.postMessage({ error: err.message || String(err) });
  }
};

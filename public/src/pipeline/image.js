// Image helpers: loading, trimming, background removal for uploads, and building the
// solid-colour "start frame" that is sent to the image-to-video model.

import { keyImageData, alphaBBox } from './matte.js';

export function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

export const ctx2d = (c) => c.getContext('2d', { willReadFrequently: true });

export async function blobToCanvas(blob, maxSide = 1024) {
  const bmp = await createImageBitmap(blob);
  const s = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = canvas(bmp.width * s, bmp.height * s);
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close && bmp.close();
  return c;
}

export function canvasToBlob(c, type = 'image/png', q = 0.92) {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Gagal membuat gambar'))), type, q));
}

export function blobToDataUrl(blob) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
}

export function hasTransparentBorder(c) {
  const g = ctx2d(c);
  const { data, width: w, height: h } = g.getImageData(0, 0, c.width, c.height);
  let t = 0, total = 0;
  const step = Math.max(1, Math.floor((w + h) / 300));
  for (let x = 0; x < w; x += step) { total += 2; if (data[x * 4 + 3] < 20) t++; if (data[((h - 1) * w + x) * 4 + 3] < 20) t++; }
  for (let y = 0; y < h; y += step) { total += 2; if (data[(y * w) * 4 + 3] < 20) t++; if (data[(y * w + w - 1) * 4 + 3] < 20) t++; }
  return t / total > 0.6;
}

/** Remove the background of an uploaded picture (local, instant). Returns a new canvas. */
export function removeBackgroundLocal(src, tolerance = 0.5) {
  const c = canvas(src.width, src.height);
  const g = ctx2d(c);
  g.drawImage(src, 0, 0);
  const img = g.getImageData(0, 0, c.width, c.height);
  keyImageData(img, { tolerance, minSpeck: 0.02 });
  g.putImageData(img, 0, 0);
  return c;
}

export function trimCanvas(src, pad = 2) {
  const g = ctx2d(src);
  const { data } = g.getImageData(0, 0, src.width, src.height);
  const bb = alphaBBox(data, src.width, src.height, 10);
  if (!bb) return src;
  const x = Math.max(0, bb.x - pad), y = Math.max(0, bb.y - pad);
  const w = Math.min(src.width - x, bb.w + pad * 2), h = Math.min(src.height - y, bb.h + pad * 2);
  const c = canvas(w, h);
  c.getContext('2d').drawImage(src, x, y, w, h, 0, 0, w, h);
  return c;
}

export function flipCanvas(src) {
  const c = canvas(src.width, src.height);
  const g = c.getContext('2d');
  g.translate(c.width, 0);
  g.scale(-1, 1);
  g.drawImage(src, 0, 0);
  return c;
}

export const KEY_COLORS = {
  green: { hex: '#00ff00', rgb: [0, 255, 0], name: 'bright chroma-key green' },
  magenta: { hex: '#ff00ff', rgb: [255, 0, 255], name: 'bright chroma-key magenta' },
  blue: { hex: '#0047ff', rgb: [0, 71, 255], name: 'bright chroma-key blue' },
};

/** Pick a key colour that does not appear in the character (green unless the character is green). */
export function chooseKeyColor(c) {
  const { data } = ctx2d(c).getImageData(0, 0, c.width, c.height);
  let opaque = 0, green = 0, mag = 0;
  for (let i = 0; i < data.length; i += 16) {
    if (data[i + 3] < 128) continue;
    opaque++;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    if (g > r + 40 && g > b + 40) green++;
    if (r > g + 50 && b > g + 50) mag++;
  }
  if (!opaque) return 'green';
  if (green / opaque < 0.02) return 'green';
  if (mag / opaque < 0.02) return 'magenta';
  return 'blue';
}

/**
 * Compose the trimmed character on a square solid key-colour canvas.
 * The character gets head-room and side-room so jumps, slashes and VFX stay inside the frame.
 */
export function buildStartFrame(charCanvas, { keyColor = 'green', size = 768, fill = 0.56 } = {}) {
  const c = canvas(size, size);
  const g = c.getContext('2d');
  g.fillStyle = KEY_COLORS[keyColor].hex;
  g.fillRect(0, 0, size, size);
  const s = Math.min((size * fill) / charCanvas.height, (size * 0.62) / charCanvas.width);
  const w = charCanvas.width * s, h = charCanvas.height * s;
  const baseline = size * 0.84;
  g.imageSmoothingQuality = 'high';
  // flatten semi-transparent edges against the key colour (what a video model would see anyway)
  g.drawImage(charCanvas, (size - w) / 2, baseline - h, w, h);
  return c;
}

export function thumbnail(src, max = 256) {
  const s = Math.min(1, max / Math.max(src.width, src.height));
  const c = canvas(src.width * s, src.height * s);
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

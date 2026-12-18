// Video -> keyed frames -> consistently scaled, foot-anchored cells -> sprite sheet.
// Every frame uses ONE shared crop + scale (computed from the union of all frames), so the
// character never "breathes" in size between frames and the feet stay on the same baseline.

import { canvas } from './image.js';
import { keyImageData, alphaBBox } from './matte.js';

export const DEFAULT_SETTINGS = {
  frameCount: 25,
  frameSize: 256,
  range: [0, 1],
  tolerance: 0.5,
  holes: true,
  choke: 0,
  stabilize: false,
  sharpen: 'light',
  pixelArt: false,
  pixelRes: 96,
  layout: 'grid',
  fps: 12,
  margin: 0.04,
};

/** Output quality presets. frameSize 0 = HD Maks: native resolution of the source (no downscale). */
export const QUALITY = [
  { value: 128, label: 'Rendah · 128' },
  { value: 256, label: 'Medium · 256' },
  { value: 512, label: 'Tinggi · 512' },
  { value: 0, label: 'HD Maks · asli' },
];
export const HD_CAP = 2048; // largest cell for HD Maks (keeps sheets inside browser canvas limits)
export const qualityLabel = (fs) => (fs ? `${fs}px` : 'HD');

/** Crop a full frame to its content to save memory; bb stays in full-frame coordinates. */
export function cropFrame(c, bb, cx) {
  if (!bb) return { c: canvas(1, 1), bb: null, cx, ox: 0, oy: 0 };
  const out = canvas(bb.w, bb.h);
  out.getContext('2d').drawImage(c, bb.x, bb.y, bb.w, bb.h, 0, 0, bb.w, bb.h);
  return { c: out, bb, cx, ox: bb.x, oy: bb.y };
}

export function sampleTimes(duration, range, count, loop) {
  const s = range[0] * duration, e = range[1] * duration;
  const out = [];
  for (let i = 0; i < count; i++) {
    const f = loop ? i / count : i / Math.max(1, count - 1);
    out.push(Math.min(duration - 0.001, s + (e - s) * f));
  }
  return out;
}

/** Decode + key every frame. Returns [{ c, bb, cx }] */
export async function extractFrames(source, st, loop, onProgress = () => {}) {
  const times = sampleTimes(source.duration, st.range, st.frameCount, loop);
  // HD Maks reads the video at its own resolution (up to 1280); smaller outputs don't need more than 720
  const work = !st.frameSize ? 1280 : st.frameSize > 256 ? 960 : 720;
  const frames = [];
  for (let i = 0; i < times.length; i++) {
    onProgress(i / times.length, `Memproses frame ${i + 1}/${times.length}`);
    const c = await source.frameAt(times[i], work);
    const g = c.getContext('2d', { willReadFrequently: true });
    const img = g.getImageData(0, 0, c.width, c.height);
    keyImageData(img, { tolerance: st.tolerance, holes: st.holes, choke: st.choke });
    g.putImageData(img, 0, 0);
    const bb = alphaBBox(img.data, c.width, c.height, 24);
    frames.push(cropFrame(c, bb, bb ? centroidX(img.data, c.width, bb) : c.width / 2));
    // yield to keep the UI responsive
    if (i % 3 === 2) await new Promise((r) => setTimeout(r));
  }
  onProgress(1, 'Menyusun sprite sheet');
  return frames;
}

function centroidX(data, w, bb) {
  let sx = 0, sa = 0;
  for (let y = bb.y; y < bb.y + bb.h; y += 2) {
    for (let x = bb.x; x < bb.x + bb.w; x += 2) {
      const a = data[(y * w + x) * 4 + 3];
      sx += x * a; sa += a;
    }
  }
  return sa ? sx / sa : bb.x + bb.w / 2;
}

/** Remove slow camera drift (linear trend of centre-x and feet-y) while keeping the real motion. */
function driftOffsets(frames) {
  const n = frames.length;
  const slope = (v) => {
    const mx = (n - 1) / 2, my = v.reduce((a, b) => a + b, 0) / n;
    let num = 0, den = 0;
    v.forEach((y, i) => { num += (i - mx) * (y - my); den += (i - mx) ** 2; });
    return den ? num / den : 0;
  };
  const kx = slope(frames.map((f) => f.cx));
  const ky = slope(frames.map((f) => (f.bb ? f.bb.y + f.bb.h : 0)));
  return frames.map((_, i) => ({ dx: -kx * i, dy: -ky * i }));
}

/** Compose frames into a sheet. Returns { sheet, cols, rows, frameSize, count, pivot } */
export function composeSheet(frames, st) {
  const count = frames.length;
  const offs = st.stabilize ? driftOffsets(frames) : frames.map(() => ({ dx: 0, dy: 0 }));

  // union box (after drift correction)
  let ux0 = Infinity, uy0 = Infinity, ux1 = -Infinity, uy1 = -Infinity;
  frames.forEach((f, i) => {
    if (!f.bb) return;
    ux0 = Math.min(ux0, f.bb.x + offs[i].dx);
    uy0 = Math.min(uy0, f.bb.y + offs[i].dy);
    ux1 = Math.max(ux1, f.bb.x + f.bb.w + offs[i].dx);
    uy1 = Math.max(uy1, f.bb.y + f.bb.h + offs[i].dy);
  });
  if (!isFinite(ux0)) throw new Error('Semua frame kosong setelah background dihapus. Turunkan "Toleransi BG".');

  // feet baseline = lowest point of (almost) all frames — airborne frames of a jump don't move it
  const bottoms = frames.map((f, i) => (f.bb ? f.bb.y + f.bb.h + offs[i].dy : null)).filter((v) => v != null).sort((a, b) => a - b);
  const feet = bottoms[Math.min(bottoms.length - 1, Math.floor(bottoms.length * 0.9))];
  const uw = ux1 - ux0, uh = uy1 - uy0;
  // HD Maks: the cell is sized so the source is used 1:1 (scale exactly 1, capped at HD_CAP)
  let fs = st.frameSize;
  if (!fs) {
    const big = Math.max(uw, uh);
    fs = Math.min(HD_CAP, Math.ceil(big + 2 * Math.ceil(big * st.margin)));
    fs += fs % 2; // even size: centre stays on a whole pixel
  }
  const m = Math.round(fs * st.margin);
  const inner = fs - m * 2;
  const scale = st.frameSize ? Math.min(inner / uw, inner / uh) : Math.min(1, inner / uw, inner / uh);
  const centerX = (ux0 + ux1) / 2;
  // keep union inside the cell vertically
  const cellFeetY = Math.min(fs - m, m + (feet - uy0) * scale);

  const cols = st.layout === 'strip' ? count : Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / cols);
  const res = st.pixelArt ? Math.min(fs, st.pixelRes) : fs;
  const k = res / fs;

  const sheet = canvas(cols * fs, rows * fs);
  const sg = sheet.getContext('2d', { willReadFrequently: true });
  const cell = canvas(res, res);
  const cg = cell.getContext('2d', { willReadFrequently: true });

  frames.forEach((f, i) => {
    cg.clearRect(0, 0, res, res);
    const s = scale * k;
    // progressive downscale for crisp, alias-free results
    let src = f.c, ss = s;
    while (ss < 0.5) {
      const half = canvas(src.width / 2, src.height / 2);
      const hg = half.getContext('2d');
      hg.imageSmoothingQuality = 'high';
      hg.drawImage(src, 0, 0, half.width, half.height);
      ss *= 2;
      src = half;
    }
    const ratio = src.width / f.c.width;
    cg.imageSmoothingEnabled = true;
    cg.imageSmoothingQuality = 'high';
    // whole-pixel placement: sub-pixel offsets resample (blur) the sprite, especially at 1:1
    const dx = Math.round(res / 2 - (centerX - offs[i].dx - (f.ox || 0)) * s);
    const dy = Math.round(cellFeetY * k - (feet - offs[i].dy - (f.oy || 0)) * s);
    const dw = (src.width / ratio) * s, dh = (src.height / ratio) * s;
    if (Math.abs(s - 1) < 1e-6) cg.drawImage(src, dx, dy); // exact copy, no resampling
    else cg.drawImage(src, dx, dy, dw, dh);

    if (st.pixelArt) pixelize(cg, res);
    const x = (i % cols) * fs, y = Math.floor(i / cols) * fs;
    sg.imageSmoothingEnabled = !st.pixelArt;
    sg.drawImage(cell, x, y, fs, fs);
  });

  // sharpening only makes sense when the sprite was scaled down; at 1:1 it would add halos
  if (!st.pixelArt && scale < 0.98 && st.sharpen && st.sharpen !== 'none') sharpen(sg, sheet.width, sheet.height, st.sharpen === 'strong' ? 0.7 : 0.35);

  return { sheet, cols, rows, frameSize: fs, count, pivot: { x: 0.5, y: +(cellFeetY / fs).toFixed(4) } };
}

function pixelize(g, res) {
  const img = g.getImageData(0, 0, res, res);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i + 3] = d[i + 3] < 110 ? 0 : 255;
    // light posterize for a cleaner pixel-art palette
    d[i] = Math.round(d[i] / 17) * 17; d[i + 1] = Math.round(d[i + 1] / 17) * 17; d[i + 2] = Math.round(d[i + 2] / 17) * 17;
  }
  g.putImageData(img, 0, 0);
}

function sharpen(g, w, h, amount) {
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  const src = new Uint8ClampedArray(d);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      if (src[i + 3] < 8) continue;
      for (let c = 0; c < 3; c++) {
        let sum = 0, cnt = 0;
        for (const o of [i - 4, i + 4, i - w * 4, i + w * 4]) {
          if (src[o + 3] > 8) { sum += src[o + c]; cnt++; }
        }
        if (cnt) d[i + c] = src[i + c] + amount * (src[i + c] - sum / cnt) * 1.6;
      }
    }
  }
  g.putImageData(img, 0, 0);
}

/** Per-frame canvases out of a sheet (for GIF / ZIP export). */
export function sliceSheet(sheet, meta) {
  const out = [];
  for (let i = 0; i < meta.count; i++) {
    const c = canvas(meta.frameSize, meta.frameSize);
    c.getContext('2d').drawImage(sheet, (i % meta.cols) * meta.frameSize, Math.floor(i / meta.cols) * meta.frameSize, meta.frameSize, meta.frameSize, 0, 0, meta.frameSize, meta.frameSize);
    out.push(c);
  }
  return out;
}

/** Re-layout an existing sheet (grid <-> strip) without re-extracting. */
export function relayout(sheet, meta, layout) {
  const frames = sliceSheet(sheet, meta);
  const cols = layout === 'strip' ? meta.count : Math.ceil(Math.sqrt(meta.count));
  const rows = Math.ceil(meta.count / cols);
  const c = canvas(cols * meta.frameSize, rows * meta.frameSize);
  const g = c.getContext('2d');
  frames.forEach((f, i) => g.drawImage(f, (i % cols) * meta.frameSize, Math.floor(i / cols) * meta.frameSize));
  return { sheet: c, meta: { ...meta, cols, rows } };
}

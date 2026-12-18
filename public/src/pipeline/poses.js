// Pose sheet (one image with several poses, e.g. made for free in the Gemini / ChatGPT apps)
// -> key the background -> find each pose -> align them on one ground line -> frames.

import { canvas, ctx2d } from './image.js';
import { keyImageData, alphaBBox } from './matte.js';
import { cropFrame } from './sheet.js';

const A = 40; // alpha threshold for "occupied"

/** Key the background of the whole sheet. Returns a new canvas. */
export function keySheet(src, { tolerance = 0.5, holes } = {}) {
  const c = canvas(src.width, src.height);
  const g = ctx2d(c);
  g.drawImage(src, 0, 0);
  const img = g.getImageData(0, 0, c.width, c.height);
  keyImageData(img, { tolerance, holes, minSpeck: 0.0015 });
  g.putImageData(img, 0, 0);
  return c;
}

/** Split [0,n) into occupied runs separated by gaps of at least `gap` empty slots. */
function runs(occ, gap) {
  const out = [];
  let s = -1, lastOn = -1;
  for (let i = 0; i < occ.length; i++) {
    if (occ[i]) {
      if (s < 0) s = i;
      else if (i - lastOn > gap) { out.push([s, lastOn + 1]); s = i; }
      lastOn = i;
    }
  }
  if (s >= 0) out.push([s, lastOn + 1]);
  return out;
}

/** Merge runs much smaller than the typical one into their closest neighbour (detached VFX, hair tips...). */
function mergeSmall(rs, frac) {
  if (rs.length < 2) return rs;
  const sizes = rs.map(([a, b]) => b - a).sort((x, y) => x - y);
  const med = sizes[Math.floor(sizes.length / 2)];
  let list = rs.slice();
  let changed = true;
  while (changed && list.length > 1) {
    changed = false;
    for (let i = 0; i < list.length; i++) {
      const [a, b] = list[i];
      if (b - a >= med * frac) continue;
      const gl = i > 0 ? a - list[i - 1][1] : Infinity;
      const gr = i < list.length - 1 ? list[i + 1][0] - b : Infinity;
      const j = gl <= gr ? i - 1 : i + 1;
      const m = [Math.min(list[j][0], a), Math.max(list[j][1], b)];
      list.splice(Math.min(i, j), 2, m);
      changed = true;
      break;
    }
  }
  return list;
}

/** Split the widest segment at the emptiest column near its middle (two touching poses). */
function splitWidest(segs, colCount) {
  let wi = 0;
  segs.forEach((sg, i) => { if (sg[1] - sg[0] > segs[wi][1] - segs[wi][0]) wi = i; });
  const [a, b] = segs[wi];
  let best = Math.round((a + b) / 2), bestV = Infinity;
  for (let x = Math.round(a + (b - a) * 0.3); x < a + (b - a) * 0.7; x++) {
    if (colCount[x] < bestV) { bestV = colCount[x]; best = x; }
  }
  segs.splice(wi, 1, [a, best], [best, b]);
  return segs;
}

const widest = (b) => Math.max(...b.segs.map(([a, c]) => c - a));

/**
 * Detect pose boxes on a keyed sheet.
 * mode 'auto': projection gaps (rows, then columns inside each row).
 * mode 'grid': equal cells cols x rows.
 * Returns [{ x, y, w, h }] in reading order.
 */
export function detectPoses(keyed, { mode = 'auto', cols = 4, rows = 1, expected = 0 } = {}) {
  const w = keyed.width, h = keyed.height;
  const { data } = ctx2d(keyed).getImageData(0, 0, w, h);
  const boxes = [];
  const tight = (x0, y0, x1, y1) => {
    let minX = x1, minY = y1, maxX = -1, maxY = -1;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      if (data[(y * w + x) * 4 + 3] > A) {
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    }
    return maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
  };

  if (mode === 'grid') {
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x0 = Math.round((c * w) / cols), x1 = Math.round(((c + 1) * w) / cols);
      const y0 = Math.round((r * h) / rows), y1 = Math.round(((r + 1) * h) / rows);
      const b = tight(x0, y0, x1, y1);
      if (b && b.w * b.h > (w * h) / (cols * rows) * 0.01) boxes.push(b);
    }
    return boxes;
  }

  const gap = Math.max(2, Math.round(Math.min(w, h) * 0.006));
  const rowOcc = new Uint8Array(h);
  for (let y = 0; y < h; y++) {
    let n = 0;
    for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > A && ++n > 1) { rowOcc[y] = 1; break; }
  }
  const bands = mergeSmall(runs(rowOcc, gap * 2), 0.35);
  const perBand = bands.map(([y0, y1]) => {
    const colCount = new Uint32Array(w);
    for (let x = 0; x < w; x++) {
      let n = 0;
      for (let y = y0; y < y1; y++) if (data[(y * w + x) * 4 + 3] > A) n++;
      colCount[x] = n;
    }
    return { y0, y1, colCount, segs: mergeSmall(runs(colCount, gap), 0.3) };
  });
  // grid: rows should hold the same number of poses — split rows that came out short
  if (perBand.length > 1) {
    const freq = {};
    perBand.forEach((b) => { freq[b.segs.length] = (freq[b.segs.length] || 0) + 1; });
    const modal = +Object.entries(freq).sort((x, y) => y[1] - x[1] || y[0] - x[0])[0][0];
    perBand.forEach((b) => { while (b.segs.length < modal) splitWidest(b.segs, b.colCount); });
  }
  // the user asked the AI for N frames: if poses touch, split the widest ones until N
  // (a grid whose rows all hold the same number of poses is already consistent — trust it)
  const consistentGrid = perBand.length > 1 && perBand.every((b) => b.segs.length === perBand[0].segs.length);
  if (expected > 0 && !consistentGrid) {
    let total = perBand.reduce((n, b) => n + b.segs.length, 0);
    let guard = 0;
    while (total < expected && guard++ < 32) {
      const b = perBand.reduce((m, x) => (widest(x) > widest(m) ? x : m), perBand[0]);
      // only split segments that are clearly wider than a normal pose (two poses touching)
      const all = perBand.flatMap((x) => x.segs.map(([a, c]) => c - a)).sort((x, y) => x - y);
      const ref = all[Math.floor(all.length * 0.25)]; // a typical single pose (merged pairs sit in the top half)
      if (all.length > 1 && widest(b) < ref * 1.6) break;
      splitWidest(b.segs, b.colCount);
      total++;
    }
  }
  for (const b of perBand) {
    for (const [x0, x1] of b.segs) {
      const box = tight(x0, b.y0, x1, b.y1);
      if (box) boxes.push(box);
    }
  }
  return boxes;
}

/**
 * Crop each pose and place them on equal canvases with the feet on one ground line and the
 * lower body (legs) centred — weapons and capes may stick out without shifting the body.
 * Returns frames in the shape composeSheet() expects: [{ c, bb, cx }]
 */
export function alignPoses(keyed, boxes) {
  const crops = boxes.map((b) => {
    const c = canvas(b.w, b.h);
    c.getContext('2d').drawImage(keyed, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
    const { data } = ctx2d(c).getImageData(0, 0, b.w, b.h);
    // anchor x = alpha centroid of the bottom 35% (legs/feet)
    let sx = 0, sa = 0;
    for (let y = Math.floor(b.h * 0.65); y < b.h; y++) for (let x = 0; x < b.w; x++) {
      const a = data[(y * b.w + x) * 4 + 3];
      if (a > A) { sx += x * a; sa += a; }
    }
    return { c, ax: sa ? sx / sa : b.w / 2 };
  });
  const left = Math.max(...crops.map((k) => k.ax));
  const right = Math.max(...crops.map((k) => k.c.width - k.ax));
  const H = Math.max(...crops.map((k) => k.c.height));
  const W = Math.ceil(Math.max(left, right) * 2) + 4;
  return crops.map((k) => {
    const c = canvas(W, H + 4);
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(k.c, Math.round(W / 2 - k.ax), H + 2 - k.c.height);
    const { data } = g.getImageData(0, 0, c.width, c.height);
    return cropFrame(c, alphaBBox(data, c.width, c.height, 24), W / 2);
  });
}

/** Apply exclude / ping-pong / hold to an ordered frame list. */
export function sequence(frames, { excluded = [], pingpong = false, hold = 1 } = {}) {
  let seq = frames.filter((_, i) => !excluded.includes(i));
  if (pingpong && seq.length > 2) seq = seq.concat(seq.slice(1, -1).reverse());
  if (hold > 1) seq = seq.flatMap((f) => Array(hold).fill(f));
  return seq;
}

/** Draw detected boxes over the sheet for the editor preview. */
export function drawBoxes(src, keyedOrNull, boxes, excluded = []) {
  const c = canvas(src.width, src.height);
  const g = c.getContext('2d');
  g.drawImage(keyedOrNull || src, 0, 0);
  const lw = Math.max(2, Math.round(src.width / 400));
  g.font = `bold ${Math.max(14, Math.round(src.width / 50))}px system-ui, sans-serif`;
  boxes.forEach((b, i) => {
    const off = excluded.includes(i);
    g.strokeStyle = off ? 'rgba(248,113,113,.9)' : 'rgba(124,92,255,.95)';
    g.lineWidth = lw;
    g.setLineDash(off ? [8, 6] : []);
    g.strokeRect(b.x, b.y, b.w, b.h);
    g.fillStyle = off ? 'rgba(248,113,113,.95)' : 'rgba(124,92,255,.95)';
    const label = String(i + 1);
    const tw = g.measureText(label).width + 10;
    g.fillRect(b.x, b.y, tw, Math.max(18, src.width / 45));
    g.fillStyle = '#fff';
    g.fillText(label, b.x + 5, b.y + Math.max(14, src.width / 58));
  });
  return c;
}

/**
 * Several pose images (parts of one animation, e.g. Gemini "part 1/2/3") -> ONE tall image, in order.
 * Each part is scaled so its poses have the same height as the largest part (an AI may return the parts
 * at different resolutions), centred, on the first image's background colour, with gaps between parts.
 */
export function stitchPoseImages(canvases, { tolerance = 0.5 } = {}) {
  if (canvases.length === 1) return canvases[0];
  const heights = canvases.map((c) => {
    const boxes = detectPoses(keySheet(c, { tolerance }), {});
    if (!boxes.length) return 0;
    const hs = boxes.map((b) => b.h).sort((a, b) => a - b);
    return hs[hs.length >> 1];
  });
  const ref = Math.max(...heights);
  const scaled = canvases.map((c, i) => {
    const k = heights[i] ? ref / heights[i] : 1;
    if (Math.abs(k - 1) < 0.03) return c;
    const t = canvas(Math.round(c.width * k), Math.round(c.height * k));
    const g = t.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, t.width, t.height);
    return t;
  });
  const first = scaled[0].getContext('2d', { willReadFrequently: true }).getImageData(0, 0, 4, 4).data;
  const bg = `rgb(${first[0]},${first[1]},${first[2]})`;
  const gap = Math.round(ref * 0.15);
  const W = Math.max(...scaled.map((c) => c.width));
  const H = scaled.reduce((s, c) => s + c.height, 0) + gap * (scaled.length - 1);
  const out = canvas(W, H);
  const g = out.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  let y = 0;
  for (const c of scaled) { g.drawImage(c, Math.round((W - c.width) / 2), y); y += c.height + gap; }
  return out;
}

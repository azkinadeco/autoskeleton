// Background keying for uploaded images and AI video frames.
//
// 1. Estimate the background colour from the frame border (median, robust to the character touching an edge).
// 2. Distance in a chroma-weighted YCbCr space (ignores lighting gradients on chroma-key backgrounds).
// 3. Flood fill from the border through "background-like" pixels -> soft alpha via smoothstep.
//    Optionally also key enclosed gaps (between arm and body) that are very close to the key colour.
// 4. Un-mix semi-transparent edges (remove the key colour that bled into them) + despill the edge band.
// 5. Remove tiny noise specks, optional 1px choke.

function ycc(r, g, b) {
  return [0.299 * r + 0.587 * g + 0.114 * b, -0.1687 * r - 0.3313 * g + 0.5 * b, 0.5 * r - 0.4187 * g - 0.0813 * b];
}

export function estimateBackground(data, w, h) {
  const rs = [], gs = [], bs = [], as = [];
  const step = Math.max(1, Math.floor((w + h) / 400));
  const push = (x, y) => { const i = (y * w + x) * 4; rs.push(data[i]); gs.push(data[i + 1]); bs.push(data[i + 2]); as.push(data[i + 3]); };
  for (let x = 0; x < w; x += step) { push(x, 0); push(x, 1); push(x, h - 1); push(x, h - 2); }
  for (let y = 0; y < h; y += step) { push(0, y); push(1, y); push(w - 1, y); push(w - 2, y); }
  const med = (arr) => { arr.sort((a, b) => a - b); return arr[arr.length >> 1]; };
  return { rgb: [med(rs), med(gs), med(bs)], alpha: med(as) };
}

function saturation([r, g, b]) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  return mx === 0 ? 0 : (mx - mn) / mx;
}

const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

/**
 * Key an ImageData in place.
 * opts.tolerance 0..1 (default 0.5), opts.holes (key enclosed gaps), opts.key [r,g,b] (else auto),
 * opts.choke 0..2, opts.despill (default true), opts.minSpeck (fraction of the biggest blob, default 0.004)
 */
export function keyImageData(img, opts = {}) {
  const { width: w, height: h, data } = img;
  const n = w * h;
  const bg = opts.key ? { rgb: opts.key, alpha: 255 } : estimateBackground(data, w, h);
  // Already transparent around the edges -> nothing to key, just clean specks.
  if (!opts.key && bg.alpha < 40) {
    cleanSpecks(data, w, h, opts.minSpeck ?? 0.004);
    return { key: null, skipped: true };
  }
  const key = bg.rgb;
  const chroma = saturation(key) > 0.45;
  const lumaW = chroma ? 0.3 : 1.0;
  const tol = opts.tolerance ?? 0.5;
  const lo = chroma ? 18 + tol * 60 : 8 + tol * 34;
  const hi = lo + (chroma ? 46 : 26);
  const holes = opts.holes ?? chroma;
  const [ky, kb, kr] = ycc(key[0], key[1], key[2]);

  const dist = new Float32Array(n);
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    const cb = -0.1687 * r - 0.3313 * g + 0.5 * b;
    const cr = 0.5 * r - 0.4187 * g - 0.0813 * b;
    const dy = (y - ky) * lumaW, dcb = cb - kb, dcr = cr - kr;
    dist[p] = data[i + 3] < 8 ? 0 : Math.sqrt(dy * dy + dcb * dcb + dcr * dcr);
  }

  // flood fill from the border through background-like pixels
  const bgMask = new Uint8Array(n);
  const queue = new Int32Array(n);
  let qh = 0, qt = 0;
  const seed = (p) => { if (!bgMask[p] && dist[p] < hi) { bgMask[p] = 1; queue[qt++] = p; } };
  for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
  while (qh < qt) {
    const p = queue[qh++];
    const x = p % w;
    if (x > 0) seed(p - 1);
    if (x < w - 1) seed(p + 1);
    if (p >= w) seed(p - w);
    if (p < n - w) seed(p + w);
  }

  // chroma keys: "key excess" (how much the key channel beats the others), like a real chroma keyer.
  // Catches darker / compressed key colour in enclosed gaps and see-through cloth that the flood fill misses.
  const magentaKey = key[0] > 150 && key[2] > 150 && key[1] < 110;
  const dom0 = key.indexOf(Math.max(...key));
  const excess = (r, g, b) => (magentaKey ? Math.min(r, b) - g
    : dom0 === 1 ? g - Math.max(r, b) : dom0 === 2 ? b - Math.max(r, g) : r - Math.max(g, b));
  const keyEx = Math.max(40, excess(key[0], key[1], key[2]));
  const exLo = 0.5 - tol * 0.22, exHi = exLo + 0.32;

  const alpha = new Float32Array(n);
  for (let p = 0; p < n; p++) {
    const a0 = data[p * 4 + 3] / 255;
    let a;
    if (bgMask[p]) a = a0 * smooth(lo, hi, dist[p]);
    else if (holes && dist[p] < lo * 0.85) a = 0;
    else a = a0;
    if (chroma && holes && a > 0) {
      const i = p * 4;
      const sx = excess(data[i], data[i + 1], data[i + 2]) / keyEx;
      if (sx > exLo) a = Math.min(a, 1 - smooth(exLo, exHi, sx));
    }
    alpha[p] = a;
  }

  // un-mix semi transparent pixels and despill the edge band
  const despill = opts.despill ?? true;
  const dom = key.indexOf(Math.max(...key));
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    const a = alpha[p];
    if (a <= 0.004) { data[i + 3] = 0; continue; }
    if (a < 0.995) {
      for (let c = 0; c < 3; c++) data[i + c] = Math.max(0, Math.min(255, (data[i + c] - (1 - a) * key[c]) / a));
    }
    if (despill && chroma) {
      const x = p % w;
      const nearBg = a < 0.995 || (x > 1 && alpha[p - 2] < 0.5) || (x < w - 2 && alpha[p + 2] < 0.5) || (p >= 2 * w && alpha[p - 2 * w] < 0.5) || (p < n - 2 * w && alpha[p + 2 * w] < 0.5)
        || (x > 0 && alpha[p - 1] < 0.5) || (x < w - 1 && alpha[p + 1] < 0.5) || (p >= w && alpha[p - w] < 0.5) || (p < n - w && alpha[p + w] < 0.5);
      if (nearBg || excess(data[i], data[i + 1], data[i + 2]) > 8) despillPixel(data, i, key, dom);
    }
    data[i + 3] = Math.round(a * 255);
  }

  if (opts.choke) choke(data, w, h, opts.choke);
  cleanSpecks(data, w, h, opts.minSpeck ?? 0.004);
  return { key, chroma };
}

function despillPixel(d, i, key, dom) {
  const r = d[i], g = d[i + 1], b = d[i + 2];
  const isMagenta = key[0] > 150 && key[2] > 150 && key[1] < 110;
  if (isMagenta) {
    const m = Math.min(r, b);
    if (m > g) { const k = m - g; d[i] = r - k; d[i + 2] = b - k; }
  } else if (dom === 1) d[i + 1] = Math.min(g, Math.max(r, b));
  else if (dom === 2) d[i + 2] = Math.min(b, Math.max(r, g));
  else if (dom === 0) d[i] = Math.min(r, Math.max(g, b));
}

function choke(data, w, h, iterations) {
  const n = w * h;
  let a = new Uint8Array(n);
  for (let p = 0; p < n; p++) a[p] = data[p * 4 + 3];
  for (let it = 0; it < iterations; it++) {
    const b = new Uint8Array(a);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (!a[p]) continue;
        b[p] = Math.min(a[p], a[p - 1], a[p + 1], a[p - w], a[p + w]);
      }
    }
    a = b;
  }
  for (let p = 0; p < n; p++) data[p * 4 + 3] = a[p];
}

/** Remove connected blobs much smaller than the main body (compression noise, stray key pixels). */
export function cleanSpecks(data, w, h, minFrac = 0.004) {
  const n = w * h;
  const label = new Int32Array(n);
  const sizes = [0];
  const stack = new Int32Array(n);
  let next = 1;
  for (let p = 0; p < n; p++) {
    if (label[p] || data[p * 4 + 3] < 40) continue;
    let sp = 0, size = 0;
    stack[sp++] = p;
    label[p] = next;
    while (sp) {
      const q = stack[--sp];
      size++;
      const x = q % w, y = (q / w) | 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          const r = yy * w + xx;
          if (!label[r] && data[r * 4 + 3] >= 40) { label[r] = next; stack[sp++] = r; }
        }
      }
    }
    sizes.push(size);
    next++;
  }
  const biggest = Math.max(0, ...sizes);
  const min = Math.max(6, biggest * minFrac);
  for (let p = 0; p < n; p++) {
    const l = label[p];
    if (l && sizes[l] < min) data[p * 4 + 3] = 0;
    else if (!l && data[p * 4 + 3] < 40) {
      // faint pixels: keep only if touching a kept blob (soft edges)
      const x = p % w;
      const nb = (x > 0 && label[p - 1]) || (x < w - 1 && label[p + 1]) || (p >= w && label[p - w]) || (p < n - w && label[p + w]);
      if (!nb || sizes[nb] < min) data[p * 4 + 3] = 0;
    }
  }
}

/** Alpha bounding box. */
export function alphaBBox(data, w, h, thr = 16) {
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (data[(row + x) * 4 + 3] > thr) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

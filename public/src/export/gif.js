// Animated GIF89a encoder with transparency.
// One global palette (median-cut over all frames, 255 colours + 1 transparent index), Floyd–Steinberg
// dithering, matte-blended edges, LZW, disposal=2. Heavy HD encodes run in a worker (gifWorker.js).

function medianCut(pixels, maxColors) {
  // pixels: Uint8Array of packed rgb triples
  const boxes = [{ idx: Array.from({ length: pixels.length / 3 }, (_, i) => i) }];
  const range = (box) => {
    let mn = [255, 255, 255], mx = [0, 0, 0];
    for (const i of box.idx) for (let c = 0; c < 3; c++) { const v = pixels[i * 3 + c]; if (v < mn[c]) mn[c] = v; if (v > mx[c]) mx[c] = v; }
    const r = [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]];
    const ch = r.indexOf(Math.max(...r));
    return { ch, size: r[ch] };
  };
  while (boxes.length < maxColors) {
    let best = -1, bestSize = 0, bestCh = 0;
    boxes.forEach((b, k) => {
      if (b.idx.length < 2) return;
      const { ch, size } = range(b);
      const score = size * Math.sqrt(b.idx.length);
      if (score > bestSize) { bestSize = score; best = k; bestCh = ch; }
    });
    if (best < 0) break;
    const b = boxes[best];
    b.idx.sort((a, c) => pixels[a * 3 + bestCh] - pixels[c * 3 + bestCh]);
    const mid = b.idx.length >> 1;
    boxes.splice(best, 1, { idx: b.idx.slice(0, mid) }, { idx: b.idx.slice(mid) });
  }
  return boxes.map((b) => {
    const s = [0, 0, 0];
    for (const i of b.idx) { s[0] += pixels[i * 3]; s[1] += pixels[i * 3 + 1]; s[2] += pixels[i * 3 + 2]; }
    const n = b.idx.length || 1;
    return [Math.round(s[0] / n), Math.round(s[1] / n), Math.round(s[2] / n)];
  });
}

/** Lloyd (k-means) refinement of a palette on the sample set: median-cut boxes -> real colour clusters. */
function refine(pal, samples, iters = 4) {
  const n = samples.length / 3, K = pal.length;
  const P = pal.map((c) => c.slice());
  const lut = new Int16Array(1 << 15);
  for (let it = 0; it < iters; it++) {
    lut.fill(-1);
    const sum = new Float64Array(K * 3), cnt = new Uint32Array(K);
    for (let i = 0; i < n; i++) {
      const r = samples[i * 3], g = samples[i * 3 + 1], b = samples[i * 3 + 2];
      const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      let best = lut[key];
      if (best < 0) {
        let bd = Infinity;
        for (let k = 0; k < K; k++) { const q = P[k]; const d = (q[0] - r) ** 2 * 2 + (q[1] - g) ** 2 * 4 + (q[2] - b) ** 2 * 3; if (d < bd) { bd = d; best = k; } }
        lut[key] = best;
      }
      sum[best * 3] += r; sum[best * 3 + 1] += g; sum[best * 3 + 2] += b; cnt[best]++;
    }
    for (let k = 0; k < K; k++) if (cnt[k]) P[k] = [Math.round(sum[k * 3] / cnt[k]), Math.round(sum[k * 3 + 1] / cnt[k]), Math.round(sum[k * 3 + 2] / cnt[k])];
  }
  return P;
}

export function lzw(indices, minCode) {
  const out = [];
  let cur = 0, curBits = 0;
  const write = (code, size) => {
    cur |= code << curBits; curBits += size;
    while (curBits >= 8) { out.push(cur & 255); cur >>>= 8; curBits -= 8; }
  };
  const clear = 1 << minCode, eoi = clear + 1;
  let size = minCode + 1, next = eoi + 1;
  let dict = new Map();
  write(clear, size);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const c = indices[i];
    const key = prefix * 4096 + c;
    const hit = dict.get(key);
    if (hit !== undefined) { prefix = hit; continue; }
    write(prefix, size);
    if (next < 4096) {
      dict.set(key, next++);
      if (next > (1 << size) && size < 12) size++;
    } else {
      write(clear, size);
      dict = new Map(); size = minCode + 1; next = eoi + 1;
    }
    prefix = c;
  }
  write(prefix, size);
  write(eoi, size);
  if (curBits) out.push(cur & 255);
  return out;
}

/** Growable byte buffer (a plain JS array of numbers needs ~8 bytes per byte on HD GIFs). */
class Bytes {
  constructor(n = 1 << 20) { this.b = new Uint8Array(n); this.n = 0; }
  need(k) { if (this.n + k > this.b.length) { const nb = new Uint8Array(Math.max(this.b.length * 2, this.n + k)); nb.set(this.b.subarray(0, this.n)); this.b = nb; } }
  push(...v) { this.need(v.length); for (const x of v) this.b[this.n++] = x; }
  str(s) { this.need(s.length); for (let i = 0; i < s.length; i++) this.b[this.n++] = s.charCodeAt(i); }
  u16(v) { this.push(v & 255, (v >> 8) & 255); }
  done() { return this.b.subarray(0, this.n); }
}

const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];

/**
 * frames: ImageData-like [{ data, width, height }] (same size).
 * options:
 *   fps
 *   background  null = transparent, or '#rrggbb' (flattened onto that colour)
 *   matte       null (auto: edges kept as-is) or '#rrggbb' — for transparent GIFs, semi-transparent edge
 *               pixels are blended onto this colour (GIF has 1-bit alpha), smoothest on that background
 *   dither      0..1 Floyd–Steinberg strength (removes colour banding on gradients)
 *   onProgress  (0..1)
 * Per-frame 255-colour palettes (median cut + k-means), + transparency.
 * Returns Uint8Array (GIF bytes).
 */
export function encodeGifBytes(frames, { fps = 12, background = null, matte = null, dither = 0.85, onProgress = () => {} } = {}) {
  const w = frames[0].width, h = frames[0].height, N = w * h;
  const bg = background ? hex(background) : null;
  // matte null = 'auto': keep edge colours unblended (best for outlined sprites on any background)
  const mt = matte ? hex(matte) : null;
  const ALPHA_CUT = mt || bg ? 96 : 128;

  // 1) flatten: rgb + "solid" mask
  const flat = frames.map((f) => {
    const d = f.data, rgb = new Uint8ClampedArray(N * 3), solid = new Uint8Array(N);
    const base = bg || mt;
    for (let p = 0, i = 0; p < N; p++, i += 4) {
      const a = d[i + 3];
      if (!bg && a < ALPHA_CUT) continue;
      solid[p] = 1;
      const k = base ? a / 255 : 1;
      if (!base) { rgb[p * 3] = d[i]; rgb[p * 3 + 1] = d[i + 1]; rgb[p * 3 + 2] = d[i + 2]; continue; }
      rgb[p * 3] = d[i] * k + base[0] * (1 - k);
      rgb[p * 3 + 1] = d[i + 1] * k + base[1] * (1 - k);
      rgb[p * 3 + 2] = d[i + 2] * k + base[2] * (1 - k);
    }
    return { rgb, solid };
  });

  // 2) a palette per frame (local colour table): every frame gets its own best 255 colours, so saturated
  //    details (eyes, blush, effects) are not squeezed out by colours of other frames; refined with k-means
  const ncol = bg ? 256 : 255;
  const TRANSP = 255;
  const palettes = flat.map((f) => {
    const step = Math.max(1, Math.floor(N / 120000));
    const sm = [];
    for (let p = 0; p < N; p += step) if (f.solid[p]) sm.push(f.rgb[p * 3], f.rgb[p * 3 + 1], f.rgb[p * 3 + 2]);
    if (!sm.length) sm.push(0, 0, 0);
    const samples = Uint8Array.from(sm);
    const pal = refine(medianCut(samples, ncol), samples);
    while (pal.length < 256) pal.push([0, 0, 0]);
    return pal;
  });
  let pal = palettes[0];

  // nearest-colour lookup, cached on a 6-bit-per-channel grid (reset per frame)
  const lut = new Int16Array(1 << 18);
  const nearest = (r, g, b) => {
    const key = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
    let v = lut[key];
    if (v >= 0) return v;
    let bd = Infinity;
    for (let i = 0; i < ncol; i++) {
      const q = pal[i];
      const dr = q[0] - r, dg = q[1] - g, db = q[2] - b;
      const d = dr * dr * 2 + dg * dg * 4 + db * db * 3;
      if (d < bd) { bd = d; v = i; }
    }
    lut[key] = v;
    return v;
  };

  const out = new Bytes(Math.min(64 << 20, N * frames.length / 2 + 4096));
  out.str('GIF89a'); out.u16(w); out.u16(h);
  out.push(0xf7, 0, 0); // global colour table (= first frame's), 256 entries
  for (const q of pal) out.push(q[0], q[1], q[2]);
  out.push(0x21, 0xff, 0x0b); out.str('NETSCAPE2.0'); out.push(3, 1, 0, 0, 0); // loop forever

  const delay = Math.max(2, Math.round(100 / fps));
  const err = new Float32Array((w + 2) * 3 * 2); // two rows of diffusion error
  flat.forEach((f, fi) => {
    pal = palettes[fi];
    lut.fill(-1);
    const idx = new Uint8Array(N).fill(TRANSP);
    err.fill(0);
    const W3 = (w + 2) * 3;
    for (let y = 0; y < h; y++) {
      const cur = (y & 1) * W3, nxt = ((y + 1) & 1) * W3;
      err.fill(0, nxt, nxt + W3);
      const rev = y & 1; // serpentine scan: no directional streaks
      for (let xi = 0; xi < w; xi++) {
        const x = rev ? w - 1 - xi : xi;
        const p = y * w + x;
        if (!f.solid[p]) continue;
        const e = cur + (x + 1) * 3;
        const r = f.rgb[p * 3] + err[e], g = f.rgb[p * 3 + 1] + err[e + 1], b = f.rgb[p * 3 + 2] + err[e + 2];
        const rc = r < 0 ? 0 : r > 255 ? 255 : r, gc = g < 0 ? 0 : g > 255 ? 255 : g, bc = b < 0 ? 0 : b > 255 ? 255 : b;
        const ci = nearest(rc | 0, gc | 0, bc | 0);
        idx[p] = ci;
        if (!dither) continue;
        const q = pal[ci];
        const er = (rc - q[0]) * dither, eg = (gc - q[1]) * dither, eb = (bc - q[2]) * dither;
        const dx = rev ? -3 : 3;
        // Floyd–Steinberg 7/16 →, 3/16 ↙, 5/16 ↓, 1/16 ↘
        const add = (o, m) => { err[o] += er * m; err[o + 1] += eg * m; err[o + 2] += eb * m; };
        add(e + dx, 7 / 16);
        const n0 = nxt + (x + 1) * 3;
        add(n0 - dx, 3 / 16); add(n0, 5 / 16); add(n0 + dx, 1 / 16);
      }
    }
    // graphic control: disposal 2 (restore to background), transparency flag
    out.push(0x21, 0xf9, 4, bg ? 0x08 : 0x09); out.u16(delay); out.push(bg ? 0 : TRANSP, 0);
    out.push(0x2c); out.u16(0); out.u16(0); out.u16(w); out.u16(h);
    out.push(0x87); // local colour table (this frame's palette), 256 entries
    for (const q of pal) out.push(q[0], q[1], q[2]);
    out.push(8);
    const data = lzw(idx, 8);
    for (let i = 0; i < data.length; i += 255) {
      const n = Math.min(255, data.length - i);
      out.need(n + 1); out.b[out.n++] = n;
      for (let j = 0; j < n; j++) out.b[out.n++] = data[i + j];
    }
    out.push(0);
    onProgress((fi + 1) / flat.length);
  });
  out.push(0x3b);
  return out.done();
}

/** Back-compatible: returns a Blob. */
export function encodeGif(frames, opts = {}) {
  return new Blob([encodeGifBytes(frames, opts)], { type: 'image/gif' });
}

/** Encode in a Web Worker so the page never freezes on HD GIFs. Falls back to the main thread. */
export function encodeGifAsync(frames, opts = {}) {
  const { onProgress = () => {}, ...rest } = opts;
  return new Promise((resolve, reject) => {
    let wk;
    try { wk = new Worker(new URL('./gifWorker.js', import.meta.url), { type: 'module' }); }
    catch { try { resolve(encodeGif(frames, opts)); } catch (e) { reject(e); } return; }
    wk.onmessage = (e) => {
      const m = e.data;
      if (m.progress != null) onProgress(m.progress);
      else if (m.error) { wk.terminate(); reject(new Error(m.error)); }
      else { wk.terminate(); resolve(new Blob([m.bytes], { type: 'image/gif' })); }
    };
    wk.onerror = (e) => { wk.terminate(); try { resolve(encodeGif(frames, opts)); } catch (er) { reject(er || e); } };
    const plain = frames.map((f) => ({ width: f.width, height: f.height, data: f.data }));
    wk.postMessage({ frames: plain, opts: rest }, plain.map((f) => f.data.buffer));
  });
}

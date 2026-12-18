// Animated GIF89a encoder with transparency.
// One global palette (median-cut over all frames, 255 colours + 1 transparent index), LZW, disposal=2.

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

function buildPalette(frames, background) {
  const samples = [];
  const budget = 120000;
  let total = 0;
  for (const f of frames) total += f.data.length / 4;
  const step = Math.max(1, Math.floor(total / budget));
  let k = 0;
  for (const f of frames) {
    const d = f.data;
    for (let i = 0; i < d.length; i += 4, k++) {
      if (k % step) continue;
      if (!background && d[i + 3] < 128) continue;
      samples.push(d[i], d[i + 1], d[i + 2]);
    }
  }
  if (!samples.length) samples.push(0, 0, 0);
  return medianCut(Uint8Array.from(samples), background ? 256 : 255);
}

function lzw(indices, minCode) {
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

/**
 * frames: ImageData[] (same size). fps. background: null (transparent) or '#rrggbb'.
 * Returns a Blob (image/gif).
 */
export function encodeGif(frames, { fps = 12, background = null } = {}) {
  const w = frames[0].width, h = frames[0].height;
  let bg = null;
  if (background) bg = [parseInt(background.slice(1, 3), 16), parseInt(background.slice(3, 5), 16), parseInt(background.slice(5, 7), 16)];
  const flat = bg ? frames.map((f) => {
    const d = new Uint8ClampedArray(f.data);
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3] / 255;
      d[i] = d[i] * a + bg[0] * (1 - a); d[i + 1] = d[i + 1] * a + bg[1] * (1 - a); d[i + 2] = d[i + 2] * a + bg[2] * (1 - a); d[i + 3] = 255;
    }
    return { data: d, width: w, height: h };
  }) : frames;

  // each frame gets its own 255-colour palette (local colour table) — far less banding on HD sprites
  const TRANSP = 255;
  const lim = bg ? 256 : 255;
  const palettes = flat.map((f) => {
    const p = buildPalette([f], !!bg);
    while (p.length < 256) p.push([0, 0, 0]);
    return p;
  });

  const bytes = [];
  const str = (s) => { for (let i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i)); };
  const u16 = (v) => bytes.push(v & 255, (v >> 8) & 255);
  str('GIF89a'); u16(w); u16(h);
  bytes.push(0xf7, 0, 0); // global colour table (first frame's palette), 256 entries
  for (const p of palettes[0]) bytes.push(p[0], p[1], p[2]);
  bytes.push(0x21, 0xff, 0x0b); str('NETSCAPE2.0'); bytes.push(3, 1, 0, 0, 0); // loop forever

  const delay = Math.max(2, Math.round(100 / fps));
  flat.forEach((f, fi) => {
    const pal = palettes[fi];
    const cache = new Map();
    const nearest = (r, g, b) => {
      const key = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
      let v = cache.get(key);
      if (v !== undefined) return v;
      let best = 0, bd = Infinity;
      for (let i = 0; i < lim; i++) {
        const p = pal[i];
        const d = (p[0] - r) ** 2 * 2 + (p[1] - g) ** 2 * 4 + (p[2] - b) ** 2 * 3;
        if (d < bd) { bd = d; best = i; }
      }
      cache.set(key, best);
      return best;
    };
    const d = f.data;
    const idx = new Uint8Array(w * h);
    for (let p = 0, i = 0; p < idx.length; p++, i += 4) {
      idx[p] = !bg && d[i + 3] < 128 ? TRANSP : nearest(d[i], d[i + 1], d[i + 2]);
    }
    // graphic control: disposal 2 (restore bg), transparent flag
    bytes.push(0x21, 0xf9, 4, bg ? 0x08 : 0x09); u16(delay); bytes.push(bg ? 0 : TRANSP, 0);
    bytes.push(0x2c); u16(0); u16(0); u16(w); u16(h);
    bytes.push(0x87); // local colour table, 256 entries
    for (const p of pal) bytes.push(p[0], p[1], p[2]);
    bytes.push(8);
    const data = lzw(idx, 8);
    for (let i = 0; i < data.length; i += 255) {
      const chunk = data.slice(i, i + 255);
      bytes.push(chunk.length);
      for (let k = 0; k < chunk.length; k++) bytes.push(chunk[k]);
    }
    bytes.push(0);
  });
  bytes.push(0x3b);
  return new Blob([Uint8Array.from(bytes)], { type: 'image/gif' });
}

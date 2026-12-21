// Mirror (flip left <-> right) any image file, animated ones included, fully offline.
//  - GIF  : lossless, byte level — every frame's pixels are un-LZW'd, flipped and re-packed with the SAME
//           palettes, delays, transparency, disposal and loop count. No re-quantisation, no quality loss.
//  - PNG / JPG / static WebP : canvas flip (PNG & WebP lossless).
//  - APNG / animated WebP     : decoded frame-by-frame (ImageDecoder), flipped, re-encoded lossless with the
//                               original per-frame durations.

import { lzw } from './gif.js';
import { encodeApng, encodeWebpAnim, canEncodeWebp } from './anim.js';

const ascii = (b, o, n) => String.fromCharCode(...b.subarray(o, o + n));

export function sniff(bytes) {
  if (ascii(bytes, 0, 4) === 'GIF8') return 'gif';
  if (bytes[0] === 0x89 && ascii(bytes, 1, 3) === 'PNG') {
    // APNG = an acTL chunk before the first IDAT
    for (let o = 8; o + 8 <= bytes.length;) {
      const len = ((bytes[o] << 24) | (bytes[o + 1] << 16) | (bytes[o + 2] << 8) | bytes[o + 3]) >>> 0;
      const t = ascii(bytes, o + 4, 4);
      if (t === 'acTL') return 'apng';
      if (t === 'IDAT') break;
      o += 12 + len;
    }
    return 'png';
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpeg';
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') {
    return ascii(bytes, 12, 4) === 'VP8X' && (bytes[20] & 0b10) ? 'webp-anim' : 'webp';
  }
  return 'unknown';
}

// ------------------------------------------------------------------ GIF (lossless)
function lzwDecode(data, minCode, count) {
  const out = new Uint8Array(count);
  const clear = 1 << minCode, eoi = clear + 1;
  const prefix = new Int32Array(4096), suffix = new Uint8Array(4096), first = new Uint8Array(4096);
  const stack = new Uint8Array(4097);
  for (let i = 0; i < clear; i++) { prefix[i] = -1; suffix[i] = i; first[i] = i; }
  let size = minCode + 1, next = eoi + 1, prev = -1;
  let bits = 0, cur = 0, p = 0, n = 0;
  while (n < count) {
    while (bits < size) { if (p >= data.length) return out; cur |= data[p++] << bits; bits += 8; }
    const code = cur & ((1 << size) - 1);
    cur >>>= size; bits -= size;
    if (code === clear) { size = minCode + 1; next = eoi + 1; prev = -1; continue; }
    if (code === eoi) break;
    let c = code, sp = 0;
    if (prev === -1) { out[n++] = suffix[code]; prev = code; continue; }
    if (code >= next) { stack[sp++] = first[prev]; c = prev; } // KwKwK case
    while (c >= clear) { stack[sp++] = suffix[c]; c = prefix[c]; }
    stack[sp++] = c;
    const f = c;
    while (sp && n < count) out[n++] = stack[--sp];
    if (next < 4096) {
      prefix[next] = prev; suffix[next] = f; first[next] = first[prev];
      next++;
      if (next === (1 << size) && size < 12) size++;
    }
    prev = code;
  }
  return out;
}

function deinterlace(idx, w, h) {
  const out = new Uint8Array(idx.length);
  let r = 0;
  for (const [start, step] of [[0, 8], [4, 8], [2, 4], [1, 2]]) {
    for (let y = start; y < h; y += step, r++) out.set(idx.subarray(r * w, r * w + w), y * w);
  }
  return out;
}

export function mirrorGifBytes(b) {
  const out = [];
  const push = (arr) => out.push(arr);
  const W = b[6] | (b[7] << 8);
  let o = 13;
  if (b[10] & 0x80) o += 3 * (1 << ((b[10] & 7) + 1));
  push(b.subarray(0, o));
  let frames = 0;
  const skipBlocks = (q) => { while (b[q]) q += b[q] + 1; return q + 1; };
  while (o < b.length) {
    const t = b[o];
    if (t === 0x3b) { push(new Uint8Array([0x3b])); break; }
    if (t === 0x21) { const e = skipBlocks(o + 2); push(b.subarray(o, e)); o = e; continue; }
    if (t !== 0x2c) break; // garbage after the image data: stop, write trailer
    const left = b[o + 1] | (b[o + 2] << 8), top = b[o + 3] | (b[o + 4] << 8);
    const w = b[o + 5] | (b[o + 6] << 8), h = b[o + 7] | (b[o + 8] << 8);
    const flags = b[o + 9];
    let q = o + 10;
    const lctEnd = q + ((flags & 0x80) ? 3 * (1 << ((flags & 7) + 1)) : 0);
    const lct = b.subarray(q, lctEnd);
    q = lctEnd;
    const minCode = b[q++];
    // gather the sub-blocks
    let len = 0;
    for (let r = q; b[r]; r += b[r] + 1) len += b[r];
    const data = new Uint8Array(len);
    let k = 0;
    for (; b[q]; q += b[q] + 1) { data.set(b.subarray(q + 1, q + 1 + b[q]), k); k += b[q]; }
    q++;
    let idx = lzwDecode(data, minCode, w * h);
    if (flags & 0x40) idx = deinterlace(idx, w, h);
    for (let y = 0; y < h; y++) idx.subarray(y * w, y * w + w).reverse();
    const nl = Math.max(0, W - left - w);
    const enc = lzw(idx, Math.max(2, minCode));
    const hdr = new Uint8Array([0x2c, nl & 255, nl >> 8, top & 255, top >> 8, w & 255, w >> 8, h & 255, h >> 8, flags & ~0x40]);
    push(hdr); push(lct); push(new Uint8Array([Math.max(2, minCode)]));
    const body = new Uint8Array(enc.length + Math.ceil(enc.length / 255) + 1);
    let bp = 0;
    for (let i = 0; i < enc.length; i += 255) {
      const n = Math.min(255, enc.length - i);
      body[bp++] = n;
      for (let j = 0; j < n; j++) body[bp++] = enc[i + j];
    }
    body[bp++] = 0;
    push(body.subarray(0, bp));
    frames++;
    o = q;
  }
  if (out[out.length - 1]?.[0] !== 0x3b || out[out.length - 1].length !== 1) push(new Uint8Array([0x3b]));
  return { blob: new Blob(out, { type: 'image/gif' }), frames };
}

// ------------------------------------------------------------------ canvas helpers
function flipped(src, w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.translate(w, 0); g.scale(-1, 1);
  g.drawImage(src, 0, 0, w, h);
  return c;
}
const toBlob = (c, type, q) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Gagal menyimpan gambar.'))), type, q));

async function decodeAnimated(file, type) {
  if (typeof ImageDecoder === 'undefined') throw new Error('Browser ini belum bisa membaca APNG/WebP animasi. Pakai Chrome atau Edge (GIF & PNG biasa bisa di semua browser).');
  const dec = new ImageDecoder({ data: file.stream(), type });
  await dec.tracks.ready;
  const track = dec.tracks.selectedTrack;
  await dec.completed;
  const n = track.frameCount, frames = [], durations = [];
  for (let i = 0; i < n; i++) {
    const { image } = await dec.decode({ frameIndex: i });
    frames.push(flipped(image, image.displayWidth, image.displayHeight));
    durations.push(Math.max(10, Math.round((image.duration || 100000) / 1000)));
    image.close();
  }
  const loops = track.repetitionCount === Infinity ? 0 : Math.round(track.repetitionCount || 0);
  dec.close();
  return { frames, durations, loops };
}

/** Mirror one file. Returns { blob, name, kind, frames, w, h }. */
export async function mirrorFile(file, onStatus = () => {}) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniff(bytes);
  const base = (file.name || 'gambar').replace(/\.[^.]+$/, '');
  if (kind === 'gif') {
    onStatus('Membalik GIF (lossless)…');
    const { blob, frames } = mirrorGifBytes(bytes);
    return { blob, name: `${base}_mirror.gif`, kind: 'GIF', frames, w: bytes[6] | (bytes[7] << 8), h: bytes[8] | (bytes[9] << 8) };
  }
  if (kind === 'apng' || kind === 'webp-anim') {
    onStatus('Membaca frame animasi…');
    const { frames, durations, loops } = await decodeAnimated(file, kind === 'apng' ? 'image/png' : 'image/webp');
    onStatus(`Menyimpan ${frames.length} frame…`);
    const blob = kind === 'apng'
      ? await encodeApng(frames, { durations, loops })
      : await encodeWebpAnim(frames, { durations, loops, quality: 1 });
    return { blob, name: `${base}_mirror.${kind === 'apng' ? 'png' : 'webp'}`, kind: kind === 'apng' ? 'APNG' : 'WebP animasi', frames: frames.length, w: frames[0].width, h: frames[0].height };
  }
  if (kind === 'unknown' && !(file.type || '').startsWith('image/')) throw new Error(`"${file.name}" bukan gambar PNG/JPG/GIF/WebP.`);
  onStatus('Membalik gambar…');
  const bmp = await createImageBitmap(file);
  const c = flipped(bmp, bmp.width, bmp.height);
  bmp.close();
  // JPG is saved as PNG: re-encoding JPG would lose quality, PNG keeps the flipped pixels exact.
  const [type, ext, q] = kind === 'webp' && canEncodeWebp() ? ['image/webp', 'webp', 1] : ['image/png', 'png', undefined];
  return { blob: await toBlob(c, type, q), name: `${base}_mirror.${ext}`, kind: ext.toUpperCase(), frames: 1, w: c.width, h: c.height };
}

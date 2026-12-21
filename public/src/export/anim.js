// Full-colour animated formats (HD, soft alpha) — what GIF (256 colours, 1-bit alpha) can't do.
//   APNG  — lossless: every frame is exactly the PNG frame. Plays in all browsers, Telegram, Discord…
//   WebP  — animated WebP (lossless at quality 1, otherwise near-lossless lossy + alpha), much smaller.
import { crc32 } from './zip.js';

const u32be = (v) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
const u16be = (v) => [(v >> 8) & 255, v & 255];
const toBlob = (c, type, q) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Encode gagal: ' + type))), type, q));

function pngChunks(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = [];
  for (let o = 8; o < bytes.length;) {
    const len = dv.getUint32(o);
    const type = String.fromCharCode(bytes[o + 4], bytes[o + 5], bytes[o + 6], bytes[o + 7]);
    out.push({ type, data: bytes.subarray(o + 8, o + 8 + len) });
    o += 12 + len;
  }
  return out;
}

function chunk(type, data) {
  const td = new Uint8Array(4 + data.length);
  for (let i = 0; i < 4; i++) td[i] = type.charCodeAt(i);
  td.set(data, 4);
  const out = new Uint8Array(12 + data.length);
  out.set(u32be(data.length), 0);
  out.set(td, 4);
  out.set(u32be(crc32(td)), 8 + data.length);
  return out;
}

/** canvases: same-size frames. Returns Blob (image/apng, saved as .png). */
export async function encodeApng(canvases, { fps = 12, durations = null, loops = 0, onProgress = () => {} } = {}) {
  const w = canvases[0].width, h = canvases[0].height;
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])];
  let seq = 0;
  // delay as a fraction: 1/fps s
  const num = 1, den = Math.max(1, Math.round(fps));
  for (let i = 0; i < canvases.length; i++) {
    const bytes = new Uint8Array(await (await toBlob(canvases[i], 'image/png')).arrayBuffer());
    const chunks = pngChunks(bytes);
    if (i === 0) {
      parts.push(chunk('IHDR', chunks.find((c) => c.type === 'IHDR').data));
      parts.push(chunk('acTL', new Uint8Array([...u32be(canvases.length), ...u32be(loops)]))); // 0 = loop forever
    }
    // fcTL: seq, w, h, x, y, delay_num, delay_den, dispose_op=1 (clear), blend_op=0 (source)
    parts.push(chunk('fcTL', new Uint8Array([...u32be(seq++), ...u32be(w), ...u32be(h), ...u32be(0), ...u32be(0), ...(durations ? [...u16be(Math.min(65535, Math.round(durations[i]))), ...u16be(1000)] : [...u16be(num), ...u16be(den)]), 1, 0])));
    for (const c of chunks) {
      if (c.type !== 'IDAT') continue;
      if (i === 0) parts.push(chunk('IDAT', c.data));
      else { const d = new Uint8Array(4 + c.data.length); d.set(u32be(seq++), 0); d.set(c.data, 4); parts.push(chunk('fdAT', d)); }
    }
    onProgress((i + 1) / canvases.length);
    await new Promise((r) => setTimeout(r, 0));
  }
  parts.push(chunk('IEND', new Uint8Array(0)));
  return new Blob(parts, { type: 'image/apng' });
}

let webpOk = null;
export function canEncodeWebp() {
  if (webpOk === null) {
    try { const c = document.createElement('canvas'); c.width = c.height = 1; webpOk = c.toDataURL('image/webp').startsWith('data:image/webp'); }
    catch { webpOk = false; }
  }
  return webpOk;
}

const le24 = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255];
const le32 = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
function riffChunk(fourcc, data) {
  const pad = data.length & 1;
  const out = new Uint8Array(8 + data.length + pad);
  for (let i = 0; i < 4; i++) out[i] = fourcc.charCodeAt(i);
  out.set(le32(data.length), 4);
  out.set(data, 8);
  return out;
}
const concat = (arrs) => { const n = arrs.reduce((s, a) => s + a.length, 0); const o = new Uint8Array(n); let k = 0; for (const a of arrs) { o.set(a, k); k += a.length; } return o; };

/** canvases: same-size frames. quality 1 = lossless. Returns Blob (image/webp). */
export async function encodeWebpAnim(canvases, { fps = 12, durations = null, loops = 0, quality = 1, onProgress = () => {} } = {}) {
  if (!canEncodeWebp()) throw new Error('Browser ini tidak bisa membuat WebP. Pakai Chrome/Edge, atau pilih APNG.');
  const w = canvases[0].width, h = canvases[0].height;
  const dur = Math.round(1000 / fps);
  const frames = [];
  for (let i = 0; i < canvases.length; i++) {
    const b = new Uint8Array(await (await toBlob(canvases[i], 'image/webp', quality)).arrayBuffer());
    // keep the image chunks (ALPH + VP8, or VP8L); drop the file's own VP8X/metadata
    const keep = [];
    for (let o = 12; o < b.length;) {
      const id = String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
      const len = b[o + 4] | (b[o + 5] << 8) | (b[o + 6] << 16) | (b[o + 7] << 24);
      const size = 8 + len + (len & 1);
      if (id === 'ALPH' || id === 'VP8 ' || id === 'VP8L') keep.push(b.subarray(o, o + size));
      o += size;
    }
    // ANMF: x/2, y/2 (24-bit), w-1, h-1 (24-bit), duration (24-bit), flags: dispose to bg (bit0) + no blend (bit1)
    frames.push(riffChunk('ANMF', concat([new Uint8Array([...le24(0), ...le24(0), ...le24(w - 1), ...le24(h - 1), ...le24(durations ? Math.round(durations[i]) : dur), 0b11]), ...keep])));
    onProgress((i + 1) / canvases.length);
    await new Promise((r) => setTimeout(r, 0));
  }
  const vp8x = riffChunk('VP8X', new Uint8Array([0b00010010, 0, 0, 0, ...le24(w - 1), ...le24(h - 1)])); // alpha + animation
  const anim = riffChunk('ANIM', new Uint8Array([0, 0, 0, 0, loops & 255, (loops >> 8) & 255])); // bg colour (transparent), loop count (0 = forever)
  const body = concat([new TextEncoder().encode('WEBP'), vp8x, anim, ...frames]);
  return new Blob([new TextEncoder().encode('RIFF'), new Uint8Array(le32(body.length)), body], { type: 'image/webp' });
}

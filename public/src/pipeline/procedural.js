// Instant, offline, free animations made from the single character image.
// No AI: the picture is warped row by row (feet pinned, upper body / hair / cape move more),
// squashed, lifted, rotated and tinted. Good for idle / hover / hurt / jump / death — NOT for
// walk/run/attack, which need new poses (use a pose sheet or AI video for those).

import { canvas, ctx2d } from './image.js';
import { alphaBBox } from './matte.js';
import { cropFrame } from './sheet.js';

export const PROCEDURAL = [
  { id: 'p_idle', name: 'Idle · Napas', loop: true, frames: 16, desc: 'Napas pelan, badan sedikit naik-turun' },
  { id: 'p_idle_wind', name: 'Idle · Berangin', loop: true, frames: 16, desc: 'Napas + rambut/jubah tertiup angin' },
  { id: 'p_hover', name: 'Melayang', loop: true, frames: 16, desc: 'Mengambang naik-turun (pet, penyihir, roh)' },
  { id: 'p_bounce', name: 'Bounce', loop: true, frames: 12, desc: 'Memantul kenyal (slime, chibi, monster)' },
  { id: 'p_hurt', name: 'Kena Hit', loop: false, frames: 12, desc: 'Terdorong mundur + kilatan merah' },
  { id: 'p_jump', name: 'Lompat', loop: false, frames: 16, desc: 'Ancang-ancang, melompat, mendarat' },
  { id: 'p_death', name: 'Mati', loop: false, frames: 18, desc: 'Terhuyung lalu jatuh ke belakang' },
  { id: 'p_spawn', name: 'Muncul', loop: false, frames: 14, desc: 'Muncul dari tanah dengan kilau' },
];
export const PROCEDURAL_MAP = Object.fromEntries(PROCEDURAL.map((p) => [p.id, p]));

const TAU = Math.PI * 2;
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const easeOut = (x) => 1 - (1 - x) ** 3;
const easeIn = (x) => x * x * x;
const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const seg = (t, a, b) => clamp01((t - a) / (b - a));

/**
 * Pose for frame t (0..1). All lengths are fractions of the character height h.
 * sx/sy: scale around the feet · lift: vertical offset up · dx: horizontal offset ·
 * rot: rotation around the feet · sway(hn): horizontal shift of the row at normalized height hn ·
 * tint: [r,g,b,a] flash · alpha: opacity · reveal: 0..1 share of the body shown (spawn)
 */
function pose(id, t, I) {
  const p = { sx: 1, sy: 1, lift: 0, dx: 0, rot: 0, sway: null, tint: null, alpha: 1, reveal: 1 };
  const s = Math.sin(TAU * t), c = Math.cos(TAU * t);
  switch (id) {
    case 'p_idle': {
      const b = 0.5 - 0.5 * c; // 0..1 breath
      p.sy = 1 + 0.016 * I * b;
      p.sx = 1 - 0.008 * I * b;
      p.sway = (hn) => 0.006 * I * hn * hn * Math.sin(TAU * t - hn * 1.4);
      break;
    }
    case 'p_idle_wind': {
      const b = 0.5 - 0.5 * c;
      p.sy = 1 + 0.014 * I * b;
      p.sx = 1 - 0.006 * I * b;
      p.sway = (hn) => I * hn ** 1.6 * (0.022 * Math.sin(TAU * t - hn * 2.2) + 0.007 * Math.sin(2 * TAU * t - hn * 3));
      break;
    }
    case 'p_hover':
      p.lift = 0.05 * I * (0.5 - 0.5 * c) + 0.03 * I;
      p.rot = 0.025 * I * s;
      p.sway = (hn) => 0.01 * I * (1 - hn) * Math.sin(TAU * t + 1.2 - hn * 2); // legs/robe trail
      break;
    case 'p_bounce': {
      const k = Math.abs(Math.sin(Math.PI * t)); // one hop per cycle
      const ground = 1 - k;
      p.lift = 0.12 * I * k;
      const sq = Math.max(0, ground - 0.75) * 4; // squash only when touching ground
      p.sy = 1 - 0.12 * I * sq + 0.05 * I * Math.max(0, k - 0.3);
      p.sx = 1 + 0.12 * I * sq - 0.03 * I * Math.max(0, k - 0.3);
      break;
    }
    case 'p_hurt': {
      const hit = easeOut(seg(t, 0, 0.18)), rec = easeInOut(seg(t, 0.3, 1));
      const k = hit * (1 - rec);
      p.rot = -0.2 * I * k;
      p.dx = -0.08 * I * k;
      p.sy = 1 - 0.05 * I * k;
      p.sx = 1 + 0.03 * I * k;
      p.dx += (t < 0.3 ? Math.sin(t * 90) * 0.012 * I : 0); // shake
      p.sway = (hn) => 0.03 * I * k * hn * hn; // hair whips forward
      if (t < 0.28) p.tint = [255, 70, 70, 0.55 * (1 - t / 0.28)];
      if (t < 0.07) p.tint = [255, 255, 255, 0.7];
      break;
    }
    case 'p_jump': {
      const ant = easeOut(seg(t, 0, 0.2)), up = seg(t, 0.2, 0.78), land = seg(t, 0.78, 0.88), rec = easeOut(seg(t, 0.88, 1));
      p.lift = up > 0 && up < 1 ? 0.38 * I * Math.sin(Math.PI * up) : 0;
      if (t < 0.2) { p.sy = 1 - 0.14 * I * ant; p.sx = 1 + 0.08 * I * ant; }
      else if (t < 0.32) { const k = 1 - seg(t, 0.2, 0.32); p.sy = 1 + 0.12 * I * k; p.sx = 1 - 0.06 * I * k; }
      else if (t >= 0.78 && t < 0.88) { p.sy = 1 - 0.13 * I * Math.sin(Math.PI * land * 0.5); p.sx = 1 + 0.07 * I * Math.sin(Math.PI * land * 0.5); }
      else if (t >= 0.88) { p.sy = 1 - 0.13 * I * (1 - rec); p.sx = 1 + 0.07 * I * (1 - rec); }
      p.sway = (hn) => (up > 0 && up < 1 ? -0.025 * I * hn * hn * Math.cos(Math.PI * up) : 0);
      p.rot = up > 0 && up < 1 ? 0.04 * I * Math.sin(TAU * up) : 0;
      break;
    }
    case 'p_death': {
      const stag = easeOut(seg(t, 0, 0.2)), fall = easeIn(seg(t, 0.2, 0.72)), bounce = seg(t, 0.72, 0.86);
      p.rot = -0.16 * stag - (Math.PI / 2 - 0.16) * fall + (bounce > 0 && bounce < 1 ? 0.06 * Math.sin(Math.PI * bounce) : 0);
      p.dx = -0.05 * stag - 0.1 * fall;
      if (t < 0.12) p.tint = [255, 70, 70, 0.5 * (1 - t / 0.12)];
      p.sway = (hn) => 0.02 * stag * (1 - fall) * hn * hn;
      if (t > 0.86) p.tint = [20, 20, 30, 0.25 * seg(t, 0.86, 1)];
      break;
    }
    case 'p_spawn': {
      const r = easeOut(seg(t, 0, 0.65));
      p.reveal = r;
      p.sy = 0.85 + 0.15 * easeOut(seg(t, 0.1, 0.8)) + 0.05 * Math.sin(Math.PI * seg(t, 0.6, 1));
      p.sx = 1.1 - 0.1 * easeOut(seg(t, 0.1, 0.8));
      p.tint = [255, 240, 255, 0.5 * (1 - seg(t, 0.3, 0.85))];
      break;
    }
  }
  return p;
}

/**
 * Render frames. Returns [{ c, bb, cx }] for composeSheet().
 * opts: { frames, intensity (0.3..2), facing: 1 right / -1 left }
 */
export function renderProcedural(charCanvas, id, { frames = 16, intensity = 1, facing = 1, frameSize = 256 } = {}) {
  const meta = PROCEDURAL_MAP[id];
  // render a bit above the output size (HD Maks: the original resolution, up to 1400px tall)
  const maxH = frameSize ? Math.max(360, frameSize * 1.15) : 1400;
  const s = Math.min(1, maxH / charCanvas.height);
  const src = canvas(charCanvas.width * s, charCanvas.height * s);
  const sg = src.getContext('2d');
  sg.imageSmoothingQuality = 'high';
  sg.drawImage(charCanvas, 0, 0, src.width, src.height);
  const w = src.width, h = src.height;
  const W = Math.ceil(Math.max(w * 1.6, h * 2.3)), H = Math.ceil(h * 1.75);
  const feetX = W / 2, feetY = H - Math.ceil(h * 0.06);
  const tmp = canvas(W, H);
  const tg = tmp.getContext('2d', { willReadFrequently: true });

  const out = [];
  for (let i = 0; i < frames; i++) {
    const t = meta.loop ? i / frames : i / Math.max(1, frames - 1);
    const p = pose(id, t, intensity);
    tg.setTransform(1, 0, 0, 1, 0, 0);
    tg.clearRect(0, 0, W, H);
    tg.globalAlpha = p.alpha;
    // pivot at the feet: translate, rotate (mirrored for left-facing), then draw rows relative to the feet
    tg.setTransform(1, 0, 0, 1, feetX + p.dx * h * facing, feetY - p.lift * h);
    tg.rotate(p.rot * facing);
    const rowH = Math.max(1, p.sy);
    const startRow = Math.floor(h * (1 - p.reveal));
    for (let y = startRow; y < h; y++) {
      const hn = 1 - y / h;
      const off = p.sway ? p.sway(hn) * h * facing : 0;
      const yd = -(h - y) * p.sy;
      tg.drawImage(src, 0, y, w, 1, -(w * p.sx) / 2 + off, yd, w * p.sx, rowH + 0.6);
    }
    if (p.reveal < 1) {
      // glowing ground line while spawning
      tg.globalCompositeOperation = 'source-over';
      tg.fillStyle = `rgba(255,255,255,${0.8 * (1 - p.reveal)})`;
      tg.fillRect(-w * 0.45, -2, w * 0.9, 3);
    }
    if (p.tint) {
      tg.setTransform(1, 0, 0, 1, 0, 0);
      tg.globalCompositeOperation = 'source-atop';
      tg.fillStyle = `rgba(${p.tint[0]},${p.tint[1]},${p.tint[2]},${p.tint[3]})`;
      tg.fillRect(0, 0, W, H);
    }
    tg.globalCompositeOperation = 'source-over';
    tg.globalAlpha = 1;
    tg.setTransform(1, 0, 0, 1, 0, 0);

    const { data } = tg.getImageData(0, 0, W, H);
    const c = tmp;
    out.push(cropFrame(c, alphaBBox(data, W, H, 16), feetX));
  }
  return out;
}

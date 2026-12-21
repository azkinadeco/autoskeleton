// Game-engine export formats built from a sprite sheet + its meta.
// meta = { cols, rows, frameSize, count, pivot:{x,y} }

import { sliceSheet, relayout } from '../pipeline/sheet.js';
import { canvasToBlob, canvas } from '../pipeline/image.js';
import { encodeGifAsync } from './gif.js';
import { encodeApng, encodeWebpAnim } from './anim.js';

const pad = (i) => String(i).padStart(3, '0');

/** TexturePacker "JSON Hash" — loads directly in Phaser 3, PixiJS, Cocos, Defold importers. */
export function atlasJson(name, meta, { fps, loop, image }) {
  const frames = {};
  const fs = meta.frameSize;
  for (let i = 0; i < meta.count; i++) {
    frames[`${name}_${pad(i)}`] = {
      frame: { x: (i % meta.cols) * fs, y: Math.floor(i / meta.cols) * fs, w: fs, h: fs },
      rotated: false,
      trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w: fs, h: fs },
      sourceSize: { w: fs, h: fs },
      pivot: meta.pivot,
      duration: Math.round(1000 / fps),
    };
  }
  return {
    frames,
    animations: { [name]: Object.keys(frames) },
    meta: {
      app: 'Auto Skeleton',
      version: '2.0',
      image,
      format: 'RGBA8888',
      size: { w: meta.cols * fs, h: meta.rows * fs },
      scale: '1',
      frame_size: fs,
      columns: meta.cols,
      rows: meta.rows,
      frame_count: meta.count,
      fps,
      loop,
      pivot: meta.pivot,
      frameTags: [{ name, from: 0, to: meta.count - 1, direction: 'forward' }],
    },
  };
}

/** Godot 4 SpriteFrames resource (drop next to the PNG, assign to an AnimatedSprite2D). */
export function godotTres(name, meta, { fps, loop, image }) {
  const fs = meta.frameSize;
  const lines = [`[gd_resource type="SpriteFrames" load_steps=${meta.count + 2} format=3]`, '', `[ext_resource type="Texture2D" path="res://${image}" id="1_sheet"]`, ''];
  for (let i = 0; i < meta.count; i++) {
    lines.push(`[sub_resource type="AtlasTexture" id="f${i}"]`, 'atlas = ExtResource("1_sheet")', `region = Rect2(${(i % meta.cols) * fs}, ${Math.floor(i / meta.cols) * fs}, ${fs}, ${fs})`, '');
  }
  const frames = Array.from({ length: meta.count }, (_, i) => `{\n"duration": 1.0,\n"texture": SubResource("f${i}")\n}`).join(', ');
  lines.push('[resource]', `animations = [{\n"frames": [${frames}],\n"loop": ${loop},\n"name": &"${name}",\n"speed": ${fps.toFixed(1)}\n}]`, '');
  return lines.join('\n');
}

export function engineReadme(name, meta, { fps, loop }) {
  const fs = meta.frameSize;
  return `${name} — sprite sheet dari Auto Skeleton
==========================================
Frame        : ${meta.count} frame, ${fs}x${fs} px, grid ${meta.cols} kolom x ${meta.rows} baris
FPS          : ${fps}   Loop: ${loop ? 'ya' : 'tidak (sekali main)'}
Pivot (kaki) : x=${meta.pivot.x}, y=${meta.pivot.y} (pecahan dari ukuran sel)
Arah         : karakter menghadap sesuai video; untuk arah sebaliknya cukup flip X di engine.

Unity      : Import ${name}.png -> Sprite Mode: Multiple -> Sprite Editor -> Slice: Grid By Cell Size ${fs}x${fs}
             -> Pivot: Custom (${meta.pivot.x}, ${(1 - meta.pivot.y).toFixed(4)}). Pilih semua sprite, drag ke Scene = Animation clip.
Godot 4    : Taruh ${name}.png + ${name}.tres di folder project (res://). AnimatedSprite2D -> Sprite Frames -> Load ${name}.tres.
             (Edit path di .tres jika PNG ada di subfolder.)
Phaser 3   : this.load.atlas('${name}', '${name}.png', '${name}.json');
             this.anims.create({ key: '${name}', frames: this.anims.generateFrameNames('${name}', { prefix: '${name}_', start: 0, end: ${meta.count - 1}, zeroPad: 3 }), frameRate: ${fps}, repeat: ${loop ? -1 : 0} });
PixiJS     : const sheet = await PIXI.Assets.load('${name}.json'); new PIXI.AnimatedSprite(sheet.animations['${name}']);
GameMaker  : Import ${name}_strip${meta.count}.png (nama "_stripN" otomatis dipotong jadi ${meta.count} frame).
Construct/RPG Maker/lainnya: pakai PNG grid, ukuran sel ${fs}x${fs}.
`;
}

/** Mirror every frame horizontally in place (character faces the other way); pivot x is mirrored too. */
export function mirrorSheet(sheet, meta) {
  const fs = meta.frameSize;
  const c = canvas(sheet.width, sheet.height);
  const g = c.getContext('2d');
  for (let i = 0; i < meta.count; i++) {
    const x = (i % meta.cols) * fs, y = Math.floor(i / meta.cols) * fs;
    g.setTransform(-1, 0, 0, 1, 2 * x + fs, 0);
    g.drawImage(sheet, x, y, fs, fs, x, y, fs, fs);
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  const pivot = meta.pivot ? { ...meta.pivot, x: +(1 - meta.pivot.x).toFixed(4) } : meta.pivot;
  return { sheet: c, meta: { ...meta, pivot } };
}

/** Sheet -> frame canvases at `scale` (smooth upscale in 2x steps), optionally flattened onto a colour. */
function sheetFrames(sheet, meta, scale = 1, background = null) {
  const S = Math.round(meta.frameSize * scale);
  return sliceSheet(sheet, meta).map((c) => {
    let src = c;
    while (src.width < S) {
      const n = Math.min(S, src.width * 2);
      const t = canvas(n, n), g = t.getContext('2d', { willReadFrequently: true });
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      g.drawImage(src, 0, 0, n, n);
      src = t;
    }
    if (background) {
      const t = canvas(S, S), g = t.getContext('2d', { willReadFrequently: true });
      g.fillStyle = background; g.fillRect(0, 0, S, S); g.drawImage(src, 0, 0);
      src = t;
    }
    return src;
  });
}

/**
 * Sheet -> animated GIF (256 colours/frame, 1-bit alpha — most compatible).
 * opts: background (null = transparent | '#rrggbb'), matte, dither (0..1), scale, onProgress.
 */
export async function sheetToGif(sheet, meta, fps, opts = {}) {
  if (typeof opts === 'string' || opts === null) opts = { background: opts };
  const { scale = 1, ...enc } = opts;
  const frames = sheetFrames(sheet, meta, scale).map((c) => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height));
  return encodeGifAsync(frames, { fps, dither: 0.6, ...enc });
}

/** Sheet -> APNG (lossless, full colour + soft alpha) or animated WebP. format: 'apng' | 'webp'. */
export async function sheetToAnimated(sheet, meta, fps, { format = 'apng', scale = 1, background = null, quality = 1, onProgress } = {}) {
  const frames = sheetFrames(sheet, meta, scale, background);
  return format === 'webp' ? encodeWebpAnim(frames, { fps, quality, onProgress }) : encodeApng(frames, { fps, onProgress });
}

/** All files for one animation (used by the per-animation ZIP and the character "Download All"). */
function ensureCanvas(src) {
  if (src instanceof HTMLCanvasElement) return src;
  const c = canvas(src.width, src.height);
  c.getContext('2d').drawImage(src, 0, 0);
  return c;
}

export async function animationFiles(name, sheetSrc, meta, { fps, loop, folder = '', includeGif = true, videoBlob = null }) {
  const sheet = ensureCanvas(sheetSrc);
  const p = folder ? folder + '/' : '';
  const image = `${name}.png`;
  const strip = relayout(sheet, meta, 'strip');
  const files = [
    { name: p + image, data: await canvasToBlob(sheet) },
    { name: p + `${name}.json`, data: JSON.stringify(atlasJson(name, meta, { fps, loop, image }), null, 2) },
    { name: p + `${name}.tres`, data: godotTres(name, meta, { fps, loop, image }) },
    { name: p + `${name}_strip${meta.count}.png`, data: await canvasToBlob(strip.sheet) },
    { name: p + 'README.txt', data: engineReadme(name, meta, { fps, loop }) },
  ];
  const frames = sliceSheet(sheet, meta);
  for (let i = 0; i < frames.length; i++) files.push({ name: p + `frames/${name}_${pad(i)}.png`, data: await canvasToBlob(frames[i]) });
  if (includeGif) files.push({ name: p + `${name}.gif`, data: await sheetToGif(sheet, meta, fps) });
  if (videoBlob) files.push({ name: p + `${name}_source.${(videoBlob.type.split('/')[1] || 'mp4').replace('quicktime', 'mov')}`, data: videoBlob });
  return files;
}

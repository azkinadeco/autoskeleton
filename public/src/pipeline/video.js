// Frame source abstraction over <video> (mp4/webm/mov) and ImageDecoder (animated gif/webp).
// source = { duration, width, height, frameAt(t, maxSide) -> Promise<canvas>, close() }

import { canvas } from './image.js';

export async function openSource(blob) {
  const type = blob.type || '';
  if (/gif|webp|png|apng/.test(type)) return openAnimatedImage(blob);
  return openVideo(blob);
}

async function openVideo(blob) {
  const url = URL.createObjectURL(blob);
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  v.src = url;
  await new Promise((res, rej) => {
    v.onloadeddata = res;
    v.onerror = () => rej(new Error('Video tidak bisa dibaca browser ini (format/codec tidak didukung).'));
  });
  // Files without a seek index (screen recordings, MediaRecorder webm) report Infinity and
  // return the same frame for every seek — capture them by playing through instead.
  if (!isFinite(v.duration) || v.seekable.length === 0) {
    const frames = await captureByPlayback(v);
    v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url);
    return framesSource(frames);
  }
  const duration = v.duration;
  let chain = Promise.resolve();
  const seekTo = (t) => new Promise((resolve) => {
    const target = Math.min(Math.max(0, t), Math.max(0, duration - 0.001));
    if (Math.abs(v.currentTime - target) < 1e-4 && v.readyState >= 2) return resolve();
    const done = () => { v.removeEventListener('seeked', done); resolve(); };
    v.addEventListener('seeked', done);
    v.currentTime = target;
  });
  return {
    kind: 'video',
    duration,
    width: v.videoWidth,
    height: v.videoHeight,
    frameAt(t, maxSide = 720) {
      // serialise seeks: concurrent seeking on one element returns wrong frames
      const p = chain.then(async () => {
        await seekTo(t);
        const s = Math.min(1, maxSide / Math.max(v.videoWidth, v.videoHeight));
        const c = canvas(v.videoWidth * s, v.videoHeight * s);
        const g = c.getContext('2d', { willReadFrequently: true });
        g.imageSmoothingQuality = 'high';
        g.drawImage(v, 0, 0, c.width, c.height);
        return c;
      });
      chain = p.catch(() => {});
      return p;
    },
    close() { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); },
  };
}

async function openAnimatedImage(blob) {
  if (!('ImageDecoder' in window)) {
    throw new Error('Browser ini tidak bisa membaca GIF/WebP animasi. Pakai Chrome/Edge terbaru, atau upload MP4/WebM.');
  }
  const dec = new ImageDecoder({ data: await blob.arrayBuffer(), type: blob.type });
  await dec.tracks.ready;
  const count = dec.tracks.selectedTrack.frameCount;
  const frames = [];
  let t = 0;
  for (let i = 0; i < count; i++) {
    const { image } = await dec.decode({ frameIndex: i });
    const c = canvas(image.displayWidth, image.displayHeight);
    c.getContext('2d').drawImage(image, 0, 0);
    const dur = (image.duration || 100000) / 1e6;
    frames.push({ t, c });
    t += dur;
    image.close();
  }
  dec.close();
  return framesSource(frames, t);
}

async function captureByPlayback(v, maxSide = 720) {
  const frames = [];
  const s = Math.min(1, maxSide / Math.max(v.videoWidth, v.videoHeight));
  const grab = (t) => {
    const c = canvas(v.videoWidth * s, v.videoHeight * s);
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    frames.push({ t, c });
  };
  v.loop = false;
  v.currentTime = 0;
  await new Promise((done, fail) => {
    const t0 = performance.now();
    const onFrame = (_, meta) => {
      grab(meta.mediaTime ?? v.currentTime);
      if (frames.length > 600 || performance.now() - t0 > 60000) { v.pause(); return done(); }
      if (!v.ended) v.requestVideoFrameCallback(onFrame);
    };
    if ('requestVideoFrameCallback' in v) v.requestVideoFrameCallback(onFrame);
    else {
      const iv = setInterval(() => { grab(v.currentTime); if (v.ended) clearInterval(iv); }, 1000 / 24);
    }
    v.onended = () => setTimeout(done, 50);
    v.play().catch(fail);
  });
  if (!frames.length) throw new Error('Tidak ada frame yang bisa dibaca dari video ini.');
  return frames;
}

function framesSource(frames, total) {
  const duration = total || (frames.length > 1 ? frames[frames.length - 1].t + (frames[1].t - frames[0].t) : 1) || 1;
  return {
    kind: 'frames',
    duration,
    width: frames[0].c.width,
    height: frames[0].c.height,
    async frameAt(time, maxSide = 720) {
      let f = frames[0];
      for (const fr of frames) { if (fr.t <= time + 1e-6) f = fr; else break; }
      const s = Math.min(1, maxSide / Math.max(f.c.width, f.c.height));
      const c = canvas(f.c.width * s, f.c.height * s);
      const g = c.getContext('2d', { willReadFrequently: true });
      g.imageSmoothingQuality = 'high';
      g.drawImage(f.c, 0, 0, c.width, c.height);
      return c;
    },
    close() {},
  };
}

/**
 * Low-res analysis pass: thumbnails + motion energy + similarity to the first frame.
 * Returns { times[], thumbs[], energy[], simToFirst[] }
 */
export async function analyse(source, samples = 48, onProgress = () => {}) {
  const times = [], thumbs = [], grays = [];
  const n = Math.max(8, Math.min(samples, Math.round(source.duration * 16)));
  for (let i = 0; i < n; i++) {
    const t = (source.duration * i) / (n - 1);
    const c = await source.frameAt(t, 96);
    times.push(t);
    thumbs.push(c);
    const { data } = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height);
    const gray = new Float32Array(c.width * c.height);
    for (let p = 0; p < gray.length; p++) gray[p] = (data[p * 4] * 0.3 + data[p * 4 + 1] * 0.59 + data[p * 4 + 2] * 0.11);
    grays.push(gray);
    onProgress((i + 1) / n);
  }
  const diff = (a, b) => { let s = 0; for (let p = 0; p < a.length; p++) s += Math.abs(a[p] - b[p]); return s / a.length; };
  const energy = grays.map((g, i) => (i === 0 ? 0 : diff(g, grays[i - 1])));
  energy[0] = energy[1] || 0;
  const simToFirst = grays.map((g) => diff(g, grays[0]));
  return { times, thumbs, energy, simToFirst };
}

/** One-shot: keep only the part of the clip that moves. Returns [start, end] as fractions 0..1. */
export function autoTrimRange(an, pad = 1) {
  const e = an.energy;
  const max = Math.max(...e);
  if (max < 0.6) return [0, 1];
  const thr = Math.max(0.5, max * 0.12);
  let s = e.findIndex((v) => v > thr);
  let en = e.length - 1 - [...e].reverse().findIndex((v) => v > thr);
  s = Math.max(0, s - 1 - pad);
  en = Math.min(e.length - 1, en + pad);
  if (en - s < 4) return [0, 1];
  const d = an.times[an.times.length - 1] || 1;
  return [an.times[s] / d, an.times[en] / d];
}

/** Loop: find the frame in the second half of the clip that best matches the first one. */
export function findLoopEnd(an) {
  const n = an.simToFirst.length;
  let best = n - 1, bestV = Infinity;
  for (let i = Math.floor(n * 0.4); i < n; i++) {
    if (an.simToFirst[i] < bestV) { bestV = an.simToFirst[i]; best = i; }
  }
  const d = an.times[n - 1] || 1;
  return an.times[best] / d;
}

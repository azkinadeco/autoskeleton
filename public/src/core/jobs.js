// Generation + processing jobs. State lives in IndexedDB so a page reload resumes polling.
// status: queued -> generating -> downloading -> processing -> ready | error

import * as db from './db.js';
import { currentModel, getSettings, falSubmit, falWait, findMediaUrl, fetchBlob } from './providers.js';
import { NEGATIVE_PROMPT } from './actions.js';
import { openSource, analyse, autoTrimRange, findLoopEnd } from '../pipeline/video.js';
import { DEFAULT_SETTINGS, extractFrames, composeSheet } from '../pipeline/sheet.js';
import { keySheet, detectPoses, alignPoses, sequence, stitchPoseImages } from '../pipeline/poses.js';
import { renderProcedural, PROCEDURAL_MAP } from '../pipeline/procedural.js';
import { blobToCanvas, blobToDataUrl, canvasToBlob } from '../pipeline/image.js';

const running = new Set();
const progress = new Map(); // animId -> text (not persisted)
export const getProgress = (id) => progress.get(id);
function setProgress(anim, text) {
  progress.set(anim.id, text);
  window.dispatchEvent(new CustomEvent('job-progress', { detail: { id: anim.id, text } }));
}

export function newAnimation(char, spec) {
  return {
    id: db.uid(),
    charId: char.id,
    kind: spec.kind,
    name: spec.name,
    prompt: spec.prompt,
    loop: !!spec.loop,
    status: 'queued',
    createdAt: Date.now(),
    settings: { ...DEFAULT_SETTINGS, ...(spec.settings || {}) },
  };
}

/** Queue generations for several actions at once. */
export async function generate(char, specs) {
  const model = currentModel();
  const created = [];
  for (const spec of specs) {
    const a = newAnimation(char, spec);
    a.model = model.id;
    a.endpoint = model.endpoint;
    a.useEndFrame = a.loop && model.endFrame;
    await db.putAnimation(a);
    created.push(a);
  }
  for (const a of created) run(a.id);
  return created;
}

/** Re-generate an existing animation (new video, same action). */
export async function redo(anim) {
  const model = currentModel();
  Object.assign(anim, { status: 'queued', error: null, requestId: null, statusUrl: null, responseUrl: null, model: model.id, endpoint: model.endpoint, useEndFrame: anim.loop && model.endFrame, autoRangeDone: false });
  await db.putAnimation(anim);
  run(anim.id);
}

/** Import a video the user generated elsewhere (free path). */
export async function importVideo(char, spec, videoBlob) {
  const a = newAnimation(char, spec);
  a.model = 'import';
  a.videoBlob = videoBlob;
  a.status = 'processing';
  await db.putAnimation(a);
  run(a.id);
  return a;
}

/** FREE path without video: a picture with several poses made in any image AI app. */
export async function importPoses(char, spec, imageBlob, { wait = false } = {}) {
  const a = newAnimation(char, spec);
  a.source = 'poses';
  a.model = 'poses';
  // several images = parts of one animation (in order) -> stitched into one source image
  const blobs = Array.isArray(imageBlob) ? imageBlob : [imageBlob];
  a.sourceBlob = blobs.length === 1 ? blobs[0]
    : await canvasToBlob(stitchPoseImages(await Promise.all(blobs.map((b) => blobToCanvas(b, 4096)))));
  a.partCount = blobs.length;
  a.settings = { ...a.settings, fps: 8, segMode: 'auto', segCols: 4, segRows: 1, excluded: [], pingpong: false, hold: 1, holes: true };
  a.status = 'processing';
  await db.putAnimation(a);
  if (wait) {
    await run(a.id);
    const done = await db.getAnimation(a.id);
    if (done.status !== 'ready') throw new Error(done.error || 'Gagal memproses gambar pose.');
    return done;
  }
  run(a.id);
  return a;
}

/** FREE & offline: procedural motion from the character image itself. */
export async function createProcedural(char, ids, { intensity = 1, frameSize = 256 } = {}) {
  const out = [];
  for (const id of ids) {
    const p = PROCEDURAL_MAP[id];
    const a = newAnimation(char, { kind: id, name: p.name, loop: p.loop, prompt: '' });
    a.source = 'procedural';
    a.model = 'local';
    a.settings = { ...a.settings, frameCount: p.frames, frameSize, intensity, facing: 1, sharpen: 'none', fps: 12 };
    a.status = 'processing';
    await db.putAnimation(a);
    out.push(a);
  }
  for (const a of out) await run(a.id);
  return out;
}

export async function resumeAll() {
  const all = await db.listAnimations();
  for (const a of all) {
    if (a.status === 'ready' || a.status === 'error') continue;
    if (a.status === 'queued' && !a.requestId) {
      // submission was interrupted before fal.ai accepted it — do not resubmit silently (it costs money)
      a.status = 'error';
      a.error = 'Pengiriman terputus sebelum diterima fal.ai. Klik "Ulangi".';
      await db.putAnimation(a);
      continue;
    }
    run(a.id);
  }
}

export async function run(id) {
  if (running.has(id)) return;
  running.add(id);
  let anim = await db.getAnimation(id);
  try {
    if (!anim) return;
    const char = await db.getCharacter(anim.charId);
    if (!char) throw new Error('Karakter sudah dihapus.');

    const aiVideo = !anim.source || anim.source === 'video';
    if (aiVideo && !anim.videoBlob && !anim.requestId) {
      setProgress(anim, 'Mengirim ke AI…');
      const model = currentModel();
      const s = getSettings();
      const image = await blobToDataUrl(char.startBlob);
      const input = model.input({ prompt: anim.prompt, image, end: anim.useEndFrame ? image : null, negative: NEGATIVE_PROMPT }, s);
      const job = await falSubmit(anim.endpoint || model.endpoint, input);
      Object.assign(anim, job, { status: 'generating', submittedAt: Date.now() });
      await db.putAnimation(anim);
    }

    if (aiVideo && !anim.videoBlob) {
      setProgress(anim, 'Menunggu antrean AI…');
      const result = await falWait(anim, { onStatus: (t) => setProgress(anim, t) });
      const url = findMediaUrl(result, 'video');
      if (!url) throw new Error('Model tidak mengembalikan video. Respons: ' + JSON.stringify(result).slice(0, 200));
      anim.status = 'downloading';
      anim.videoUrl = url;
      await db.putAnimation(anim);
      setProgress(anim, 'Mengunduh video…');
      anim.videoBlob = await fetchBlob(url);
      anim.status = 'processing';
      await db.putAnimation(anim);
    }

    await processAnimation(anim, (t) => setProgress(anim, t));
  } catch (e) {
    console.error(e);
    if (anim) {
      anim.status = 'error';
      anim.error = e.message || String(e);
      await db.putAnimation(anim);
    }
  } finally {
    running.delete(id);
    progress.delete(id);
  }
}

async function finish(anim, frames) {
  if (!frames.length) throw new Error('Tidak ada frame yang tersisa.');
  const out = composeSheet(frames, anim.settings);
  anim.sheetBlob = await canvasToBlob(out.sheet);
  anim.meta = { cols: out.cols, rows: out.rows, frameSize: out.frameSize, count: out.count, pivot: out.pivot };
  anim.status = 'ready';
  anim.error = null;
  await db.putAnimation(anim);
  return { anim, sheet: out.sheet };
}

/** Any source -> sheet with the animation's settings (saved). */
export async function processAnimation(anim, onStatus = () => {}) {
  const frames = await renderFrames(anim, anim.settings, onStatus);
  return finish(anim, frames);
}

/**
 * Render frames from the stored source with the given settings, without saving anything.
 * Used by processing (saved) and by HD exports (frameSize 0 = native resolution of the source).
 */
export async function renderFrames(anim, st, onStatus = () => {}) {
  if (anim.source === 'poses') {
    onStatus('Mendeteksi pose…');
    const keyed = keySheet(await blobToCanvas(anim.sourceBlob, 16384), { tolerance: st.tolerance, holes: st.holes });
    const boxes = detectPoses(keyed, { mode: st.segMode, cols: st.segCols, rows: st.segRows });
    if (!boxes.length) throw new Error('Tidak ada pose terdeteksi. Cek background gambar atau turunkan Toleransi BG.');
    anim.poseCount = boxes.length;
    return sequence(alignPoses(keyed, boxes), st);
  }
  if (anim.source === 'procedural') {
    onStatus('Membuat animasi…');
    const char = await db.getCharacter(anim.charId);
    return renderProcedural(await blobToCanvas(char.imageBlob, 2048), anim.kind, { frames: st.frameCount, intensity: st.intensity, facing: st.facing, frameSize: st.frameSize });
  }
  const source = await openSource(anim.videoBlob);
  try {
    if (!anim.autoRangeDone) {
      onStatus('Menganalisis gerakan…');
      const an = await analyse(source, 48);
      let range = [0, 1];
      if (!anim.loop) range = autoTrimRange(an);
      else if (!anim.useEndFrame) range = [0, findLoopEnd(an)];
      anim.settings.range = range;
      anim.autoRangeDone = true;
      anim.duration = source.duration;
      st = { ...st, range };
    }
    return await extractFrames(source, st, anim.loop, (p, t) => onStatus(`${t} (${Math.round(p * 100)}%)`));
  } finally {
    source.close();
  }
}

/**
 * Full-quality render for export: native resolution of the source (HD Maks), no sharpening halos,
 * independent of the preview quality chosen in the editor. Returns { sheet, meta }.
 */
export async function renderHD(anim, onStatus = () => {}) {
  const st = { ...anim.settings, frameSize: 0, pixelArt: false };
  const frames = await renderFrames(anim, st, onStatus);
  if (!frames.length) throw new Error('Tidak ada frame yang tersisa.');
  onStatus('Menyusun frame HD…');
  const out = composeSheet(frames, st);
  return { sheet: out.sheet, meta: { cols: out.cols, rows: out.rows, frameSize: out.frameSize, count: out.count, pivot: out.pivot } };
}

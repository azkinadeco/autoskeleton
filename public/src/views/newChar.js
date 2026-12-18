// "Prepare character" dialog: background removal, facing, name -> saves a character record.

import { h, modal, toast, slider, toggle } from '../ui/dom.js';
import * as db from '../core/db.js';
import * as jobs from '../core/jobs.js';
import { ACTIONS } from '../core/actions.js';
import { keySheet, detectPoses, stitchPoseImages } from '../pipeline/poses.js';
import { hasKey, aiRemoveBackground, aiCreateCharacter } from '../core/providers.js';
import {
  canvas, blobToCanvas, canvasToBlob, blobToDataUrl, hasTransparentBorder, removeBackgroundLocal, trimCanvas,
  flipCanvas, chooseKeyColor, buildStartFrame, KEY_COLORS,
} from '../pipeline/image.js';

/** Save a ready (transparent) canvas as a character. */
export async function saveCharacter(name, cv, source = 'upload') {
  const trimmed = trimCanvas(cv, 4);
  const keyColor = chooseKeyColor(trimmed);
  const start = buildStartFrame(trimmed, { keyColor });
  const c = {
    id: db.uid(),
    name: name || 'Karakter',
    createdAt: Date.now(),
    source,
    keyColor,
    imageBlob: await canvasToBlob(trimmed),
    startBlob: await canvasToBlob(start, 'image/jpeg', 0.93),
  };
  await db.putCharacter(c);
  return c;
}

/** Rebuild the start frame after edits (flip, size). */
export async function rebuildStart(char, cv, fill = 0.56) {
  char.keyColor = chooseKeyColor(cv);
  char.imageBlob = await canvasToBlob(cv);
  char.startBlob = await canvasToBlob(buildStartFrame(cv, { keyColor: char.keyColor, fill }), 'image/jpeg', 0.93);
  char.fill = fill;
  await db.putCharacter(char);
}

export async function openPrepare(blob, defaultName = 'Karakter') {
  const original = await blobToCanvas(blob, 2048); // keep HD uploads sharp
  const transparent = hasTransparentBorder(original);
  const state = { removeBg: !transparent, tolerance: 0.5, flipped: false, aiCanvas: null };

  const m = modal('Siapkan Karakter', { wide: true });
  const preview = h('canvas', { class: 'checker prep-canvas' });
  const nameIn = h('input', { value: defaultName, maxlength: 40, 'aria-label': 'Nama karakter' });
  const busy = h('span', { class: 'hint' });

  const result = () => {
    let cv = state.aiCanvas || (state.removeBg ? removeBackgroundLocal(original, state.tolerance) : original);
    if (state.flipped) cv = flipCanvas(cv);
    return cv;
  };
  const draw = () => {
    const cv = result();
    preview.width = cv.width;
    preview.height = cv.height;
    preview.getContext('2d').drawImage(cv, 0, 0);
  };

  const tolSlider = slider({ label: 'Toleransi background', min: 0, max: 1, step: 0.05, value: state.tolerance, format: (v) => Math.round(v * 100) + '%', onInput: (v, done) => { state.tolerance = v; if (done) draw(); } });
  const aiBtn = h('button', {
    class: 'btn btn-sm', type: 'button', disabled: !hasKey(),
    title: hasKey() ? 'BiRefNet di fal.ai (±$0.01)' : 'Butuh API key fal.ai',
    onclick: async () => {
      aiBtn.disabled = true;
      busy.textContent = 'AI menghapus background…';
      try {
        const out = await aiRemoveBackground(await blobToDataUrl(blob), (t) => { busy.textContent = t; });
        state.aiCanvas = await blobToCanvas(out, 2048);
        busy.textContent = 'Background dihapus dengan AI.';
        draw();
      } catch (e) { toast(e.message, 'error', 6000); busy.textContent = ''; }
      aiBtn.disabled = false;
    },
  }, 'Hapus BG dengan AI');

  m.body.append(h('div', { class: 'prep' },
    h('div', { class: 'prep-preview' }, preview),
    h('div', { class: 'stack' },
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Nama'), nameIn),
      toggle({ label: 'Hapus background (lokal, instan)', checked: state.removeBg, onChange: (v) => { state.removeBg = v; state.aiCanvas = null; draw(); } }),
      tolSlider,
      h('div', { class: 'row gap wrap' }, aiBtn,
        h('button', { class: 'btn btn-sm', type: 'button', onclick: () => { state.flipped = !state.flipped; draw(); } }, '⇋ Balik arah')),
      busy,
      h('p', { class: 'hint' }, 'Tips hasil terbaik: satu karakter, seluruh badan terlihat (kepala sampai kaki), pose berdiri netral, background polos. Untuk side-scroller, karakter sebaiknya menghadap kanan.'),
      h('div', { class: 'row end gap' },
        h('button', { class: 'btn', onclick: () => m.close() }, 'Batal'),
        h('button', {
          class: 'btn btn-primary',
          onclick: async (e) => {
            e.target.disabled = true;
            try {
              const c = await saveCharacter(nameIn.value.trim(), result());
              m.close();
              location.hash = `#/c/${c.id}`;
            } catch (err) { toast(err.message, 'error'); e.target.disabled = false; }
          },
        }, 'Simpan & Animasikan →')))));
  draw();
}

export function openCreateFromText() {
  const m = modal('Buat Karakter dari Teks (AI)');
  const desc = h('textarea', { rows: 3, placeholder: 'mis. ksatria wanita chibi berambut merah, armor ungu gelap, pedang kristal pink dan perisai besar' });
  const status = h('span', { class: 'hint' });
  const go = h('button', {
    class: 'btn btn-primary',
    onclick: async () => {
      if (!desc.value.trim()) return;
      go.disabled = true;
      try {
        const blob = await aiCreateCharacter(desc.value.trim(), (t) => { status.textContent = t; });
        m.close();
        openPrepare(blob, desc.value.trim().split(/[,.]/)[0].slice(0, 30));
      } catch (e) { toast(e.message, 'error', 6000); status.textContent = ''; go.disabled = false; }
    },
  }, 'Buat Karakter (±$0.003)');
  m.body.append(h('div', { class: 'stack' },
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Deskripsi karakter'), desc),
    h('p', { class: 'hint' }, 'Memakai FLUX schnell di fal.ai. Hasil berupa karakter full body di background putih, lalu kamu bisa hapus background-nya.'),
    status,
    h('div', { class: 'row end gap' }, h('button', { class: 'btn', onclick: () => m.close() }, 'Batal'), go)));
  if (!hasKey()) { go.disabled = true; status.textContent = 'Butuh API key fal.ai — buka Pengaturan (⚙).'; }
}

export { KEY_COLORS };

/** Guess the action from a file name like "axe sprite attack.jpeg" -> Attack. */
export function guessAction(filename) {
  const f = String(filename || '').toLowerCase();
  const alias = { bazooka: 'bazooka', bazoka: 'bazooka', rocket: 'bazooka', roket: 'bazooka', shotgun: 'shotgun_blast', sniper: 'sniper_shot', rifle: 'rifle_burst', senapan: 'rifle_burst', pistol: 'pistol_shot', crossbow: 'crossbow', bow: 'bow_shot', panah: 'bow_shot', fireball: 'staff_fireball', staff: 'staff_fireball', lightning: 'staff_lightning', petir: 'staff_lightning', ki: 'ki_blast', reload: 'gun_reload', shoot: 'shoot', tembak: 'shoot', serang: 'attack', attack: 'attack', slash: 'attack', idle: 'idle', diam: 'idle', walk: 'walk', jalan: 'walk', run: 'run', lari: 'run', jump: 'jump', lompat: 'jump', cast: 'cast', skill: 'cast', magic: 'cast', hurt: 'hurt', hit: 'hurt', death: 'death', mati: 'death', die: 'death', block: 'block', dash: 'dash', victory: 'victory', menang: 'victory', kick: 'kick', punch: 'punch' };
  for (const [k, id] of Object.entries(alias)) if (f.includes(k)) return ACTIONS.find((a) => a.id === id);
  return null;
}

/**
 * QUICK PATH: a pose sheet made in Gemini/ChatGPT -> character (from the first pose, unless an existing
 * character is given) -> animation in HD -> returns { char, anim }. All offline.
 */
export async function quickFromPoseSheet(fileOrFiles, { charId = null, onStatus = () => {} } = {}) {
  const list = (Array.isArray(fileOrFiles) ? fileOrFiles : [fileOrFiles]).slice().sort((a, b) => a.lastModified - b.lastModified);
  const file = list[0];
  onStatus(list.length > 1 ? `Menggabungkan ${list.length} gambar…` : 'Mendeteksi pose…');
  const src = list.length > 1 ? stitchPoseImages(await Promise.all(list.map((f) => blobToCanvas(f, 4096)))) : await blobToCanvas(file, 4096);
  const keyed = keySheet(src, {});
  const boxes = detectPoses(keyed, {});
  if (!boxes.length) throw new Error('Tidak ada pose terdeteksi. Pastikan background gambar polos (hijau/putih).');
  let char = charId ? await db.getCharacter(charId) : null;
  const base = String(file.name || '').replace(/\.[^.]+$/, '').trim();
  if (!char) {
    onStatus('Membuat karakter dari pose pertama…');
    const b = boxes[0];
    const first = canvas(b.w, b.h);
    first.getContext('2d').drawImage(keyed, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
    const act = guessAction(base);
    const name = (act ? base.replace(new RegExp(act.id, 'i'), '') : base).replace(/sprite|sheet|gemini|generated|image|chatgpt|copilot|dall-?e|[_-]+/gi, ' ').replace(/\b(?=\w*\d)\w{6,}\b/g, ' ').replace(/\s+/g, ' ').trim();
    char = await saveCharacter(name ? (name[0].toUpperCase() + name.slice(1)).slice(0, 30) : 'Karakter', first, 'poses');
  }
  onStatus(`Menyusun ${boxes.length} pose jadi animasi…`);
  const act = guessAction(base);
  const anim = await jobs.importPoses(char, {
    kind: act ? act.id : 'custom', name: act ? act.name : 'Animasi', loop: act ? act.loop : false, prompt: '',
    settings: { frameSize: 0, expected: 0 },
  }, list.length > 1 ? await canvasToBlob(src) : file, { wait: true });
  return { char, anim };
}

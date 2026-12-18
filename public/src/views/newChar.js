// "Prepare character" dialog: background removal, facing, name -> saves a character record.

import { h, modal, toast, slider, toggle } from '../ui/dom.js';
import * as db from '../core/db.js';
import { hasKey, aiRemoveBackground, aiCreateCharacter } from '../core/providers.js';
import {
  blobToCanvas, canvasToBlob, blobToDataUrl, hasTransparentBorder, removeBackgroundLocal, trimCanvas,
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

/**
 * Page 1: Characters Hub (Ultra-light — ZERO canvas, ZERO heavy engine)
 * - Lets user pick Humanoid vs Creature/Bebas (Non-Humanoid) before uploading or animating,
 *   just like AutoSprite's `Humanoid` toggle!
 */

import { PRESET_URLS } from '../utils/presetUrls.js';
import {
  listSavedAssets,
  saveAssetRecord,
  deleteAssetRecord,
  saveWorkspaceState,
  createThumbnailDataUrl,
} from '../ui/assetGallery.js';

let defaultUploadType = 'humanoid'; // 'humanoid' | 'creature'

const PRESETS = [
  {
    key: 'charlotte',
    name: 'Bloody Charlotte',
    tag: 'Humanoid • Pedang',
    img: PRESET_URLS.charlotte,
    viewDirection: 'front',
    characterType: 'humanoid',
    templateId: 'auto_smart',
    renderMode: 'hybrid_mesh',
    pixelArt: false,
  },
  {
    key: 'sven',
    name: 'Sven',
    tag: 'Humanoid • Hero',
    img: PRESET_URLS.sven,
    viewDirection: 'front',
    characterType: 'humanoid',
    templateId: 'front_aetheria',
    renderMode: 'hybrid_mesh',
    pixelArt: false,
  },
  {
    key: 'kali',
    name: 'Kali Samurai',
    tag: 'Humanoid • Hero',
    img: PRESET_URLS.kali,
    viewDirection: 'front',
    characterType: 'humanoid',
    templateId: 'front_aetheria',
    renderMode: 'hybrid_mesh',
    pixelArt: false,
  },
  {
    key: 'ymir',
    name: 'Ymir Queen',
    tag: 'Creature / Boss',
    img: PRESET_URLS.ymir,
    viewDirection: 'front',
    characterType: 'creature',
    templateId: 'creature_simple',
    renderMode: 'hybrid_mesh',
    pixelArt: false,
  },
  {
    key: 'knight',
    name: 'Ksatria 3/4',
    tag: 'Samping • Pixel',
    img: PRESET_URLS.knight,
    viewDirection: 'side_right',
    characterType: 'humanoid',
    templateId: 'knight_34',
    renderMode: 'cutout_layers',
    pixelArt: true,
  },
];

const el = {
  fileInput: document.getElementById('hubFileInput'),
  dropzone: document.getElementById('hubDropzone'),
  btnTypeHumanoid: document.getElementById('btnTypeHumanoid'),
  btnTypeCreature: document.getElementById('btnTypeCreature'),
  savedSection: document.getElementById('savedSection'),
  lblSavedCount: document.getElementById('lblSavedCount'),
  savedGrid: document.getElementById('savedCharGrid'),
  presetGrid: document.getElementById('presetCharGrid'),
};

function setUploadType(type) {
  defaultUploadType = type;
  el.btnTypeHumanoid?.classList.toggle('active', type === 'humanoid');
  el.btnTypeCreature?.classList.toggle('active', type === 'creature');
}
el.btnTypeHumanoid?.addEventListener('click', () => setUploadType('humanoid'));
el.btnTypeCreature?.addEventListener('click', () => setUploadType('creature'));

async function openPreset(preset, targetPage) {
  await saveWorkspaceState({
    sourceType: 'preset',
    presetKey: preset.key,
    name: preset.name.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
    viewDirection: preset.viewDirection,
    characterType: preset.characterType,
    templateId: preset.templateId,
    renderMode: preset.renderMode,
    pixelArt: preset.pixelArt,
    processedDataUrl: null,
    skeleton: null,
    assetId: null,
  });
  location.href = targetPage;
}

async function openSavedAsset(rec, targetPage) {
  await saveWorkspaceState({
    sourceType: 'asset',
    assetId: rec.id,
    name: rec.name,
    rawDataUrl: rec.dataUrl,
    processedDataUrl: rec.processedDataUrl || null,
    viewDirection: rec.viewDirection || 'front',
    characterType: rec.characterType || 'humanoid',
    templateId: rec.templateId || 'auto_smart',
    renderMode: rec.renderMode || 'hybrid_mesh',
    pixelArt: !!rec.pixelArt,
    skeleton: rec.skeleton || null,
  });
  location.href = targetPage;
}

function renderPresets() {
  el.presetGrid.innerHTML = '';
  for (const p of PRESETS) {
    const card = document.createElement('article');
    card.className = 'char-card';
    card.innerHTML = `
      <div class="char-thumb">
        <img src="${p.img}" alt="${p.name}" loading="lazy" />
      </div>
      <div class="char-meta">
        <div class="char-name">${p.name}</div>
        <div class="char-tag">${p.tag}</div>
      </div>
      <div class="char-actions">
        <button class="btn btn-primary btn-sm btn-anim" type="button">Animate</button>
        <button class="btn btn-secondary btn-sm btn-pivot" type="button">Pivot</button>
      </div>
    `;
    card.querySelector('.btn-anim').addEventListener('click', () => openPreset(p, './animate.html'));
    card.querySelector('.btn-pivot').addEventListener('click', () => openPreset(p, './pivot.html'));
    card.querySelector('.char-thumb').addEventListener('click', () => openPreset(p, './animate.html'));
    el.presetGrid.appendChild(card);
  }
}

async function renderSavedAssets() {
  const list = await listSavedAssets();
  el.savedSection.classList.toggle('hidden', list.length === 0);
  el.lblSavedCount.textContent = `${list.length} karakter`;
  el.savedGrid.innerHTML = '';

  for (const rec of list) {
    const card = document.createElement('article');
    card.className = 'char-card';
    const typeLabel = rec.characterType === 'creature' ? 'Creature/Bebas' : 'Humanoid';
    card.innerHTML = `
      <button class="char-del" type="button" title="Hapus karakter" aria-label="Hapus ${rec.name}">✕</button>
      <div class="char-thumb">
        <img src="${rec.thumbUrl || rec.dataUrl}" alt="${rec.name}" loading="lazy" />
      </div>
      <div class="char-meta">
        <div class="char-name">${rec.name}</div>
        <div class="char-tag">${typeLabel} • ${rec.viewDirection || 'front'}</div>
      </div>
      <div class="char-actions">
        <button class="btn btn-primary btn-sm btn-anim" type="button">Animate</button>
        <button class="btn btn-secondary btn-sm btn-pivot" type="button">Pivot</button>
      </div>
    `;
    card.querySelector('.btn-anim').addEventListener('click', () => openSavedAsset(rec, './animate.html'));
    card.querySelector('.btn-pivot').addEventListener('click', () => openSavedAsset(rec, './pivot.html'));
    card.querySelector('.char-thumb').addEventListener('click', () => openSavedAsset(rec, './animate.html'));
    card.querySelector('.char-del').addEventListener('click', async (e) => {
      e.stopPropagation();
      await deleteAssetRecord(rec.id);
      renderSavedAssets();
    });
    el.savedGrid.appendChild(card);
  }
}

function readDataUrl(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = rej;
    r.readAsDataURL(file);
  });
}

function loadImg(src) {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = src;
  });
}

function resizeImageToDataUrl(img, maxDim = 512) {
  let w = img.naturalWidth || img.width;
  let h = img.naturalHeight || img.height;
  if (w > maxDim || h > maxDim) {
    const s = maxDim / Math.max(w, h);
    w = Math.max(1, Math.round(w * s));
    h = Math.max(1, Math.round(h * s));
  }
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(img, 0, 0, w, h);
  return c.toDataURL('image/png');
}

async function handleUpload(fileList) {
  const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
  if (!files.length) return;
  let lastRec = null;
  for (const file of files) {
    try {
      const rawUrl = await readDataUrl(file);
      const img = await loadImg(rawUrl);
      // Downscale huge 3MB+ PNGs to <=512px (~120KB) before storing in IndexedDB!
      const dataUrl = resizeImageToDataUrl(img, 512);
      const rec = {
        id: `asset_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: file.name.replace(/\.[^/.]+$/, ''),
        dataUrl,
        thumbUrl: createThumbnailDataUrl(img, 140),
        viewDirection: 'front',
        characterType: defaultUploadType,
        templateId: defaultUploadType === 'creature' ? 'creature_simple' : 'auto_smart',
        renderMode: 'hybrid_mesh',
        pixelArt: false,
        skeleton: null,
        updatedAt: Date.now(),
      };
      await saveAssetRecord(rec);
      lastRec = rec;
    } catch {}
  }
  await renderSavedAssets();
  if (files.length === 1 && lastRec) {
    openSavedAsset(lastRec, './animate.html');
  }
}

el.fileInput.addEventListener('change', (e) => {
  if (e.target.files?.length) {
    handleUpload(e.target.files);
    e.target.value = '';
  }
});
el.dropzone.addEventListener('click', () => el.fileInput.click());
el.dropzone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.fileInput.click(); } });
el.dropzone.addEventListener('dragover', (e) => { e.preventDefault(); el.dropzone.classList.add('dragover'); });
el.dropzone.addEventListener('dragleave', () => el.dropzone.classList.remove('dragover'));
el.dropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  el.dropzone.classList.remove('dragover');
  if (e.dataTransfer.files?.length) handleUpload(e.dataTransfer.files);
});

renderPresets();
renderSavedAssets();

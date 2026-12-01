/**
 * Page 2: Animate Studio (Hybrid AutoSprite AI + Lazy-Loaded Local Engine)
 * - ZERO local 2D mesh/skinning loaded at startup in AutoSprite AI mode (0ms freeze, 0% idle CPU!).
 * - Live AutoSprite Quota Percentage Meter (0-100% progress bar + remaining credits & Turbo/Pro/Max runs).
 * - Directly plays returned AutoSprite PNG sprite sheets (5×5 / 4×4 / strip) smoothly on stage.
 * - Dynamically imports local 2D engine ONLY if user switches to "Lokal (Gratis)".
 */

import { imageToCanvas, hasTransparency, removeBackground, normalizeCharacterCanvas } from '../utils/imageProcessing.js';
import { PRESET_URLS } from '../utils/presetUrls.js';
import { loadWorkspaceState, saveWorkspaceState, updateWorkspaceSkeleton } from '../ui/assetGallery.js';
import {
  TIER_COST,
  getSavedApiKey,
  setSavedApiKey,
  setQuotaMax,
  checkServerKeyStatus,
  fetchAccountQuota,
  uploadCharacterToAutoSprite,
  generateAutoSpriteAnimation,
  proxiedAssetUrl,
} from '../utils/autospriteApi.js';

const prefersReducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const state = {
  provider: 'autosprite', // 'autosprite' | 'hf_free' | 'spriterrific' | 'spritecook' | 'comfy' | 'local'
  engineMode: 'autosprite', // 'autosprite' (AI sheet player) | 'local' (2D offline)
  charName: 'bloody_charlotte',
  viewDirection: 'front',
  characterType: 'humanoid',
  renderMode: 'hybrid_mesh',
  pixelArt: false,
  workspace: null,
  freeAiMod: null,

  // Base static sprite (used in AutoSprite mode & for upload)
  spriteCanvas: null,

  // AutoSprite AI Sprite Sheet Player state
  hasServerKey: false,
  quota: null,
  asSheetImg: null,
  asCols: 5,
  asRows: 5,
  asFps: 14,
  asFrameIdx: 0,
  asLastTick: 0,
  asResultUrls: null,

  // Lazy-loaded Local 2D Engine state
  localMods: null,
  localReady: false,
  skeleton: null,
  partMap: null,
  partLayers: null,
  mesh: null,

  activeAnim: 'combo',
  playing: !prefersReducedMotion,
  phase: 0,
  speed: 1.0,
  intensity: 1.0,
  squash: 1.0,
  zoom: 1.15,
  showVfx: true,
  showSkeleton: false,
  flipX: false,
  slashColor: '',

  lastFrameKey: '',
  lastFrameIdx: -1,
  rafId: null,
};

const el = {
  charCanvas: document.getElementById('glCanvas'),
  viewportStage: document.getElementById('viewportStage'),
  viewportHint: document.getElementById('viewportHint'),
  backdropSwitcher: document.getElementById('backdropSwitcher'),
  lblActiveChar: document.getElementById('lblActiveChar'),

  // Provider selector & panels
  selProvider: document.getElementById('selProvider'),
  panelAutoSprite: document.getElementById('panelAutoSprite'),
  panelHfFree: document.getElementById('panelHfFree'),
  panelSpriteApi: document.getElementById('panelSpriteApi'),
  panelComfy: document.getElementById('panelComfy'),
  panelLocal: document.getElementById('panelLocal'),

  // HF Free AI UI
  selHfSpace: document.getElementById('selHfSpace'),
  selHfKind: document.getElementById('selHfKind'),
  inpHfPrompt: document.getElementById('inpHfPrompt'),
  inpHfToken: document.getElementById('inpHfToken'),
  btnSaveHfToken: document.getElementById('btnSaveHfToken'),
  btnGenerateHf: document.getElementById('btnGenerateHf'),
  lblHfStatus: document.getElementById('lblHfStatus'),

  // Spriterrific / SpriteCook UI
  lblSpriteApiTitle: document.getElementById('lblSpriteApiTitle'),
  inpExtApiKey: document.getElementById('inpExtApiKey'),
  btnSaveExtKey: document.getElementById('btnSaveExtKey'),
  selExtKind: document.getElementById('selExtKind'),
  inpExtPrompt: document.getElementById('inpExtPrompt'),
  btnGenerateExt: document.getElementById('btnGenerateExt'),
  lblExtStatus: document.getElementById('lblExtStatus'),
  lnkExtSignup: document.getElementById('lnkExtSignup'),

  // ComfyUI UI
  inpComfyUrl: document.getElementById('inpComfyUrl'),
  btnCheckComfy: document.getElementById('btnCheckComfy'),
  lblComfyStatus: document.getElementById('lblComfyStatus'),

  // Quota & AutoSprite AI UI
  topQuotaPill: document.getElementById('topQuotaPill'),
  topQuotaDot: document.getElementById('topQuotaDot'),
  topQuotaText: document.getElementById('topQuotaText'),
  btnRefreshQuota: document.getElementById('btnRefreshQuota'),
  lblQuotaPct: document.getElementById('lblQuotaPct'),
  lblQuotaCredits: document.getElementById('lblQuotaCredits'),
  quotaBarWrap: document.getElementById('quotaBarWrap'),
  quotaBarFill: document.getElementById('quotaBarFill'),
  lblQuotaRuns: document.getElementById('lblQuotaRuns'),
  detApiKey: document.getElementById('detApiKey'),
  inpAsApiKey: document.getElementById('inpAsApiKey'),
  btnSaveAsKey: document.getElementById('btnSaveAsKey'),
  inpQuotaMax: document.getElementById('inpQuotaMax'),
  selAsKind: document.getElementById('selAsKind'),
  inpAsPrompt: document.getElementById('inpAsPrompt'),
  selAsTier: document.getElementById('selAsTier'),
  chkAsHumanoid: document.getElementById('chkAsHumanoid'),
  btnGenerateAs: document.getElementById('btnGenerateAs'),
  lblAsStatus: document.getElementById('lblAsStatus'),
  asResultLinks: document.getElementById('asResultLinks'),
  asSheetControlsCard: document.getElementById('asSheetControlsCard'),
  selAsCols: document.getElementById('selAsCols'),
  selAsRows: document.getElementById('selAsRows'),
  rngAsFps: document.getElementById('rngAsFps'),
  valAsFps: document.getElementById('valAsFps'),

  // Local engine UI
  btnModeHumanoid: document.getElementById('btnModeHumanoid'),
  btnModeCreature: document.getElementById('btnModeCreature'),
  selSlashColor: document.getElementById('selSlashColor'),
  animGrid: document.getElementById('animGrid'),
  btnPlayPause: document.getElementById('btnPlayPause'),
  rngTimeline: document.getElementById('rngTimeline'),
  lblFrameInfo: document.getElementById('lblFrameInfo'),
  rngSpeed: document.getElementById('rngSpeed'),
  valSpeed: document.getElementById('valSpeed'),
  rngIntensity: document.getElementById('rngIntensity'),
  valIntensity: document.getElementById('valIntensity'),
  rngSquash: document.getElementById('rngSquash'),
  valSquash: document.getElementById('valSquash'),
  rngZoom: document.getElementById('rngZoom'),
  valZoom: document.getElementById('valZoom'),
  chkShowVfx: document.getElementById('chkShowVfx'),
  chkShowSkeleton: document.getElementById('chkShowSkeleton'),
  chkFlipX: document.getElementById('chkFlipX'),
  chkPixelArt: document.getElementById('chkPixelArt'),
  btnGotoExport: document.getElementById('btnGotoExport'),
  navExportLink: document.getElementById('navExportLink'),
};

const charCtx = el.charCanvas.getContext('2d');

function syncTimelineEnabled(enabled) {
  el.btnPlayPause.disabled = !enabled;
  el.rngTimeline.disabled = !enabled;
}

// ---- Quota Display (Percentage + Color Bar) ----
function renderQuotaUI(q, errMsg = '') {
  if (errMsg) {
    el.lblQuotaPct.textContent = '—%';
    el.lblQuotaCredits.textContent = errMsg;
    el.quotaBarFill.style.width = '0%';
    el.topQuotaPill.classList.add('hidden');
    return;
  }
  state.quota = q;
  const pct = q.pct;
  const level = pct > 50 ? 'ok' : pct > 20 ? 'warn' : 'low';

  el.lblQuotaPct.textContent = `${pct}%`;
  el.lblQuotaCredits.textContent = `${q.credits} / ${q.max} kredit${q.plan ? ' • ' + q.plan : ''}`;
  el.quotaBarWrap.setAttribute('aria-valuenow', String(pct));
  el.quotaBarFill.style.width = `${pct}%`;
  el.quotaBarFill.dataset.level = level;
  el.lblQuotaRuns.textContent = `Sisa ≈ ${q.runsLeft.turbo}× Turbo • ${q.runsLeft.pro}× Pro • ${q.runsLeft.max}× Max`;

  el.topQuotaPill.classList.remove('hidden');
  el.topQuotaDot.dataset.level = level;
  el.topQuotaText.textContent = `Kuota ${pct}% (${q.credits} cr)`;

  if (el.detApiKey && (getSavedApiKey() || state.hasServerKey)) {
    el.detApiKey.open = false;
  }
}

async function refreshQuota() {
  if (!getSavedApiKey() && !state.hasServerKey) {
    renderQuotaUI(null, 'Masukkan API key vspk_...');
    return;
  }
  el.lblQuotaCredits.textContent = 'Mengecek kuota...';
  try {
    const q = await fetchAccountQuota();
    renderQuotaUI(q);
  } catch (e) {
    renderQuotaUI(null, e.message);
  }
}

el.inpAsApiKey.value = getSavedApiKey();
el.btnSaveAsKey.addEventListener('click', () => {
  setSavedApiKey(el.inpAsApiKey.value);
  if (el.inpQuotaMax.value.trim()) setQuotaMax(el.inpQuotaMax.value.trim());
  refreshQuota();
});
el.inpQuotaMax.addEventListener('change', () => {
  if (el.inpQuotaMax.value.trim()) {
    setQuotaMax(el.inpQuotaMax.value.trim());
    if (state.quota) {
      const max = setQuotaMax(el.inpQuotaMax.value.trim());
      const pct = Math.max(0, Math.min(100, Math.round((state.quota.credits / max) * 100)));
      renderQuotaUI({ ...state.quota, max, pct });
    }
  }
});
el.btnRefreshQuota.addEventListener('click', refreshQuota);

// ---- Multi-Provider Switcher (Lazy-loads freeAiProviders & local engine on demand!) ----
async function getFreeAiMod() {
  if (!state.freeAiMod) {
    state.freeAiMod = await import('../utils/freeAiProviders.js');
  }
  return state.freeAiMod;
}

function loadAiSheetIntoPlayer(res) {
  const sheetImg = new Image();
  sheetImg.crossOrigin = 'anonymous';
  sheetImg.onload = () => {
    state.asSheetImg = sheetImg;
    state.asFrameIdx = 0;
    const aspect = sheetImg.naturalWidth / Math.max(1, sheetImg.naturalHeight);
    if (res.cols && res.rows) {
      state.asCols = res.cols;
      state.asRows = res.rows;
    } else if (aspect > 2.2) {
      state.asCols = Math.max(4, Math.round(aspect));
      state.asRows = 1;
    } else {
      state.asCols = 5;
      state.asRows = 5;
    }
    el.selAsCols.value = String(state.asCols);
    el.selAsRows.value = String(state.asRows);
    el.asSheetControlsCard.classList.remove('hidden');
    syncTimelineEnabled(true);
    const asResult = {
      pngUrl: res.pngUrl,
      jsonUrl: res.jsonUrl || '',
      gifUrl: res.gifUrl || '',
      urls: res.urls || [res.pngUrl],
      cols: state.asCols,
      rows: state.asRows,
      fps: state.asFps,
      kind: res.kind || 'attack',
      provider: res.provider || state.provider,
    };
    state.workspace = { ...(state.workspace || {}), asResult };
    saveWorkspaceState(state.workspace);
    drawAsFrame();
    state.playing = true;
    el.btnPlayPause.textContent = 'Pause';
    startLoop();
  };
  sheetImg.src = res.pngUrl.startsWith('data:') ? res.pngUrl : proxiedAssetUrl(res.pngUrl);
}

async function setProvider(prov) {
  state.provider = prov;
  state.engineMode = prov === 'local' ? 'local' : 'autosprite';

  el.panelAutoSprite.classList.toggle('hidden', prov !== 'autosprite');
  el.panelHfFree.classList.toggle('hidden', prov !== 'hf_free');
  el.panelSpriteApi.classList.toggle('hidden', prov !== 'spriterrific' && prov !== 'spritecook');
  el.panelComfy.classList.toggle('hidden', prov !== 'comfy');
  el.panelLocal.classList.toggle('hidden', prov !== 'local');

  if (prov === 'spriterrific' || prov === 'spritecook') {
    const mod = await getFreeAiMod();
    const isSt = prov === 'spriterrific';
    el.lblSpriteApiTitle.textContent = isSt ? 'Spriterrific API (~500 cr gratis)' : 'SpriteCook API (40 cr/bln gratis)';
    el.inpExtApiKey.value = mod.getProviderKey(prov);
    el.lnkExtSignup.href = isSt ? 'https://spriterrific.com' : 'https://spritecook.ai';
  } else if (prov === 'hf_free') {
    const mod = await getFreeAiMod();
    el.inpHfToken.value = mod.getProviderKey('hf');
  } else if (prov === 'comfy') {
    const mod = await getFreeAiMod();
    el.inpComfyUrl.value = mod.getProviderKey('comfy');
  }

  if (prov === 'local') {
    el.asSheetControlsCard.classList.add('hidden');
    el.viewportHint.textContent = 'Memuat engine lokal (gratis)...';
    await ensureLocalEngine();
    syncTimelineEnabled(true);
    forceRedrawLocal();
    if (state.playing) startLoop();
  } else {
    if (state.asSheetImg) {
      el.asSheetControlsCard.classList.remove('hidden');
      syncTimelineEnabled(true);
      drawAsFrame();
      if (state.playing) startLoop();
    } else {
      stopLoop();
      syncTimelineEnabled(false);
      drawStaticSprite();
      el.viewportHint.textContent = prov === 'hf_free'
        ? 'Klik Generate Gratis (HF → 5×5 Sheet) untuk membuat animasi AI gratis!'
        : prov === 'autosprite'
          ? ((getSavedApiKey() || state.hasServerKey) ? 'Pilih gerakan lalu klik Generate via AutoSprite AI' : 'Tempel API key vspk_... di kiri atau ganti engine ke Hugging Face Gratis')
          : 'Isi API key / server di kiri lalu klik Generate';
    }
  }
}

el.selProvider?.addEventListener('change', () => setProvider(el.selProvider.value));

// HF Free AI handlers
el.btnSaveHfToken?.addEventListener('click', async () => {
  const mod = await getFreeAiMod();
  mod.setProviderKey('hf', el.inpHfToken.value);
  el.lblHfStatus.textContent = 'Token Hugging Face tersimpan di browser ini.';
});

el.btnGenerateHf?.addEventListener('click', async () => {
  if (!state.spriteCanvas) return;
  const mod = await getFreeAiMod();
  el.btnGenerateHf.disabled = true;
  try {
    const res = await mod.generateViaHuggingFace({
      spriteCanvas: state.spriteCanvas,
      spaceKey: el.selHfSpace.value,
      kind: el.selHfKind.value,
      prompt: el.inpHfPrompt.value,
      hfToken: mod.getProviderKey('hf'),
      onProgress: (m) => { el.lblHfStatus.textContent = m; el.viewportHint.textContent = m; },
    });
    loadAiSheetIntoPlayer(res);
    el.lblHfStatus.textContent = 'Berhasil! Sprite Sheet 5×5 transparan siap diputar & di-Export!';
    el.viewportHint.textContent = 'Hasil Hugging Face AI (5×5) siap — klik Export → untuk unduh PNG';
  } catch (e) {
    el.lblHfStatus.textContent = 'Info: ' + e.message;
    el.viewportHint.textContent = e.message;
  } finally {
    el.btnGenerateHf.disabled = false;
  }
});

// Spriterrific / SpriteCook handlers
el.btnSaveExtKey?.addEventListener('click', async () => {
  const mod = await getFreeAiMod();
  mod.setProviderKey(state.provider, el.inpExtApiKey.value);
  el.lblExtStatus.textContent = 'API key tersimpan di browser ini.';
});

el.btnGenerateExt?.addEventListener('click', async () => {
  if (!state.spriteCanvas) return;
  const mod = await getFreeAiMod();
  mod.setProviderKey(state.provider, el.inpExtApiKey.value);
  el.btnGenerateExt.disabled = true;
  try {
    const res = await mod.generateViaSpriteApi({
      provider: state.provider,
      apiKey: el.inpExtApiKey.value,
      spriteCanvas: state.spriteCanvas,
      kind: el.selExtKind.value,
      prompt: el.inpExtPrompt.value,
      isHumanoid: state.characterType !== 'creature',
      onProgress: (m) => { el.lblExtStatus.textContent = m; el.viewportHint.textContent = m; },
    });
    loadAiSheetIntoPlayer(res);
    el.lblExtStatus.textContent = 'Berhasil! Sprite Sheet siap diputar & di-Export.';
    el.viewportHint.textContent = 'Hasil AI siap — klik Export → untuk unduh';
  } catch (e) {
    el.lblExtStatus.textContent = 'Gagal: ' + e.message;
    el.viewportHint.textContent = 'Gagal: ' + e.message;
  } finally {
    el.btnGenerateExt.disabled = false;
  }
});

// ComfyUI handler
el.btnCheckComfy?.addEventListener('click', async () => {
  const mod = await getFreeAiMod();
  const url = el.inpComfyUrl.value.trim() || 'http://127.0.0.1:8188';
  mod.setProviderKey('comfy', url);
  el.lblComfyStatus.textContent = `Mengecek ${url}...`;
  try {
    await mod.checkComfyStatus(url);
    el.lblComfyStatus.textContent = `Terhubung ke ComfyUI (${url})! Generate video Wan/LTX lalu klik tombol Ekstraktor di bawah.`;
  } catch {
    el.lblComfyStatus.textContent = `ComfyUI belum aktif di ${url}. Jalankan ComfyUI lokal atau Google Colab terlebih dahulu.`;
  }
});

// ---- Static Sprite & AutoSprite Sheet Player ----
function drawStaticSprite() {
  if (!state.spriteCanvas) return;
  const w = el.charCanvas.width;
  const h = el.charCanvas.height;
  const cw = state.spriteCanvas.width;
  const ch = state.spriteCanvas.height;
  const scale = Math.min((w * 0.65) / cw, (h * 0.72) / ch);
  charCtx.clearRect(0, 0, w, h);
  charCtx.save();
  charCtx.imageSmoothingEnabled = !state.pixelArt;
  charCtx.drawImage(state.spriteCanvas, (w - cw * scale) * 0.5, (h - ch * scale) * 0.52, cw * scale, ch * scale);
  charCtx.restore();
  el.lblFrameInfo.textContent = 'Standby';
}

function drawAsFrame() {
  if (!state.asSheetImg) return drawStaticSprite();
  const cols = state.asCols;
  const rows = state.asRows;
  const total = cols * rows;
  const idx = ((state.asFrameIdx % total) + total) % total;
  const col = idx % cols;
  const row = Math.floor(idx / cols);

  const fw = state.asSheetImg.naturalWidth / cols;
  const fh = state.asSheetImg.naturalHeight / rows;
  const w = el.charCanvas.width;
  const h = el.charCanvas.height;
  const scale = Math.min((w * 0.72) / fw, (h * 0.78) / fh);

  charCtx.clearRect(0, 0, w, h);
  charCtx.save();
  charCtx.imageSmoothingEnabled = !state.pixelArt;
  charCtx.drawImage(
    state.asSheetImg,
    col * fw, row * fh, fw, fh,
    (w - fw * scale) * 0.5, (h - fh * scale) * 0.5, fw * scale, fh * scale
  );
  charCtx.restore();
  el.lblFrameInfo.textContent = `${idx + 1} / ${total}`;
  el.rngTimeline.value = String(Math.round((idx / Math.max(1, total - 1)) * 1000));
}

el.selAsCols.addEventListener('change', () => { state.asCols = Number(el.selAsCols.value) || 5; drawAsFrame(); });
el.selAsRows.addEventListener('change', () => { state.asRows = Number(el.selAsRows.value) || 5; drawAsFrame(); });
el.rngAsFps.addEventListener('input', () => { state.asFps = Number(el.rngAsFps.value) || 14; el.valAsFps.textContent = `${state.asFps} fps`; });

// ---- Generate via AutoSprite AI ----
el.btnGenerateAs.addEventListener('click', async () => {
  if (!state.spriteCanvas) return;
  if (!getSavedApiKey() && !state.hasServerKey) {
    el.detApiKey.open = true;
    el.inpAsApiKey.focus();
    el.lblAsStatus.textContent = 'Masukkan API key AutoSprite (vspk_...) terlebih dahulu.';
    return;
  }

  const kind = el.selAsKind.value;
  const prompt = el.inpAsPrompt.value.trim();
  const tier = el.selAsTier.value;
  const cost = TIER_COST[tier] || 5;

  if (state.quota && cost > state.quota.credits) {
    el.lblAsStatus.textContent = `Kuota kredit tidak cukup (${cost} cr dibutuhkan, sisa ${state.quota.credits} cr).`;
    return;
  }

  el.btnGenerateAs.disabled = true;
  el.lblAsStatus.textContent = 'Mengupload sprite karakter (gratis)...';
  el.viewportHint.textContent = 'AutoSprite AI sedang memproses animasi...';

  try {
    const blob = await new Promise((resolve) => state.spriteCanvas.toBlob(resolve, 'image/png'));
    const cacheKey = `${state.charName}_${state.spriteCanvas.width}x${state.spriteCanvas.height}_${el.chkAsHumanoid.checked ? 1 : 0}`;
    const { charId } = await uploadCharacterToAutoSprite({
      blob,
      name: state.charName,
      isHumanoid: el.chkAsHumanoid.checked,
      cacheKey,
    });

    const res = await generateAutoSpriteAnimation({
      charId,
      kind,
      prompt,
      videoTier: tier,
      onProgress: (msg) => {
        el.lblAsStatus.textContent = msg;
        el.viewportHint.textContent = msg;
      },
    });

    state.asResultUrls = res;
    el.asResultLinks.innerHTML = res.urls
      .map((u) => `<a href="${u}" target="_blank" rel="noopener">${u.split('/').pop().split('?')[0] || 'Download'}</a>`)
      .join('');

    if (res.pngUrl) {
      const sheetImg = new Image();
      sheetImg.crossOrigin = 'anonymous';
      sheetImg.onload = () => {
        state.asSheetImg = sheetImg;
        state.asFrameIdx = 0;
        const aspect = sheetImg.naturalWidth / Math.max(1, sheetImg.naturalHeight);
        if (aspect > 2.2) {
          state.asCols = Math.max(4, Math.round(aspect));
          state.asRows = 1;
        } else {
          state.asCols = 5;
          state.asRows = 5;
        }
        el.selAsCols.value = String(state.asCols);
        el.selAsRows.value = String(state.asRows);
        el.asSheetControlsCard.classList.remove('hidden');
        syncTimelineEnabled(true);
        el.lblAsStatus.textContent = 'Selesai! Sprite sheet AutoSprite langsung diputar di stage.';
        el.viewportHint.textContent = 'Hasil AutoSprite AI siap — klik Export → atau link di kiri untuk unduh';
        // Persist AutoSprite result to IndexedDB workspace so 3. Export immediately uses it!
        const asResult = {
          pngUrl: res.pngUrl,
          jsonUrl: res.jsonUrl,
          gifUrl: res.gifUrl,
          urls: res.urls,
          cols: state.asCols,
          rows: state.asRows,
          fps: state.asFps,
          kind,
        };
        state.workspace = { ...(state.workspace || {}), asResult };
        saveWorkspaceState(state.workspace);
        drawAsFrame();
        state.playing = true;
        el.btnPlayPause.textContent = 'Pause';
        startLoop();
      };
      sheetImg.onerror = () => {
        el.lblAsStatus.textContent = 'Selesai! Klik link unduhan di bawah untuk melihat hasil PNG/GIF.';
      };
      sheetImg.src = proxiedAssetUrl(res.pngUrl);
    } else {
      el.lblAsStatus.textContent = 'Selesai! Link unduhan tersedia di bawah.';
    }
  } catch (e) {
    el.lblAsStatus.textContent = 'Gagal: ' + e.message;
    el.viewportHint.textContent = 'Gagal generate: ' + e.message;
  } finally {
    el.btnGenerateAs.disabled = false;
    refreshQuota();
  }
});

// ---- Lazy-Loaded Local 2D Engine (ONLY imported if user clicks "Lokal (Gratis)") ----
async function ensureLocalEngine() {
  if (state.localReady && state.localMods) return;
  if (!state.localMods) {
    const [skelMod, cutterMod, meshMod, rendMod, animMod] = await Promise.all([
      import('../engine/skeleton.js'),
      import('../engine/partCutter.js'),
      import('../engine/meshSkinning.js'),
      import('../engine/renderer.js'),
      import('../engine/animations.js'),
    ]);
    state.localMods = { skelMod, cutterMod, meshMod, rendMod, animMod };
    buildLocalAnimButtons();
  }

  if (!state.spriteCanvas) return;
  const { skelMod, cutterMod, meshMod } = state.localMods;
  const ws = state.workspace;

  if (ws?.skeleton && Array.isArray(ws.skeleton.joints)) {
    state.skeleton = ws.skeleton;
  } else {
    state.skeleton = skelMod.autoDetectSkeleton(
      state.spriteCanvas,
      ws?.templateId || 'auto_smart',
      state.viewDirection,
      state.characterType
    );
  }
  state.characterType = state.skeleton.characterType || state.characterType || 'humanoid';
  state.skeleton.characterType = state.characterType;
  updateLocalModeUI();

  state.partMap = cutterMod.autoSegmentParts(state.spriteCanvas, state.skeleton);
  state.partLayers = state.renderMode === 'cutout_layers'
    ? cutterMod.buildPartLayers(state.spriteCanvas, state.partMap, state.skeleton)
    : null;
  state.mesh = meshMod.buildCharacterMesh(state.spriteCanvas, 20);
  meshMod.computeSkinWeights(state.mesh, state.spriteCanvas, state.skeleton, 3.2, state.partMap);
  state.localReady = true;
  el.viewportHint.textContent = 'Mode Lokal (Gratis) aktif • Untuk hasil setara Contoh 2, pilih tab AutoSprite AI';
}

function updateLocalModeUI() {
  const isCreature = state.characterType === 'creature';
  el.btnModeHumanoid?.classList.toggle('active', !isCreature);
  el.btnModeCreature?.classList.toggle('active', isCreature);
}

function setCharacterType(type) {
  if (!state.skeleton) return;
  state.characterType = type;
  state.skeleton.characterType = type;
  if (state.mesh?._frameCache) state.mesh._frameCache.clear();
  updateLocalModeUI();
  forceRedrawLocal();
  updateWorkspaceSkeleton(state.skeleton, { characterType: type });
}
el.btnModeHumanoid?.addEventListener('click', () => setCharacterType('humanoid'));
el.btnModeCreature?.addEventListener('click', () => setCharacterType('creature'));

function buildLocalAnimButtons() {
  if (!state.localMods) return;
  el.animGrid.innerHTML = '';
  for (const anim of state.localMods.animMod.ANIMATION_LIST) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'anim-btn' + (anim.id === state.activeAnim ? ' active' : '');
    btn.innerHTML = `<span>${anim.name}</span>`;
    btn.addEventListener('click', () => {
      state.activeAnim = anim.id;
      state.phase = 0;
      el.animGrid.querySelectorAll('.anim-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      forceRedrawLocal();
    });
    el.animGrid.appendChild(btn);
  }
}

function getLocalViewTransform() {
  const w = el.charCanvas.width;
  const h = el.charCanvas.height;
  const cw = state.spriteCanvas?.width || 280;
  const ch = state.spriteCanvas?.height || 280;
  const scale = Math.min((w * 0.68) / cw, (h * 0.76) / ch) * state.zoom;
  return {
    offsetX: (w - cw * scale) * 0.5,
    offsetY: (h - ch * scale) * 0.52,
    scale,
    flipX: state.flipX,
  };
}

function forceRedrawLocal() {
  state.lastFrameKey = '';
  renderLocalFrame();
}

function renderLocalFrame() {
  if (!state.localReady || !state.localMods || !state.skeleton || !state.spriteCanvas || !state.mesh) return;
  const { skelMod, cutterMod, meshMod, rendMod, animMod } = state.localMods;
  const animDef = animMod.ANIMATION_LIST.find((a) => a.id === state.activeAnim) || animMod.ANIMATION_LIST[0];
  const cacheSlots = Math.max(20, animDef.defaultFrames);
  const slot = Math.floor(state.phase * cacheSlots) % cacheSlots;
  const frameKey = `${state.characterType}_${state.activeAnim}_${slot}_${state.pixelArt ? 1 : 0}_${Math.round(state.intensity * 20)}_${Math.round(state.squash * 20)}_${state.flipX ? 1 : 0}_${Math.round(state.zoom * 20)}_${state.showVfx ? 1 : 0}_${state.showSkeleton ? 1 : 0}_${state.slashColor}`;
  if (frameKey === state.lastFrameKey) return;
  state.lastFrameKey = frameKey;

  const frameIdx = Math.min(animDef.defaultFrames, Math.floor(state.phase * animDef.defaultFrames) + 1);
  if (frameIdx !== state.lastFrameIdx) {
    state.lastFrameIdx = frameIdx;
    el.lblFrameInfo.textContent = `${frameIdx} / ${animDef.defaultFrames}`;
  }

  const view = getLocalViewTransform();
  const cw = state.spriteCanvas.width;
  const ch = state.spriteCanvas.height;
  charCtx.clearRect(0, 0, el.charCanvas.width, el.charCanvas.height);

  const effPhase = slot / cacheSlots;
  const cacheKey = `${state.characterType}_${state.activeAnim}_${slot}_${state.pixelArt ? 1 : 0}_${Math.round(state.intensity * 20)}_${Math.round(state.squash * 20)}`;

  const pose = animMod.evaluateAnimation(state.activeAnim, effPhase, state.skeleton, {
    intensity: state.intensity,
    squash: state.squash,
    slashColor: state.slashColor || null,
  });
  const { posedJoints, boneTransforms } = skelMod.solveForwardKinematics(state.skeleton, pose);
  const renderView = { ...view, flash: pose.flash || 0, showVfx: state.showVfx, cacheKey };

  if (state.renderMode === 'hybrid_mesh' && state.mesh) {
    if (!state.mesh._frameCache?.has(cacheKey)) meshMod.deformMesh(state.mesh, boneTransforms);
    else state.mesh.fx = boneTransforms.fx || null;
    meshMod.renderDeformedMesh2D(charCtx, state.spriteCanvas, state.mesh, renderView, state.pixelArt);
  } else {
    if (!state.partLayers) state.partLayers = cutterMod.buildPartLayers(state.spriteCanvas, state.partMap, state.skeleton);
    cutterMod.renderCutoutCharacter(charCtx, el.charCanvas.width, el.charCanvas.height, {
      partLayers: state.partLayers,
      skeleton: state.skeleton,
      posedJoints,
      pose,
      view: renderView,
      pixelArt: state.pixelArt,
      explodeAmount: 0,
    });
  }

  if (state.showSkeleton) {
    rendMod.drawOverlay(charCtx, el.charCanvas.width, el.charCanvas.height, {
      charWidth: cw,
      charHeight: ch,
      joints: state.skeleton.joints,
      posedJoints,
      view,
      showSkeleton: true,
      simplePivotMode: false,
      showShadow: false,
      isRigMode: false,
      bounds: state.skeleton.bounds,
      activeAnim: state.activeAnim,
    });
  }
}

// ---- Shared Playback Controls ----
el.btnPlayPause.textContent = state.playing ? 'Pause' : 'Play';
el.btnPlayPause.addEventListener('click', () => {
  state.playing = !state.playing;
  el.btnPlayPause.textContent = state.playing ? 'Pause' : 'Play';
  if (state.playing) startLoop();
  else stopLoop();
});

el.rngTimeline.addEventListener('input', () => {
  state.playing = false;
  stopLoop();
  el.btnPlayPause.textContent = 'Play';
  const v = Number(el.rngTimeline.value) / 1000;
  if (state.engineMode === 'autosprite' && state.asSheetImg) {
    state.asFrameIdx = Math.round(v * (state.asCols * state.asRows - 1));
    drawAsFrame();
  } else {
    state.phase = v;
    forceRedrawLocal();
  }
});

el.selSlashColor.addEventListener('change', () => { state.slashColor = el.selSlashColor.value; forceRedrawLocal(); });
el.rngSpeed.addEventListener('input', () => { state.speed = Number(el.rngSpeed.value); el.valSpeed.textContent = `${state.speed.toFixed(2)}x`; });
el.rngIntensity.addEventListener('input', () => { state.intensity = Number(el.rngIntensity.value); el.valIntensity.textContent = `${Math.round(state.intensity * 100)}%`; forceRedrawLocal(); });
el.rngSquash.addEventListener('input', () => { state.squash = Number(el.rngSquash.value); el.valSquash.textContent = `${Math.round(state.squash * 100)}%`; forceRedrawLocal(); });
el.rngZoom.addEventListener('input', () => { state.zoom = Number(el.rngZoom.value); el.valZoom.textContent = `${Math.round(state.zoom * 100)}%`; forceRedrawLocal(); });
el.chkShowVfx.addEventListener('change', () => { state.showVfx = el.chkShowVfx.checked; forceRedrawLocal(); });
el.chkShowSkeleton.addEventListener('change', () => { state.showSkeleton = el.chkShowSkeleton.checked; forceRedrawLocal(); });
el.chkFlipX.addEventListener('change', () => { state.flipX = el.chkFlipX.checked; forceRedrawLocal(); });
el.chkPixelArt.addEventListener('change', () => { state.pixelArt = el.chkPixelArt.checked; forceRedrawLocal(); });

el.backdropSwitcher.querySelectorAll('.bg-swatch').forEach((btn) => {
  btn.addEventListener('click', () => {
    el.viewportStage.classList.remove('bg-studio', 'bg-checker', 'bg-dark', 'bg-grass', 'bg-light');
    el.viewportStage.classList.add(btn.dataset.bg);
    el.backdropSwitcher.querySelectorAll('.bg-swatch').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
  });
});

async function goToExport(e) {
  if (e) e.preventDefault();
  if (state.skeleton) {
    await updateWorkspaceSkeleton(state.skeleton, {
      activeAnim: state.activeAnim,
      characterType: state.characterType,
      speed: state.speed,
      intensity: state.intensity,
      squash: state.squash,
      showVfx: state.showVfx,
      slashColor: state.slashColor || null,
      flipX: state.flipX,
      pixelArt: state.pixelArt,
    });
  }
  location.href = './export.html';
}
el.btnGotoExport?.addEventListener('click', goToExport);
el.navExportLink?.addEventListener('click', goToExport);

// ---- Main Loop (0% CPU when paused, tab hidden, or standby in AutoSprite mode!) ----
let lastTime = performance.now();
function tick(now) {
  state.rafId = null;
  if (!state.playing || document.hidden) return;

  if (state.engineMode === 'autosprite') {
    if (!state.asSheetImg) return; // 0% CPU while idle!
    const interval = 1000 / Math.max(1, state.asFps);
    if (now - state.asLastTick >= interval) {
      state.asLastTick = now;
      state.asFrameIdx = (state.asFrameIdx + 1) % (state.asCols * state.asRows);
      drawAsFrame();
    }
    state.rafId = requestAnimationFrame(tick);
    return;
  }

  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  if (state.localReady && state.localMods && state.skeleton) {
    const animDef = state.localMods.animMod.ANIMATION_LIST.find((a) => a.id === state.activeAnim) || state.localMods.animMod.ANIMATION_LIST[0];
    state.phase = (state.phase + dt * (animDef.defaultFps / animDef.defaultFrames) * state.speed) % 1;
    el.rngTimeline.value = String(Math.round(state.phase * 1000));
    renderLocalFrame();
  }
  state.rafId = requestAnimationFrame(tick);
}

function startLoop() {
  if (state.rafId !== null || document.hidden) return;
  if (state.engineMode === 'autosprite' && !state.asSheetImg) return;
  lastTime = performance.now();
  state.asLastTick = lastTime;
  state.rafId = requestAnimationFrame(tick);
}

function stopLoop() {
  if (state.rafId !== null) {
    cancelAnimationFrame(state.rafId);
    state.rafId = null;
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopLoop();
  else if (state.playing) startLoop();
});

function handleResize() {
  const rect = el.viewportStage.getBoundingClientRect();
  const aspect = rect.width / Math.max(1, rect.height);
  // Cap stage backing resolution to <= 640px (6x fewer pixels -> zero GPU lag!)
  let w, h;
  if (aspect >= 1) {
    w = Math.min(640, Math.max(240, Math.round(rect.width)));
    h = Math.max(200, Math.round(w / aspect));
  } else {
    h = Math.min(640, Math.max(240, Math.round(rect.height)));
    w = Math.max(200, Math.round(h * aspect));
  }
  el.charCanvas.width = w;
  el.charCanvas.height = h;
  if (state.engineMode === 'autosprite') drawAsFrame();
  else forceRedrawLocal();
}
window.addEventListener('resize', handleResize);

function onSpriteLoaded(canvas) {
  state.spriteCanvas = canvas;
  el.lblActiveChar.textContent = state.charName;
  el.chkAsHumanoid.checked = state.characterType !== 'creature';
  el.chkPixelArt.checked = state.pixelArt;
  if (state.engineMode === 'autosprite') {
    const savedAs = state.workspace?.asResult;
    if (savedAs?.pngUrl) {
      state.asCols = savedAs.cols || 5;
      state.asRows = savedAs.rows || 5;
      state.asFps = savedAs.fps || 14;
      el.selAsCols.value = String(state.asCols);
      el.selAsRows.value = String(state.asRows);
      el.rngAsFps.value = String(state.asFps);
      el.valAsFps.textContent = `${state.asFps} fps`;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        state.asSheetImg = img;
        el.asSheetControlsCard.classList.remove('hidden');
        syncTimelineEnabled(true);
        drawAsFrame();
        if (state.playing) startLoop();
      };
      img.src = proxiedAssetUrl(savedAs.pngUrl);
      el.viewportHint.textContent = 'Memutar Sprite Sheet AutoSprite AI tersimpan';
    } else {
      syncTimelineEnabled(false);
      drawStaticSprite();
      el.viewportHint.textContent = (getSavedApiKey() || state.hasServerKey)
        ? 'Pilih gerakan lalu klik Generate via AutoSprite AI'
        : 'Tempel API key vspk_... di kiri untuk AutoSprite AI, atau klik Lokal (Gratis)';
    }
  } else {
    ensureLocalEngine().then(() => { syncTimelineEnabled(true); forceRedrawLocal(); if (state.playing) startLoop(); });
  }
}

// ---- Boot: instant lightweight load (ZERO local mesh skinning!) ----
handleResize();
(async () => {
  state.hasServerKey = await checkServerKeyStatus();
  refreshQuota();

  const ws = await loadWorkspaceState();
  state.workspace = ws;

  const loadPresetKey = (key, opts = {}) => {
    const url = PRESET_URLS[key] || PRESET_URLS.charlotte;
    const isKnight = key === 'knight';
    state.charName = opts.name || (key === 'charlotte' ? 'bloody_charlotte' : `aetheria_${key}`);
    state.viewDirection = opts.viewDirection || (isKnight ? 'side_right' : 'front');
    state.characterType = opts.characterType || (key === 'ymir' ? 'creature' : 'humanoid');
    state.renderMode = opts.renderMode || (isKnight ? 'cutout_layers' : 'hybrid_mesh');
    state.pixelArt = opts.pixelArt ?? isKnight;
    const img = new Image();
    img.onload = () => {
      const raw = imageToCanvas(img, isKnight ? 320 : 280);
      const canvas = isKnight ? raw : normalizeCharacterCanvas(raw, 0.16);
      onSpriteLoaded(canvas);
    };
    img.src = url;
  };

  if (ws?.sourceType === 'preset' && ws.presetKey) {
    loadPresetKey(ws.presetKey, ws);
    return;
  }
  if (ws?.processedDataUrl) {
    state.charName = ws.name || 'aetheria_hero';
    state.viewDirection = ws.viewDirection || 'front';
    state.characterType = ws.characterType || ws.skeleton?.characterType || 'humanoid';
    state.renderMode = ws.renderMode || 'hybrid_mesh';
    state.pixelArt = !!ws.pixelArt;
    const img = new Image();
    img.onload = () => onSpriteLoaded(imageToCanvas(img, Math.min(320, Math.max(img.width, img.height))));
    img.src = ws.processedDataUrl;
    return;
  }
  if (ws?.rawDataUrl) {
    state.charName = ws.name || 'aetheria_hero';
    state.viewDirection = ws.viewDirection || 'front';
    state.characterType = ws.characterType || 'humanoid';
    state.renderMode = ws.renderMode || 'hybrid_mesh';
    state.pixelArt = !!ws.pixelArt;
    const img = new Image();
    img.onload = () => {
      let working = imageToCanvas(img, 320);
      if (!hasTransparency(working)) working = removeBackground(working, { tolerance: 30, feather: 1, removeInteriorPockets: true });
      const canvas = normalizeCharacterCanvas(working, 0.16);
      onSpriteLoaded(canvas);
      saveWorkspaceState({ ...ws, sourceType: 'ready', processedDataUrl: canvas.toDataURL('image/png') });
    };
    img.src = ws.rawDataUrl;
    return;
  }
  loadPresetKey('charlotte');
})();

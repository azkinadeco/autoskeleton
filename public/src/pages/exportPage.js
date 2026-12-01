/**
 * Page 3: Export Studio (Instant AutoSprite AI export + Non-Blocking Lazy Local Export!)
 * - If workspace has an AutoSprite AI result, displays & downloads it with 0% CPU and ZERO local imports!
 * - Local exporter & 2D skinning modules are dynamically imported ONLY if user needs local export.
 */

import { loadWorkspaceState } from '../ui/assetGallery.js';
import { proxiedAssetUrl } from '../utils/autospriteApi.js';

const state = {
  charName: 'bloody_charlotte',
  activeAnim: 'combo',
  renderMode: 'hybrid_mesh',
  pixelArt: false,
  speed: 1.0,
  intensity: 1.0,
  squash: 1.0,
  showVfx: true,
  slashColor: null,
  flipX: false,

  processedCanvas: null,
  skeleton: null,
  partLayers: null,
  mesh: null,
  lastExport: null,
  localMods: null,
  workspace: null,
};

const el = {
  cardAsExport: document.getElementById('cardAsExport'),
  lblAsExportInfo: document.getElementById('lblAsExportInfo'),
  lnkAsPng: document.getElementById('lnkAsPng'),
  lnkAsJson: document.getElementById('lnkAsJson'),
  lnkAsGif: document.getElementById('lnkAsGif'),
  btnSwitchLocalExport: document.getElementById('btnSwitchLocalExport'),
  asExportPreviewImg: document.getElementById('asExportPreviewImg'),

  localExportPanel: document.getElementById('localExportPanel'),
  inpCharName: document.getElementById('inpCharName'),
  selExportScope: document.getElementById('selExportScope'),
  selFrameSize: document.getElementById('selFrameSize'),
  selFrameCount: document.getElementById('selFrameCount'),
  selDirectionMode: document.getElementById('selDirectionMode'),
  selEngineFormat: document.getElementById('selEngineFormat'),
  exportPreviewCanvas: document.getElementById('exportPreviewCanvas'),
  lblSheetDims: document.getElementById('lblSheetDims'),
  preCodeSnippet: document.getElementById('preCodeSnippet'),
  btnCopyCode: document.getElementById('btnCopyCode'),
  btnDownloadPng: document.getElementById('btnDownloadPng'),
  btnDownloadJson: document.getElementById('btnDownloadJson'),
  btnDownloadGif: document.getElementById('btnDownloadGif'),
  btnDownloadWebm: document.getElementById('btnDownloadWebm'),
};

function showAsExport(asRes) {
  el.cardAsExport.classList.remove('hidden');
  el.localExportPanel.classList.add('hidden');
  el.exportPreviewCanvas.classList.add('hidden');
  el.asExportPreviewImg.classList.remove('hidden');

  el.lblAsExportInfo.textContent = `Provider: ${asRes.provider || 'AI'} • Gerakan: ${asRes.kind || 'custom'} • Grid ${asRes.cols || 5}×${asRes.rows || 5}`;
  el.asExportPreviewImg.src = proxiedAssetUrl(asRes.pngUrl);
  el.lnkAsPng.href = asRes.pngUrl;
  el.lnkAsPng.download = `${state.charName}_${asRes.kind || 'ai'}_${asRes.cols || 5}x${asRes.rows || 5}.png`;
  if (asRes.jsonUrl) {
    el.lnkAsJson.href = asRes.jsonUrl;
    el.lnkAsJson.classList.remove('hidden');
  }
  if (asRes.gifUrl) {
    el.lnkAsGif.href = asRes.gifUrl;
    el.lnkAsGif.classList.remove('hidden');
  }
}

async function ensureLocalExportReady() {
  el.cardAsExport.classList.add('hidden');
  el.localExportPanel.classList.remove('hidden');
  el.asExportPreviewImg.classList.add('hidden');
  el.exportPreviewCanvas.classList.remove('hidden');
  el.lblSheetDims.textContent = 'Memuat engine export lokal...';

  if (!state.localMods) {
    const [imgMod, presetMod, skelMod, cutterMod, meshMod, animMod, expMod] = await Promise.all([
      import('../utils/imageProcessing.js'),
      import('../utils/presetUrls.js'),
      import('../engine/skeleton.js'),
      import('../engine/partCutter.js'),
      import('../engine/meshSkinning.js'),
      import('../engine/animations.js'),
      import('../engine/exporter.js'),
    ]);
    state.localMods = { imgMod, presetMod, skelMod, cutterMod, meshMod, animMod, expMod };
  }

  const { imgMod, presetMod, skelMod, cutterMod, meshMod } = state.localMods;
  const ws = state.workspace;

  const finishInit = (canvas, skeleton) => {
    state.processedCanvas = canvas;
    state.skeleton = skeleton;
    const partMap = cutterMod.autoSegmentParts(canvas, skeleton);
    state.partLayers = state.renderMode === 'cutout_layers' ? cutterMod.buildPartLayers(canvas, partMap, skeleton) : null;
    state.mesh = meshMod.buildCharacterMesh(canvas, 20);
    meshMod.computeSkinWeights(state.mesh, canvas, skeleton, 3.2, partMap);
    el.inpCharName.value = state.charName;
    // Defer render by 1 frame so UI paints first without feeling frozen
    setTimeout(buildLocalSheet, 30);
  };

  if (ws?.processedDataUrl && ws?.skeleton) {
    const img = new Image();
    img.onload = () => finishInit(imgMod.imageToCanvas(img, Math.min(320, Math.max(img.width, img.height))), ws.skeleton);
    img.src = ws.processedDataUrl;
    return;
  }

  const key = ws?.presetKey || 'charlotte';
  const url = presetMod.PRESET_URLS[key] || presetMod.PRESET_URLS.charlotte;
  const img = new Image();
  img.onload = () => {
    const raw = imgMod.imageToCanvas(img, 280);
    const canvas = key === 'knight' ? raw : imgMod.normalizeCharacterCanvas(raw, 0.16);
    const skel = skelMod.autoDetectSkeleton(canvas, ws?.templateId || 'auto_smart', ws?.viewDirection || 'front', ws?.characterType || 'auto');
    finishInit(canvas, skel);
  };
  img.src = url;
}

function buildLocalSheet() {
  if (!state.processedCanvas || !state.skeleton || !state.localMods) return;
  const { animMod, expMod } = state.localMods;
  const scope = el.selExportScope.value;
  const frameSize = Number(el.selFrameSize.value) || 256;
  const frameCount = Number(el.selFrameCount.value) || 8;
  const directionMode = el.selDirectionMode.value || 'single';
  const engineFormat = el.selEngineFormat.value || 'phaser';
  const charName = el.inpCharName.value.trim() || state.charName;

  el.lblSheetDims.textContent = 'Merender sprite sheet...';

  const animIds =
    scope === 'current'
      ? [state.activeAnim]
      : scope === 'core'
        ? ['idle', 'walk', 'run', 'jump', 'attack']
        : animMod.ANIMATION_LIST.map((a) => a.id);

  const animations = animIds.map((id) => {
    const def = animMod.ANIMATION_LIST.find((a) => a.id === id);
    return { id, frames: frameCount, fps: Math.round((def?.defaultFps || 12) * state.speed) };
  });

  const result = expMod.generateSpriteSheet({
    imageCanvas: state.processedCanvas,
    partLayers: state.partLayers,
    mesh: state.mesh,
    skeleton: state.skeleton,
    renderMode: state.renderMode,
    animations,
    frameSize,
    padding: 4,
    flipX: state.flipX,
    directionMode,
    pixelArt: state.pixelArt,
    intensity: state.intensity,
    squash: state.squash,
    showVfx: state.showVfx,
    slashColor: state.slashColor,
    characterName: charName,
    engineFormat,
  });

  state.lastExport = result;
  el.exportPreviewCanvas.width = result.sheetCanvas.width;
  el.exportPreviewCanvas.height = result.sheetCanvas.height;
  el.exportPreviewCanvas.getContext('2d').drawImage(result.sheetCanvas, 0, 0);

  const dirMult = directionMode === 'four_way' ? 4 : directionMode === 'dual' ? 2 : 1;
  el.lblSheetDims.textContent = `${result.sheetCanvas.width} × ${result.sheetCanvas.height} px • ${animations.length * dirMult} animasi × ${frameCount} frame`;
  el.preCodeSnippet.textContent = result.codeSnippet || '';
}

[el.selExportScope, el.selFrameSize, el.selFrameCount, el.selDirectionMode, el.selEngineFormat].forEach((c) => {
  c.addEventListener('change', () => {
    el.lblSheetDims.textContent = 'Merender ulang...';
    setTimeout(buildLocalSheet, 20);
  });
});

el.btnSwitchLocalExport?.addEventListener('click', ensureLocalExportReady);

el.btnDownloadPng.addEventListener('click', () => {
  if (!state.localMods) return;
  if (!state.lastExport) buildLocalSheet();
  if (state.lastExport) state.localMods.expMod.downloadCanvasPNG(state.lastExport.sheetCanvas, state.lastExport.imageFileName);
});

el.btnDownloadJson.addEventListener('click', () => {
  if (!state.localMods) return;
  if (!state.lastExport) buildLocalSheet();
  if (state.lastExport) state.localMods.expMod.downloadJSON(state.lastExport.metadata, state.lastExport.imageFileName.replace(/\.png$/, '.json'));
});

el.btnDownloadGif.addEventListener('click', () => {
  if (!state.processedCanvas || !state.skeleton || !state.localMods) return;
  const { animMod, expMod } = state.localMods;
  const animDef = animMod.ANIMATION_LIST.find((a) => a.id === state.activeAnim) || animMod.ANIMATION_LIST[0];
  expMod.exportAnimationGIF({
    imageCanvas: state.processedCanvas, partLayers: state.partLayers, mesh: state.mesh, skeleton: state.skeleton,
    renderMode: state.renderMode, animId: state.activeAnim, frameSize: Number(el.selFrameSize.value) || 256,
    frameCount: Number(el.selFrameCount.value) || animDef.defaultFrames || 8, fps: animDef.defaultFps || 14,
    speed: state.speed, flipX: state.flipX, pixelArt: state.pixelArt, intensity: state.intensity, squash: state.squash,
    showVfx: state.showVfx, slashColor: state.slashColor, filename: `${el.inpCharName.value.trim() || state.charName}_${state.activeAnim}.gif`,
  });
});

el.btnDownloadWebm.addEventListener('click', async () => {
  if (!state.processedCanvas || !state.skeleton || !state.localMods) return;
  const orig = el.btnDownloadWebm.textContent;
  el.btnDownloadWebm.textContent = 'Merekam...';
  el.btnDownloadWebm.disabled = true;
  try {
    await state.localMods.expMod.exportAnimationWebM({
      imageCanvas: state.processedCanvas, partLayers: state.partLayers, mesh: state.mesh, skeleton: state.skeleton,
      renderMode: state.renderMode, animId: state.activeAnim, frameSize: Number(el.selFrameSize.value) || 256,
      speed: state.speed, flipX: state.flipX, pixelArt: state.pixelArt, intensity: state.intensity, squash: state.squash,
      filename: `${el.inpCharName.value.trim() || state.charName}_${state.activeAnim}.webm`,
    });
  } finally {
    el.btnDownloadWebm.textContent = orig;
    el.btnDownloadWebm.disabled = false;
  }
});

el.btnCopyCode.addEventListener('click', () => {
  if (!state.lastExport?.codeSnippet) return;
  navigator.clipboard?.writeText(state.lastExport.codeSnippet);
  const orig = el.btnCopyCode.textContent;
  el.btnCopyCode.textContent = 'Tersalin!';
  setTimeout(() => { el.btnCopyCode.textContent = orig; }, 1400);
});

// ---- Boot ----
(async () => {
  const ws = await loadWorkspaceState();
  state.workspace = ws;
  if (ws) {
    state.charName = ws.name || state.charName;
    state.activeAnim = ws.activeAnim || state.activeAnim;
    state.renderMode = ws.renderMode || state.renderMode;
    state.pixelArt = !!ws.pixelArt;
    state.speed = ws.speed ?? 1.0;
    state.intensity = ws.intensity ?? 1.0;
    state.squash = ws.squash ?? 1.0;
    state.showVfx = ws.showVfx ?? true;
    state.slashColor = ws.slashColor || null;
    state.flipX = !!ws.flipX;
  }

  if (ws?.asResult?.pngUrl) {
    showAsExport(ws.asResult);
    return;
  }
  ensureLocalExportReady();
})();

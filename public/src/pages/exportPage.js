/**
 * Page 3: Dedicated Export Studio (0% real-time animation loop CPU!)
 * - Renders static Sprite Sheet preview on demand & exports PNG, JSON, GIF, or WebM.
 */

import { imageToCanvas, hasTransparency, removeBackground, normalizeCharacterCanvas } from '../utils/imageProcessing.js';
import { PRESET_URLS } from '../utils/presetUrls.js';
import { autoDetectSkeleton } from '../engine/skeleton.js';
import { autoSegmentParts, buildPartLayers } from '../engine/partCutter.js';
import { buildCharacterMesh, computeSkinWeights } from '../engine/meshSkinning.js';
import { ANIMATION_LIST } from '../engine/animations.js';
import {
  generateSpriteSheet,
  downloadCanvasPNG,
  downloadJSON,
  exportAnimationGIF,
  exportAnimationWebM,
} from '../engine/exporter.js';
import { loadWorkspaceState } from '../ui/assetGallery.js';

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
};

const el = {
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

function buildSheet() {
  if (!state.processedCanvas || !state.skeleton) return;
  const scope = el.selExportScope.value;
  const frameSize = Number(el.selFrameSize.value) || 256;
  const frameCount = Number(el.selFrameCount.value) || 25;
  const directionMode = el.selDirectionMode.value || 'single';
  const engineFormat = el.selEngineFormat.value || 'phaser';
  const charName = el.inpCharName.value.trim() || state.charName;

  const animIds =
    scope === 'current'
      ? [state.activeAnim]
      : scope === 'core'
        ? ['idle', 'walk', 'run', 'jump', 'attack']
        : ANIMATION_LIST.map((a) => a.id);

  const animations = animIds.map((id) => {
    const def = ANIMATION_LIST.find((a) => a.id === id);
    return { id, frames: frameCount, fps: Math.round((def?.defaultFps || 12) * state.speed) };
  });

  const result = generateSpriteSheet({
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
  c.addEventListener('change', buildSheet);
});

el.btnDownloadPng.addEventListener('click', () => {
  if (!state.lastExport) buildSheet();
  if (state.lastExport) downloadCanvasPNG(state.lastExport.sheetCanvas, state.lastExport.imageFileName);
});

el.btnDownloadJson.addEventListener('click', () => {
  if (!state.lastExport) buildSheet();
  if (state.lastExport) downloadJSON(state.lastExport.metadata, state.lastExport.imageFileName.replace(/\.png$/, '.json'));
});

el.btnDownloadGif.addEventListener('click', () => {
  if (!state.processedCanvas || !state.skeleton) return;
  const animDef = ANIMATION_LIST.find((a) => a.id === state.activeAnim) || ANIMATION_LIST[0];
  exportAnimationGIF({
    imageCanvas: state.processedCanvas,
    partLayers: state.partLayers,
    mesh: state.mesh,
    skeleton: state.skeleton,
    renderMode: state.renderMode,
    animId: state.activeAnim,
    frameSize: Number(el.selFrameSize.value) || 256,
    frameCount: Number(el.selFrameCount.value) || animDef.defaultFrames || 25,
    fps: animDef.defaultFps || 14,
    speed: state.speed,
    flipX: state.flipX,
    pixelArt: state.pixelArt,
    intensity: state.intensity,
    squash: state.squash,
    showVfx: state.showVfx,
    slashColor: state.slashColor,
    filename: `${el.inpCharName.value.trim() || state.charName}_${state.activeAnim}.gif`,
  });
});

el.btnDownloadWebm.addEventListener('click', async () => {
  if (!state.processedCanvas || !state.skeleton) return;
  const orig = el.btnDownloadWebm.textContent;
  el.btnDownloadWebm.textContent = 'Merekam...';
  el.btnDownloadWebm.disabled = true;
  try {
    await exportAnimationWebM({
      imageCanvas: state.processedCanvas,
      partLayers: state.partLayers,
      mesh: state.mesh,
      skeleton: state.skeleton,
      renderMode: state.renderMode,
      animId: state.activeAnim,
      frameSize: Number(el.selFrameSize.value) || 256,
      speed: state.speed,
      flipX: state.flipX,
      pixelArt: state.pixelArt,
      intensity: state.intensity,
      squash: state.squash,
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

function initReady(canvas, skeleton) {
  state.processedCanvas = canvas;
  state.skeleton = skeleton;
  const partMap = autoSegmentParts(canvas, skeleton);
  state.partLayers = state.renderMode === 'cutout_layers' ? buildPartLayers(canvas, partMap, skeleton) : null;
  state.mesh = buildCharacterMesh(canvas, 22);
  computeSkinWeights(state.mesh, canvas, skeleton, 3.2, partMap);
  el.inpCharName.value = state.charName;
  buildSheet();
}

(async () => {
  const ws = await loadWorkspaceState();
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

  if (ws?.processedDataUrl && ws?.skeleton) {
    const img = new Image();
    img.onload = () => initReady(imageToCanvas(img, Math.max(img.width, img.height)), ws.skeleton);
    img.src = ws.processedDataUrl;
    return;
  }

  const key = ws?.presetKey || 'charlotte';
  const url = PRESET_URLS[key] || PRESET_URLS.charlotte;
  const img = new Image();
  img.onload = () => {
    const raw = imageToCanvas(img, 320);
    const canvas = key === 'knight' ? raw : normalizeCharacterCanvas(raw, 0.16);
    const skel = autoDetectSkeleton(canvas, ws?.templateId || 'auto_smart', ws?.viewDirection || 'front', ws?.characterType || 'auto');
    initReady(canvas, skel);
  };
  img.src = url;
})();

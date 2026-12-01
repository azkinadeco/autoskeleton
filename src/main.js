/**
 * Auto Skeleton Studio v5 — Clean 2-Panel Controller
 * - Accurate Retina DPR pointer-to-canvas coordinate mapping
 * - Static Bind-Pose freeze in Setup/Pivot mode (pins never run away)
 * - 6-Pin Simple Pivot Mode (default) with automatic intermediate joint interpolation + 16-Pin Advanced toggle
 * - Zero FK/animation computation on pointermove (cached lastPosedJoints)
 * - Offline IndexedDB Asset Gallery with bulk upload & auto-saved rigs
 */

import {
  imageToCanvas,
  hasTransparency,
  removeBackground,
  normalizeCharacterCanvas,
  createDemoCharacterCanvas,
} from './utils/imageProcessing.js';
import { PRESET_URLS } from './utils/presetUrls.js';
import {
  RIG_TEMPLATES,
  autoDetectSkeleton,
  solveForwardKinematics,
} from './engine/skeleton.js';
import {
  PART_DEFINITIONS,
  PART_BY_ID,
  autoSegmentParts,
  buildPartLayers,
  renderCutoutCharacter,
} from './engine/partCutter.js';
import {
  buildCharacterMesh,
  computeSkinWeights,
  deformMesh,
  renderDeformedMesh2D,
} from './engine/meshSkinning.js';
import {
  drawOverlay,
  SIMPLE_JOINT_IDS,
  getShortJointLabel,
} from './engine/renderer.js';
import {
  ANIMATION_LIST,
  evaluateAnimation,
  parseCustomActionPrompt,
} from './engine/animations.js';
import {
  generateSpriteSheet,
  downloadCanvasPNG,
  downloadJSON,
  exportAnimationWebM,
  exportAnimationGIF,
} from './engine/exporter.js';
import {
  listSavedAssets,
  saveAssetRecord,
  deleteAssetRecord,
  createThumbnailDataUrl,
} from './ui/assetGallery.js';

// Lazy-loaded Video-to-SpriteSheet module
let videoToSheet = null;
let videoToSheetLoading = false;
async function ensureVideoToSheet() {
  if (videoToSheet || videoToSheetLoading) return;
  videoToSheetLoading = true;
  const mod = await import('./ui/videoToSheet.js');
  videoToSheet = mod.initVideoToSheet({ getCharName: () => el.inpCharName.value.trim() });
  videoToSheet.setActive(state.mode === 'videosheet');
}

const prefersReducedMotion =
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const state = {
  mode: 'setup', // 'setup' | 'animate' | 'videosheet'
  animateView: 'single', // 'single' | 'grid'
  perfMode: 'fast', // 'fast' | 'hd'
  rigTool: 'pivot', // 'pivot' | 'brush'
  viewDirection: 'front', // 'front' | 'side_right' | 'side_left' | 'back'
  renderMode: 'hybrid_mesh', // 'hybrid_mesh' | 'cutout_layers'
  templateId: 'auto_smart',
  advancedPivots: true,
  lastGridTick: 0,

  rawCanvas: null,
  processedCanvas: null,
  skeleton: null,
  partMap: null,
  partLayers: null,
  mesh: null,
  lockCutMask: false,
  undoStack: [],

  savedAssets: [],
  activeAssetId: null,

  explodeAmount: 0,
  explodeTarget: null,

  selectedPartId: 'forearm_weapon_r',
  brushRadius: 10,
  showPartMask: false,

  removeBg: true,
  bgTolerance: 30,
  pixelArt: false,
  mirrorRig: false,
  showSkeleton: false,
  showHitboxes: false,
  showVfx: true,
  onionSkin: false,
  slashColor: '',
  flipX: false,

  activeAnim: 'combo',
  playing: !prefersReducedMotion,
  phase: 0,
  speed: 1.0,
  intensity: 1.0,
  squash: 1.0,
  zoom: 1.15,

  selectedJointId: 'chest',
  hoveredJointId: null,
  draggingJointId: null,
  paintingPart: false,
  lastPosedJoints: null,

  multiGridCards: [],
  lastExport: null,
};

const el = {
  charCanvas: document.getElementById('glCanvas'),
  overlayCanvas: document.getElementById('overlayCanvas'),
  multiGridView: document.getElementById('multiGridView'),
  videoSheetView: document.getElementById('videoSheetView'),
  viewportStage: document.getElementById('viewportStage'),
  viewportHint: document.getElementById('viewportHint'),
  backdropSwitcher: document.getElementById('backdropSwitcher'),
  timelineBar: document.getElementById('timelineBar'),
  frameStripBar: document.getElementById('frameStripBar'),

  tabBtns: document.querySelectorAll('.tab-btn'),
  studioGrid: document.getElementById('studioGrid'),
  panelLeft: document.getElementById('panelLeft'),
  btnViewSingle: document.getElementById('btnViewSingle'),
  btnViewGrid: document.getElementById('btnViewGrid'),

  selPerfMode: document.getElementById('selPerfMode'),
  fileInput: document.getElementById('fileInput'),
  dropzone: document.getElementById('dropzone'),
  selPresetChar: document.getElementById('selPresetChar'),
  assetGalleryList: document.getElementById('assetGalleryList'),

  dirBtns: document.querySelectorAll('.dir-btn'),
  selRenderMode: document.getElementById('selRenderMode'),
  selTemplate: document.getElementById('selTemplate'),
  btnSmartAutoPivot: document.getElementById('btnSmartAutoPivot'),
  chkAdvancedPivots: document.getElementById('chkAdvancedPivots'),
  lblSelectedPivot: document.getElementById('lblSelectedPivot'),
  btnNudgeLeft: document.getElementById('btnNudgeLeft'),
  btnNudgeRight: document.getElementById('btnNudgeRight'),
  btnNudgeUp: document.getElementById('btnNudgeUp'),
  btnNudgeDown: document.getElementById('btnNudgeDown'),
  rngCustomAngle: document.getElementById('rngCustomAngle'),
  valCustomAngle: document.getElementById('valCustomAngle'),
  chkLockCutMask: document.getElementById('chkLockCutMask'),
  chkMirror: document.getElementById('chkMirror'),
  btnUndoRig: document.getElementById('btnUndoRig'),
  btnSaveRig: document.getElementById('btnSaveRig'),
  rigFileInput: document.getElementById('rigFileInput'),

  btnToggleExplode: document.getElementById('btnToggleExplode'),
  rngExplode: document.getElementById('rngExplode'),
  valExplode: document.getElementById('valExplode'),
  partList: document.getElementById('partList'),
  btnToolPivot: document.getElementById('btnToolPivot'),
  btnToolBrush: document.getElementById('btnToolBrush'),
  brushControls: document.getElementById('brushControls'),
  rngBrushSize: document.getElementById('rngBrushSize'),
  valBrushSize: document.getElementById('valBrushSize'),
  chkShowPartMask: document.getElementById('chkShowPartMask'),

  chkRemoveBg: document.getElementById('chkRemoveBg'),
  rngBgTol: document.getElementById('rngBgTol'),
  valBgTol: document.getElementById('valBgTol'),
  bgToleranceGroup: document.getElementById('bgToleranceGroup'),
  chkPixelArt: document.getElementById('chkPixelArt'),
  chkShowSkeleton: document.getElementById('chkShowSkeleton'),
  chkShowHitboxes: document.getElementById('chkShowHitboxes'),
  chkShowVfx: document.getElementById('chkShowVfx'),
  chkOnionSkin: document.getElementById('chkOnionSkin'),
  chkFlipX: document.getElementById('chkFlipX'),

  inpCustomPrompt: document.getElementById('inpCustomPrompt'),
  btnApplyPrompt: document.getElementById('btnApplyPrompt'),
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

  btnOpenExport: document.getElementById('btnOpenExport'),
  btnCloseExport: document.getElementById('btnCloseExport'),
  exportModal: document.getElementById('exportModal'),
  cloudModal: document.getElementById('cloudModal'),
  inpCharName: document.getElementById('inpCharName'),
  selDirectionMode: document.getElementById('selDirectionMode'),
  selExportScope: document.getElementById('selExportScope'),
  selFrameSize: document.getElementById('selFrameSize'),
  selFrameCount: document.getElementById('selFrameCount'),
  selEngineFormat: document.getElementById('selEngineFormat'),
  btnDownloadGif: document.getElementById('btnDownloadGif'),
  btnDownloadWebm: document.getElementById('btnDownloadWebm'),
  btnDownloadJson: document.getElementById('btnDownloadJson'),
  btnDownloadPng: document.getElementById('btnDownloadPng'),
  exportPreviewCanvas: document.getElementById('exportPreviewCanvas'),
  lblSheetDims: document.getElementById('lblSheetDims'),
  preCodeSnippet: document.getElementById('preCodeSnippet'),
  btnCopyCode: document.getElementById('btnCopyCode'),
};

const charCtx = el.charCanvas.getContext('2d');
const overlayCtx = el.overlayCanvas.getContext('2d');

function getViewTransform() {
  const w = el.charCanvas.width;
  const h = el.charCanvas.height;
  const cw = state.processedCanvas?.width || 384;
  const ch = state.processedCanvas?.height || 384;
  const baseScale = Math.min((w * 0.68) / cw, (h * 0.76) / ch);
  const scale = baseScale * state.zoom;
  return {
    offsetX: (w - cw * scale) * 0.5,
    offsetY: (h - ch * scale) * 0.52,
    scale,
    flipX: state.flipX,
  };
}

// Accurate Retina DPR mapping: always uses actual canvas backing size / CSS rect size
function screenToCharacter(clientX, clientY) {
  const rect = el.overlayCanvas.getBoundingClientRect();
  const scaleX = el.overlayCanvas.width / Math.max(1, rect.width);
  const scaleY = el.overlayCanvas.height / Math.max(1, rect.height);
  const sx = (clientX - rect.left) * scaleX;
  const sy = (clientY - rect.top) * scaleY;
  const view = getViewTransform();
  const cw = state.processedCanvas?.width || 384;
  let mx = (sx - view.offsetX) / view.scale;
  const my = (sy - view.offsetY) / view.scale;
  if (view.flipX) mx = cw - mx;
  return { x: mx, y: my, sx, sy };
}

function pushUndo() {
  if (!state.skeleton || !state.partMap) return;
  state.undoStack.push({
    joints: JSON.parse(JSON.stringify(state.skeleton.joints)),
    partMap: new Uint8Array(state.partMap),
  });
  if (state.undoStack.length > 25) state.undoStack.shift();
}

function popUndo() {
  if (!state.skeleton || state.undoStack.length === 0) return;
  const prev = state.undoStack.pop();
  state.skeleton.joints = prev.joints;
  state.partMap = prev.partMap;
  rebuildMeshAndLayersFromCurrentRig();
  persistActiveAssetRig();
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (el.exportModal && !el.exportModal.classList.contains('hidden')) {
      el.exportModal.classList.add('hidden');
      return;
    }
    if (el.cloudModal && !el.cloudModal.classList.contains('hidden')) {
      el.cloudModal.classList.add('hidden');
      return;
    }
  }
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    popUndo();
  }
});
el.btnUndoRig?.addEventListener('click', popUndo);

function updateDirectionButtonsUI() {
  el.dirBtns.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.dir === state.viewDirection);
  });
}

function updatePivotInspectorUI() {
  if (!state.skeleton || !el.lblSelectedPivot) return;
  const jt = state.skeleton.joints.find((j) => j.id === state.selectedJointId) || state.skeleton.joints[0];
  if (!jt) return;
  el.lblSelectedPivot.textContent = getShortJointLabel(jt);
  const deg = Math.round(((jt.customAngle || 0) * 180) / Math.PI);
  if (el.rngCustomAngle) el.rngCustomAngle.value = String(deg);
  if (el.valCustomAngle) el.valCustomAngle.textContent = `${deg}°`;
}

// ---- 6-Pin Simple Pivot Interpolation ----
function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function interpolateIntermediateJoints(movedJoint, dx, dy, cw, ch) {
  if (!state.skeleton || state.advancedPivots) return;
  const byId = Object.fromEntries(state.skeleton.joints.map((j) => [j.id, j]));
  const shift = (id, fx, fy) => {
    const j = byId[id];
    if (!j) return;
    j.x = clamp(j.x + dx * fx, 0, cw);
    j.y = clamp(j.y + dy * fy, 0, ch);
  };
  const midpoint = (targetId, aId, bId, bendX = 0, bendY = 0) => {
    const t = byId[targetId];
    const a = byId[aId];
    const b = byId[bId];
    if (!t || !a || !b) return;
    t.x = clamp((a.x + b.x) * 0.5 + bendX, 0, cw);
    t.y = clamp((a.y + b.y) * 0.5 + bendY, 0, ch);
  };

  switch (movedJoint.id) {
    case 'head':
      shift('neck', 0.45, 0.45);
      break;
    case 'chest':
      shift('hip', 0.65, 0.65);
      shift('neck', 0.45, 0.45);
      shift('shoulder_l', 0.6, 0.6);
      shift('shoulder_r', 0.6, 0.6);
      break;
    case 'hand_r':
      midpoint('elbow_r', 'shoulder_r', 'hand_r');
      shift('weapon_r', 1, 1);
      break;
    case 'hand_l':
      midpoint('elbow_l', 'shoulder_l', 'hand_l');
      shift('weapon_l', 1, 1);
      break;
    case 'foot_l':
      midpoint('knee_l', byId.hip_l ? 'hip_l' : 'hip', 'foot_l');
      break;
    case 'foot_r':
      midpoint('knee_r', byId.hip_r ? 'hip_r' : 'hip', 'foot_r');
      break;
    default:
      break;
  }
}

function applyJointMove(jt, newX, newY) {
  const cw = state.processedCanvas?.width || 384;
  const ch = state.processedCanvas?.height || 384;
  const clampedX = clamp(newX, 0, cw);
  const clampedY = clamp(newY, 0, ch);
  const dx = clampedX - jt.x;
  const dy = clampedY - jt.y;
  jt.x = clampedX;
  jt.y = clampedY;

  interpolateIntermediateJoints(jt, dx, dy, cw, ch);

  if (state.mirrorRig && jt.mirror) {
    const partner = state.skeleton.joints.find((j) => j.id === jt.mirror);
    if (partner) {
      const cx = state.skeleton.centerX;
      const px = clamp(cx + (cx - jt.x), 0, cw);
      const py = jt.y;
      const pdx = px - partner.x;
      const pdy = py - partner.y;
      partner.x = px;
      partner.y = py;
      interpolateIntermediateJoints(partner, pdx, pdy, cw, ch);
    }
  }
}

// ---- Character Loading Pipeline ----
function loadRawCanvas(rawCanvas, {
  suggestedName = 'aetheria_hero',
  preserveExactFrame = false,
  templateId = 'auto_smart',
  viewDirection = 'front',
  renderMode = 'hybrid_mesh',
  pixelArt = false,
  savedSkeleton = null,
  assetId = null,
} = {}) {
  state.rawCanvas = rawCanvas;
  state.undoStack = [];
  state.templateId = templateId;
  state.viewDirection = viewDirection;
  state.renderMode = renderMode;
  state.pixelArt = pixelArt;
  state.activeAssetId = assetId;

  if (el.selTemplate) el.selTemplate.value = templateId;
  if (el.selRenderMode) el.selRenderMode.value = renderMode;
  if (el.chkPixelArt) el.chkPixelArt.checked = pixelArt;
  updateDirectionButtonsUI();

  el.inpCharName.value = suggestedName.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase() || 'aetheria_hero';

  const alreadyTransparent = hasTransparency(rawCanvas);
  state.removeBg = !alreadyTransparent;
  el.chkRemoveBg.checked = state.removeBg;
  el.bgToleranceGroup.style.opacity = state.removeBg ? '1' : '0.45';

  if (savedSkeleton && Array.isArray(savedSkeleton.joints)) {
    state.skeleton = JSON.parse(JSON.stringify(savedSkeleton));
    rebuildCharacterPipeline(false, preserveExactFrame);
  } else {
    rebuildCharacterPipeline(true, preserveExactFrame);
  }
  renderAssetGalleryUI();
}

function rebuildCharacterPipeline(redetectRig = true, preserveExactFrame = false) {
  if (!state.rawCanvas) return;

  let working = state.rawCanvas;
  if (state.removeBg) {
    working = removeBackground(working, {
      tolerance: state.bgTolerance,
      feather: 1,
      removeInteriorPockets: true,
    });
  }
  state.processedCanvas = preserveExactFrame
    ? working
    : normalizeCharacterCanvas(working, 0.16);

  if (redetectRig || !state.skeleton) {
    state.skeleton = autoDetectSkeleton(state.processedCanvas, state.templateId, state.viewDirection);
  }
  state.skeleton.viewDirection = state.viewDirection;

  state.partMap = autoSegmentParts(state.processedCanvas, state.skeleton);
  rebuildMeshAndLayersFromCurrentRig();
}

function ensurePartLayers() {
  if (!state.partLayers && state.processedCanvas && state.partMap && state.skeleton) {
    state.partLayers = buildPartLayers(state.processedCanvas, state.partMap, state.skeleton);
    buildPartListUI();
  }
  return state.partLayers;
}

function rebuildMeshAndLayersFromCurrentRig() {
  if (!state.processedCanvas || !state.skeleton || !state.partMap) return;

  if (state.renderMode === 'cutout_layers' || state.explodeAmount > 0.01 || state.rigTool === 'brush') {
    state.partLayers = buildPartLayers(state.processedCanvas, state.partMap, state.skeleton);
    buildPartListUI();
  } else {
    state.partLayers = null;
  }

  const meshCols = state.perfMode === 'fast' ? 30 : 38;
  state.mesh = buildCharacterMesh(state.processedCanvas, meshCols);
  computeSkinWeights(state.mesh, state.processedCanvas, state.skeleton, 3.2, state.partMap);

  updatePivotInspectorUI();
}

function applyPivotChangeAndRebuild() {
  if (!state.processedCanvas || !state.skeleton) return;
  if (!state.lockCutMask) {
    state.partMap = autoSegmentParts(state.processedCanvas, state.skeleton);
  }
  rebuildMeshAndLayersFromCurrentRig();
  persistActiveAssetRig();
}

// ---- Offline IndexedDB Asset Gallery ----
async function refreshAssetGallery() {
  state.savedAssets = await listSavedAssets();
  renderAssetGalleryUI();
}

async function persistActiveAssetRig() {
  if (!state.activeAssetId || !state.skeleton) return;
  const rec = state.savedAssets.find((a) => a.id === state.activeAssetId);
  if (!rec) return;
  const updated = {
    ...rec,
    viewDirection: state.viewDirection,
    renderMode: state.renderMode,
    templateId: state.templateId,
    pixelArt: state.pixelArt,
    skeleton: JSON.parse(JSON.stringify(state.skeleton)),
    updatedAt: Date.now(),
  };
  await saveAssetRecord(updated);
  const idx = state.savedAssets.findIndex((a) => a.id === rec.id);
  if (idx >= 0) state.savedAssets[idx] = updated;
}

function renderAssetGalleryUI() {
  if (!el.assetGalleryList) return;
  el.assetGalleryList.innerHTML = '';
  for (const rec of state.savedAssets) {
    const card = document.createElement('div');
    card.className = 'asset-item' + (state.activeAssetId === rec.id ? ' active' : '');
    card.title = rec.name;
    card.innerHTML = `
      <img src="${rec.thumbUrl || rec.dataUrl}" alt="${rec.name}" loading="lazy" />
      <span class="asset-item-name">${rec.name}</span>
      <button class="asset-item-del" type="button" title="Hapus aset" aria-label="Hapus ${rec.name}">✕</button>
    `;
    card.addEventListener('click', (e) => {
      if (e.target.classList.contains('asset-item-del')) return;
      const img = new Image();
      img.onload = () => {
        loadRawCanvas(imageToCanvas(img, 540), {
          suggestedName: rec.name,
          preserveExactFrame: false,
          templateId: rec.templateId || 'auto_smart',
          viewDirection: rec.viewDirection || 'front',
          renderMode: rec.renderMode || 'hybrid_mesh',
          pixelArt: !!rec.pixelArt,
          savedSkeleton: rec.skeleton || null,
          assetId: rec.id,
        });
      };
      img.src = rec.dataUrl;
    });
    card.querySelector('.asset-item-del').addEventListener('click', async (e) => {
      e.stopPropagation();
      await deleteAssetRecord(rec.id);
      if (state.activeAssetId === rec.id) state.activeAssetId = null;
      await refreshAssetGallery();
    });
    el.assetGalleryList.appendChild(card);
  }
}

// ---- Built-in Presets ----
function loadPresetCharacter(presetKey) {
  const dim = 420;
  const loadFromUrl = (url, opts) => {
    const img = new Image();
    img.onload = () => loadRawCanvas(imageToCanvas(img, opts.dim || dim), { ...opts, assetId: null });
    img.src = url;
  };

  if (presetKey === 'charlotte') {
    loadFromUrl(PRESET_URLS.charlotte, { suggestedName: 'bloody_charlotte', templateId: 'auto_smart', viewDirection: 'front', renderMode: 'hybrid_mesh', pixelArt: false });
  } else if (presetKey === 'sven') {
    loadFromUrl(PRESET_URLS.sven, { suggestedName: 'aetheria_sven', templateId: 'front_aetheria', viewDirection: 'front', renderMode: 'hybrid_mesh', pixelArt: false });
  } else if (presetKey === 'kali') {
    loadFromUrl(PRESET_URLS.kali, { suggestedName: 'aetheria_kali', templateId: 'front_aetheria', viewDirection: 'front', renderMode: 'hybrid_mesh', pixelArt: false });
  } else if (presetKey === 'ymir') {
    loadFromUrl(PRESET_URLS.ymir, { suggestedName: 'aetheria_ymir', templateId: 'creature_simple', viewDirection: 'front', renderMode: 'hybrid_mesh', pixelArt: false });
  } else if (presetKey === 'knight') {
    loadFromUrl(PRESET_URLS.knight, { dim: 512, suggestedName: 'ch1_knight', preserveExactFrame: true, templateId: 'knight_34', viewDirection: 'side_right', renderMode: 'cutout_layers', pixelArt: true });
  } else {
    loadRawCanvas(createDemoCharacterCanvas(), { suggestedName: 'aetheria_demo', templateId: 'humanoid_front', viewDirection: 'front', renderMode: 'hybrid_mesh', pixelArt: false, assetId: null });
  }
}

el.selPresetChar?.addEventListener('change', () => {
  loadPresetCharacter(el.selPresetChar.value);
});

// ---- 4-Direction Buttons & Render Mode ----
el.dirBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const newDir = btn.dataset.dir;
    state.viewDirection = newDir;
    updateDirectionButtonsUI();

    if (state.skeleton) {
      state.skeleton.viewDirection = newDir;
      const tplView = RIG_TEMPLATES[state.templateId]?.defaultView;
      if (tplView && tplView !== newDir) {
        state.templateId = 'auto_smart';
        if (el.selTemplate) el.selTemplate.value = state.templateId;
      }
      if (newDir === 'front' || newDir === 'back') state.renderMode = 'hybrid_mesh';
      if (el.selRenderMode) el.selRenderMode.value = state.renderMode;
      pushUndo();
      state.skeleton = autoDetectSkeleton(state.processedCanvas, state.templateId, newDir);
      state.skeleton.viewDirection = newDir;
      state.partMap = autoSegmentParts(state.processedCanvas, state.skeleton);
      rebuildMeshAndLayersFromCurrentRig();
      persistActiveAssetRig();
    }
  });
});

el.selRenderMode?.addEventListener('change', () => {
  state.renderMode = el.selRenderMode.value;
  if (state.renderMode === 'cutout_layers') ensurePartLayers();
  persistActiveAssetRig();
});

el.chkAdvancedPivots?.addEventListener('change', () => {
  state.advancedPivots = el.chkAdvancedPivots.checked;
  updateHintText();
});

// ---- Part List & Explode Controls ----
function buildPartListUI() {
  if (!el.partList) return;
  el.partList.innerHTML = '';

  const sorted = PART_DEFINITIONS.slice().sort((a, b) => b.zIndex - a.zIndex);
  for (const def of sorted) {
    const layer = state.partLayers?.[def.id];
    const row = document.createElement('div');
    row.className = 'part-item' + (state.selectedPartId === def.id ? ' active' : '');
    row.innerHTML = `
      <span class="part-dot" style="background:${def.color}"></span>
      <span class="part-name">${def.label}</span>
      <span class="part-pivot-tag">${def.pivotJoint}</span>
      <button class="part-eye" type="button" title="Tampilkan/Sembunyikan Bagian">${layer?.hidden ? 'Off' : 'On'}</button>
    `;
    row.addEventListener('click', (e) => {
      if (e.target.classList.contains('part-eye')) return;
      state.selectedPartId = def.id;
      state.selectedJointId = def.pivotJoint;
      updatePivotInspectorUI();
      buildPartListUI();
    });
    row.querySelector('.part-eye').addEventListener('click', (e) => {
      e.stopPropagation();
      if (layer) {
        layer.hidden = !layer.hidden;
        buildPartListUI();
      }
    });
    el.partList.appendChild(row);
  }
}

function setExplodeAmount(val) {
  state.explodeAmount = Math.max(0, Math.min(1, val));
  if (state.explodeAmount > 0.01) ensurePartLayers();
  el.rngExplode.value = String(Math.round(state.explodeAmount * 100));
  el.valExplode.textContent = `${Math.round(state.explodeAmount * 100)}%`;
  el.btnToggleExplode.textContent =
    state.explodeAmount > 0.15 ? 'Satukan kembali' : 'Pisahkan 10 bagian';
}

el.rngExplode?.addEventListener('input', () => {
  state.explodeTarget = null;
  setExplodeAmount(Number(el.rngExplode.value) / 100);
});

el.btnToggleExplode?.addEventListener('click', () => {
  state.explodeTarget = state.explodeAmount > 0.15 ? 0 : 0.78;
});

function setRigTool(tool) {
  state.rigTool = tool;
  el.btnToolPivot?.classList.toggle('active', tool === 'pivot');
  el.btnToolBrush?.classList.toggle('active', tool === 'brush');
  el.brushControls?.classList.toggle('hidden', tool !== 'brush');
  state.showPartMask = tool === 'brush';
  if (el.chkShowPartMask) el.chkShowPartMask.checked = state.showPartMask;
  if (tool === 'brush') ensurePartLayers();
}

el.btnToolPivot?.addEventListener('click', () => setRigTool('pivot'));
el.btnToolBrush?.addEventListener('click', () => setRigTool('brush'));

el.rngBrushSize?.addEventListener('input', () => {
  state.brushRadius = Number(el.rngBrushSize.value);
  el.valBrushSize.textContent = `${state.brushRadius}px`;
});

el.chkShowPartMask?.addEventListener('change', () => {
  state.showPartMask = el.chkShowPartMask.checked;
});

// ---- Pivot Inspector Fine Nudge & Custom Angle ----
function nudgeSelectedPivot(dx, dy) {
  if (!state.skeleton || !state.selectedJointId) return;
  const jt = state.skeleton.joints.find((j) => j.id === state.selectedJointId);
  if (!jt) return;
  pushUndo();
  applyJointMove(jt, jt.x + dx, jt.y + dy);
  applyPivotChangeAndRebuild();
}

el.btnNudgeLeft?.addEventListener('click', () => nudgeSelectedPivot(-2, 0));
el.btnNudgeRight?.addEventListener('click', () => nudgeSelectedPivot(2, 0));
el.btnNudgeUp?.addEventListener('click', () => nudgeSelectedPivot(0, -2));
el.btnNudgeDown?.addEventListener('click', () => nudgeSelectedPivot(0, 2));

el.rngCustomAngle?.addEventListener('input', () => {
  if (!state.skeleton || !state.selectedJointId) return;
  const jt = state.skeleton.joints.find((j) => j.id === state.selectedJointId);
  if (!jt) return;
  const deg = Number(el.rngCustomAngle.value);
  el.valCustomAngle.textContent = `${deg}°`;
  jt.customAngle = (deg * Math.PI) / 180;
});

el.chkLockCutMask?.addEventListener('change', () => {
  state.lockCutMask = el.chkLockCutMask.checked;
});

// ---- Bulk File Upload + IndexedDB Save ----
function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function handleImageFiles(fileList) {
  const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
  if (!files.length) return;

  let lastLoaded = null;
  for (const file of files) {
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const img = await loadImage(dataUrl);
      const thumbUrl = createThumbnailDataUrl(img, 128);
      const baseName = file.name.replace(/\.[^/.]+$/, '');
      const id = `asset_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const record = {
        id,
        name: baseName,
        dataUrl,
        thumbUrl,
        viewDirection: state.viewDirection,
        templateId: 'auto_smart',
        renderMode: 'hybrid_mesh',
        pixelArt: false,
        skeleton: null,
        updatedAt: Date.now(),
      };
      await saveAssetRecord(record);
      lastLoaded = { img, record };
    } catch (_) {}
  }

  await refreshAssetGallery();
  if (lastLoaded) {
    loadRawCanvas(imageToCanvas(lastLoaded.img, 540), {
      suggestedName: lastLoaded.record.name,
      preserveExactFrame: false,
      templateId: 'auto_smart',
      viewDirection: state.viewDirection,
      renderMode: 'hybrid_mesh',
      pixelArt: false,
      assetId: lastLoaded.record.id,
    });
    persistActiveAssetRig();
  }
}

el.fileInput?.addEventListener('change', (e) => {
  if (e.target.files?.length) {
    handleImageFiles(e.target.files);
    e.target.value = '';
  }
});

el.dropzone?.addEventListener('click', () => el.fileInput.click());
el.dropzone?.addEventListener('dragover', (e) => {
  e.preventDefault();
  el.dropzone.classList.add('dragover');
});
el.dropzone?.addEventListener('dragleave', () => el.dropzone.classList.remove('dragover'));
el.dropzone?.addEventListener('drop', (e) => {
  e.preventDefault();
  el.dropzone.classList.remove('dragover');
  if (e.dataTransfer.files?.length) handleImageFiles(e.dataTransfer.files);
});

el.viewportStage.addEventListener('dragover', (e) => e.preventDefault());
el.viewportStage.addEventListener('drop', (e) => {
  e.preventDefault();
  if (e.dataTransfer.files?.length) handleImageFiles(e.dataTransfer.files);
});

el.btnSmartAutoPivot?.addEventListener('click', () => {
  if (!state.processedCanvas) return;
  pushUndo();
  state.templateId = el.selTemplate.value;
  state.skeleton = autoDetectSkeleton(state.processedCanvas, state.templateId, state.viewDirection);
  state.partMap = autoSegmentParts(state.processedCanvas, state.skeleton);
  rebuildMeshAndLayersFromCurrentRig();
  persistActiveAssetRig();
});

el.backdropSwitcher.querySelectorAll('.bg-swatch').forEach((btn) => {
  btn.addEventListener('click', () => {
    el.viewportStage.classList.remove('bg-checker', 'bg-dark', 'bg-grass', 'bg-light');
    el.viewportStage.classList.add(btn.dataset.bg);
    el.backdropSwitcher.querySelectorAll('.bg-swatch').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
  });
});

// ---- Multi-Animation Grid Builder ----
function buildMultiGridCards() {
  if (!el.multiGridView) return;
  el.multiGridView.innerHTML = '';
  state.multiGridCards = [];

  const showcaseAnims = ['combo', 'idle', 'walk', 'run', 'attack', 'jump', 'cast', 'dash', 'block', 'gather', 'hurt', 'victory'];
  for (const animId of showcaseAnims) {
    const def = ANIMATION_LIST.find((a) => a.id === animId);
    if (!def) continue;

    const card = document.createElement('div');
    card.className = 'multi-card' + (state.activeAnim === animId ? ' active' : '');
    card.innerHTML = `
      <div class="multi-card-header">
        <span>${def.name}</span>
        <span class="badge">${def.defaultFrames}f</span>
      </div>
      <canvas width="160" height="160"></canvas>
      <div class="btn-row" style="width:100%">
        <button class="btn btn-secondary btn-sm btn-pick" type="button">Pilih</button>
        <button class="btn btn-primary btn-sm btn-dl-strip" type="button">PNG</button>
      </div>
    `;

    const canvas = card.querySelector('canvas');
    const ctx = canvas.getContext('2d');

    const pickAnim = () => {
      state.activeAnim = animId;
      buildAnimationButtons();
      buildFrameStripBar();
      setAnimateView('single');
    };

    card.querySelector('.btn-pick').addEventListener('click', (e) => {
      e.stopPropagation();
      pickAnim();
    });

    card.querySelector('.btn-dl-strip').addEventListener('click', (e) => {
      e.stopPropagation();
      if (!state.processedCanvas || !state.skeleton) return;
      const charName = el.inpCharName.value.trim() || 'hero';
      const res = generateSpriteSheet({
        imageCanvas: state.processedCanvas,
        partLayers: state.partLayers,
        mesh: state.mesh,
        skeleton: state.skeleton,
        renderMode: state.renderMode,
        animations: [{ id: animId, frames: def.defaultFrames, fps: def.defaultFps }],
        frameSize: Number(el.selFrameSize.value) || 256,
        padding: 4,
        flipX: state.flipX,
        pixelArt: state.pixelArt,
        intensity: state.intensity,
        squash: state.squash,
        showVfx: state.showVfx,
        slashColor: state.slashColor || null,
        characterName: `${charName}_${animId}`,
        engineFormat: 'phaser',
      });
      downloadCanvasPNG(res.sheetCanvas, `${charName}_${animId}_strip.png`);
    });

    card.addEventListener('click', pickAnim);
    el.multiGridView.appendChild(card);
    state.multiGridCards.push({ animId, def, canvas, ctx });
  }
}

// ---- 3-Tab Mode Switching & Single/Grid View Toggle ----
function updateHintText() {
  if (!el.viewportHint) return;
  if (state.mode === 'videosheet') {
    el.viewportHint.textContent = 'Drop video MP4/WebM (Wan / LTX / Kling / ComfyUI) → PNG Sprite Sheet + JSON otomatis';
  } else if (state.mode === 'setup') {
    el.viewportHint.textContent = state.advancedPivots
      ? 'Mode 16 Pin: tarik pin mana saja (karakter diam saat edit pivot)'
      : 'Tarik 6 pin utama langsung di karakter — sendi tengah otomatis ikut';
  } else if (state.animateView === 'grid') {
    el.viewportHint.textContent = 'Klik kartu untuk preview besar • PNG untuk unduh langsung';
  } else {
    el.viewportHint.textContent = 'Pilih gerakan atau ketik Custom Action Prompt di kiri';
  }
}

function setAnimateView(viewMode) {
  state.animateView = viewMode;
  el.btnViewSingle?.classList.toggle('active', viewMode === 'single');
  el.btnViewGrid?.classList.toggle('active', viewMode === 'grid');
  if (state.mode === 'animate') {
    const isGrid = viewMode === 'grid';
    el.charCanvas.classList.toggle('hidden', isGrid);
    el.overlayCanvas.classList.toggle('hidden', isGrid);
    el.multiGridView?.classList.toggle('hidden', !isGrid);
    el.timelineBar.classList.toggle('hidden', isGrid);
    el.frameStripBar?.classList.toggle('hidden', isGrid);
    if (isGrid) buildMultiGridCards();
    updateHintText();
    handleResize();
  }
}

el.btnViewSingle?.addEventListener('click', () => setAnimateView('single'));
el.btnViewGrid?.addEventListener('click', () => setAnimateView('grid'));

function setMode(newMode) {
  state.mode = newMode;
  el.tabBtns.forEach((b) => {
    const active = b.dataset.mode === newMode;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', active ? 'true' : 'false');
  });

  const isVideoSheet = newMode === 'videosheet';
  const isAnimate = newMode === 'animate';
  const isGrid = isAnimate && state.animateView === 'grid';

  videoToSheet?.setActive(isVideoSheet);
  if (isVideoSheet) ensureVideoToSheet();

  el.studioGrid?.classList.toggle('full-stage', isVideoSheet);
  el.panelLeft?.classList.toggle('hidden', isVideoSheet);

  if (!isVideoSheet) {
    document.querySelectorAll('[data-tabs]').forEach((card) => {
      const allowed = card.dataset.tabs.split(',');
      card.classList.toggle('hidden', !allowed.includes(newMode));
    });
  }

  el.charCanvas.classList.toggle('hidden', isVideoSheet || isGrid);
  el.overlayCanvas.classList.toggle('hidden', isVideoSheet || isGrid);
  el.multiGridView?.classList.toggle('hidden', !isGrid);
  el.videoSheetView?.classList.toggle('hidden', !isVideoSheet);
  el.timelineBar.classList.toggle('hidden', !isAnimate || isGrid);
  el.frameStripBar?.classList.toggle('hidden', !isAnimate || isGrid);

  if (isGrid) buildMultiGridCards();
  updateHintText();
  handleResize();
}

el.tabBtns.forEach((btn) => {
  btn.addEventListener('click', () => setMode(btn.dataset.mode));
});

// ---- Direct Pivot Dragging (Zero FK on pointermove) ----
function getActiveJointMapForHitTest() {
  if (!state.skeleton) return {};
  if (state.mode === 'setup' || state.draggingJointId || !state.lastPosedJoints) {
    return Object.fromEntries(state.skeleton.joints.map((j) => [j.id, j]));
  }
  return state.lastPosedJoints;
}

function findNearestJoint(mx, my, maxDist = 34) {
  if (!state.skeleton) return null;
  const activeMap = getActiveJointMapForHitTest();
  const bh = state.skeleton.bounds?.height || 200;
  const filterSimple = state.mode === 'setup' && !state.advancedPivots;

  let best = null;
  let bestDist = maxDist;

  for (const jt of state.skeleton.joints) {
    if (filterSimple && !SIMPLE_JOINT_IDS.has(jt.id)) continue;
    const pos = activeMap[jt.id] || jt;
    const d = Math.hypot(pos.x - mx, pos.y - my);
    if (d < bestDist) {
      bestDist = d;
      best = jt;
    }
  }

  if (state.explodeAmount > 0.03) {
    for (const part of PART_DEFINITIONS) {
      const jt = state.skeleton.joints.find((j) => j.id === part.pivotJoint);
      const pos = activeMap[part.pivotJoint] || jt;
      if (!jt || !pos) continue;
      const expX = pos.x + state.explodeAmount * part.explodeVec.dx * bh;
      const expY = pos.y + state.explodeAmount * part.explodeVec.dy * bh;
      const d = Math.hypot(expX - mx, expY - my);
      if (d < bestDist) {
        bestDist = d;
        best = jt;
      }
    }
  }

  return best;
}

function canInteractWithPivots() {
  if (!state.skeleton) return false;
  if (state.mode === 'setup') return true;
  if (state.mode === 'animate' && state.animateView === 'single' && state.showSkeleton) return true;
  return false;
}

function paintPartAt(mx, my) {
  if (!state.partMap || !state.processedCanvas) return;
  const def = PART_BY_ID[state.selectedPartId];
  if (!def) return;

  const w = state.processedCanvas.width;
  const h = state.processedCanvas.height;
  const ctx = state.processedCanvas.getContext('2d', { willReadFrequently: true });
  const srcData = ctx.getImageData(0, 0, w, h).data;

  const r = state.brushRadius;
  const rSq = r * r;
  const cx = Math.round(mx);
  const cy = Math.round(my);

  for (let dy = -r; dy <= r; dy++) {
    const y = cy + dy;
    if (y < 0 || y >= h) continue;
    for (let dx = -r; dx <= r; dx++) {
      const x = cx + dx;
      if (x < 0 || x >= w) continue;
      if (dx * dx + dy * dy > rSq) continue;
      const pos = y * w + x;
      if (srcData[pos * 4 + 3] > 20) {
        state.partMap[pos] = def.index;
      }
    }
  }
}

el.overlayCanvas.addEventListener('pointerdown', (e) => {
  if (!state.skeleton) return;
  const pt = screenToCharacter(e.clientX, e.clientY);
  const view = getViewTransform();

  if (state.mode === 'setup' && state.rigTool === 'brush') {
    pushUndo();
    state.paintingPart = true;
    el.overlayCanvas.setPointerCapture(e.pointerId);
    paintPartAt(pt.x, pt.y);
    rebuildMeshAndLayersFromCurrentRig();
    return;
  }

  if (!canInteractWithPivots()) return;

  const jt = findNearestJoint(pt.x, pt.y, 34 / view.scale);
  if (jt) {
    pushUndo();
    state.draggingJointId = jt.id;
    state.selectedJointId = jt.id;
    updatePivotInspectorUI();
    el.overlayCanvas.setPointerCapture(e.pointerId);
    el.overlayCanvas.style.cursor = 'grabbing';
  }
});

el.overlayCanvas.addEventListener('pointermove', (e) => {
  if (!state.skeleton) {
    el.overlayCanvas.style.cursor = 'default';
    return;
  }
  const pt = screenToCharacter(e.clientX, e.clientY);
  const view = getViewTransform();

  if (state.paintingPart) {
    paintPartAt(pt.x, pt.y);
    return;
  }

  if (state.mode === 'setup' && state.rigTool === 'brush') {
    el.overlayCanvas.style.cursor = 'crosshair';
    return;
  }

  if (!canInteractWithPivots()) {
    el.overlayCanvas.style.cursor = 'default';
    return;
  }

  if (state.draggingJointId) {
    el.overlayCanvas.style.cursor = 'grabbing';
    const jt = state.skeleton.joints.find((j) => j.id === state.draggingJointId);
    if (jt) applyJointMove(jt, pt.x, pt.y);
  } else {
    const hovered = findNearestJoint(pt.x, pt.y, 34 / view.scale);
    state.hoveredJointId = hovered ? hovered.id : null;
    el.overlayCanvas.style.cursor = hovered ? 'grab' : 'default';
  }
});

el.overlayCanvas.addEventListener('pointerup', (e) => {
  if (state.paintingPart) {
    state.paintingPart = false;
    try { el.overlayCanvas.releasePointerCapture(e.pointerId); } catch (_) {}
    rebuildMeshAndLayersFromCurrentRig();
    return;
  }
  if (state.draggingJointId) {
    state.draggingJointId = null;
    el.overlayCanvas.style.cursor = 'grab';
    try { el.overlayCanvas.releasePointerCapture(e.pointerId); } catch (_) {}
    applyPivotChangeAndRebuild();
  }
});

// ---- Panel Controls ----
el.chkRemoveBg.addEventListener('change', () => {
  state.removeBg = el.chkRemoveBg.checked;
  el.bgToleranceGroup.style.opacity = state.removeBg ? '1' : '0.45';
  rebuildCharacterPipeline(false, false);
});

el.rngBgTol.addEventListener('input', () => {
  state.bgTolerance = Number(el.rngBgTol.value);
  el.valBgTol.textContent = String(state.bgTolerance);
});
el.rngBgTol.addEventListener('change', () => {
  if (state.removeBg) rebuildCharacterPipeline(false, false);
});

el.chkPixelArt.addEventListener('change', () => {
  state.pixelArt = el.chkPixelArt.checked;
});

el.selTemplate.addEventListener('change', () => {
  state.templateId = el.selTemplate.value;
  const tpl = RIG_TEMPLATES[state.templateId];
  if (tpl?.defaultView) {
    state.viewDirection = tpl.defaultView;
    updateDirectionButtonsUI();
  }
  if (state.templateId === 'knight_34') {
    state.renderMode = 'cutout_layers';
  } else if (state.viewDirection === 'front' || state.viewDirection === 'back') {
    state.renderMode = 'hybrid_mesh';
  }
  if (el.selRenderMode) el.selRenderMode.value = state.renderMode;

  pushUndo();
  state.skeleton = autoDetectSkeleton(state.processedCanvas, state.templateId, state.viewDirection);
  state.partMap = autoSegmentParts(state.processedCanvas, state.skeleton);
  rebuildMeshAndLayersFromCurrentRig();
  persistActiveAssetRig();
});

el.chkMirror.addEventListener('change', () => {
  state.mirrorRig = el.chkMirror.checked;
});

el.btnSaveRig.addEventListener('click', () => {
  if (!state.skeleton) return;
  const name = el.inpCharName.value.trim() || 'aetheria_hero';
  downloadJSON(
    {
      app: 'Auto Skeleton Studio v5',
      version: 5,
      viewDirection: state.viewDirection,
      renderMode: state.renderMode,
      skeleton: state.skeleton,
    },
    `${name}_rig.json`
  );
});

el.rigFileInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    try {
      const parsed = JSON.parse(ev.target.result);
      if (parsed.skeleton && Array.isArray(parsed.skeleton.joints)) {
        state.skeleton = parsed.skeleton;
        state.templateId = parsed.skeleton.templateId || 'auto_smart';
        state.viewDirection = parsed.viewDirection || parsed.skeleton.viewDirection || 'front';
        state.renderMode = parsed.renderMode || state.renderMode;
        el.selTemplate.value = state.templateId;
        if (el.selRenderMode) el.selRenderMode.value = state.renderMode;
        updateDirectionButtonsUI();
        state.partMap = autoSegmentParts(state.processedCanvas, state.skeleton);
        rebuildMeshAndLayersFromCurrentRig();
        persistActiveAssetRig();
      }
    } catch (_) {
      alert('File Rig JSON tidak valid.');
    }
  };
  reader.readAsText(file);
  e.target.value = '';
});

el.chkShowSkeleton.addEventListener('change', () => {
  state.showSkeleton = el.chkShowSkeleton.checked;
});
el.chkShowHitboxes?.addEventListener('change', () => {
  state.showHitboxes = el.chkShowHitboxes.checked;
});
el.chkShowVfx?.addEventListener('change', () => {
  state.showVfx = el.chkShowVfx.checked;
});
el.chkOnionSkin?.addEventListener('change', () => {
  state.onionSkin = el.chkOnionSkin.checked;
});
el.chkFlipX.addEventListener('change', () => {
  state.flipX = el.chkFlipX.checked;
});
el.selSlashColor?.addEventListener('change', () => {
  state.slashColor = el.selSlashColor.value;
});

function applyCustomActionPrompt() {
  if (!el.inpCustomPrompt) return;
  const res = parseCustomActionPrompt(el.inpCustomPrompt.value);
  state.activeAnim = res.animId;
  state.phase = 0;
  if (res.slashColor !== null) {
    state.slashColor = res.slashColor;
    if (el.selSlashColor) el.selSlashColor.value = res.slashColor;
  }
  state.speed = res.speed;
  if (el.rngSpeed) el.rngSpeed.value = String(res.speed);
  if (el.valSpeed) el.valSpeed.textContent = `${res.speed.toFixed(2)}x`;
  state.intensity = res.intensity;
  if (el.rngIntensity) el.rngIntensity.value = String(res.intensity);
  if (el.valIntensity) el.valIntensity.textContent = `${Math.round(res.intensity * 100)}%`;
  buildAnimationButtons();
  buildFrameStripBar();
  setAnimateView('single');
  if (state.mode !== 'animate') setMode('animate');
}

el.btnApplyPrompt?.addEventListener('click', applyCustomActionPrompt);
el.inpCustomPrompt?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') applyCustomActionPrompt();
});

function buildFrameStripBar() {
  if (!el.frameStripBar) return;
  el.frameStripBar.innerHTML = '';
  const animDef = ANIMATION_LIST.find((a) => a.id === state.activeAnim) || ANIMATION_LIST[0];
  const count = animDef.defaultFrames || 8;
  for (let i = 0; i < count; i++) {
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'frame-pill' + (i === 0 ? ' active' : '');
    pill.textContent = String(i + 1);
    pill.title = `Frame ${i + 1} / ${count}`;
    pill.addEventListener('click', () => {
      state.playing = false;
      el.btnPlayPause.textContent = 'Play';
      state.phase = i / count;
      el.rngTimeline.value = String(Math.round(state.phase * 1000));
    });
    el.frameStripBar.appendChild(pill);
  }
}

function buildAnimationButtons() {
  el.animGrid.innerHTML = '';
  for (const anim of ANIMATION_LIST) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'anim-btn' + (anim.id === state.activeAnim ? ' active' : '');
    btn.innerHTML = `<span>${anim.name}</span>`;
    btn.addEventListener('click', () => {
      state.activeAnim = anim.id;
      state.phase = 0;
      el.animGrid.querySelectorAll('.anim-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      buildFrameStripBar();
      if (state.animateView === 'grid') setAnimateView('single');
    });
    el.animGrid.appendChild(btn);
  }
}

el.btnPlayPause.textContent = state.playing ? 'Pause' : 'Play';
el.btnPlayPause.addEventListener('click', () => {
  state.playing = !state.playing;
  el.btnPlayPause.textContent = state.playing ? 'Pause' : 'Play';
});

el.rngTimeline.addEventListener('input', () => {
  state.playing = false;
  el.btnPlayPause.textContent = 'Play';
  state.phase = Number(el.rngTimeline.value) / 1000;
});

el.rngSpeed.addEventListener('input', () => {
  state.speed = Number(el.rngSpeed.value);
  el.valSpeed.textContent = `${state.speed.toFixed(2)}x`;
});

el.rngIntensity.addEventListener('input', () => {
  state.intensity = Number(el.rngIntensity.value);
  el.valIntensity.textContent = `${Math.round(state.intensity * 100)}%`;
});

el.rngSquash.addEventListener('input', () => {
  state.squash = Number(el.rngSquash.value);
  el.valSquash.textContent = `${Math.round(state.squash * 100)}%`;
});

el.rngZoom.addEventListener('input', () => {
  state.zoom = Number(el.rngZoom.value);
  el.valZoom.textContent = `${Math.round(state.zoom * 100)}%`;
});

// ---- Export Modal ----
function buildExportPreview() {
  if (!state.processedCanvas || !state.skeleton) return;

  const scope = el.selExportScope.value;
  const frameSize = Number(el.selFrameSize.value);
  const frameCount = Number(el.selFrameCount.value);
  const engineFormat = el.selEngineFormat.value;
  const directionMode = el.selDirectionMode?.value || 'single';
  const charName = el.inpCharName.value.trim() || 'aetheria_hero';

  const animIds =
    scope === 'current'
      ? [state.activeAnim]
      : scope === 'core'
        ? ['idle', 'walk', 'run', 'jump', 'attack']
        : ANIMATION_LIST.map((a) => a.id);

  const animations = animIds.map((id) => {
    const def = ANIMATION_LIST.find((a) => a.id === id);
    return {
      id,
      frames: frameCount,
      fps: Math.round((def?.defaultFps || 10) * state.speed),
    };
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
    slashColor: state.slashColor || null,
    characterName: charName,
    engineFormat,
  });

  state.lastExport = result;

  const pCanvas = el.exportPreviewCanvas;
  pCanvas.width = result.sheetCanvas.width;
  pCanvas.height = result.sheetCanvas.height;
  const pctx = pCanvas.getContext('2d');
  pctx.clearRect(0, 0, pCanvas.width, pCanvas.height);
  pctx.drawImage(result.sheetCanvas, 0, 0);

  const dirMult = directionMode === 'four_way' ? 4 : directionMode === 'dual' ? 2 : 1;
  const totalRows = animations.length * dirMult;
  el.lblSheetDims.textContent = `${result.sheetCanvas.width} × ${result.sheetCanvas.height} px (${totalRows} baris × ${frameCount} frame)`;
  if (el.preCodeSnippet) {
    el.preCodeSnippet.textContent = result.codeSnippet || '';
  }
}

el.btnOpenExport.addEventListener('click', () => {
  el.exportModal.classList.remove('hidden');
  buildExportPreview();
});

el.btnCloseExport.addEventListener('click', () => {
  el.exportModal.classList.add('hidden');
});

el.exportModal.addEventListener('click', (e) => {
  if (e.target === el.exportModal) el.exportModal.classList.add('hidden');
});

[el.selExportScope, el.selFrameSize, el.selFrameCount, el.selEngineFormat, el.selDirectionMode].forEach((ctrl) => {
  ctrl?.addEventListener('change', buildExportPreview);
});

el.btnCopyCode?.addEventListener('click', () => {
  if (!state.lastExport?.codeSnippet) return;
  navigator.clipboard?.writeText(state.lastExport.codeSnippet);
  const orig = el.btnCopyCode.textContent;
  el.btnCopyCode.textContent = 'Tersalin!';
  setTimeout(() => { el.btnCopyCode.textContent = orig; }, 1400);
});

el.btnDownloadPng.addEventListener('click', () => {
  if (!state.lastExport) buildExportPreview();
  if (state.lastExport) downloadCanvasPNG(state.lastExport.sheetCanvas, state.lastExport.imageFileName);
});

el.btnDownloadJson.addEventListener('click', () => {
  if (!state.lastExport) buildExportPreview();
  if (state.lastExport) {
    const jsonName = state.lastExport.imageFileName.replace(/\.png$/, '.json');
    downloadJSON(state.lastExport.metadata, jsonName);
  }
});

el.btnDownloadGif?.addEventListener('click', () => {
  if (!state.processedCanvas || !state.skeleton) return;
  const charName = el.inpCharName.value.trim() || 'aetheria_hero';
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
    slashColor: state.slashColor || null,
    filename: `${charName}_${state.activeAnim}.gif`,
  });
});

el.btnDownloadWebm?.addEventListener('click', async () => {
  if (!state.processedCanvas || !state.skeleton) return;
  const origText = el.btnDownloadWebm.textContent;
  el.btnDownloadWebm.textContent = 'Merekam...';
  el.btnDownloadWebm.disabled = true;
  try {
    const charName = el.inpCharName.value.trim() || 'aetheria_hero';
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
      filename: `${charName}_${state.activeAnim}.webm`,
    });
  } finally {
    el.btnDownloadWebm.textContent = origText;
    el.btnDownloadWebm.disabled = false;
  }
});

el.selPerfMode?.addEventListener('change', () => {
  state.perfMode = el.selPerfMode.value;
  handleResize();
  rebuildMeshAndLayersFromCurrentRig();
});

// ---- Resize & Main Animation Loop ----
function handleResize() {
  const rect = el.viewportStage.getBoundingClientRect();
  const maxDpr = state.perfMode === 'fast' ? 1.5 : 2;
  const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  const w = Math.max(200, Math.round(rect.width * dpr));
  const h = Math.max(200, Math.round(rect.height * dpr));

  el.charCanvas.width = w;
  el.charCanvas.height = h;
  el.overlayCanvas.width = w;
  el.overlayCanvas.height = h;
}

window.addEventListener('resize', handleResize);

let lastTime = performance.now();

function tick(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (state.explodeTarget !== null) {
    const diff = state.explodeTarget - state.explodeAmount;
    if (Math.abs(diff) < 0.01) {
      setExplodeAmount(state.explodeTarget);
      state.explodeTarget = null;
    } else {
      setExplodeAmount(state.explodeAmount + diff * Math.min(1, dt * 8));
    }
  }

  if (state.mode === 'videosheet') {
    requestAnimationFrame(tick);
    return;
  }

  if (state.mode === 'animate' && state.animateView === 'grid' && state.skeleton) {
    if (now - state.lastGridTick < 48) {
      requestAnimationFrame(tick);
      return;
    }
    const gridDt = Math.min(0.1, (now - state.lastGridTick) / 1000);
    state.lastGridTick = now;
    if (state.playing) state.phase = (state.phase + gridDt * 1.15 * state.speed) % 1;
    const gridSlot = Math.floor(state.phase * 16);

    const cw = state.processedCanvas?.width || 384;
    const ch = state.processedCanvas?.height || 384;
    const fitScale = Math.min((160 * 0.80) / cw, (160 * 0.80) / ch);
    const offsetX = (160 - cw * fitScale) * 0.5;
    const offsetY = (160 - ch * fitScale) * 0.52;

    for (const item of state.multiGridCards) {
      const pose = evaluateAnimation(item.animId, gridSlot / 16, state.skeleton, {
        intensity: state.intensity,
        squash: state.squash,
        slashColor: state.slashColor || null,
      });
      const { posedJoints, boneTransforms } = solveForwardKinematics(state.skeleton, pose);
      item.ctx.clearRect(0, 0, 160, 160);
      const cacheKey = state.perfMode === 'fast'
        ? `g_${item.animId}_${gridSlot}_${state.pixelArt ? 1 : 0}`
        : null;
      const view = { offsetX, offsetY, scale: fitScale, flipX: state.flipX, flash: pose.flash || 0, showVfx: state.showVfx, cacheKey };

      if (state.renderMode === 'hybrid_mesh' && state.mesh) {
        if (!cacheKey || !state.mesh._frameCache?.has(cacheKey)) {
          deformMesh(state.mesh, boneTransforms);
        } else {
          state.mesh.fx = boneTransforms.fx || null;
        }
        renderDeformedMesh2D(item.ctx, state.processedCanvas, state.mesh, view, state.pixelArt);
      } else {
        ensurePartLayers();
        renderCutoutCharacter(item.ctx, 160, 160, {
          partLayers: state.partLayers,
          skeleton: state.skeleton,
          posedJoints,
          pose,
          view,
          pixelArt: state.pixelArt,
          explodeAmount: 0,
        });
      }
    }
  } else if (state.skeleton) {
    const view = getViewTransform();
    const cw = state.processedCanvas?.width || 384;
    const ch = state.processedCanvas?.height || 384;

    charCtx.clearRect(0, 0, el.charCanvas.width, el.charCanvas.height);

    // Freeze to static Bind Pose in Setup/Pivot mode or while dragging any joint!
    if (state.mode === 'setup' || state.draggingJointId) {
      const bindPose = {
        rootOffset: { x: 0, y: 0 },
        rootScale: { x: 1, y: 1 },
        rotations: {},
      };
      const { posedJoints } = solveForwardKinematics(state.skeleton, bindPose);
      state.lastPosedJoints = posedJoints;

      if (state.explodeAmount > 0.01 || state.rigTool === 'brush') {
        ensurePartLayers();
        renderCutoutCharacter(charCtx, el.charCanvas.width, el.charCanvas.height, {
          partLayers: state.partLayers,
          skeleton: state.skeleton,
          posedJoints,
          pose: bindPose,
          view,
          pixelArt: state.pixelArt,
          explodeAmount: state.explodeAmount,
          selectedPartId: state.selectedPartId,
          dimUnselected: state.rigTool === 'brush',
        });
      } else {
        // Ultra-fast direct sprite draw in static Bind Pose
        charCtx.save();
        charCtx.imageSmoothingEnabled = !state.pixelArt;
        if (view.flipX) {
          charCtx.translate(view.offsetX + cw * view.scale, view.offsetY);
          charCtx.scale(-view.scale, view.scale);
        } else {
          charCtx.translate(view.offsetX, view.offsetY);
          charCtx.scale(view.scale, view.scale);
        }
        charCtx.drawImage(state.processedCanvas, 0, 0);
        charCtx.restore();
      }

      drawOverlay(overlayCtx, el.overlayCanvas.width, el.overlayCanvas.height, {
        charWidth: cw,
        charHeight: ch,
        joints: state.skeleton.joints,
        posedJoints,
        view,
        showSkeleton: true,
        simplePivotMode: !state.advancedPivots,
        showPartMask: state.showPartMask,
        showHitboxes: state.showHitboxes,
        partMap: state.partMap,
        showShadow: true,
        isRigMode: true,
        explodeAmount: state.explodeAmount,
        selectedJointId: state.selectedJointId,
        hoveredJointId: state.hoveredJointId,
        selectedPartId: state.selectedPartId,
        bounds: state.skeleton.bounds,
        activeAnim: state.activeAnim,
      });
    } else {
      const animDef = ANIMATION_LIST.find((a) => a.id === state.activeAnim) || ANIMATION_LIST[0];
      if (state.playing) {
        const cycleRate = (animDef.defaultFps / animDef.defaultFrames) * state.speed;
        state.phase = (state.phase + dt * cycleRate) % 1;
        el.rngTimeline.value = String(Math.round(state.phase * 1000));
      }

      const frameIdx = Math.min(animDef.defaultFrames, Math.floor(state.phase * animDef.defaultFrames) + 1);
      el.lblFrameInfo.textContent = `${frameIdx} / ${animDef.defaultFrames}`;
      if (el.frameStripBar) {
        const pills = el.frameStripBar.children;
        for (let i = 0; i < pills.length; i++) {
          pills[i].classList.toggle('active', i === frameIdx - 1);
        }
      }

      const cacheSlots = state.perfMode === 'fast' ? Math.max(25, animDef.defaultFrames) : 0;
      const effPhase = cacheSlots > 0 ? Math.floor(state.phase * cacheSlots) / cacheSlots : state.phase;
      const cacheKey = cacheSlots > 0
        ? `${state.activeAnim}_${Math.floor(state.phase * cacheSlots)}_${state.pixelArt ? 1 : 0}_${Math.round(state.intensity * 20)}_${Math.round(state.squash * 20)}`
        : null;

      if (state.onionSkin && state.explodeAmount < 0.02) {
        const prevPhase = (effPhase - 1 / Math.max(4, animDef.defaultFrames) + 1) % 1;
        const prevPose = evaluateAnimation(state.activeAnim, prevPhase, state.skeleton, {
          intensity: state.intensity,
          squash: state.squash,
          slashColor: state.slashColor || null,
        });
        const prevFk = solveForwardKinematics(state.skeleton, prevPose);
        charCtx.save();
        charCtx.globalAlpha = 0.24;
        const ghostView = { ...view, flash: 0, showVfx: false };
        if (state.renderMode === 'hybrid_mesh' && state.mesh) {
          deformMesh(state.mesh, prevFk.boneTransforms);
          renderDeformedMesh2D(charCtx, state.processedCanvas, state.mesh, ghostView, state.pixelArt);
        } else {
          ensurePartLayers();
          renderCutoutCharacter(charCtx, el.charCanvas.width, el.charCanvas.height, {
            partLayers: state.partLayers,
            skeleton: state.skeleton,
            posedJoints: prevFk.posedJoints,
            pose: prevPose,
            view: ghostView,
            pixelArt: state.pixelArt,
            explodeAmount: 0,
          });
        }
        charCtx.restore();
      }

      const pose = evaluateAnimation(state.activeAnim, effPhase, state.skeleton, {
        intensity: state.intensity,
        squash: state.squash,
        slashColor: state.slashColor || null,
      });
      const { posedJoints, boneTransforms } = solveForwardKinematics(state.skeleton, pose);
      state.lastPosedJoints = posedJoints;

      const renderView = { ...view, flash: pose.flash || 0, showVfx: state.showVfx, cacheKey };

      if (state.renderMode === 'hybrid_mesh' && state.mesh && state.explodeAmount < 0.02) {
        if (!cacheKey || !state.mesh._frameCache?.has(cacheKey)) {
          deformMesh(state.mesh, boneTransforms);
        } else {
          state.mesh.fx = boneTransforms.fx || null;
        }
        renderDeformedMesh2D(charCtx, state.processedCanvas, state.mesh, renderView, state.pixelArt);
      } else {
        ensurePartLayers();
        renderCutoutCharacter(charCtx, el.charCanvas.width, el.charCanvas.height, {
          partLayers: state.partLayers,
          skeleton: state.skeleton,
          posedJoints,
          pose,
          view: renderView,
          pixelArt: state.pixelArt,
          explodeAmount: state.explodeAmount,
        });
      }

      drawOverlay(overlayCtx, el.overlayCanvas.width, el.overlayCanvas.height, {
        charWidth: cw,
        charHeight: ch,
        joints: state.skeleton.joints,
        posedJoints,
        view,
        showSkeleton: state.showSkeleton,
        simplePivotMode: !state.advancedPivots,
        showPartMask: state.showPartMask,
        showHitboxes: state.showHitboxes,
        partMap: state.partMap,
        showShadow: true,
        isRigMode: false,
        explodeAmount: state.explodeAmount,
        selectedJointId: state.selectedJointId,
        hoveredJointId: state.hoveredJointId,
        bounds: state.skeleton.bounds,
        activeAnim: state.activeAnim,
      });
    }
  }

  requestAnimationFrame(tick);
}

// Lazy-load AutoSprite Cloud modal on first click
const btnOpenCloud = document.getElementById('btnOpenCloud');
btnOpenCloud?.addEventListener('click', async () => {
  const mod = await import('./ui/cloud.js');
  mod.initCloud({
    getName: () => el.inpCharName.value.trim(),
    getSpriteBlob: () => new Promise((resolve) => {
      if (!state.processedCanvas) return resolve(null);
      state.processedCanvas.toBlob(resolve, 'image/png');
    }),
    onOpenVideoSheet: () => setMode('videosheet'),
  });
  btnOpenCloud.click();
}, { once: true });

// ---- Boot ----
buildAnimationButtons();
buildFrameStripBar();
setMode('setup');
el.viewportHint.textContent = 'Memuat karakter...';
refreshAssetGallery();
requestAnimationFrame(tick);
setTimeout(() => {
  loadPresetCharacter('charlotte');
  updateHintText();
}, 24);

/**
 * Page: Fix Pivot Studio (0% CPU idle, ZERO PNG encoding on drag!)
 * - Dragging or nudging a pin ONLY saves the ~2KB skeleton JSON via updateWorkspaceSkeleton()
 *   so there is zero main-thread stutter!
 * - Full 16–18 anatomical pivots (Kepala, Leher, Dada, Pinggul, Pundak, Siku, Tangan, Paha, Dengkul, Kaki, Senjata).
 * - Supports keyboard arrow keys (ArrowUp/Down/Left/Right = 1px, Shift+Arrow = 5px).
 */

import {
  imageToCanvas,
  hasTransparency,
  removeBackground,
  normalizeCharacterCanvas,
  createDemoCharacterCanvas,
} from '../utils/imageProcessing.js';
import { PRESET_URLS } from '../utils/presetUrls.js';
import {
  autoDetectSkeleton,
  solveForwardKinematics,
} from '../engine/skeleton.js';
import { drawOverlay, getShortJointLabel } from '../engine/renderer.js';
import {
  saveWorkspaceState,
  updateWorkspaceSkeleton,
  loadWorkspaceState,
} from '../ui/assetGallery.js';

const state = {
  charName: 'bloody_charlotte',
  viewDirection: 'front',
  characterType: 'humanoid',
  renderMode: 'hybrid_mesh',
  templateId: 'auto_smart',
  pixelArt: false,
  removeBg: true,
  bgTolerance: 30,
  mirrorRig: false,
  showAllLabels: false,
  zoom: 1.15,

  rawCanvas: null,
  processedCanvas: null,
  skeleton: null,
  undoStack: [],

  activeAssetId: null,
  selectedJointId: 'knee_l',
  hoveredJointId: null,
  draggingJointId: null,
};

const el = {
  charCanvas: document.getElementById('glCanvas'),
  overlayCanvas: document.getElementById('overlayCanvas'),
  viewportStage: document.getElementById('viewportStage'),
  viewportHint: document.getElementById('viewportHint'),
  backdropSwitcher: document.getElementById('backdropSwitcher'),
  lblCharTitle: document.getElementById('lblCharTitle'),
  dirBtns: document.querySelectorAll('.dir-btn'),
  lblSelectedPivot: document.getElementById('lblSelectedPivot'),
  lblPivotCount: document.getElementById('lblPivotCount'),
  btnSmartAutoPivot: document.getElementById('btnSmartAutoPivot'),
  btnUndoRig: document.getElementById('btnUndoRig'),
  btnSaveRig: document.getElementById('btnSaveRig'),
  rigFileInput: document.getElementById('rigFileInput'),
  chkMirror: document.getElementById('chkMirror'),
  chkAllLabels: document.getElementById('chkAllLabels'),
  jointList: document.getElementById('jointList'),
  chkRemoveBg: document.getElementById('chkRemoveBg'),
  rngBgTol: document.getElementById('rngBgTol'),
  valBgTol: document.getElementById('valBgTol'),
  bgToleranceGroup: document.getElementById('bgToleranceGroup'),
  rngZoom: document.getElementById('rngZoom'),
  valZoom: document.getElementById('valZoom'),
};

const charCtx = el.charCanvas.getContext('2d');
const overlayCtx = el.overlayCanvas.getContext('2d');

let drawQueued = false;
function requestDraw() {
  if (drawQueued) return;
  drawQueued = true;
  requestAnimationFrame(() => {
    drawQueued = false;
    drawScene();
  });
}

function getViewTransform() {
  const w = el.charCanvas.width;
  const h = el.charCanvas.height;
  const cw = state.processedCanvas?.width || 320;
  const ch = state.processedCanvas?.height || 320;
  const baseScale = Math.min((w * 0.68) / cw, (h * 0.76) / ch);
  const scale = baseScale * state.zoom;
  return {
    offsetX: (w - cw * scale) * 0.5,
    offsetY: (h - ch * scale) * 0.52,
    scale,
    flipX: false,
  };
}

function screenToCharacter(clientX, clientY) {
  const rect = el.overlayCanvas.getBoundingClientRect();
  const sx = (clientX - rect.left) * (el.overlayCanvas.width / Math.max(1, rect.width));
  const sy = (clientY - rect.top) * (el.overlayCanvas.height / Math.max(1, rect.height));
  const view = getViewTransform();
  return {
    x: (sx - view.offsetX) / view.scale,
    y: (sy - view.offsetY) / view.scale,
  };
}

function drawScene() {
  if (!state.processedCanvas || !state.skeleton) return;
  const view = getViewTransform();
  const cw = state.processedCanvas.width;
  const ch = state.processedCanvas.height;

  charCtx.clearRect(0, 0, el.charCanvas.width, el.charCanvas.height);
  charCtx.save();
  charCtx.imageSmoothingEnabled = !state.pixelArt;
  charCtx.translate(view.offsetX, view.offsetY);
  charCtx.scale(view.scale, view.scale);
  charCtx.drawImage(state.processedCanvas, 0, 0);
  charCtx.restore();

  const bindPose = { rootOffset: { x: 0, y: 0 }, rootScale: { x: 1, y: 1 }, rotations: {} };
  const { posedJoints } = solveForwardKinematics(state.skeleton, bindPose);

  drawOverlay(overlayCtx, el.overlayCanvas.width, el.overlayCanvas.height, {
    charWidth: cw,
    charHeight: ch,
    joints: state.skeleton.joints,
    posedJoints,
    view,
    showSkeleton: true,
    simplePivotMode: false,
    showAllLabels: state.showAllLabels,
    showShadow: true,
    isRigMode: true,
    selectedJointId: state.selectedJointId,
    hoveredJointId: state.hoveredJointId,
    bounds: state.skeleton.bounds,
  });
}

function handleResize() {
  const rect = el.viewportStage.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const w = Math.max(200, Math.round(rect.width * dpr));
  const h = Math.max(200, Math.round(rect.height * dpr));
  el.charCanvas.width = w;
  el.charCanvas.height = h;
  el.overlayCanvas.width = w;
  el.overlayCanvas.height = h;
  requestDraw();
}
window.addEventListener('resize', handleResize);

function updateDirectionUI() {
  el.dirBtns.forEach((b) => b.classList.toggle('active', b.dataset.dir === state.viewDirection));
}

function renderJointListUI() {
  if (!el.jointList || !state.skeleton) return;
  if (el.lblPivotCount) el.lblPivotCount.textContent = `${state.skeleton.joints.length} pin`;
  el.jointList.innerHTML = '';
  for (const jt of state.skeleton.joints) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'joint-chip' + (jt.id === state.selectedJointId ? ' active' : '');
    btn.innerHTML = `<span class="part-dot" style="background:${jt.color || '#818cf8'}"></span><span>${getShortJointLabel(jt)}</span>`;
    btn.addEventListener('click', () => {
      state.selectedJointId = jt.id;
      updatePivotInspectorUI();
      renderJointListUI();
      requestDraw();
    });
    el.jointList.appendChild(btn);
  }
}

function updatePivotInspectorUI() {
  if (!state.skeleton || !el.lblSelectedPivot) return;
  const jt = state.skeleton.joints.find((j) => j.id === state.selectedJointId) || state.skeleton.joints[0];
  if (!jt) return;
  state.selectedJointId = jt.id;
  el.lblSelectedPivot.textContent = getShortJointLabel(jt);
}

// Fast skeleton-only save (ZERO canvas.toDataURL() on pin drag!)
function saveSkeletonOnly() {
  if (!state.skeleton) return;
  updateWorkspaceSkeleton(JSON.parse(JSON.stringify(state.skeleton)), {
    viewDirection: state.viewDirection,
    renderMode: state.renderMode,
    templateId: state.templateId,
  });
}

// Full save (only called when image itself changes, e.g. initial load or BG removal)
async function saveFullImageAndSkeleton() {
  if (!state.processedCanvas || !state.skeleton) return;
  const processedDataUrl = state.processedCanvas.toDataURL('image/png');
  await saveWorkspaceState({
    sourceType: 'ready',
    name: state.charName,
    processedDataUrl,
    viewDirection: state.viewDirection,
    characterType: state.characterType,
    renderMode: state.renderMode,
    templateId: state.templateId,
    pixelArt: state.pixelArt,
    skeleton: JSON.parse(JSON.stringify(state.skeleton)),
    assetId: state.activeAssetId,
  });
}

function pushUndo() {
  if (!state.skeleton) return;
  state.undoStack.push(JSON.parse(JSON.stringify(state.skeleton.joints)));
  if (state.undoStack.length > 30) state.undoStack.shift();
}

function popUndo() {
  if (!state.skeleton || !state.undoStack.length) return;
  state.skeleton.joints = state.undoStack.pop();
  updatePivotInspectorUI();
  renderJointListUI();
  requestDraw();
  saveSkeletonOnly();
}
el.btnUndoRig?.addEventListener('click', popUndo);

function applyRawCanvas(rawCanvas, {
  suggestedName = 'aetheria_hero',
  preserveExactFrame = false,
  templateId = 'auto_smart',
  viewDirection = 'front',
  characterType = 'humanoid',
  renderMode = 'hybrid_mesh',
  pixelArt = false,
  savedSkeleton = null,
  assetId = null,
} = {}) {
  state.rawCanvas = rawCanvas;
  state.charName = suggestedName.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase() || 'aetheria_hero';
  state.templateId = templateId;
  state.viewDirection = viewDirection;
  state.characterType = characterType;
  state.renderMode = renderMode;
  state.pixelArt = pixelArt;
  state.activeAssetId = assetId;
  state.undoStack = [];

  if (el.lblCharTitle) el.lblCharTitle.textContent = state.charName;
  updateDirectionUI();

  const alreadyTransparent = hasTransparency(rawCanvas);
  state.removeBg = !alreadyTransparent;
  el.chkRemoveBg.checked = state.removeBg;
  el.bgToleranceGroup.style.opacity = state.removeBg ? '1' : '0.45';

  rebuildImageAndSkeleton(!savedSkeleton, preserveExactFrame, savedSkeleton);
}

function rebuildImageAndSkeleton(redetect = true, preserveExactFrame = false, savedSkeleton = null) {
  if (!state.rawCanvas) return;
  let working = state.rawCanvas;
  if (state.removeBg) {
    working = removeBackground(working, {
      tolerance: state.bgTolerance,
      feather: 1,
      removeInteriorPockets: true,
    });
  }
  state.processedCanvas = preserveExactFrame ? working : normalizeCharacterCanvas(working, 0.16);
  if (savedSkeleton && Array.isArray(savedSkeleton.joints)) {
    state.skeleton = JSON.parse(JSON.stringify(savedSkeleton));
  } else if (redetect || !state.skeleton) {
    state.skeleton = autoDetectSkeleton(state.processedCanvas, state.templateId, state.viewDirection, state.characterType);
  }
  state.skeleton.viewDirection = state.viewDirection;
  updatePivotInspectorUI();
  renderJointListUI();
  requestDraw();
  saveFullImageAndSkeleton();
}

function findNearestJoint(mx, my, maxDist = 26) {
  if (!state.skeleton) return null;
  let best = null;
  let bestDist = maxDist;
  for (const jt of state.skeleton.joints) {
    const d = Math.hypot(jt.x - mx, jt.y - my);
    if (d < bestDist) {
      bestDist = d;
      best = jt;
    }
  }
  return best;
}

function moveJoint(jt, nx, ny) {
  const cw = state.processedCanvas?.width || 320;
  const ch = state.processedCanvas?.height || 320;
  jt.x = Math.max(0, Math.min(cw, nx));
  jt.y = Math.max(0, Math.min(ch, ny));
  if (state.mirrorRig && jt.mirror) {
    const partner = state.skeleton.joints.find((j) => j.id === jt.mirror);
    if (partner) {
      const cx = state.skeleton.centerX;
      partner.x = Math.max(0, Math.min(cw, cx + (cx - jt.x)));
      partner.y = jt.y;
    }
  }
}

el.overlayCanvas.addEventListener('pointerdown', (e) => {
  if (!state.skeleton) return;
  const pt = screenToCharacter(e.clientX, e.clientY);
  const view = getViewTransform();
  const jt = findNearestJoint(pt.x, pt.y, 26 / view.scale);
  if (jt) {
    pushUndo();
    state.draggingJointId = jt.id;
    state.selectedJointId = jt.id;
    updatePivotInspectorUI();
    renderJointListUI();
    el.overlayCanvas.setPointerCapture(e.pointerId);
    el.overlayCanvas.style.cursor = 'grabbing';
    requestDraw();
  }
});

el.overlayCanvas.addEventListener('pointermove', (e) => {
  if (!state.skeleton) return;
  const pt = screenToCharacter(e.clientX, e.clientY);
  const view = getViewTransform();
  if (state.draggingJointId) {
    const jt = state.skeleton.joints.find((j) => j.id === state.draggingJointId);
    if (jt) {
      moveJoint(jt, pt.x, pt.y);
      requestDraw();
    }
  } else {
    const hovered = findNearestJoint(pt.x, pt.y, 26 / view.scale);
    const nextHover = hovered ? hovered.id : null;
    if (nextHover !== state.hoveredJointId) {
      state.hoveredJointId = nextHover;
      requestDraw();
    }
    el.overlayCanvas.style.cursor = hovered ? 'grab' : 'default';
  }
});

el.overlayCanvas.addEventListener('pointerup', (e) => {
  if (state.draggingJointId) {
    state.draggingJointId = null;
    el.overlayCanvas.style.cursor = 'grab';
    try { el.overlayCanvas.releasePointerCapture(e.pointerId); } catch (_) {}
    saveSkeletonOnly();
  }
});

// Keyboard accessibility: Ctrl+Z undo + Arrow keys nudge selected pin!
window.addEventListener('keydown', (e) => {
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    popUndo();
    return;
  }
  const step = e.shiftKey ? 5 : 1.5;
  const arrowMap = {
    ArrowLeft: [-step, 0],
    ArrowRight: [step, 0],
    ArrowUp: [0, -step],
    ArrowDown: [0, step],
  };
  if (arrowMap[e.key] && state.skeleton) {
    e.preventDefault();
    const jt = state.skeleton.joints.find((j) => j.id === state.selectedJointId);
    if (jt) {
      pushUndo();
      moveJoint(jt, jt.x + arrowMap[e.key][0], jt.y + arrowMap[e.key][1]);
      requestDraw();
      saveSkeletonOnly();
    }
  }
});

el.chkMirror.addEventListener('change', () => { state.mirrorRig = el.chkMirror.checked; });
el.chkAllLabels.addEventListener('change', () => { state.showAllLabels = el.chkAllLabels.checked; requestDraw(); });

el.rngZoom.addEventListener('input', () => {
  state.zoom = Number(el.rngZoom.value);
  el.valZoom.textContent = `${Math.round(state.zoom * 100)}%`;
  requestDraw();
});

el.chkRemoveBg.addEventListener('change', () => {
  state.removeBg = el.chkRemoveBg.checked;
  el.bgToleranceGroup.style.opacity = state.removeBg ? '1' : '0.45';
  rebuildImageAndSkeleton(false, false);
});
el.rngBgTol.addEventListener('input', () => {
  state.bgTolerance = Number(el.rngBgTol.value);
  el.valBgTol.textContent = String(state.bgTolerance);
});
el.rngBgTol.addEventListener('change', () => { if (state.removeBg) rebuildImageAndSkeleton(false, false); });

el.dirBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    state.viewDirection = btn.dataset.dir;
    updateDirectionUI();
    if (!state.processedCanvas) return;
    pushUndo();
    state.renderMode = (state.viewDirection === 'front' || state.viewDirection === 'back') ? 'hybrid_mesh' : state.renderMode;
    state.skeleton = autoDetectSkeleton(state.processedCanvas, 'auto_smart', state.viewDirection, state.characterType);
    state.skeleton.viewDirection = state.viewDirection;
    updatePivotInspectorUI();
    renderJointListUI();
    requestDraw();
    saveSkeletonOnly();
  });
});

el.btnSmartAutoPivot.addEventListener('click', () => {
  if (!state.processedCanvas) return;
  pushUndo();
  state.skeleton = autoDetectSkeleton(state.processedCanvas, 'auto_smart', state.viewDirection, state.characterType);
  updatePivotInspectorUI();
  renderJointListUI();
  requestDraw();
  saveSkeletonOnly();
});

el.btnSaveRig.addEventListener('click', () => {
  if (!state.skeleton) return;
  const blob = new Blob([JSON.stringify({
    app: 'Auto Skeleton Studio v6',
    version: 6,
    viewDirection: state.viewDirection,
    renderMode: state.renderMode,
    skeleton: state.skeleton,
  }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${state.charName}_rig.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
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
        state.viewDirection = parsed.viewDirection || parsed.skeleton.viewDirection || 'front';
        state.renderMode = parsed.renderMode || state.renderMode;
        updateDirectionUI();
        updatePivotInspectorUI();
        renderJointListUI();
        requestDraw();
        saveSkeletonOnly();
      }
    } catch { alert('File Rig JSON tidak valid.'); }
  };
  reader.readAsText(file);
  e.target.value = '';
});

el.backdropSwitcher.querySelectorAll('.bg-swatch').forEach((btn) => {
  btn.addEventListener('click', () => {
    el.viewportStage.classList.remove('bg-studio', 'bg-checker', 'bg-dark', 'bg-grass', 'bg-light');
    el.viewportStage.classList.add(btn.dataset.bg);
    el.backdropSwitcher.querySelectorAll('.bg-swatch').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
  });
});

function loadImage(src) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}

function loadPreset(key, opts = {}) {
  const loadUrl = (url, cfg) => {
    const img = new Image();
    img.onload = () => applyRawCanvas(imageToCanvas(img, cfg.dim || 320), { ...cfg, ...opts, assetId: null });
    img.src = url;
  };
  if (key === 'charlotte') loadUrl(PRESET_URLS.charlotte, { suggestedName: 'bloody_charlotte', templateId: 'auto_smart', viewDirection: 'front', renderMode: 'hybrid_mesh' });
  else if (key === 'sven') loadUrl(PRESET_URLS.sven, { suggestedName: 'aetheria_sven', templateId: 'front_aetheria', viewDirection: 'front', renderMode: 'hybrid_mesh' });
  else if (key === 'kali') loadUrl(PRESET_URLS.kali, { suggestedName: 'aetheria_kali', templateId: 'front_aetheria', viewDirection: 'front', renderMode: 'hybrid_mesh' });
  else if (key === 'ymir') loadUrl(PRESET_URLS.ymir, { suggestedName: 'aetheria_ymir', templateId: 'creature_simple', viewDirection: 'front', characterType: 'creature', renderMode: 'hybrid_mesh' });
  else if (key === 'knight') loadUrl(PRESET_URLS.knight, { dim: 320, suggestedName: 'ch1_knight', preserveExactFrame: true, templateId: 'knight_34', viewDirection: 'side_right', renderMode: 'cutout_layers', pixelArt: true });
  else applyRawCanvas(createDemoCharacterCanvas(), { suggestedName: 'aetheria_demo', templateId: 'humanoid_front', viewDirection: 'front', renderMode: 'hybrid_mesh' });
}

// ---- Boot ----
handleResize();
(async () => {
  const ws = await loadWorkspaceState();
  if (ws?.sourceType === 'preset' && ws.presetKey) {
    loadPreset(ws.presetKey, ws);
    return;
  }
  if (ws?.processedDataUrl && ws?.skeleton) {
    try {
      const img = await loadImage(ws.processedDataUrl);
      applyRawCanvas(imageToCanvas(img, Math.max(img.width, img.height)), {
        suggestedName: ws.name || 'aetheria_hero',
        preserveExactFrame: true,
        templateId: ws.templateId || 'auto_smart',
        viewDirection: ws.viewDirection || 'front',
        characterType: ws.characterType || ws.skeleton.characterType || 'humanoid',
        renderMode: ws.renderMode || 'hybrid_mesh',
        pixelArt: !!ws.pixelArt,
        savedSkeleton: ws.skeleton,
        assetId: ws.assetId || null,
      });
      return;
    } catch {}
  }
  if (ws?.rawDataUrl) {
    try {
      const img = await loadImage(ws.rawDataUrl);
      applyRawCanvas(imageToCanvas(img, 320), {
        suggestedName: ws.name || 'aetheria_hero',
        preserveExactFrame: false,
        templateId: ws.templateId || 'auto_smart',
        viewDirection: ws.viewDirection || 'front',
        characterType: ws.characterType || 'humanoid',
        renderMode: ws.renderMode || 'hybrid_mesh',
        pixelArt: !!ws.pixelArt,
        savedSkeleton: ws.skeleton || null,
        assetId: ws.assetId || null,
      });
      return;
    } catch {}
  }
  loadPreset('charlotte');
})();

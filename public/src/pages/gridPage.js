/**
 * Page 3: Grid 12 Gerakan (Dedicated multi-animation preview page, lazy-loads exporter.js only on PNG click)
 */

import { imageToCanvas, hasTransparency, removeBackground, normalizeCharacterCanvas } from '../utils/imageProcessing.js';
import { PRESET_URLS } from '../utils/presetUrls.js';
import { autoDetectSkeleton, solveForwardKinematics } from '../engine/skeleton.js';
import { autoSegmentParts, buildPartLayers, renderCutoutCharacter } from '../engine/partCutter.js';
import { buildCharacterMesh, computeSkinWeights, deformMesh, renderDeformedMesh2D } from '../engine/meshSkinning.js';
import { ANIMATION_LIST, evaluateAnimation } from '../engine/animations.js';
import { loadWorkspaceState } from '../ui/assetGallery.js';

const multiGridView = document.getElementById('multiGridView');
const viewportHint = document.getElementById('viewportHint');
const btnTogglePlay = document.getElementById('btnTogglePlay');

const state = {
  charName: 'bloody_charlotte',
  renderMode: 'hybrid_mesh',
  pixelArt: false,
  processedCanvas: null,
  skeleton: null,
  partLayers: null,
  mesh: null,
  cards: [],
  playing: true,
  phase: 0,
  lastTick: 0,
  lastSlot: -1,
  rafId: null,
};

function startGridLoop() {
  if (state.rafId !== null || document.hidden || !state.playing) return;
  state.lastTick = performance.now();
  state.rafId = requestAnimationFrame(tick);
}

function stopGridLoop() {
  if (state.rafId !== null) {
    cancelAnimationFrame(state.rafId);
    state.rafId = null;
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopGridLoop();
  else if (state.playing) startGridLoop();
});

btnTogglePlay.addEventListener('click', () => {
  state.playing = !state.playing;
  btnTogglePlay.textContent = state.playing ? 'Pause' : 'Play';
  if (state.playing) startGridLoop();
  else stopGridLoop();
});

function buildCards() {
  multiGridView.innerHTML = '';
  state.cards = [];
  const showcase = ['combo', 'idle', 'walk', 'run', 'attack', 'jump', 'cast', 'dash', 'block', 'gather', 'hurt', 'victory'];
  for (const animId of showcase) {
    const def = ANIMATION_LIST.find((a) => a.id === animId);
    if (!def) continue;
    const card = document.createElement('div');
    card.className = 'multi-card';
    card.innerHTML = `
      <div class="multi-card-header"><span>${def.name}</span><span class="badge">${def.defaultFrames}f</span></div>
      <canvas width="160" height="160"></canvas>
      <div class="btn-row" style="width:100%">
        <a class="btn btn-secondary btn-sm" href="./animate.html?anim=${animId}">Pilih</a>
        <button class="btn btn-primary btn-sm btn-dl" type="button">PNG</button>
      </div>
    `;
    const canvas = card.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    card.querySelector('.btn-dl').addEventListener('click', async () => {
      if (!state.processedCanvas || !state.skeleton) return;
      const exp = await import('../engine/exporter.js');
      const res = exp.generateSpriteSheet({
        imageCanvas: state.processedCanvas, partLayers: state.partLayers, mesh: state.mesh, skeleton: state.skeleton,
        renderMode: state.renderMode, animations: [{ id: animId, frames: def.defaultFrames, fps: def.defaultFps }],
        frameSize: 256, padding: 4, flipX: false, pixelArt: state.pixelArt, intensity: 1, squash: 1, showVfx: true,
        characterName: `${state.charName}_${animId}`, engineFormat: 'phaser',
      });
      exp.downloadCanvasPNG(res.sheetCanvas, `${state.charName}_${animId}_strip.png`);
    });
    multiGridView.appendChild(card);
    state.cards.push({ animId, def, ctx });
  }
}

function initRig(canvas, skeleton) {
  state.processedCanvas = canvas;
  state.skeleton = skeleton;
  const partMap = autoSegmentParts(canvas, skeleton);
  state.partLayers = state.renderMode === 'cutout_layers' ? buildPartLayers(canvas, partMap, skeleton) : null;
  state.mesh = buildCharacterMesh(canvas, 20);
  computeSkinWeights(state.mesh, canvas, skeleton, 3.2, partMap);
  buildCards();
  viewportHint.textContent = `${state.charName} • Klik Pilih untuk edit animasi atau PNG untuk unduh strip`;
  state.lastSlot = -1;
  renderGridSlot(0);
  if (state.playing) startGridLoop();
}

function renderGridSlot(slot) {
  if (!state.skeleton || !state.cards.length || slot === state.lastSlot) return;
  state.lastSlot = slot;
  const cw = state.processedCanvas.width;
  const ch = state.processedCanvas.height;
  const fitScale = Math.min((160 * 0.8) / cw, (160 * 0.8) / ch);
  const offsetX = (160 - cw * fitScale) * 0.5;
  const offsetY = (160 - ch * fitScale) * 0.52;

  for (const item of state.cards) {
    const pose = evaluateAnimation(item.animId, slot / 12, state.skeleton, { intensity: 1, squash: 1 });
    const { posedJoints, boneTransforms } = solveForwardKinematics(state.skeleton, pose);
    item.ctx.clearRect(0, 0, 160, 160);
    const cacheKey = `g_${item.animId}_${slot}_${state.pixelArt ? 1 : 0}`;
    const view = { offsetX, offsetY, scale: fitScale, flipX: false, flash: pose.flash || 0, showVfx: true, cacheKey };
    if (state.renderMode === 'hybrid_mesh' && state.mesh) {
      if (!state.mesh._frameCache?.has(cacheKey)) deformMesh(state.mesh, boneTransforms);
      else state.mesh.fx = boneTransforms.fx || null;
      renderDeformedMesh2D(item.ctx, state.processedCanvas, state.mesh, view, state.pixelArt);
    } else if (state.partLayers) {
      renderCutoutCharacter(item.ctx, 160, 160, { partLayers: state.partLayers, skeleton: state.skeleton, posedJoints, pose, view, pixelArt: state.pixelArt, explodeAmount: 0 });
    }
  }
}

function tick(now) {
  state.rafId = null;
  if (!state.playing || document.hidden) return;
  if (state.skeleton && state.cards.length && now - state.lastTick >= 80) {
    const dt = Math.min(0.12, (now - state.lastTick) / 1000);
    state.lastTick = now;
    state.phase = (state.phase + dt * 1.1) % 1;
    renderGridSlot(Math.floor(state.phase * 12));
  }
  state.rafId = requestAnimationFrame(tick);
}

(async () => {
  const ws = await loadWorkspaceState();
  const loadPresetKey = (key, opts = {}) => {
    const url = PRESET_URLS[key] || PRESET_URLS.charlotte;
    const isKnight = key === 'knight';
    state.charName = opts.name || (key === 'charlotte' ? 'bloody_charlotte' : `aetheria_${key}`);
    state.renderMode = opts.renderMode || (isKnight ? 'cutout_layers' : 'hybrid_mesh');
    state.pixelArt = opts.pixelArt ?? isKnight;
    const viewDir = opts.viewDirection || (isKnight ? 'side_right' : 'front');
    const tpl = opts.templateId || (isKnight ? 'knight_34' : key === 'ymir' ? 'creature_simple' : 'auto_smart');
    const img = new Image();
    img.onload = () => {
      const raw = imageToCanvas(img, isKnight ? 320 : 280);
      const canvas = isKnight ? raw : normalizeCharacterCanvas(raw, 0.16);
      initRig(canvas, autoDetectSkeleton(canvas, tpl, viewDir));
    };
    img.src = url;
  };

  if (ws?.sourceType === 'preset' && ws.presetKey) {
    loadPresetKey(ws.presetKey, ws);
    return;
  }
  if (ws?.processedDataUrl && ws?.skeleton) {
    state.charName = ws.name || 'aetheria_hero';
    state.renderMode = ws.renderMode || 'hybrid_mesh';
    state.pixelArt = !!ws.pixelArt;
    const img = new Image();
    img.onload = () => initRig(imageToCanvas(img, Math.max(img.width, img.height)), ws.skeleton);
    img.src = ws.processedDataUrl;
    return;
  }
  if (ws?.rawDataUrl) {
    state.charName = ws.name || 'aetheria_hero';
    state.renderMode = ws.renderMode || 'hybrid_mesh';
    state.pixelArt = !!ws.pixelArt;
    const img = new Image();
    img.onload = () => {
      let working = imageToCanvas(img, 540);
      if (!hasTransparency(working)) working = removeBackground(working, { tolerance: 30, feather: 1, removeInteriorPockets: true });
      const canvas = normalizeCharacterCanvas(working, 0.16);
      initRig(canvas, ws.skeleton || autoDetectSkeleton(canvas, ws.templateId || 'auto_smart', ws.viewDirection || 'front'));
    };
    img.src = ws.rawDataUrl;
    return;
  }
  loadPresetKey('charlotte');
})();

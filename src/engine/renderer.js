/**
 * Full-Joint Pivot & Skeleton Overlay Renderer (v6)
 * - Shows ALL 16–18 anatomical pivots by default (Kepala, Leher, Dada, Pinggul,
 *   Pundak Kiri/Kanan, Siku Kiri/Kanan, Tangan Kiri/Kanan,
 *   Paha Kiri/Kanan, Dengkul Kiri/Kanan, Kaki Kiri/Kanan, + Ujung Senjata).
 * - Clean color-coded handles with crisp pill labels on hover/select (or all labels when toggled)
 *   so 16+ pivots stay super easy to grab and never clutter the sprite.
 */

export const SIMPLE_JOINT_IDS = new Set([
  'head',
  'chest',
  'hand_r',
  'hand_l',
  'foot_l',
  'foot_r',
  'weapon_r',
  'weapon_l',
]);

const SHORT_LABELS = {
  head: 'Kepala',
  neck: 'Leher',
  chest: 'Dada',
  hip: 'Pinggul',
  shoulder_r: 'Pundak Kiri',
  elbow_r: 'Siku Kiri',
  hand_r: 'Tangan Kiri',
  shoulder_l: 'Pundak Kanan',
  elbow_l: 'Siku Kanan',
  hand_l: 'Tangan Kanan',
  hip_l: 'Paha Kiri',
  knee_l: 'Dengkul Kiri',
  foot_l: 'Kaki Kiri',
  hip_r: 'Paha Kanan',
  knee_r: 'Dengkul Kanan',
  foot_r: 'Kaki Kanan',
  weapon_r: 'Ujung Senjata',
  weapon_l: 'Ujung Senjata',
};

export function getShortJointLabel(jt) {
  return SHORT_LABELS[jt?.id] || jt?.label || jt?.id || '';
}

export function drawOverlay(ctx, width, height, options) {
  const {
    charWidth = 384,
    charHeight = 384,
    joints,
    posedJoints,
    view,
    showSkeleton = true,
    simplePivotMode = false,
    showAllLabels = false,
    showHitboxes = false,
    showShadow = true,
    isRigMode = false,
    selectedJointId = null,
    hoveredJointId = null,
    bounds = null,
    activeAnim = 'idle',
  } = options;

  ctx.clearRect(0, 0, width, height);
  if (!joints || !posedJoints) return;

  const toScreen = (pt) => {
    const mx = view.flipX ? charWidth - pt.x : pt.x;
    return {
      x: view.offsetX + mx * view.scale,
      y: view.offsetY + pt.y * view.scale,
    };
  };

  // Subtle ground shadow ellipse
  if (showShadow && bounds) {
    const footY = view.offsetY + bounds.maxY * view.scale;
    const centerX = view.offsetX + (bounds.minX + bounds.width * 0.5) * view.scale;
    const rx = Math.max(26, bounds.width * 0.30 * view.scale);
    const ry = Math.max(6, rx * 0.19);
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.beginPath();
    ctx.ellipse(centerX, footY + 4, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Optional hitbox preview
  if (showHitboxes && bounds) {
    const p1 = toScreen({ x: bounds.minX, y: bounds.minY });
    const p2 = toScreen({ x: bounds.maxX, y: bounds.maxY });
    const x = Math.min(p1.x, p2.x);
    const y = Math.min(p1.y, p2.y);
    const w = Math.abs(p2.x - p1.x);
    const h = Math.abs(p2.y - p1.y);
    ctx.save();
    ctx.strokeStyle = '#22c55e';
    ctx.fillStyle = 'rgba(34, 197, 94, 0.10)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);

    if (activeAnim === 'attack' || activeAnim === 'combo' || activeAnim === 'cast') {
      const hr = posedJoints.weapon_r || posedJoints.hand_r || posedJoints.hand_l;
      if (hr) {
        const hs = toScreen(hr);
        ctx.strokeStyle = '#f43f5e';
        ctx.fillStyle = 'rgba(244, 63, 94, 0.16)';
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(hs.x, hs.y, 30 * view.scale, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  if (!showSkeleton) return;

  ctx.save();

  // 1. Draw bone connector lines
  ctx.lineCap = 'round';
  for (const jt of joints) {
    if (!jt.parent) continue;
    const p = posedJoints[jt.parent];
    const c = posedJoints[jt.id];
    if (!p || !c) continue;
    const sp = toScreen(p);
    const sc = toScreen(c);
    const isSelBone = jt.id === selectedJointId || jt.parent === selectedJointId;

    // Dark outline for contrast against any sprite background
    ctx.strokeStyle = 'rgba(10, 12, 18, 0.72)';
    ctx.lineWidth = isRigMode ? 4.2 : 3;
    ctx.beginPath();
    ctx.moveTo(sp.x, sp.y);
    ctx.lineTo(sc.x, sc.y);
    ctx.stroke();

    // Inner bone line
    ctx.strokeStyle = isSelBone ? '#818cf8' : (isRigMode ? 'rgba(226, 232, 240, 0.72)' : 'rgba(226, 232, 240, 0.42)');
    ctx.lineWidth = isSelBone ? 2.4 : (isRigMode ? 2 : 1.5);
    ctx.beginPath();
    ctx.moveTo(sp.x, sp.y);
    ctx.lineTo(sc.x, sc.y);
    ctx.stroke();
  }

  // 2. Draw pivot handles (unselected first, hovered/selected on top)
  const visibleJoints = joints.filter((jt) => !simplePivotMode || SIMPLE_JOINT_IDS.has(jt.id));
  const sortedJoints = visibleJoints.slice().sort((a, b) => {
    const pa = a.id === selectedJointId ? 2 : a.id === hoveredJointId ? 1 : 0;
    const pb = b.id === selectedJointId ? 2 : b.id === hoveredJointId ? 1 : 0;
    return pa - pb;
  });

  for (const jt of sortedJoints) {
    const pos = posedJoints[jt.id];
    if (!pos) continue;
    const s = toScreen(pos);
    const isSelected = jt.id === selectedJointId;
    const isHovered = jt.id === hoveredJointId;
    const baseR = isRigMode ? 6.5 : 4.5;
    const r = isSelected ? baseR + 3 : isHovered ? baseR + 2 : baseR;

    if (isSelected || isHovered) {
      ctx.beginPath();
      ctx.arc(s.x, s.y, r + 5, 0, Math.PI * 2);
      ctx.fillStyle = isSelected ? 'rgba(99, 102, 241, 0.28)' : 'rgba(255, 255, 255, 0.2)';
      ctx.fill();
    }

    ctx.beginPath();
    ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
    ctx.fillStyle = jt.color || '#818cf8';
    ctx.fill();
    ctx.lineWidth = isSelected ? 2.8 : 2;
    ctx.strokeStyle = isSelected ? '#ffffff' : '#0b0d14';
    ctx.stroke();

    // Inner bright dot for precise center alignment
    ctx.beginPath();
    ctx.arc(s.x, s.y, isSelected ? 2.2 : 1.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    // Label pill: always shown on selected/hovered, or on all pins if showAllLabels is checked
    if (isSelected || isHovered || (isRigMode && showAllLabels)) {
      const label = getShortJointLabel(jt);
      ctx.font = `${isSelected || isHovered ? '600 11.5px' : '500 10px'} Inter, system-ui, -apple-system, sans-serif`;
      const tw = ctx.measureText(label).width;
      const padX = 7;
      const pillH = isSelected || isHovered ? 20 : 17;
      const pillW = tw + padX * 2;
      const px = Math.min(width - pillW - 6, Math.max(6, s.x + r + 8));
      const py = Math.min(height - pillH - 6, Math.max(6, s.y - pillH * 0.5));

      ctx.fillStyle = isSelected ? 'rgba(79, 70, 229, 0.94)' : 'rgba(13, 15, 20, 0.88)';
      ctx.beginPath();
      ctx.roundRect(px, py, pillW, pillH, 5);
      ctx.fill();
      ctx.strokeStyle = isSelected ? '#a5b4fc' : 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, px + padX, py + pillH * 0.5 + 0.5);
    }
  }

  ctx.restore();
}

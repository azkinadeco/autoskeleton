import { h, clear, toast, downloadBlob, slug, segmented, slider, toggle, confirmDialog, modal } from '../ui/dom.js';
import * as db from '../core/db.js';
import * as jobs from '../core/jobs.js';
import { currentModel, hasKey } from '../core/providers.js';
import { SpritePlayer, sheetImage } from '../ui/player.js';
import { canvasToBlob, blobToCanvas } from '../pipeline/image.js';
import { keySheet, detectPoses, drawBoxes } from '../pipeline/poses.js';
import { PROCEDURAL_MAP } from '../pipeline/procedural.js';
import { openSource, analyse, autoTrimRange, findLoopEnd } from '../pipeline/video.js';
import { relayout, sliceSheet, QUALITY } from '../pipeline/sheet.js';
import { atlasJson, godotTres, sheetToGif, sheetToAnimated, animationFiles, mirrorSheet } from '../export/formats.js';
import { canEncodeWebp } from '../export/anim.js';
import { makeZip } from '../export/zip.js';
import { openSettings } from './settings.js';

export async function renderEditor(root, charId, animId) {
  const char = await db.getCharacter(charId);
  let anim = await db.getAnimation(animId);
  if (!char || !anim) { root.append(h('div', { class: 'empty' }, 'Animasi tidak ditemukan. ', h('a', { href: '#/' }, 'Kembali'))); return null; }
  if (anim.status !== 'ready') { location.hash = `#/c/${charId}`; return null; }

  const st = { ...anim.settings };
  let dirty = false;
  let busy = false;
  let sheetBitmap = await sheetImage(`${anim.id}:${anim.updatedAt}`, anim.sheetBlob);
  const urls = [];
  const name = () => slug(anim.name);

  // ---------------------------------------------------------------- player
  const cv = h('canvas', { width: 480, height: 480, class: 'player-canvas' });
  const player = new SpritePlayer(cv, { fps: st.fps, showPivot: false });
  player.pixel = st.pixelArt;
  player.set(sheetBitmap, anim.meta);
  // Mirror: flips the preview AND every export (PNG, strip, JSON, ZIP, GIF/WebP/APNG). Remembered per animation.
  let mirror = !!anim.settings?.mirror;
  player.flip = mirror;
  const sfx = () => (mirror ? '_mirror' : '');
  const outSheet = () => (mirror ? mirrorSheet(sheetBitmap, anim.meta) : { sheet: sheetBitmap, meta: anim.meta });
  const mirrorBtn = h('button', { class: 'btn btn-sm', title: 'Mirror: balik arah karakter (berlaku juga untuk semua download) · tombol M', onclick: () => setMirror(!mirror) }, '⇋ Mirror');
  const mirrorNote = h('p', { class: 'hint warn-text', hidden: true }, '⇋ Mirror aktif: semua download (PNG, ZIP, GIF/WebP) dibalik menghadap arah sebaliknya.');
  async function setMirror(v) {
    mirror = v; player.flip = v; player.draw();
    mirrorBtn.classList.toggle('btn-primary', v);
    mirrorBtn.setAttribute('aria-pressed', String(v));
    mirrorNote.hidden = !v;
    anim.settings = { ...anim.settings, mirror: v }; st.mirror = v;
    anim = await db.putAnimation(anim);
  }
  mirrorBtn.classList.toggle('btn-primary', mirror);
  mirrorBtn.setAttribute('aria-pressed', String(mirror));
  mirrorNote.hidden = !mirror;
  const frameLbl = h('span', { class: 'mono small' });
  const strip = h('div', { class: 'frame-strip' });
  const overlay = h('div', { class: 'player-busy', hidden: true }, h('span', { class: 'spinner' }), h('span', { class: 'busy-text' }, 'Memproses…'));
  const playBtn = h('button', { class: 'icon-btn', 'aria-label': 'Play/Pause', onclick: () => { player.play(); playBtn.textContent = player.playing ? '❚❚' : '▶'; } }, '❚❚');

  const renderStrip = () => {
    clear(strip);
    sliceSheet(sheetBitmap, anim.meta).forEach((c, i) => {
      c.className = 'strip-frame';
      c.title = `Frame ${i + 1}`;
      c.addEventListener('click', () => { player.goto(i); player.playing = false; playBtn.textContent = '▶'; });
      strip.append(c);
    });
  };
  player.onFrame = (i) => {
    frameLbl.textContent = `${String(i + 1).padStart(2, '0')} / ${anim.meta.count}`;
    strip.querySelectorAll('.strip-frame').forEach((el, k) => el.classList.toggle('cur', k === i));
  };
  renderStrip();
  player.draw();

  const bgSeg = segmented({
    label: 'Latar preview',
    options: [{ value: 'checker', label: '▦' }, { value: '#0e1015', label: 'Gelap' }, { value: '#f4f4f6', label: 'Terang' }, { value: '#5b8a52', label: 'Rumput' }],
    value: 'checker', onChange: (v) => { player.bg = v; player.draw(); },
  });

  const qualityWarn = h('p', { class: 'hint warn-text' });
  let posesRefresh = null;
  // ---------------------------------------------------------------- source panel (per kind)
  const kind = anim.source || 'video';
  let video = null;
  let sourcePanel;
  if (kind === 'video') sourcePanel = buildVideoPanel();
  else if (kind === 'poses') sourcePanel = buildPosesPanel();
  else sourcePanel = buildProceduralPanel();

  function buildVideoPanel() {
  video = h('video', { class: 'src-video', controls: true, muted: true, loop: true, playsinline: true });
  const vurl = URL.createObjectURL(anim.videoBlob);
  urls.push(vurl);
  video.src = vurl;
  const thumbs = h('div', { class: 'range-thumbs' });
  const rangeBox = h('div', { class: 'range-box' }, thumbs, h('div', { class: 'range-sel' }));
  const dur = anim.duration || 1;
  const fmtT = (f) => (f * dur).toFixed(2) + 's';
  const startS = slider({ label: 'Mulai', min: 0, max: 1, step: 0.005, value: st.range[0], format: fmtT, onInput: (v) => { st.range[0] = Math.min(v, st.range[1] - 0.02); markDirty(); drawRange(); video.currentTime = st.range[0] * dur; } });
  const endS = slider({ label: 'Selesai', min: 0, max: 1, step: 0.005, value: st.range[1], format: fmtT, onInput: (v) => { st.range[1] = Math.max(v, st.range[0] + 0.02); markDirty(); drawRange(); video.currentTime = st.range[1] * dur; } });
  const drawRange = () => {
    const sel = rangeBox.querySelector('.range-sel');
    sel.style.left = st.range[0] * 100 + '%';
    sel.style.width = (st.range[1] - st.range[0]) * 100 + '%';
  };
  drawRange();
  let analysis = null;
  (async () => {
    const src = await openSource(anim.videoBlob);
    try {
      analysis = await analyse(src, 32);
      for (const t of analysis.thumbs) thumbs.append(t);
    } finally { src.close(); }
  })().catch((e) => console.warn('analysis', e));
  const setRange = (r) => {
    st.range = r;
    startS.querySelector('input').value = r[0]; startS.querySelector('.slider-val').textContent = fmtT(r[0]);
    endS.querySelector('input').value = r[1]; endS.querySelector('.slider-val').textContent = fmtT(r[1]);
    drawRange(); markDirty();
  };
  const autoBtn = h('button', {
    class: 'btn btn-sm', title: 'Potong otomatis bagian diam (aksi) / cari titik loop',
    onclick: () => {
      if (!analysis) return toast('Analisis video belum selesai.', 'info');
      setRange(anim.loop ? [0, anim.useEndFrame ? 1 : findLoopEnd(analysis)] : autoTrimRange(analysis));
    },
  }, 'Auto');

    return h('div', { class: 'panel' },
      h('div', { class: 'section-head' }, h('h3', {}, 'Video sumber & rentang frame'), autoBtn),
      video, rangeBox,
      h('div', { class: 'grid2' }, startS, endS),
      h('p', { class: 'hint' }, 'Frame diambil merata di dalam rentang ini. Potong bagian awal/akhir yang diam atau rusak, lalu Terapkan.'));
  }

  function buildPosesPanel() {
    st.excluded = st.excluded || [];
    const preview = h('img', { class: 'pose-src', alt: 'Gambar pose sumber' });
    const thumbs = h('div', { class: 'pose-thumbs' });
    const info = h('span', { class: 'muted small' });
    let srcCanvas = null, keyedCache = { key: '', c: null }, boxes = [];
    const refresh = async () => {
      try {
        if (!srcCanvas) srcCanvas = await blobToCanvas(anim.sourceBlob, 16384);
        const ck = `${st.tolerance}|${st.holes}`;
        if (keyedCache.key !== ck) keyedCache = { key: ck, c: keySheet(srcCanvas, { tolerance: st.tolerance, holes: st.holes }) };
        boxes = detectPoses(keyedCache.c, { mode: st.segMode, cols: st.segCols, rows: st.segRows, expected: st.expected || 0 });
        st.excluded = st.excluded.filter((i) => i < boxes.length);
        const drawn = drawBoxes(srcCanvas, keyedCache.c, boxes, st.excluded);
        const blob = await canvasToBlob(drawn);
        const u = URL.createObjectURL(blob); urls.push(u); preview.src = u;
        clear(thumbs);
        boxes.forEach((b, i) => {
          const c = h('canvas', { width: b.w, height: b.h, class: 'pose-thumb' + (st.excluded.includes(i) ? ' off' : ''), title: `Pose ${i + 1} — klik untuk pakai/buang` });
          c.getContext('2d').drawImage(keyedCache.c, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
          c.addEventListener('click', () => {
            st.excluded = st.excluded.includes(i) ? st.excluded.filter((x) => x !== i) : [...st.excluded, i];
            markDirty(); refresh();
          });
          thumbs.append(h('div', { class: 'pose-item' }, c, h('span', {}, i + 1)));
        });
        const native = Math.round(Math.max(...boxes.map((b) => Math.max(b.w, b.h))) * 1.08);
        info.textContent = `${boxes.length} pose terdeteksi · ${boxes.length - st.excluded.length} dipakai · ukuran asli ±${native}px`;
        qualityWarn.textContent = st.frameSize > native
          ? `⚠ Pose aslinya hanya ±${native}px, jadi ${st.frameSize}px akan diperbesar (buram). Pilih "HD Maks", atau minta gambar beresolusi lebih tinggi/lebih sedikit pose per gambar di AI-nya.`
          : '';
      } catch (e) { toast(e.message, 'error'); }
    };
    posesRefresh = refresh;
    let timer;
    const later = () => { markDirty(); clearTimeout(timer); timer = setTimeout(refresh, 250); };
    const num = (key, label, min, max) => {
      const inp = h('input', { type: 'number', min, max, value: st[key] ?? 0, class: 'num' });
      inp.addEventListener('change', () => { st[key] = Math.max(min, Math.min(max, +inp.value || 0)); inp.value = st[key]; later(); });
      return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), inp);
    };
    const gridRow = h('div', { class: 'grid2', hidden: st.segMode !== 'grid' }, num('segCols', 'Kolom', 1, 12), num('segRows', 'Baris', 1, 12));
    const expRow = h('div', { hidden: st.segMode === 'grid' }, num('expected', 'Jumlah pose (0 = otomatis)', 0, 24));
    setTimeout(refresh);
    return h('div', { class: 'panel stack' },
      h('div', { class: 'section-head' }, h('h3', {}, 'Gambar pose sumber'), info),
      h('div', { class: 'pose-src-wrap checker' }, preview),
      h('div', { class: 'opt' }, h('span', { class: 'field-label' }, 'Deteksi pose'),
        segmented({ options: [{ value: 'auto', label: 'Otomatis' }, { value: 'grid', label: 'Grid manual' }], value: st.segMode, onChange: (v) => { st.segMode = v; gridRow.hidden = v !== 'grid'; expRow.hidden = v === 'grid'; later(); } })),
      expRow, gridRow,
      h('p', { class: 'hint' }, 'Klik pose untuk membuang/memakai (misalnya pose yang wajahnya beda). Jika dua pose menempel jadi satu, isi "Jumlah pose" sesuai jumlah frame yang kamu minta, atau pakai Grid manual.'),
      thumbs,
      h('div', { class: 'row gap wrap' },
        toggle({ label: 'Ping-pong (1-2-3-2-1, loop lebih halus)', checked: st.pingpong, onChange: (v) => { st.pingpong = v; markDirty(); } })),
      h('div', { class: 'opt' }, h('span', { class: 'field-label' }, 'Tahan tiap pose'),
        segmented({ options: [1, 2, 3].map((v) => ({ value: v, label: v + '×' })), value: st.hold || 1, onChange: (v) => { st.hold = +v; markDirty(); } })));
  }

  function buildProceduralPanel() {
    const meta = PROCEDURAL_MAP[anim.kind] || {};
    return h('div', { class: 'panel stack' },
      h('h3', {}, 'Parameter gerak (instan)'),
      h('p', { class: 'hint' }, meta.desc || ''),
      slider({ label: 'Intensitas', min: 0.3, max: 2, step: 0.1, value: st.intensity ?? 1, format: (v) => Math.round(v * 100) + '%', onInput: (v) => { st.intensity = v; markDirty(); } }),
      h('div', { class: 'opt' }, h('span', { class: 'field-label' }, 'Jumlah frame'),
        segmented({ options: [8, 12, 16, 24].map((v) => ({ value: v, label: v })), value: st.frameCount, onChange: (v) => { st.frameCount = +v; markDirty(); } })),
      h('div', { class: 'opt' }, h('span', { class: 'field-label' }, 'Karakter menghadap'),
        segmented({ options: [{ value: 1, label: 'Kanan' }, { value: -1, label: 'Kiri' }], value: st.facing ?? 1, onChange: (v) => { st.facing = +v; markDirty(); } })),
      h('p', { class: 'hint' }, 'Animasi instan menggerakkan gambar aslimu (napas, goyang, lompat, terdorong). Untuk jalan/lari/serang yang butuh pose baru, pakai Pose AI gratis atau Video AI.'));
  }

  // ---------------------------------------------------------------- extraction settings
  const applyBtn = h('button', { class: 'btn btn-primary', onclick: apply, disabled: true }, 'Terapkan perubahan');
  function markDirty() { dirty = true; applyBtn.disabled = busy; applyBtn.classList.add('pulse'); }
  const set = (k) => (v) => { st[k] = typeof st[k] === 'number' ? +v : v; markDirty(); };

  async function apply() {
    if (busy) return;
    busy = true;
    applyBtn.disabled = true;
    overlay.hidden = false;
    try {
      anim.settings = { ...st };
      const { anim: out } = await jobs.processAnimation(anim, (t) => { overlay.querySelector('.busy-text').textContent = t; });
      anim = out;
      sheetBitmap = await sheetImage(`${anim.id}:${anim.updatedAt}`, anim.sheetBlob);
      player.pixel = st.pixelArt;
      player.set(sheetBitmap, anim.meta);
      renderStrip();
      dirty = false;
      applyBtn.classList.remove('pulse');
      metaLbl.textContent = metaText();
      toast('Sprite sheet diperbarui.', 'ok');
    } catch (e) { toast(e.message, 'error', 6000); applyBtn.disabled = false; }
    overlay.hidden = true;
    busy = false;
  }

  const metaText = () => `${anim.meta.count} frame · ${anim.meta.frameSize}px · grid ${anim.meta.cols}×${anim.meta.rows} · sheet ${anim.meta.cols * anim.meta.frameSize}×${anim.meta.rows * anim.meta.frameSize}`;
  const metaLbl = h('span', { class: 'muted small' }, metaText());

  const fpsS = slider({ label: 'FPS', min: 4, max: 30, step: 1, value: st.fps, format: (v) => v, onInput: async (v, done) => {
    st.fps = v; player.fps = v;
    if (done) { anim.settings.fps = v; anim = await db.putAnimation(anim); }
  } });

  const keyed = kind !== 'procedural';
  const settingsPanel = h('div', { class: 'stack' },
    kind === 'video' && h('div', { class: 'opt' }, h('span', { class: 'field-label' }, 'Jumlah frame'), segmented({ options: [16, 25, 36, 49, 64].map((v) => ({ value: v, label: v })), value: st.frameCount, onChange: set('frameCount') })),
    h('div', { class: 'opt' }, h('span', { class: 'field-label' }, 'Kualitas'), segmented({ options: QUALITY, value: st.frameSize, onChange: (v) => { set('frameSize')(+v); if (posesRefresh) posesRefresh(); } }), h('span', { class: 'hint' }, 'HD Maks = resolusi asli gambar/video kamu (tanpa diperkecil, maks 2048px per frame).'), qualityWarn),
    h('div', { class: 'opt' }, h('span', { class: 'field-label' }, 'Layout sheet'), segmented({ options: [{ value: 'grid', label: 'Grid' }, { value: 'strip', label: 'Strip' }], value: st.layout, onChange: set('layout') })),
    keyed && slider({ label: 'Toleransi BG', min: 0, max: 1, step: 0.05, value: st.tolerance, format: (v) => Math.round(v * 100) + '%', onInput: (v) => set('tolerance')(v) }),
    keyed && h('div', { class: 'opt' }, h('span', { class: 'field-label' }, 'Kikis tepi (anti halo)'), segmented({ options: [{ value: 0, label: 'Off' }, { value: 1, label: '1px' }, { value: 2, label: '2px' }], value: st.choke, onChange: set('choke') })),
    h('div', { class: 'opt' }, h('span', { class: 'field-label' }, 'Ketajaman'), segmented({ options: [{ value: 'none', label: 'Off' }, { value: 'light', label: 'Ringan' }, { value: 'strong', label: 'Tajam' }], value: st.sharpen, onChange: set('sharpen') })),
    keyed && toggle({ label: 'Hapus celah tertutup (antara lengan & badan)', checked: st.holes, onChange: set('holes') }),
    kind === 'video' && toggle({ label: 'Anti-drift (kunci posisi bila kamera AI bergeser)', checked: st.stabilize, onChange: set('stabilize') }),
    toggle({ label: 'Mode pixel art', checked: st.pixelArt, onChange: (v) => { set('pixelArt')(v); pixRow.hidden = !v; } }),
  );
  const pixRow = h('div', { class: 'opt', hidden: !st.pixelArt }, h('span', { class: 'field-label' }, 'Resolusi pixel'),
    segmented({ options: [32, 48, 64, 96, 128].map((v) => ({ value: v, label: v })), value: st.pixelRes, onChange: set('pixelRes') }));
  settingsPanel.append(pixRow);
  for (const n of [...settingsPanel.childNodes]) if (n.nodeType === 3 && n.textContent === 'false') n.remove();

  // ---------------------------------------------------------------- export
  const exp = async (fn) => { try { await fn(); } catch (e) { toast(e.message, 'error'); } };
  const exportPanel = h('div', { class: 'export-grid' },
    anim.sourceBlob && h('button', { class: 'btn', style: { order: 9 }, onclick: () => downloadBlob(anim.sourceBlob, `${name()}_poses.png`) }, 'Gambar pose sumber'),
    h('button', { class: 'btn btn-primary', onclick: () => exp(async () => { const o = outSheet(); const n = name() + sfx(); downloadBlob(await makeZip(await animationFiles(n, o.sheet, o.meta, { fps: st.fps, loop: anim.loop, videoBlob: anim.videoBlob })), `${n}.zip`); }) }, '⬇ ZIP lengkap'),
    h('button', { class: 'btn', onclick: () => exp(async () => downloadBlob(mirror ? await canvasToBlob(outSheet().sheet) : anim.sheetBlob, `${name()}${sfx()}.png`)) }, 'PNG sheet'),
    h('button', { class: 'btn', onclick: () => exp(async () => { const o = outSheet(); downloadBlob(await canvasToBlob(relayout(o.sheet, o.meta, 'strip').sheet), `${name()}${sfx()}_strip${anim.meta.count}.png`); }) }, 'PNG strip'),
    h('button', { class: 'btn', onclick: () => { const n = name() + sfx(); downloadBlob(new Blob([JSON.stringify(atlasJson(n, outSheet().meta, { fps: st.fps, loop: anim.loop, image: n + '.png' }), null, 2)], { type: 'application/json' }), `${n}.json`); } }, 'JSON atlas'),
    h('button', { class: 'btn', onclick: () => openGifDialog() }, 'GIF / WebP HD'),
    h('button', { class: 'btn', onclick: () => { const n = name() + sfx(); downloadBlob(new Blob([godotTres(n, anim.meta, { fps: st.fps, loop: anim.loop, image: n + '.png' })], { type: 'text/plain' }), `${n}.tres`); } }, 'Godot .tres'),
    anim.videoBlob && h('button', { class: 'btn', onclick: () => downloadBlob(anim.videoBlob, `${name()}_source.${anim.videoBlob.type.includes('webm') ? 'webm' : anim.videoBlob.type.includes('gif') ? 'gif' : 'mp4'}`) }, 'Video sumber'),
  );

  // ---------------------------------------------------------------- GIF export (HD, rendered from the original file)
  let hdCache = null; // { key, sheet, meta }
  function openGifDialog() {
    const g = { fmt: canEncodeWebp() ? 'webp' : 'apng', res: 'hd', scale: 1, bg: 'none', color: '#ffffff', matte: '', dither: true, mirror };
    const m = modal('Download animasi (GIF / WebP / APNG)', { wide: false });
    const MAX_SIDE = 2048, MAX_PIXELS = 90e6; // keeps the browser from running out of memory
    const status = h('span', { class: 'muted small' }, '');
    const bar = h('div', { class: 'gif-bar' }, h('i'));
    const setP = (p, t) => { bar.firstChild.style.width = Math.round(p * 100) + '%'; if (t) status.textContent = t; };
    const colorIn = h('input', { type: 'color', value: g.color, oninput: (e) => { g.color = e.target.value; } });
    const matteRow = h('div', { class: 'opt' }, h('span', { class: 'field-label' }, 'Warna tepi (GIF transparan)'),
      segmented({ options: [{ value: '', label: 'Otomatis' }, { value: '#1a1a1a', label: 'Halus di latar gelap' }, { value: '#f4f4f4', label: 'Halus di latar terang' }], value: g.matte, onChange: (v) => { g.matte = v; } }),
      h('span', { class: 'hint' }, 'GIF tidak punya transparansi halus. Kalau tahu GIF akan dipasang di latar gelap/terang, pilih itu agar tepinya paling halus.'));
    const go = h('button', { class: 'btn btn-primary' }, '⬇ Buat & unduh GIF');
    const ditherRow = h('div', { class: 'opt' }, toggle({ label: 'Dithering (gradasi halus, tanpa belang)', checked: g.dither, onChange: (v) => { g.dither = v; } }));
    const fmtHint = h('span', { class: 'hint' }, '');
    const FMT = {
      webp: { label: 'WebP HD', ext: 'webp', hint: 'Kualitas sama dengan PNG per frame (lossless), warna penuh, tepi transparan halus. Didukung Chrome, Edge, Safari, Firefox, Telegram, WhatsApp, Discord.' },
      apng: { label: 'APNG HD', ext: 'png', hint: 'Lossless: tiap frame identik dengan PNG-nya. Diputar di semua browser & Telegram/Discord; sebagian aplikasi Windows hanya menampilkan frame pertama.' },
      gif: { label: 'GIF', ext: 'gif', hint: 'Paling kompatibel, tapi format GIF dibatasi 256 warna & tepi transparan kasar — tidak akan setajam PNG. Pakai WebP/APNG untuk HD.' },
    };
    const syncFmt = () => { fmtHint.textContent = FMT[g.fmt].hint; matteRow.hidden = g.fmt !== 'gif' || g.bg !== 'none'; ditherRow.hidden = g.fmt !== 'gif'; go.textContent = `⬇ Buat & unduh ${FMT[g.fmt].label}`; };
    const sizeHint = h('span', { class: 'hint' }, '');
    const updHint = () => {
      const base = g.res === 'hd' ? (st.frameSize ? 'asli' : `${anim.meta.frameSize}px`) : `${anim.meta.frameSize}px`;
      sizeHint.textContent = `Ukuran per frame: ${base}${g.scale > 1 ? ` × ${g.scale}` : ''}. Perbesar tidak menambah detail, tapi membuat GIF tetap halus saat ditampilkan besar.`;
    };
    m.body.append(
      h('div', { class: 'opt' }, h('span', { class: 'field-label' }, 'Format'),
        segmented({ options: ['webp', 'apng', 'gif'].filter((f) => f !== 'webp' || canEncodeWebp()).map((f) => ({ value: f, label: FMT[f].label })), value: g.fmt, onChange: (v) => { g.fmt = v; syncFmt(); } }), fmtHint),
      h('div', { class: 'opt' }, h('span', { class: 'field-label' }, 'Resolusi'),
        segmented({ options: [{ value: 'hd', label: 'HD Maks · dari file asli' }, { value: 'preview', label: `Sesuai pratinjau · ${anim.meta.frameSize}px` }], value: g.res, onChange: (v) => { g.res = v; updHint(); } })),
      h('div', { class: 'opt' }, h('span', { class: 'field-label' }, 'Perbesar'),
        segmented({ options: [1, 2, 3, 4].map((v) => ({ value: v, label: v + '×' })), value: g.scale, onChange: (v) => { g.scale = +v; updHint(); } }), sizeHint),
      h('div', { class: 'opt' }, h('span', { class: 'field-label' }, 'Latar'),
        h('div', { class: 'row gap' },
          segmented({ options: [{ value: 'none', label: 'Transparan' }, { value: '#ffffff', label: 'Putih' }, { value: '#000000', label: 'Hitam' }, { value: 'custom', label: 'Warna…' }], value: g.bg, onChange: (v) => { g.bg = v; colorIn.hidden = v !== 'custom'; syncFmt(); } }),
          colorIn)),
      h('div', { class: 'opt' }, toggle({ label: '⇋ Mirror (balik arah karakter, kiri ↔ kanan)', checked: g.mirror, onChange: (v) => { g.mirror = v; } })),
      matteRow,
      ditherRow,
      h('div', { class: 'stack', style: { gap: '6px' } }, bar, status),
      h('div', { class: 'row gap', style: { justifyContent: 'flex-end' } }, go));
    colorIn.hidden = true; updHint(); syncFmt();
    go.onclick = async () => {
      go.disabled = true;
      try {
        let sheet = sheetBitmap, meta = anim.meta;
        if (g.res === 'hd') {
          const key = `${anim.id}:${anim.updatedAt}`;
          if (!hdCache || hdCache.key !== key) {
            setP(0.02, 'Merender ulang dari file asli (HD)…');
            await new Promise((r) => setTimeout(r, 30));
            hdCache = { key, ...(await jobs.renderHD(anim, (t) => setP(0.05, t))) };
          }
          ({ sheet, meta } = hdCache);
        }
        if (g.mirror) ({ sheet, meta } = mirrorSheet(sheet, meta));
        let scale = g.scale;
        while (scale > 1 && (meta.frameSize * scale > MAX_SIDE || (meta.frameSize * scale) ** 2 * meta.count > MAX_PIXELS)) scale--;
        if (scale < g.scale) toast(`Perbesar diturunkan ke ${scale}× agar browser tidak kehabisan memori.`, 'info');
        const px = Math.round(meta.frameSize * scale);
        setP(0.1, `Membuat ${FMT[g.fmt].label} ${px}×${px}px · ${meta.count} frame…`);
        const bg = g.bg === 'none' ? null : g.bg === 'custom' ? g.color : g.bg;
        const onProgress = (p) => setP(0.1 + p * 0.9);
        const blob = g.fmt === 'gif'
          ? await sheetToGif(sheet, meta, st.fps, { background: bg, matte: g.matte || null, dither: g.dither ? 0.6 : 0, scale, onProgress })
          : await sheetToAnimated(sheet, meta, st.fps, { format: g.fmt, background: bg, scale, quality: 1, onProgress });
        setP(1, `Selesai · ${px}×${px}px · ${(blob.size / 1048576).toFixed(1)} MB`);
        downloadBlob(blob, `${name()}${g.res === 'hd' ? '_HD' : ''}${g.mirror ? '_mirror' : ''}_${px}px.${FMT[g.fmt].ext}`);
      } catch (e) { console.error(e); toast(e.message, 'error'); status.textContent = 'Gagal: ' + e.message; }
      go.disabled = false;
    };
  }

  const nameIn = h('input', { class: 'name-input', value: anim.name, 'aria-label': 'Nama animasi' });
  nameIn.addEventListener('change', async () => { anim.name = nameIn.value.trim() || anim.name; anim = await db.putAnimation(anim); });

  root.append(h('div', { class: 'page editor' },
    h('div', { class: 'editor-head' },
      h('a', { class: 'back', href: `#/c/${char.id}` }, `← ${char.name}`),
      nameIn,
      h('span', { class: 'badge' }, anim.loop ? '∞ loop' : 'sekali main'),
      metaLbl),
    h('div', { class: 'editor-grid' },
      h('div', { class: 'stack' },
        h('div', { class: 'panel player-panel' },
          h('div', { class: 'player-wrap' }, cv, overlay),
          h('div', { class: 'player-controls' },
            h('button', { class: 'icon-btn', 'aria-label': 'Frame sebelumnya', onclick: () => { player.step(-1); playBtn.textContent = '▶'; } }, '⏮'),
            playBtn,
            h('button', { class: 'icon-btn', 'aria-label': 'Frame berikutnya', onclick: () => { player.step(1); playBtn.textContent = '▶'; } }, '⏭'),
            frameLbl,
            h('span', { class: 'grow' }),
            mirrorBtn,
            h('button', { class: 'btn btn-sm', title: 'Garis kaki (pivot)', onclick: () => { player.showPivot = !player.showPivot; player.draw(); } }, '⊥'),
            bgSeg),
          fpsS,
          strip),
        sourcePanel),
      h('div', { class: 'stack' },
        h('div', { class: 'panel' }, h('h3', {}, 'Pengaturan sprite'), settingsPanel, h('div', { class: 'row end' }, applyBtn),
          h('p', { class: 'hint' }, 'Proses ulang gratis & offline — dihitung di browser dari sumber yang tersimpan.')),
        h('div', { class: 'panel' }, h('h3', {}, 'Export'), mirrorNote, exportPanel,
          h('p', { class: 'hint' }, 'ZIP berisi PNG grid, strip GameMaker, JSON atlas (Phaser/Pixi), Godot .tres, frame PNG satuan, GIF, video sumber & README untuk Unity/Godot/Phaser.')),
        h('details', { class: 'panel' }, h('summary', {}, 'Prompt & generate ulang'),
          h('pre', { class: 'prompt-view' }, anim.prompt || '(import)'),
          kind === 'video' && anim.model !== 'import' ? h('button', {
            class: 'btn btn-sm',
            onclick: async () => {
              if (!hasKey()) return openSettings();
              const m = currentModel();
              if (!(await confirmDialog(`Buat video baru untuk "${anim.name}" (±$${(m.cost || 0).toFixed(2)})? Sprite sheet saat ini akan diganti.`, 'Buat ulang'))) return;
              await jobs.redo(anim);
              location.hash = `#/c/${char.id}`;
            },
          }, '↻ Generate ulang dengan AI') : null)))));

  const onKey = (e) => {
    if (e.target.matches('input, textarea, select')) return;
    if (e.key === ' ') { e.preventDefault(); playBtn.click(); }
    if (e.key === 'ArrowLeft') player.step(-1);
    if (e.key === 'ArrowRight') player.step(1);
    if (e.key === 'm' || e.key === 'M') setMirror(!mirror);
  };
  document.addEventListener('keydown', onKey);
  const beforeUnload = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', beforeUnload);

  return () => {
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('beforeunload', beforeUnload);
    player.destroy();
    if (video) video.pause();
    urls.forEach(URL.revokeObjectURL);
  };
}

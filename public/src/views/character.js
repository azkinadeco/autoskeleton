import { h, clear, toast, modal, confirmDialog, downloadBlob, slug, segmented, slider } from '../ui/dom.js';
import * as db from '../core/db.js';
import * as jobs from '../core/jobs.js';
import { ACTIONS, ACTION_MAP, CATEGORIES, VIEWS, buildPrompt, buildPosePrompt, planParts, estPoseHeight, POSES_PER_IMAGE } from '../core/actions.js';
import { PROCEDURAL } from '../pipeline/procedural.js';
import { QUALITY } from '../pipeline/sheet.js';
import { currentModel, hasKey } from '../core/providers.js';
import { SpritePlayer, sheetImage } from '../ui/player.js';
import { KEY_COLORS, blobToCanvas, flipCanvas } from '../pipeline/image.js';
import { animationFiles } from '../export/formats.js';
import { makeZip } from '../export/zip.js';
import { openSettings } from './settings.js';
import { rebuildStart } from './newChar.js';

const STATUS = {
  queued: 'Dalam antrean', generating: 'AI membuat video', downloading: 'Mengunduh', processing: 'Memproses frame', ready: 'Siap', error: 'Gagal',
};

export async function renderCharacter(root, charId) {
  const char = await db.getCharacter(charId);
  if (!char) { root.append(h('div', { class: 'empty' }, 'Karakter tidak ditemukan. ', h('a', { href: '#/' }, 'Kembali'))); return null; }
  const urls = [];
  const players = new Map();
  const objUrl = (b) => { const u = URL.createObjectURL(b); urls.push(u); return u; };

  // ---------------------------------------------------------------- left: character card
  const charImg = h('img', { src: objUrl(char.imageBlob), alt: char.name });
  const startImg = h('img', { src: objUrl(char.startBlob), alt: 'Frame awal untuk AI' });
  const nameIn = h('input', { class: 'name-input', value: char.name, 'aria-label': 'Nama karakter' });
  nameIn.addEventListener('change', async () => { char.name = nameIn.value.trim() || char.name; await db.putCharacter(char); toast('Nama disimpan.', 'ok'); });

  const refreshImages = () => { charImg.src = objUrl(char.imageBlob); startImg.src = objUrl(char.startBlob); };
  const roomSlider = slider({
    label: 'Ukuran karakter di frame AI', min: 0.4, max: 0.75, step: 0.01, value: char.fill || 0.56, format: (v) => Math.round(v * 100) + '%',
    onInput: async (v, done) => { if (!done) return; await rebuildStart(char, await blobToCanvas(char.imageBlob, 2048), v); refreshImages(); },
  });

  const side = h('aside', { class: 'char-side' },
    h('a', { class: 'back', href: '#/' }, '← Semua karakter'),
    h('div', { class: 'panel' },
      h('div', { class: 'char-hero checker' }, charImg),
      nameIn,
      h('details', { class: 'start-frame' },
        h('summary', {}, 'Frame awal untuk AI'),
        h('div', { class: 'stack' },
          h('div', { class: 'start-thumb' }, startImg),
          h('p', { class: 'hint' }, `Karakter ditaruh di background ${char.keyColor} polos agar AI tidak menggambar latar dan frame bisa dipotong bersih. Beri ruang lebih (ukuran kecil) untuk aksi lompat atau tebasan lebar.`),
          roomSlider,
          h('div', { class: 'row gap wrap' },
            h('button', { class: 'btn btn-sm', onclick: async () => { await rebuildStart(char, flipCanvas(await blobToCanvas(char.imageBlob, 2048)), char.fill || 0.56); refreshImages(); toast('Arah karakter dibalik.', 'ok'); } }, '⇋ Balik arah'),
            h('button', { class: 'btn btn-sm', onclick: () => downloadBlob(char.startBlob, `${slug(char.name)}_start_frame.jpg`) }, 'Unduh frame awal')))),
      h('div', { class: 'stack tight' },
        h('button', { class: 'btn', onclick: () => downloadAll(char) }, '⬇ Download semua (ZIP)'),
        h('button', { class: 'btn btn-ghost danger', onclick: async () => { if (await confirmDialog(`Hapus "${char.name}" beserta semua animasinya?`)) { await db.deleteCharacter(char.id); location.hash = '#/'; } } }, 'Hapus karakter'))));

  // ---------------------------------------------------------------- right: animations
  const animGrid = h('div', { class: 'anim-grid' });
  const cards = new Map();

  async function renderCard(a) {
    const old = cards.get(a.id);
    const p = players.get(a.id);
    if (p) { p.destroy(); players.delete(a.id); }
    const progressTxt = h('span', { class: 'anim-progress' }, jobs.getProgress(a.id) || '');
    let visual;
    if (a.status === 'ready' && a.sheetBlob) {
      const cv = h('canvas', { width: 240, height: 240 });
      visual = h('a', { class: 'anim-visual', href: `#/c/${char.id}/a/${a.id}`, title: 'Buka editor & export' }, cv);
      const player = new SpritePlayer(cv, { fps: a.settings.fps });
      players.set(a.id, player);
      sheetImage(`${a.id}:${a.updatedAt}`, a.sheetBlob).then((img) => player.set(img, a.meta));
    } else {
      visual = h('div', { class: 'anim-visual pending' },
        h('img', { src: startImg.src, alt: '' }),
        a.status === 'error' ? h('div', { class: 'anim-overlay err' }, '⚠') : h('div', { class: 'anim-overlay' }, h('span', { class: 'spinner' })));
    }
    const card = h('article', { class: 'anim-card' + (a.status === 'error' ? ' is-error' : '') },
      visual,
      h('div', { class: 'anim-body' },
        h('div', { class: 'row between' },
          h('strong', { class: 'anim-name' }, a.name),
          h('span', { class: `badge badge-${a.status}` }, STATUS[a.status] || a.status)),
        a.status === 'ready'
          ? h('span', { class: 'muted small' }, `${a.meta.count} frame · ${a.meta.frameSize}px · ${a.loop ? 'loop' : 'sekali'} · ${{ poses: 'pose AI', procedural: 'instan' }[a.source] || (a.model === 'import' ? 'video import' : 'video AI')}`)
          : a.status === 'error' ? h('span', { class: 'error-text small' }, a.error) : progressTxt,
        h('div', { class: 'row gap anim-actions' },
          a.status === 'ready' ? h('a', { class: 'btn btn-sm btn-primary', href: `#/c/${char.id}/a/${a.id}` }, 'Edit & Export') : null,
          (!a.source || a.source === 'video') && a.model !== 'import' && (a.status === 'ready' || a.status === 'error')
            ? h('button', { class: 'btn btn-sm', title: 'Buat ulang video (biaya baru)', onclick: () => redo(a) }, '↻ Ulangi') : null,
          a.status === 'error' && (a.videoBlob || a.sourceBlob || a.source === 'procedural') ? h('button', { class: 'btn btn-sm', onclick: () => jobs.run(a.id) }, 'Proses ulang') : null,
          h('button', { class: 'icon-btn', 'aria-label': `Hapus ${a.name}`, title: 'Hapus', onclick: async () => { if (await confirmDialog(`Hapus animasi "${a.name}"?`)) await db.deleteAnimation(a.id); } }, '🗑'))));
    card.dataset.progress = '';
    card._progress = progressTxt;
    if (old) old.replaceWith(card); else animGrid.append(card);
    cards.set(a.id, card);
    emptyState.hidden = cards.size > 0;
  }

  async function redo(a) {
    if (!hasKey()) return openSettings();
    const m = currentModel();
    if (!(await confirmDialog(`Buat ulang "${a.name}" dengan ${m.label}? Ini membuat video baru (±$${(m.cost || 0).toFixed(2)}).`, 'Buat ulang'))) return;
    jobs.redo(a);
  }

  const emptyState = h('div', { class: 'empty small' }, 'Belum ada animasi. Pilih aksi di bawah lalu klik Generate.');
  const anims = await db.listAnimations(char.id);
  for (const a of anims) await renderCard(a);
  emptyState.hidden = anims.length > 0;

  const offDb = db.onChange((kind, rec) => {
    if (kind === 'animation' && rec.charId === char.id) renderCard(rec);
    if (kind === 'animation-deleted' && cards.has(rec.id)) {
      cards.get(rec.id).remove(); cards.delete(rec.id);
      players.get(rec.id)?.destroy(); players.delete(rec.id);
      emptyState.hidden = cards.size > 0;
    }
  });
  const onProgress = (e) => { const c = cards.get(e.detail.id); if (c && c._progress) c._progress.textContent = e.detail.text; };
  window.addEventListener('job-progress', onProgress);

  // ---------------------------------------------------------------- add-animation panel
  const panel = buildAddPanel(char);

  root.append(h('div', { class: 'page char-page' },
    side,
    h('div', { class: 'char-main' },
      h('section', {},
        h('div', { class: 'section-head' }, h('h2', {}, 'Animasi'), h('span', { class: 'muted' }, 'Klik animasi untuk edit frame & export')),
        emptyState, animGrid),
      panel)));

  return () => {
    offDb();
    window.removeEventListener('job-progress', onProgress);
    players.forEach((p) => p.destroy());
    urls.forEach(URL.revokeObjectURL);
  };
}

// ======================================================================= add panel
function buildAddPanel(char) {
  const st = { cat: 'basic', selected: new Set(), customs: [], view: 'keep', frameCount: 25, frameSize: 256 };
  const chips = h('div', { class: 'chips' });
  const tabs = h('div', { class: 'cat-tabs', role: 'tablist' });
  const summary = h('div', { class: 'gen-summary' });
  const customList = h('div', { class: 'custom-list' });
  const genBtn = h('button', { class: 'btn btn-primary btn-lg', onclick: generate }, 'Generate');

  const renderTabs = () => {
    clear(tabs);
    for (const c of CATEGORIES) {
      const n = ACTIONS.filter((a) => a.cat === c.id && st.selected.has(a.id)).length;
      tabs.append(h('button', { class: 'cat-tab' + (st.cat === c.id ? ' active' : ''), role: 'tab', 'aria-selected': String(st.cat === c.id), onclick: () => { st.cat = c.id; renderTabs(); renderChips(); } },
        c.short || c.label, n ? h('span', { class: 'count' }, n) : null));
    }
  };
  const renderChips = () => {
    clear(chips);
    for (const a of ACTIONS.filter((x) => x.cat === st.cat)) {
      const on = st.selected.has(a.id);
      chips.append(h('button', {
        class: 'chip' + (on ? ' on' : ''), type: 'button', 'aria-pressed': String(on), title: a.motion,
        onclick: () => { if (on) st.selected.delete(a.id); else st.selected.add(a.id); renderTabs(); renderChips(); renderSummary(); },
      }, a.name, a.loop ? h('span', { class: 'loop-tag', title: 'Loop mulus' }, '∞') : null));
    }
  };
  const renderCustoms = () => {
    clear(customList);
    st.customs.forEach((c, i) => customList.append(h('div', { class: 'custom-item' },
      h('div', {}, h('strong', {}, c.name), c.loop ? h('span', { class: 'loop-tag' }, '∞') : null, h('p', { class: 'muted small' }, c.prompt)),
      h('button', { class: 'icon-btn', 'aria-label': 'Hapus', onclick: () => { st.customs.splice(i, 1); renderCustoms(); renderSummary(); } }, '✕'))));
  };
  const specs = () => {
    const out = [];
    for (const id of st.selected) {
      const a = ACTION_MAP[id];
      out.push({ kind: a.id, name: a.name, loop: a.loop, prompt: buildPrompt({ motion: a.motion, view: st.view, keyName: KEY_COLORS[char.keyColor].name, loop: a.loop }) });
    }
    for (const c of st.customs) out.push({ kind: 'custom', name: c.name, loop: c.loop, prompt: c.raw ? c.prompt : buildPrompt({ motion: c.prompt, view: st.view, keyName: KEY_COLORS[char.keyColor].name, loop: c.loop }) });
    return out.map((s) => ({ ...s, settings: { frameCount: st.frameCount, frameSize: st.frameSize } }));
  };
  const renderSummary = () => {
    const n = st.selected.size + st.customs.length;
    const m = currentModel();
    clear(summary);
    summary.append(...[
      h('span', {}, n ? `${n} animasi dipilih` : 'Belum ada aksi dipilih'),
      n && m.cost ? h('span', { class: 'muted' }, ` · estimasi ±$${(n * m.cost).toFixed(2)} di fal.ai`) : null,
      h('span', { class: 'muted' }, ` · ${m.label.split('(')[0].trim()}`)].filter(Boolean));
    genBtn.disabled = !n || n > 10;
    genBtn.textContent = n > 10 ? 'Maks 10 sekaligus' : n ? `Generate ${n} animasi` : 'Generate';
  };

  // custom action form
  const cName = h('input', { placeholder: 'Nama aksi, mis. "Bloody Combo"', maxlength: 40 });
  const cPrompt = h('textarea', { rows: 3, maxlength: 1000, placeholder: 'Deskripsikan gerakan: mis. "slashes the crystal sword twice, raises the shield to block, then thrusts forward with a pink crescent slash trail"' });
  const cLoop = h('input', { type: 'checkbox' });
  const cRaw = h('input', { type: 'checkbox' });
  const addCustom = () => {
    if (!cPrompt.value.trim()) return toast('Tulis deskripsi gerakannya dulu.', 'error');
    st.customs.push({ name: cName.value.trim() || 'Custom', prompt: cPrompt.value.trim(), loop: cLoop.checked, raw: cRaw.checked });
    cName.value = ''; cPrompt.value = ''; cLoop.checked = false; cRaw.checked = false;
    renderCustoms(); renderSummary();
  };

  async function generate() {
    if (!hasKey()) return openSettings(() => renderSummary());
    const list = specs();
    if (!list.length) return;
    genBtn.disabled = true;
    try {
      await jobs.generate(char, list);
      toast(`${list.length} animasi dikirim ke AI. Biasanya 1–4 menit; kamu boleh pindah halaman.`, 'ok', 6000);
      st.selected.clear(); st.customs = [];
      renderTabs(); renderChips(); renderCustoms();
    } catch (e) { toast(e.message, 'error', 7000); }
    renderSummary();
  }

  renderTabs(); renderChips(); renderSummary();

  const videoPane = h('div', { class: 'stack' },
    h('div', { class: 'row between wrap gap' },
      h('p', { class: 'hint' }, 'Kualitas tertinggi (seperti AutoSprite): AI membuat video gerakan, 16–64 frame. Butuh API key fal.ai (±$0.10/animasi).'),
      h('button', { class: 'btn btn-sm', onclick: () => openImport(char) }, '⬆ Import video sendiri')),
    tabs, chips,
    h('details', { class: 'custom-box' },
      h('summary', {}, '✎ Aksi custom (prompt bebas)'),
      h('div', { class: 'stack' },
        cName, cPrompt,
        h('div', { class: 'row gap wrap' },
          h('label', { class: 'check' }, cLoop, ' Loop (ulang mulus)'),
          h('label', { class: 'check', title: 'Kirim prompt apa adanya tanpa template sprite' }, cRaw, ' Prompt mentah'),
          h('button', { class: 'btn btn-sm', onclick: addCustom }, '+ Tambah')))),
    customList,
    h('div', { class: 'gen-options' },
      h('div', { class: 'opt' }, h('span', { class: 'field-label' }, 'Arah'), segmented({ options: VIEWS, value: st.view, onChange: (v) => { st.view = v; } })),
      h('div', { class: 'opt' }, h('span', { class: 'field-label' }, 'Frame'), segmented({ options: [16, 25, 36, 49, 64].map((v) => ({ value: v, label: v })), value: st.frameCount, onChange: (v) => { st.frameCount = +v; } })),
      h('div', { class: 'opt' }, h('span', { class: 'field-label' }, 'Kualitas'), segmented({ options: QUALITY, value: st.frameSize, onChange: (v) => { st.frameSize = +v; } }))),
    h('div', { class: 'gen-bar' }, summary, genBtn));
  return addPanelShell(char, videoPane);
}

function addPanelShell(char, videoPane) {
  const panes = { poses: buildPosePane(char), instant: buildInstantPane(char), video: videoPane };
  const body = h('div', {});
  const show = (m) => { clear(body); body.append(panes[m]); localStorage.setItem('as2.mode', m); };
  const mode = localStorage.getItem('as2.mode') || (hasKey() ? 'video' : 'poses');
  show(mode);
  return h('section', { class: 'panel add-panel' },
    h('div', { class: 'section-head' }, h('h2', {}, 'Tambah animasi')),
    segmented({
      label: 'Cara membuat animasi', value: mode, onChange: show,
      options: [
        { value: 'poses', label: '🎨 Pose AI gratis' },
        { value: 'instant', label: '⚡ Instan (offline)' },
        { value: 'video', label: '🎬 Video AI (fal.ai)' },
      ],
    }),
    body);
}

// ======================================================================= free: pose sheet from an image AI app
function buildPosePane(char) {
  const st = { action: 'attack', frames: 8, perImage: 8, view: 'keep', custom: '', frameSize: 0 };
  const actSel = h('select', { 'aria-label': 'Aksi' },
    CATEGORIES.map((c) => h('optgroup', { label: c.label }, ACTIONS.filter((a) => a.cat === c.id).map((a) => h('option', { value: a.id, selected: a.id === st.action }, a.name)))),
    h('option', { value: 'custom' }, '✎ Custom…'));
  const customIn = h('textarea', { rows: 2, placeholder: 'Gerakan dalam bahasa Inggris, mis. "swings the giant axe overhead and smashes it down"', hidden: true });
  const nameIn = h('input', { value: 'Attack', maxlength: 40, 'aria-label': 'Nama animasi' });
  const weaponIn = h('input', { value: char.weapon || '', maxlength: 80, placeholder: 'mis. two giant golden axes · magic staff with blue crystal · rocket launcher', 'aria-label': 'Senjata karakter' });
  weaponIn.addEventListener('change', async () => { char.weapon = weaponIn.value.trim(); await db.putCharacter(char); });
  weaponIn.addEventListener('input', () => upd());
  const promptsBox = h('div', { class: 'stack part-prompts' });
  const slotsBox = h('div', { class: 'part-slots' });
  const planInfo = h('p', { class: 'hint' });
  const createBtn = h('button', { class: 'btn btn-primary', hidden: true }, 'Buat animasi');
  let files = []; // one image per part, in order

  const spec = () => {
    const a = ACTION_MAP[st.action];
    const motion = st.action === 'custom' ? (customIn.value.trim() || 'performs <tulis gerakannya di sini>') : a.motion;
    return { kind: a ? a.id : 'custom', name: nameIn.value.trim() || (a ? a.name : 'Custom'), loop: a ? a.loop : false, motion, style: a ? a.style : (st.style || 'melee'), weapon: weaponIn.value.trim() };
  };
  const parts = () => planParts(st.frames, st.perImage);

  const renderSlots = () => {
    const P = parts();
    clear(slotsBox);
    P.forEach((p, i) => {
      const f = files[i];
      const pick = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', multiple: true, hidden: true });
      pick.addEventListener('change', () => { addFiles([...pick.files], i); pick.value = ''; });
      const slot = h('div', { class: 'dropzone part-slot' + (f ? ' filled' : ''), role: 'button', tabindex: 0, onclick: () => pick.click(),
        onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick.click(); } } },
        f ? h('img', { src: URL.createObjectURL(f), alt: `Bagian ${p.index}` }) : h('span', { class: 'part-plus' }, '+'),
        h('strong', {}, P.length > 1 ? `Bagian ${p.index}` : 'Gambar pose'),
        h('span', { class: 'muted small' }, `frame ${p.from}–${p.to}`), pick);
      slot.addEventListener('dragover', (e) => { e.preventDefault(); slot.classList.add('over'); });
      slot.addEventListener('dragleave', () => slot.classList.remove('over'));
      slot.addEventListener('drop', (e) => { e.preventDefault(); slot.classList.remove('over'); addFiles([...e.dataTransfer.files], i); });
      slotsBox.append(slot);
    });
    const have = files.filter(Boolean).length;
    createBtn.hidden = P.length === 1;
    createBtn.disabled = !have;
    createBtn.textContent = have === P.length ? `Buat animasi dari ${P.length} gambar` : `Buat animasi (${have}/${P.length} gambar)`;
  };

  const submit = async () => {
    const list = files.filter(Boolean);
    if (!list.length) return;
    const s = spec();
    const nPoses = parts().slice(0, files.length).reduce((t, p, i) => t + (files[i] ? p.count : 0), 0);
    await jobs.importPoses(char, { kind: s.kind, name: s.name, loop: s.loop, prompt: buildPosePrompt({ ...s, frames: st.frames, view: st.view, perImage: st.perImage }), settings: { expected: nPoses, frameSize: st.frameSize } }, list.length === 1 ? list[0] : list);
    files = [];
    renderSlots();
    toast('Gambar pose diproses — hasilnya muncul di daftar Animasi.', 'ok');
  };
  createBtn.addEventListener('click', submit);

  // several files at once fill the slots in order (oldest download first = part 1)
  const addFiles = (list, start = 0) => {
    const imgs = list.filter((f) => f && f.type.startsWith('image/')).sort((a, b) => a.lastModified - b.lastModified);
    if (!imgs.length) return toast('Upload file gambar (PNG/JPG/WebP).', 'error');
    const P = parts();
    if (P.length === 1 && imgs.length > 1) {
      // more images than planned: treat them as parts anyway
      files = imgs;
      return submit();
    }
    imgs.forEach((f, k) => { if (start + k < P.length) files[start + k] = f; });
    renderSlots();
    if (P.length === 1) submit();
  };

  const upd = () => {
    const s = spec(), P = parts();
    files.length = Math.min(files.length, P.length);
    planInfo.textContent = P.length === 1
      ? `1 gambar · grid ${P[0].cols}×${P[0].rows} · rasio ${P[0].ar} · tiap pose ±${estPoseHeight(P[0].count)}px`
      : `${P.length} gambar × ${P[0].count} pose (grid ${P[0].cols}×${P[0].rows}, rasio ${P[0].ar}) · tiap pose ±${estPoseHeight(P[0].count)}px. Kirim bagian 1, lalu bagian berikutnya di CHAT GEMINI YANG SAMA supaya karakternya konsisten.`;
    clear(promptsBox);
    P.forEach((p) => {
      const text = buildPosePrompt({ ...s, frames: st.frames, view: st.view, perImage: st.perImage, part: p.index });
      const box = h('textarea', { rows: P.length > 1 ? 5 : 8, readonly: true, class: 'mono' });
      box.value = text;
      promptsBox.append(h('div', { class: 'part-prompt' },
        h('div', { class: 'row gap', style: { justifyContent: 'space-between' } },
          h('strong', {}, P.length > 1 ? `Prompt bagian ${p.index}/${P.length} · frame ${p.from}–${p.to}` : 'Prompt'),
          h('button', { class: 'btn btn-sm' + (p.index === 1 ? ' btn-primary' : ''), onclick: async () => { await navigator.clipboard.writeText(text); toast(`Prompt ${P.length > 1 ? 'bagian ' + p.index + ' ' : ''}disalin.`, 'ok'); } }, 'Salin')),
        box));
    });
    renderSlots();
  };
  actSel.addEventListener('change', () => {
    st.action = actSel.value;
    customIn.hidden = st.action !== 'custom';
    customStyle.hidden = st.action !== 'custom';
    nameIn.value = ACTION_MAP[st.action]?.name || 'Custom';
    upd();
  });
  customIn.addEventListener('input', upd);

  const customStyle = h('div', { class: 'opt mt', hidden: true }, h('span', { class: 'field-label' }, 'Jenis gerakan custom'),
    segmented({ options: [{ value: 'melee', label: 'Jarak dekat' }, { value: 'ranged', label: 'Panah/lempar' }, { value: 'gun', label: 'Senjata api' }, { value: 'cast', label: 'Sihir/energi' }], value: 'melee', onChange: (v) => { st.style = v; upd(); } }));
  const perImageSeg = () => segmented({
    options: POSES_PER_IMAGE.filter((k) => k <= st.frames).map((k) => ({ value: k, label: `${k} · ±${estPoseHeight(k)}px` })),
    value: Math.min(st.perImage, st.frames), onChange: (v) => { st.perImage = +v; upd(); },
  });
  const perImageWrap = h('div', {}, perImageSeg());
  const pane = h('div', { class: 'stack' },
    h('p', { class: 'hint' }, 'Gratis tanpa API: aplikasi AI gambar gratis (Gemini, ChatGPT, Copilot) menggambar pose-posenya, lalu web ini memotong, membersihkan background, menyamakan posisi kaki, dan menjadikannya animasi. Semua pengolahan offline di PC kamu.'),
    h('ol', { class: 'howto' },
      h('li', {}, h('strong', {}, 'Pilih aksi & jumlah frame'),
        h('div', { class: 'grid2 mt' }, h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Aksi'), actSel), h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Nama animasi'), nameIn)),
        customIn,
        customStyle,
        h('label', { class: 'field mt' }, h('span', { class: 'field-label' }, 'Senjata / perlengkapan karakter (opsional, bahasa Inggris)'), weaponIn,
          h('span', { class: 'hint' }, 'Ditulis ke prompt supaya AI menggambar senjatanya persis & konsisten di setiap frame. Disimpan per karakter.')),
        h('div', { class: 'gen-options mt' },
          h('div', { class: 'opt' }, h('span', { class: 'field-label' }, 'Jumlah frame'), segmented({ options: [4, 6, 8, 12, 16, 24].map((v) => ({ value: v, label: v })), value: st.frames, onChange: (v) => { st.frames = +v; if (st.perImage > st.frames) st.perImage = Math.max(...POSES_PER_IMAGE.filter((k) => k <= st.frames)); clear(perImageWrap); perImageWrap.append(perImageSeg()); upd(); } })),
          h('div', { class: 'opt' }, h('span', { class: 'field-label' }, 'Pose per gambar'), perImageWrap,
            h('span', { class: 'hint' }, 'AI gambar membuat ±1 megapiksel per gambar. Makin sedikit pose per gambar = pose makin besar & tajam (frame dibagi ke beberapa gambar, lalu digabung otomatis).')),
          h('div', { class: 'opt' }, h('span', { class: 'field-label' }, 'Arah'), segmented({ options: VIEWS, value: st.view, onChange: (v) => { st.view = v; upd(); } })),
          h('div', { class: 'opt' }, h('span', { class: 'field-label' }, 'Kualitas hasil'), segmented({ options: QUALITY, value: st.frameSize, onChange: (v) => { st.frameSize = +v; } }))),
        planInfo),
      h('li', {}, h('strong', {}, 'Buka AI gambar, upload gambar karaktermu + tempel prompt'),
        h('div', { class: 'row gap wrap mt' },
          h('button', { class: 'btn btn-sm', onclick: () => downloadBlob(char.imageBlob, `${slug(char.name)}.png`) }, 'Unduh gambar karakter'),
          h('a', { class: 'btn btn-sm', href: 'https://gemini.google.com/app', target: '_blank', rel: 'noopener' }, 'Gemini ↗'),
          h('a', { class: 'btn btn-sm', href: 'https://chatgpt.com/', target: '_blank', rel: 'noopener' }, 'ChatGPT ↗'),
          h('a', { class: 'btn btn-sm', href: 'https://copilot.microsoft.com/', target: '_blank', rel: 'noopener' }, 'Copilot ↗')),
        promptsBox,
        h('p', { class: 'hint' }, 'Tip HD: di Gemini pilih model gambar terbaik yang tersedia (mis. versi "Pro"/2K) — resolusi gambar yang lebih besar langsung membuat sprite lebih tajam.')),
      h('li', {}, h('strong', {}, 'Upload hasil gambarnya'),
        h('p', { class: 'hint' }, 'Drop satu per bagian, atau drop semuanya sekaligus (diurutkan dari yang paling dulu diunduh). Paste (Ctrl/Cmd+V) juga bisa.'),
        slotsBox, createBtn)),
    h('p', { class: 'hint' }, 'Sudah punya gambar pose? Langsung upload di langkah 3. Kalau ada pose yang wajahnya beda atau rusak, buang di editor.'));
  pane.addEventListener('paste', (e) => {
    const it = [...(e.clipboardData?.items || [])].filter((i) => i.type.startsWith('image/')).map((i) => i.getAsFile());
    if (!it.length) return;
    const free = files.findIndex((f) => !f);
    addFiles(it, free >= 0 ? free : files.length);
  });
  upd();
  return pane;
}

// ======================================================================= free & offline: procedural
function buildInstantPane(char) {
  const st = { selected: new Set(['p_idle']), intensity: 1, frameSize: 256 };
  const chips = h('div', { class: 'chips' });
  const btn = h('button', { class: 'btn btn-primary btn-lg' }, 'Buat sekarang');
  const render = () => {
    clear(chips);
    for (const p of PROCEDURAL) {
      const on = st.selected.has(p.id);
      chips.append(h('button', {
        class: 'chip' + (on ? ' on' : ''), type: 'button', 'aria-pressed': String(on), title: p.desc,
        onclick: () => { if (on) st.selected.delete(p.id); else st.selected.add(p.id); render(); },
      }, p.name, p.loop ? h('span', { class: 'loop-tag' }, '∞') : null));
    }
    btn.disabled = !st.selected.size;
    btn.textContent = st.selected.size ? `Buat ${st.selected.size} animasi (instan)` : 'Pilih animasi';
  };
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    try {
      await jobs.createProcedural(char, [...st.selected], { intensity: st.intensity, frameSize: st.frameSize });
      toast('Animasi instan dibuat.', 'ok');
    } catch (e) { toast(e.message, 'error'); }
    render();
  });
  render();
  return h('div', { class: 'stack' },
    h('p', { class: 'hint' }, '100% offline & instan, tanpa AI: gambar aslimu digerakkan (napas, rambut tertiup angin, melayang, memantul, terdorong saat kena hit, lompat, jatuh, muncul). Cocok untuk idle/hurt/death. Untuk jalan, lari, atau serang yang butuh pose baru, pakai "Pose AI gratis".'),
    chips,
    h('div', { class: 'gen-options' },
      h('div', { class: 'opt', style: { minWidth: '220px' } }, slider({ label: 'Intensitas', min: 0.3, max: 2, step: 0.1, value: st.intensity, format: (v) => Math.round(v * 100) + '%', onInput: (v) => { st.intensity = v; } })),
      h('div', { class: 'opt' }, h('span', { class: 'field-label' }, 'Kualitas'), segmented({ options: QUALITY, value: st.frameSize, onChange: (v) => { st.frameSize = +v; } }))),
    h('div', { class: 'gen-bar' }, h('span', { class: 'muted' }, 'Gratis · tanpa internet · bisa diatur ulang di editor'), btn));
}

// ======================================================================= free path: import a video
function openImport(char) {
  const m = modal('Import video sendiri (gratis)', { wide: true });
  const actSel = h('select', {}, h('option', { value: '' }, '— Custom —'), CATEGORIES.map((c) => h('optgroup', { label: c.label }, ACTIONS.filter((a) => a.cat === c.id).map((a) => h('option', { value: a.id }, a.name)))));
  const nameIn = h('input', { placeholder: 'Nama animasi', value: '' });
  const loopIn = h('input', { type: 'checkbox' });
  const promptBox = h('textarea', { rows: 5, readonly: true, class: 'mono' });
  const fileIn = h('input', { type: 'file', accept: 'video/mp4,video/webm,video/quicktime,image/gif,image/webp' });
  const upd = () => {
    const a = ACTION_MAP[actSel.value];
    if (a) { nameIn.value = a.name; loopIn.checked = a.loop; }
    promptBox.value = buildPrompt({ motion: a ? a.motion : 'performs <tulis gerakan di sini>', keyName: KEY_COLORS[char.keyColor].name, loop: loopIn.checked });
  };
  actSel.addEventListener('change', upd);
  loopIn.addEventListener('change', upd);
  actSel.value = 'idle';
  upd();

  m.body.append(h('div', { class: 'stack' },
    h('ol', { class: 'howto' },
      h('li', {}, h('strong', {}, 'Unduh frame awal'), ' (karakter di background polos) — ',
        h('button', { class: 'btn btn-sm', onclick: () => downloadBlob(char.startBlob, `${slug(char.name)}_start_frame.jpg`) }, 'Unduh')),
      h('li', {}, h('strong', {}, 'Salin prompt'), ' lalu buat video image-to-video di layanan mana saja yang kamu punya (Kling, Hailuo, Wan, Veo, Grok Imagine, Meta AI, ComfyUI lokal, dll). Untuk loop, pakai fitur "end frame" = gambar yang sama jika ada.'),
      h('li', {}, h('strong', {}, 'Upload video hasilnya'), ' di sini — Auto Skeleton yang memotong frame, menghapus background, dan menyusun sprite sheet.')),
    h('div', { class: 'grid2' },
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Aksi'), actSel),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Nama animasi'), nameIn)),
    h('label', { class: 'check' }, loopIn, ' Animasi loop (idle/walk/run)'),
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Prompt'), promptBox),
    h('div', { class: 'row gap' }, h('button', { class: 'btn btn-sm', onclick: async () => { await navigator.clipboard.writeText(promptBox.value); toast('Prompt disalin.', 'ok'); } }, 'Salin prompt')),
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'File video (MP4 / WebM / MOV / GIF)'), fileIn),
    h('div', { class: 'row end gap' },
      h('button', { class: 'btn', onclick: () => m.close() }, 'Batal'),
      h('button', {
        class: 'btn btn-primary',
        onclick: async () => {
          const f = fileIn.files[0];
          if (!f) return toast('Pilih file videonya dulu.', 'error');
          if (f.size > 200e6) return toast('Video terlalu besar (maks 200 MB).', 'error');
          const a = ACTION_MAP[actSel.value];
          await jobs.importVideo(char, { kind: a ? a.id : 'custom', name: nameIn.value.trim() || (a ? a.name : 'Custom'), loop: loopIn.checked, prompt: promptBox.value }, f);
          m.close();
          toast('Video diimport, sedang diproses…', 'ok');
        },
      }, 'Import & proses'))));
}

// ======================================================================= download all
async function downloadAll(char) {
  const anims = (await db.listAnimations(char.id)).filter((a) => a.status === 'ready');
  if (!anims.length) return toast('Belum ada animasi yang siap.', 'error');
  toast('Menyiapkan ZIP…');
  const files = [{ name: `${slug(char.name)}/character.png`, data: char.imageBlob }];
  const used = new Set();
  for (const a of anims) {
    let name = slug(a.name);
    while (used.has(name)) name += '_2';
    used.add(name);
    const img = await blobToCanvas(a.sheetBlob, 1e5);
    files.push(...await animationFiles(name, img, a.meta, { fps: a.settings.fps, loop: a.loop, folder: `${slug(char.name)}/${name}` }));
  }
  downloadBlob(await makeZip(files), `${slug(char.name)}_sprites.zip`);
}

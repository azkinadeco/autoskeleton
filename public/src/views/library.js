import { h, toast, confirmDialog } from '../ui/dom.js';
import * as db from '../core/db.js';
import { hasKey } from '../core/providers.js';
import { openSettings } from './settings.js';
import { openPrepare, openCreateFromText } from './newChar.js';

const SAMPLES = [
  { file: 'charlotte.png', name: 'Bloody Charlotte' },
  { file: 'sven.jpg', name: 'Sven' },
  { file: 'kali.jpg', name: 'Kali' },
  { file: 'ymir.png', name: 'Ymir' },
  { file: 'knight.webp', name: 'Pixel Knight' },
];

export async function renderLibrary(root) {
  const urls = [];
  const fileIn = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true });
  const pick = () => fileIn.click();
  const handleFile = (f) => {
    if (!f || !f.type.startsWith('image/')) return toast('File harus gambar PNG/JPG/WebP.', 'error');
    if (f.size > 20e6) return toast('Gambar terlalu besar (maks 20 MB).', 'error');
    openPrepare(f, f.name.replace(/\.[^.]+$/, '').slice(0, 30));
  };
  fileIn.addEventListener('change', () => { handleFile(fileIn.files[0]); fileIn.value = ''; });

  const drop = h('div', { class: 'dropzone', role: 'button', tabindex: 0, onclick: pick, onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } } },
    h('div', { class: 'drop-icon', 'aria-hidden': 'true' }, '⬆'),
    h('strong', {}, 'Drop gambar karakter di sini'),
    h('span', {}, 'atau klik untuk pilih · bisa juga Ctrl+V untuk paste · PNG / JPG / WebP'));
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); handleFile(e.dataTransfer.files[0]); });
  const onPaste = (e) => {
    const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
    if (item) handleFile(item.getAsFile());
  };
  document.addEventListener('paste', onPaste);

  const keyBanner = hasKey() ? null : h('div', { class: 'callout warn row gap wrap' },
    h('span', { class: 'grow' }, h('strong', {}, 'Mode gratis aktif. '), 'Buat animasi dari gambar pose hasil Gemini/ChatGPT (gratis) atau animasi instan offline. API key fal.ai hanya perlu untuk mode Video AI (kualitas tertinggi).'),
    h('button', { class: 'btn btn-sm btn-primary', onclick: () => openSettings(() => location.reload()) }, 'Pasang API key'));

  const samples = h('div', { class: 'sample-row' }, SAMPLES.map((s) => h('button', {
    class: 'sample', type: 'button', title: `Pakai ${s.name}`,
    onclick: async () => {
      const blob = await (await fetch(`./assets/samples/${s.file}`)).blob();
      openPrepare(blob, s.name);
    },
  }, h('img', { src: `./assets/samples/${s.file}`, alt: s.name, loading: 'lazy' }), h('span', {}, s.name))));

  const grid = h('div', { class: 'char-grid' });
  const chars = await db.listCharacters();
  const anims = await db.listAnimations();
  for (const c of chars) {
    const url = URL.createObjectURL(c.imageBlob);
    urls.push(url);
    const mine = anims.filter((a) => a.charId === c.id);
    const ready = mine.filter((a) => a.status === 'ready').length;
    const busy = mine.filter((a) => !['ready', 'error'].includes(a.status)).length;
    grid.append(h('a', { class: 'char-card', href: `#/c/${c.id}` },
      h('div', { class: 'char-thumb checker' }, h('img', { src: url, alt: c.name })),
      h('div', { class: 'char-info' },
        h('strong', {}, c.name),
        h('span', { class: 'muted' }, `${ready} animasi` + (busy ? ` · ${busy} diproses` : ''))),
      h('button', {
        class: 'icon-btn char-del', 'aria-label': `Hapus ${c.name}`, title: 'Hapus',
        onclick: async (e) => {
          e.preventDefault();
          if (await confirmDialog(`Hapus "${c.name}" beserta semua animasinya?`)) { await db.deleteCharacter(c.id); location.reload(); }
        },
      }, '🗑')));
  }

  root.append(h('div', { class: 'page' },
    h('section', { class: 'hero' },
      h('div', { class: 'hero-text' },
        h('h1', {}, 'Gambar karakter → ', h('span', { class: 'grad' }, 'sprite sheet animasi')),
        h('p', {}, 'Upload satu gambar, pilih aksi (idle, walk, run, attack, skill, atau prompt bebas). AI membuat gerakannya, lalu Auto Skeleton memotong frame, menghapus background, dan menyusun sprite sheet siap pakai di Unity, Godot, Phaser & GameMaker.'),
        h('div', { class: 'steps' },
          step('1', 'Upload', 'gambar / teks'),
          step('2', 'Pilih aksi', '40+ preset & custom'),
          step('3', 'Export', 'PNG · JSON · GIF · ZIP'))),
      h('div', { class: 'hero-drop' }, drop,
        h('div', { class: 'row gap wrap center' },
          h('button', { class: 'btn', onclick: openCreateFromText }, '✨ Buat dari teks'),
          h('a', { class: 'btn', href: '#/guide' }, 'Cara kerja')),
        fileIn)),
    keyBanner,
    chars.length ? h('section', {},
      h('div', { class: 'section-head' }, h('h2', {}, 'Karakter kamu'), h('span', { class: 'muted' }, `${chars.length} karakter`)),
      grid) : null,
    h('section', {},
      h('div', { class: 'section-head' }, h('h2', {}, 'Coba dengan contoh'), h('span', { class: 'muted' }, 'klik untuk memakai')),
      samples)));

  return () => { document.removeEventListener('paste', onPaste); urls.forEach(URL.revokeObjectURL); };
}

function step(n, t, s) {
  return h('div', { class: 'step' }, h('span', { class: 'step-n' }, n), h('div', {}, h('strong', {}, t), h('span', {}, s)));
}

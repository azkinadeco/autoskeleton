// Pengaturan → Hapus riwayat: see what takes space and delete characters / animations in bulk.
import { h, modal, toast, confirmDialog, clear } from '../ui/dom.js';
import * as db from '../core/db.js';

export const fmtBytes = (n) => (n >= 1073741824 ? (n / 1073741824).toFixed(2) + ' GB' : n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
const DAY = 864e5;

/** Small summary block for the settings modal. */
export function storageSummary(onOpen) {
  const txt = h('span', { class: 'muted small' }, 'Menghitung…');
  db.storageReport().then(({ rows, total }) => {
    const n = rows.reduce((k, r) => k + r.anims.length, 0);
    txt.textContent = `${rows.length} karakter · ${n} animasi · ${fmtBytes(total)} tersimpan di browser ini`;
  }).catch(() => { txt.textContent = ''; });
  return h('div', { class: 'callout row gap wrap' },
    h('div', { class: 'grow stack', style: { gap: '4px' } }, h('strong', {}, '🗑 Riwayat & penyimpanan'), txt,
      h('span', { class: 'hint' }, 'Web terasa berat kalau sudah banyak karakter. Hapus yang tidak dipakai lagi.')),
    h('button', { class: 'btn btn-sm', type: 'button', onclick: onOpen }, 'Hapus riwayat…'));
}

export async function openStorage() {
  let changed = false;
  const m = modal('Hapus riwayat', { wide: true, onClose: () => { if (changed) { location.hash = '#/'; location.reload(); } } });
  const body = h('div', { class: 'stack' });
  m.body.append(body);
  const urls = [];

  async function render() {
    urls.splice(0).forEach(URL.revokeObjectURL);
    clear(body);
    body.append(h('p', { class: 'row gap' }, h('span', { class: 'spinner' }), 'Membaca data…'));
    const { rows, orphans, total } = await db.storageReport();
    const est = navigator.storage?.estimate ? await navigator.storage.estimate().catch(() => null) : null;
    clear(body);
    const nAnim = rows.reduce((k, r) => k + r.anims.length, 0);
    const errAnims = rows.flatMap((r) => r.anims.filter((a) => a.status === 'error'));

    if (!rows.length && !orphans.length) {
      body.append(h('div', { class: 'empty' }, 'Riwayat sudah kosong. Tidak ada karakter tersimpan.'));
      return;
    }

    const sel = new Set();
    const countLbl = h('span', { class: 'muted small' });
    const delSel = h('button', { class: 'btn btn-danger', disabled: true }, 'Hapus terpilih');
    const checks = new Map();
    const sync = () => {
      const bytes = rows.filter((r) => sel.has(r.char.id)).reduce((n, r) => n + r.bytes, 0);
      countLbl.textContent = sel.size ? `${sel.size} karakter dipilih · ${fmtBytes(bytes)}` : 'Belum ada yang dipilih';
      delSel.disabled = !sel.size;
      delSel.textContent = sel.size ? `🗑 Hapus ${sel.size} karakter` : 'Hapus terpilih';
      for (const [id, cb] of checks) cb.checked = sel.has(id);
    };
    const pick = (fn) => { sel.clear(); rows.filter(fn).forEach((r) => sel.add(r.char.id)); sync(); };

    const list = h('div', { class: 'store-list' });
    // biggest first: that is what makes the app heavy
    for (const r of [...rows].sort((a, b) => b.bytes - a.bytes)) {
      const url = URL.createObjectURL(r.char.imageBlob || new Blob());
      urls.push(url);
      const cb = h('input', { type: 'checkbox', 'aria-label': `Pilih ${r.char.name}` });
      checks.set(r.char.id, cb);
      cb.addEventListener('change', () => { cb.checked ? sel.add(r.char.id) : sel.delete(r.char.id); sync(); });
      const age = Math.floor((Date.now() - (r.char.createdAt || Date.now())) / DAY);
      list.append(h('label', { class: 'store-row' }, cb,
        h('img', { src: url, alt: '', loading: 'lazy', class: 'checker' }),
        h('div', { class: 'grow stack', style: { gap: '2px', minWidth: 0 } },
          h('strong', { class: 'ellipsis' }, r.char.name),
          h('span', { class: 'muted small' }, `${r.anims.length} animasi${r.errors ? ` · ${r.errors} gagal` : ''} · ${age ? age + ' hari lalu' : 'hari ini'}`)),
        h('span', { class: 'mono small store-size' }, fmtBytes(r.bytes))));
    }

    delSel.onclick = async () => {
      const names = rows.filter((r) => sel.has(r.char.id)).map((r) => r.char.name);
      if (!(await confirmDialog(`Hapus ${names.length} karakter beserta semua animasinya? (${names.slice(0, 5).join(', ')}${names.length > 5 ? ', …' : ''}) Tidak bisa dibatalkan.`))) return;
      await db.deleteCharacters([...sel]);
      changed = true;
      toast(`${names.length} karakter dihapus.`, 'ok');
      render();
    };

    const cleanErr = (errAnims.length || orphans.length) ? h('button', {
      class: 'btn btn-sm', onclick: async () => {
        await db.deleteAnimations([...errAnims, ...orphans].map((a) => a.id));
        changed = true; toast('Animasi gagal & sisa data dibersihkan.', 'ok'); render();
      },
    }, `Bersihkan ${errAnims.length + orphans.length} animasi gagal/sisa`) : null;

    body.append(
      h('div', { class: 'store-stats' },
        stat(rows.length, 'karakter'), stat(nAnim, 'animasi'), stat(fmtBytes(total), 'data riwayat'),
        est && est.usage ? stat(fmtBytes(est.usage), 'dipakai browser') : null),
      h('div', { class: 'row gap wrap' },
        h('span', { class: 'field-label', style: { margin: 0 } }, 'Pilih cepat:'),
        h('button', { class: 'btn btn-sm', onclick: () => pick(() => true) }, 'Semua'),
        h('button', { class: 'btn btn-sm', onclick: () => pick((r) => Date.now() - (r.char.createdAt || 0) > 7 * DAY) }, '> 7 hari'),
        h('button', { class: 'btn btn-sm', onclick: () => pick((r) => Date.now() - (r.char.createdAt || 0) > 30 * DAY) }, '> 30 hari'),
        h('button', { class: 'btn btn-sm', onclick: () => pick((r) => !r.anims.some((a) => a.status === 'ready')) }, 'Tanpa animasi jadi'),
        h('button', { class: 'btn btn-sm', onclick: () => pick(() => false) }, 'Batal pilih'),
        h('span', { class: 'grow' }), cleanErr),
      h('p', { class: 'hint', style: { margin: 0 } }, 'Diurutkan dari yang paling besar. Unduh dulu ZIP animasi yang masih kamu butuhkan, karena data yang dihapus tidak bisa dikembalikan.'),
      list,
      h('div', { class: 'row gap wrap', style: { alignItems: 'center' } },
        countLbl, h('span', { class: 'grow' }),
        h('button', {
          class: 'btn btn-danger-outline', onclick: async () => {
            if (!(await confirmDialog(`Hapus SEMUA riwayat: ${rows.length} karakter & ${nAnim} animasi (${fmtBytes(total)})? Tidak bisa dibatalkan.`, 'Hapus semua'))) return;
            await db.clearAll();
            changed = true; toast('Semua riwayat dihapus.', 'ok'); render();
          },
        }, 'Hapus semua riwayat'),
        delSel));
    sync();
  }
  render().catch((e) => { clear(body); body.append(h('p', { class: 'warn-text' }, 'Gagal membaca data: ' + e.message)); });
}

function stat(v, label) {
  return h('div', { class: 'store-stat' }, h('strong', {}, String(v)), h('span', { class: 'muted small' }, label));
}

import { h, modal, toast } from '../ui/dom.js';
import { getSettings, saveSettings, VIDEO_MODELS } from '../core/providers.js';
import { storageSummary, openStorage } from './storage.js';

export function openSettings(onSaved) {
  const s = getSettings();
  const m = modal('Pengaturan');
  const key = h('input', { type: 'password', value: s.falKey, placeholder: 'xxxxxxxx-xxxx-…:xxxxxxxx', autocomplete: 'off', spellcheck: 'false' });
  const showKey = h('button', { class: 'btn btn-sm', type: 'button', onclick: () => { key.type = key.type === 'password' ? 'text' : 'password'; } }, 'Lihat');
  const modelSel = h('select', {}, Object.entries(VIDEO_MODELS).map(([id, mm]) =>
    h('option', { value: id, selected: id === s.model }, mm.label + (mm.cost ? ` — ±$${mm.cost.toFixed(2)}/animasi` : ''))));
  const cEndpoint = h('input', { value: s.customEndpoint, placeholder: 'mis. minimax/h3-max-turbo/image-to-video' });
  const cImage = h('input', { value: s.customImageField, placeholder: 'image_url' });
  const cEnd = h('input', { value: s.customEndField, placeholder: 'end_image_url (kosongkan jika tidak ada)' });
  const cExtra = h('textarea', { rows: 3, spellcheck: 'false' }, s.customExtra);
  const customBox = h('div', { class: 'stack', hidden: s.model !== 'custom' },
    field('Endpoint ID fal.ai', cEndpoint),
    h('div', { class: 'grid2' }, field('Nama field gambar awal', cImage), field('Nama field gambar akhir', cEnd)),
    field('Parameter tambahan (JSON)', cExtra));
  const info = h('p', { class: 'hint' });
  const updInfo = () => {
    const mm = VIDEO_MODELS[modelSel.value];
    customBox.hidden = modelSel.value !== 'custom';
    info.textContent = mm.endpoint
      ? `Endpoint: ${mm.endpoint} · ${mm.seconds} detik video · ${mm.endFrame ? 'mendukung end-frame (loop mulus untuk idle/walk/run)' : 'tanpa end-frame (titik loop dicari otomatis)'}`
      : 'Pakai model image-to-video apa pun dari fal.ai/models — isi endpoint & nama field sesuai dokumentasi model.';
  };
  modelSel.addEventListener('change', updInfo);
  updInfo();

  m.body.append(
    h('div', { class: 'stack' },
      h('div', { class: 'callout' },
        h('strong', {}, 'Kenapa butuh AI video? '),
        'Kualitas seperti AutoSprite hanya bisa didapat dengan model image-to-video: AI menggambar ulang setiap pose (rambut, jubah, efek tebasan). ',
        'Auto Skeleton memakai fal.ai (bayar per pemakaian, tanpa langganan). Tanpa key kamu tetap bisa pakai mode ',
        h('em', {}, 'Import Video'), ' (gratis) di halaman karakter.'),
      field('API key fal.ai', h('div', { class: 'row gap' }, key, showKey),
        h('span', {}, 'Buat di ', h('a', { href: 'https://fal.ai/dashboard/keys', target: '_blank', rel: 'noopener' }, 'fal.ai/dashboard/keys'),
          '. Disimpan hanya di browser ini (localStorage) dan hanya dikirim ke fal.ai. Jangan pakai di komputer umum.')),
      field('Model video', modelSel, info),
      customBox,
      storageSummary(() => { m.close(); openStorage(); }),
      h('div', { class: 'row end gap' },
        h('button', { class: 'btn', onclick: () => m.close() }, 'Batal'),
        h('button', {
          class: 'btn btn-primary',
          onclick: () => {
            if (modelSel.value === 'custom') {
              try { JSON.parse(cExtra.value || '{}'); } catch { toast('Parameter tambahan bukan JSON yang valid.', 'error'); return; }
              if (!cEndpoint.value.trim()) { toast('Isi endpoint custom.', 'error'); return; }
            }
            saveSettings({ falKey: key.value.trim(), model: modelSel.value, customEndpoint: cEndpoint.value.trim(), customImageField: cImage.value.trim() || 'image_url', customEndField: cEnd.value.trim(), customExtra: cExtra.value.trim() || '{}' });
            toast('Pengaturan disimpan.', 'ok');
            m.close();
            onSaved && onSaved();
          },
        }, 'Simpan'))));
}

function field(label, ...content) {
  return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), ...content.map((c) => (typeof c === 'string' ? h('span', { class: 'hint' }, c) : c.tagName === 'SPAN' ? Object.assign(c, { className: 'hint' }) : c)));
}

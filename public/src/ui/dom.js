// Tiny DOM helpers — no framework, no build step.

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const $ = (sel, root = document) => root.querySelector(sel);

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

let toastHost;
export function toast(msg, type = 'info', ms = 3800) {
  if (!toastHost) {
    toastHost = h('div', { class: 'toast-host', role: 'status', 'aria-live': 'polite' });
    document.body.append(toastHost);
  }
  const t = h('div', { class: `toast toast-${type}` }, msg);
  toastHost.append(t);
  setTimeout(() => t.classList.add('out'), ms);
  setTimeout(() => t.remove(), ms + 400);
}

/** Modal dialog. Returns { el, body, close }. */
export function modal(title, { wide = false, onClose } = {}) {
  const body = h('div', { class: 'modal-body' });
  const close = () => {
    overlay.remove();
    document.removeEventListener('keydown', onKey);
    onClose && onClose();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const overlay = h('div', { class: 'modal-overlay', onclick: (e) => { if (e.target === overlay) close(); } },
    h('div', { class: 'modal' + (wide ? ' modal-wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'modal-head' },
        h('h3', {}, title),
        h('button', { class: 'icon-btn', 'aria-label': 'Tutup', onclick: close }, '✕')),
      body));
  document.addEventListener('keydown', onKey);
  document.body.append(overlay);
  return { el: overlay, body, close };
}

export function confirmDialog(message, okLabel = 'Hapus') {
  return new Promise((resolve) => {
    const m = modal('Konfirmasi', { onClose: () => resolve(false) });
    m.body.append(
      h('p', {}, message),
      h('div', { class: 'row end gap' },
        h('button', { class: 'btn', onclick: () => m.close() }, 'Batal'),
        h('button', { class: 'btn btn-danger', onclick: () => { resolve(true); m.close(); } }, okLabel)));
  });
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function slug(s) {
  return String(s || 'sprite').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'sprite';
}

export function timeAgo(ts) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'baru saja';
  if (s < 3600) return `${Math.floor(s / 60)} mnt lalu`;
  if (s < 86400) return `${Math.floor(s / 3600)} jam lalu`;
  return `${Math.floor(s / 86400)} hari lalu`;
}

/** Labeled range slider bound to a value. */
export function slider({ label, min, max, step = 1, value, format = (v) => v, onInput }) {
  const out = h('span', { class: 'slider-val' }, format(value));
  const input = h('input', { type: 'range', min, max, step, value, 'aria-label': label });
  input.addEventListener('input', () => { out.textContent = format(+input.value); onInput && onInput(+input.value, false); });
  input.addEventListener('change', () => onInput && onInput(+input.value, true));
  return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label, out), input);
}

export function select({ label, options, value, onChange }) {
  const sel = h('select', { 'aria-label': label },
    options.map((o) => h('option', { value: o.value, selected: String(o.value) === String(value) }, o.label)));
  sel.addEventListener('change', () => onChange(sel.value));
  return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), sel);
}

export function toggle({ label, checked, onChange, hint }) {
  const input = h('input', { type: 'checkbox', checked });
  input.addEventListener('change', () => onChange(input.checked));
  return h('label', { class: 'toggle', title: hint || '' }, input, h('span', { class: 'toggle-ui' }), h('span', {}, label));
}

/** Segmented control. */
export function segmented({ options, value, onChange, label }) {
  const wrap = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label || '' });
  const render = (v) => {
    clear(wrap);
    for (const o of options) {
      wrap.append(h('button', {
        class: 'seg-btn' + (String(o.value) === String(v) ? ' active' : ''), type: 'button', role: 'radio',
        'aria-checked': String(String(o.value) === String(v)),
        onclick: () => { render(o.value); onChange(o.value); },
      }, o.label));
    }
  };
  render(value);
  return wrap;
}

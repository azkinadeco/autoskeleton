import { $, clear } from './ui/dom.js';
import { currentModel, hasKey } from './core/providers.js';
import { resumeAll } from './core/jobs.js';
import { openSettings } from './views/settings.js';
import { renderLibrary } from './views/library.js';
import { renderCharacter } from './views/character.js';
import { renderEditor } from './views/editor.js';
import { renderGuide } from './views/guide.js';

const view = $('#view');
let cleanup = null;

export function refreshModelPill() {
  const pill = $('#modelPill');
  const m = currentModel();
  pill.textContent = hasKey() ? m.label.split('(')[0].trim() : 'Pasang API key';
  pill.classList.toggle('warn', !hasKey());
}

async function route() {
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  clear(view);
  const hash = location.hash.replace(/^#/, '') || '/';
  const parts = hash.split('/').filter(Boolean);
  document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('active',
    (a.dataset.nav === 'library' && (parts[0] === undefined || parts[0] === 'c')) || a.dataset.nav === parts[0]));
  try {
    if (parts[0] === 'c' && parts[2] === 'a' && parts[3]) cleanup = await renderEditor(view, parts[1], parts[3]);
    else if (parts[0] === 'c' && parts[1]) cleanup = await renderCharacter(view, parts[1]);
    else if (parts[0] === 'guide') cleanup = renderGuide(view);
    else cleanup = await renderLibrary(view);
  } catch (e) {
    console.error(e);
    view.innerHTML = '';
    view.append(Object.assign(document.createElement('div'), { className: 'empty', textContent: 'Terjadi error: ' + e.message }));
  }
  window.scrollTo(0, 0);
}

$('#btnSettings').addEventListener('click', () => openSettings(refreshModelPill));
$('#modelPill').addEventListener('click', () => openSettings(refreshModelPill));
window.addEventListener('hashchange', route);
refreshModelPill();
route();
resumeAll().catch(console.error);

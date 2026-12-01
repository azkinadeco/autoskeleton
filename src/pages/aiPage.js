/**
 * Page: Video -> Sprite Sheet (Focused, ultra-light — NO duplicated AutoSprite form!)
 */
import { initVideoToSheet } from '../ui/videoToSheet.js';
import { loadWorkspaceState } from '../ui/assetGallery.js';

let charName = 'sprite';
loadWorkspaceState().then((ws) => {
  if (ws?.name) charName = ws.name;
});

const v2s = initVideoToSheet({ getCharName: () => charName });
v2s.setActive(true);

const btnComfy = document.getElementById('btnFreeCheckComfy');
const lblFree = document.getElementById('lblFreeAiStatus');
btnComfy?.addEventListener('click', async () => {
  if (lblFree) lblFree.textContent = 'Mengecek ComfyUI lokal di http://127.0.0.1:8188...';
  try {
    const r = await fetch('http://127.0.0.1:8188/system_stats');
    if (r.ok && lblFree) lblFree.textContent = 'ComfyUI Lokal terhubung (127.0.0.1:8188)! Generate video lalu drop di atas.';
    else throw new Error('HTTP ' + r.status);
  } catch {
    if (lblFree) lblFree.textContent = 'ComfyUI lokal belum aktif di port 8188. Kamu bisa pakai link Hugging Face gratis di atas.';
  }
});

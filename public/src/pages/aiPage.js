/**
 * Page: Unified AI & Video -> Sprite Sheet
 * Combines Video-to-SpriteSheet extractor + AutoSprite Cloud API & Free I2V links on 1 clean page.
 */
import { initVideoToSheet } from '../ui/videoToSheet.js';
import { initCloud } from '../ui/cloud.js';
import { loadWorkspaceState } from '../ui/assetGallery.js';

let activeWs = null;
const lblSprite = document.getElementById('lblActiveSpriteName');

loadWorkspaceState().then((ws) => {
  activeWs = ws;
  if (lblSprite) {
    lblSprite.textContent = ws?.name
      ? `Sprite aktif siap upload: ${ws.name}`
      : 'Pilih karakter di halaman 1. Characters terlebih dahulu jika ingin upload langsung.';
  }
});

const v2s = initVideoToSheet({ getCharName: () => activeWs?.name || 'sprite' });
v2s.setActive(true);

initCloud({
  getName: () => activeWs?.name || 'hero',
  getSpriteBlob: async () => {
    const url = activeWs?.processedDataUrl || activeWs?.rawDataUrl;
    if (!url) return null;
    const res = await fetch(url);
    return await res.blob();
  },
  onOpenVideoSheet: () => {
    document.getElementById('videoSheetView')?.scrollIntoView({ behavior: 'smooth' });
  },
});

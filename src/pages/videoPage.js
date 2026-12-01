/**
 * Page 4: Video -> Sprite Sheet (Ultra-light: ONLY loads videoToSheet.js!)
 */
import { initVideoToSheet } from '../ui/videoToSheet.js';
import { loadWorkspaceState } from '../ui/assetGallery.js';

let charName = 'sprite';
loadWorkspaceState().then((ws) => {
  if (ws?.name) charName = ws.name;
});

const v2s = initVideoToSheet({ getCharName: () => charName });
v2s.setActive(true);

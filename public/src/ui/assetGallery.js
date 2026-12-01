/**
 * Offline IndexedDB Asset Gallery + Shared Multi-Page Workspace Store
 * - 'characters' store: bulk-imported sprites + saved rigs
 * - 'workspace' store: active character state shared seamlessly across index.html, animate.html, grid.html, and ai.html
 */

const DB_NAME = 'auto_skeleton_assets_v2';
const DB_VERSION = 1;
const STORE_CHARS = 'characters';
const STORE_WS = 'workspace';

function openDB() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_CHARS)) {
        db.createObjectStore(STORE_CHARS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_WS)) {
        db.createObjectStore(STORE_WS, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function listSavedAssets() {
  try {
    const db = await openDB();
    if (!db) return [];
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_CHARS, 'readonly');
      const req = tx.objectStore(STORE_CHARS).getAll();
      req.onsuccess = () => {
        const rows = req.result || [];
        rows.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        resolve(rows);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveAssetRecord(record) {
  try {
    const db = await openDB();
    if (!db) return null;
    const item = { ...record, updatedAt: Date.now() };
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_CHARS, 'readwrite');
      tx.objectStore(STORE_CHARS).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return item;
  } catch {
    return null;
  }
}

export async function deleteAssetRecord(id) {
  try {
    const db = await openDB();
    if (!db) return;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_CHARS, 'readwrite');
      tx.objectStore(STORE_CHARS).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {}
}

export async function saveWorkspaceState(data) {
  try {
    const db = await openDB();
    if (!db) return;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_WS, 'readwrite');
      tx.objectStore(STORE_WS).put({ key: 'active', ...data, updatedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {}
}

/**
 * Fast skeleton-only update: avoids calling canvas.toDataURL() on every pivot drag!
 */
export async function updateWorkspaceSkeleton(skeleton, extra = {}) {
  try {
    const current = (await loadWorkspaceState()) || { key: 'active' };
    const updated = { ...current, ...extra, skeleton, updatedAt: Date.now() };
    await saveWorkspaceState(updated);
    if (updated.assetId) {
      const db = await openDB();
      if (!db) return;
      const rec = await new Promise((res) => {
        const req = db.transaction(STORE_CHARS, 'readonly').objectStore(STORE_CHARS).get(updated.assetId);
        req.onsuccess = () => res(req.result || null);
        req.onerror = () => res(null);
      });
      if (rec) {
        await saveAssetRecord({ ...rec, ...extra, skeleton });
      }
    }
  } catch {}
}

export async function loadWorkspaceState() {
  try {
    const db = await openDB();
    if (!db) return null;
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_WS, 'readonly');
      const req = tx.objectStore(STORE_WS).get('active');
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export function createThumbnailDataUrl(imgOrCanvas, size = 84) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const s = Math.min((size - 8) / Math.max(1, imgOrCanvas.width), (size - 8) / Math.max(1, imgOrCanvas.height));
  const dw = imgOrCanvas.width * s;
  const dh = imgOrCanvas.height * s;
  ctx.drawImage(imgOrCanvas, (size - dw) * 0.5, (size - dh) * 0.5, dw, dh);
  return c.toDataURL('image/png');
}

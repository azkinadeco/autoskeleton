// IndexedDB persistence: characters + animations (with their source videos).
// Videos are stored so sprite sheets can be re-extracted any time for free.

const DB_NAME = 'autoskeleton-v2';
const VERSION = 1;
let dbPromise;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('characters')) db.createObjectStore('characters', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('animations')) {
        const s = db.createObjectStore('animations', { keyPath: 'id' });
        s.createIndex('charId', 'charId');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(store, mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let result;
    Promise.resolve(fn(s)).then((r) => { result = r; });
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Transaksi dibatalkan'));
  }));
}

const wrap = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// ---- listeners so views refresh when jobs update records ----
const listeners = new Set();
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit(kind, rec) { for (const fn of listeners) { try { fn(kind, rec); } catch (e) { console.error(e); } } }

// ---- characters ----
export async function putCharacter(c) {
  c.updatedAt = Date.now();
  await tx('characters', 'readwrite', (s) => s.put(c));
  emit('character', c);
  return c;
}
export const getCharacter = (id) => tx('characters', 'readonly', (s) => wrap(s.get(id)));
export async function listCharacters() {
  const all = await tx('characters', 'readonly', (s) => wrap(s.getAll()));
  return all.sort((a, b) => b.createdAt - a.createdAt);
}
export async function deleteCharacter(id) {
  const anims = await listAnimations(id);
  await tx('animations', 'readwrite', (s) => { for (const a of anims) s.delete(a.id); });
  await tx('characters', 'readwrite', (s) => s.delete(id));
  emit('character-deleted', { id });
}

// ---- animations ----
export async function putAnimation(a) {
  a.updatedAt = Date.now();
  await tx('animations', 'readwrite', (s) => s.put(a));
  emit('animation', a);
  return a;
}
export const getAnimation = (id) => tx('animations', 'readonly', (s) => wrap(s.get(id)));
export async function listAnimations(charId) {
  const all = await tx('animations', 'readonly', (s) => wrap(charId ? s.index('charId').getAll(charId) : s.getAll()));
  return all.sort((a, b) => a.createdAt - b.createdAt);
}
export async function deleteAnimation(id) {
  await tx('animations', 'readwrite', (s) => s.delete(id));
  emit('animation-deleted', { id });
}

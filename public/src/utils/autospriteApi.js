/**
 * Shared AutoSprite Cloud API Client & Quota Percentage Tracker
 * - Supports browser localStorage key (`vspk_...`) OR server-side `AUTOSPRITE_API_KEY` env var via `/api/as`.
 * - Tracks live credit balance, quota percentage (0–100%), and remaining animation estimates.
 * - Handles character upload (free), spritesheet generation (preset or custom prompt), and job polling.
 */

const LS_KEY = 'as_api_key';
const LS_QUOTA_MAX = 'as_quota_max';
const LS_CHAR_CACHE = 'as_char_cache_v1';
const LS_SPENT = 'as_spent_est';

export const TIER_COST = { turbo: 5, pro: 15, max: 35 };

export function apiBase() {
  return location.protocol.startsWith('http') ? '/api/as' : 'https://www.autosprite.io/api/v1';
}

export function getSavedApiKey() {
  return (localStorage.getItem(LS_KEY) || '').trim();
}

export function setSavedApiKey(key) {
  const clean = (key || '').trim();
  if (clean) localStorage.setItem(LS_KEY, clean);
  else localStorage.removeItem(LS_KEY);
}

export function getQuotaMax(currentCredits = null) {
  let max = Number(localStorage.getItem(LS_QUOTA_MAX) || 0);
  if (currentCredits != null && currentCredits > max) {
    max = currentCredits;
    localStorage.setItem(LS_QUOTA_MAX, String(max));
  }
  return max > 0 ? max : (currentCredits != null && currentCredits > 0 ? currentCredits : 100);
}

export function setQuotaMax(val) {
  const n = Math.max(1, Math.round(Number(val) || 100));
  localStorage.setItem(LS_QUOTA_MAX, String(n));
  return n;
}

export async function checkServerKeyStatus() {
  if (!location.protocol.startsWith('http')) return false;
  try {
    const r = await fetch('/api/as/_status');
    if (!r.ok) return false;
    const d = await r.json();
    return Boolean(d.hasServerKey);
  } catch {
    return false;
  }
}

export async function asFetch(path, opts = {}) {
  const key = getSavedApiKey();
  const headers = { ...(opts.headers || {}) };
  if (key) headers['x-api-key'] = key;

  let res;
  try {
    res = await fetch(apiBase() + path, { ...opts, headers });
  } catch {
    throw new Error('Gagal terhubung ke AutoSprite API. Pastikan internet aktif dan server berjalan.');
  }
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = { raw: text }; }
  if (!res.ok) {
    const msg = data.error?.message || data.error || data.message || text.slice(0, 160);
    throw new Error(`HTTP ${res.status}: ${msg}`);
  }
  return data;
}

export async function fetchAccountQuota() {
  const d = await asFetch('/account');
  const credits = Number(d.credits ?? d.balance ?? d.remainingCredits ?? 0);
  const apiMax = Number(d.maxCredits ?? d.monthlyCredits ?? d.totalCredits ?? d.planCredits ?? d.quota ?? 0);
  const max = apiMax > 0 ? setQuotaMax(apiMax) : getQuotaMax(credits);
  const pct = Math.max(0, Math.min(100, Math.round((credits / Math.max(1, max)) * 100)));
  const spent = Number(localStorage.getItem(LS_SPENT) || 0);
  return {
    credits,
    max,
    pct,
    plan: d.plan || d.tier || '',
    spent,
    runsLeft: {
      turbo: Math.floor(credits / TIER_COST.turbo),
      pro: Math.floor(credits / TIER_COST.pro),
      max: Math.floor(credits / TIER_COST.max),
    },
    raw: d,
  };
}

function getCharCache() {
  try { return JSON.parse(localStorage.getItem(LS_CHAR_CACHE) || '{}'); } catch { return {}; }
}

function setCharCache(cacheKey, charId) {
  const map = getCharCache();
  map[cacheKey] = charId;
  try { localStorage.setItem(LS_CHAR_CACHE, JSON.stringify(map)); } catch {}
}

export async function uploadCharacterToAutoSprite({ blob, name, isHumanoid = true, cacheKey = '' }) {
  if (cacheKey) {
    const cached = getCharCache()[cacheKey];
    if (cached) return { charId: cached, cached: true };
  }
  const fd = new FormData();
  fd.append('name', (name || 'hero').slice(0, 100));
  fd.append('image', blob, 'sprite.png');
  fd.append('isHumanoid', isHumanoid ? 'true' : 'false');
  const d = await asFetch('/characters', { method: 'POST', body: fd });
  const charId = d.id || d.character?.id || d.characterId || '';
  if (!charId) throw new Error('ID karakter tidak ditemukan dari AutoSprite.');
  if (cacheKey) setCharCache(cacheKey, charId);
  return { charId, cached: false };
}

export async function generateAutoSpriteAnimation({
  charId,
  kind = 'attack',
  prompt = '',
  videoTier = 'turbo',
  onProgress = () => {},
}) {
  const cost = TIER_COST[videoTier] || 5;
  const animSpec = prompt.trim()
    ? { kind: kind === 'custom' ? 'custom' : kind, prompt: prompt.trim() }
    : { kind };

  onProgress('Mengirim job ke AutoSprite AI...');
  const d = await asFetch(`/characters/${charId}/spritesheets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ animations: [animSpec], videoTier }),
  });

  localStorage.setItem(LS_SPENT, String(Number(localStorage.getItem(LS_SPENT) || 0) + cost));
  const jobId = d.jobId || d.job?.id || d.id;
  if (!jobId) throw new Error('Job ID tidak ditemukan dari respon AutoSprite.');

  for (let i = 0; i < 120; i++) {
    onProgress(`Memproses AI (${i * 4}d)...`);
    await new Promise((r) => setTimeout(r, 4000));
    const j = await asFetch('/jobs/' + jobId);
    const st = String(j.status || j.state || 'processing');
    onProgress(`Status: ${st} (${(i + 1) * 4}d)`);
    if (/succe|complete|done/i.test(st)) {
      const urls = [...new Set(JSON.stringify(j).match(/https?:\/\/[^"\\\s]+/g) || [])];
      const pngUrl = urls.find((u) => /\.png(\?|$)/i.test(u)) || urls.find((u) => /sheet|sprite|image/i.test(u)) || urls[0] || '';
      const jsonUrl = urls.find((u) => /\.json(\?|$)/i.test(u)) || '';
      const gifUrl = urls.find((u) => /\.gif(\?|$)/i.test(u)) || '';
      return { jobId, job: j, urls, pngUrl, jsonUrl, gifUrl };
    }
    if (/fail|error|cancel/i.test(st)) {
      throw new Error('Job AutoSprite gagal: ' + (j.error || j.message || JSON.stringify(j).slice(0, 180)));
    }
  }
  throw new Error('Timeout menunggu respon AutoSprite AI.');
}

export function proxiedAssetUrl(url) {
  if (!url) return '';
  if (location.protocol.startsWith('http') && /^https:\/\//i.test(url)) {
    return '/api/as/_fetch?url=' + encodeURIComponent(url);
  }
  return url;
}

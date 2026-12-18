// AI providers. fal.ai queue REST API is called straight from the browser
// (queue.fal.run sends CORS headers). The key never leaves the user's browser except to fal.ai.

const LS = 'as2.settings';
const DEFAULTS = { falKey: '', model: 'hailuo02', customEndpoint: '', customImageField: 'image_url', customEndField: '', customExtra: '{}' };

export function getSettings() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(LS) || '{}') }; } catch { return { ...DEFAULTS }; }
}
export function saveSettings(patch) {
  const s = { ...getSettings(), ...patch };
  localStorage.setItem(LS, JSON.stringify(s));
  return s;
}
export const hasKey = () => Boolean(getSettings().falKey.trim());

// ---------------------------------------------------------------- video models
// cost = rough USD per generation (from fal pricing, Dec 2026) — shown to the user as an estimate only.
export const VIDEO_MODELS = {
  hailuo02: {
    label: 'Hailuo 02 · 512P (hemat, loop mulus)',
    endpoint: 'fal-ai/minimax/hailuo-02/standard/image-to-video',
    cost: 0.10, seconds: 6, endFrame: true,
    input: ({ prompt, image, end }) => ({ prompt, image_url: image, ...(end ? { end_image_url: end } : {}), duration: '6', resolution: '512P', prompt_optimizer: false }),
  },
  kling26: {
    label: 'Kling 2.6 Pro (kualitas terbaik)',
    endpoint: 'fal-ai/kling-video/v2.6/pro/image-to-video',
    cost: 0.35, seconds: 5, endFrame: true,
    input: ({ prompt, image, end, negative }) => ({ prompt, start_image_url: image, ...(end ? { end_image_url: end } : {}), duration: '5', negative_prompt: negative, generate_audio: false }),
  },
  wan30: {
    label: 'Wan 3.0 · 480p (seimbang)',
    endpoint: 'alibaba/wan-3.0/image-to-video',
    cost: 0.25, seconds: 5, endFrame: true,
    input: ({ prompt, image, end }) => ({ prompt, start_image_url: image, ...(end ? { end_image_url: end } : {}), resolution: '480p', aspect_ratio: '1:1', duration: 5, audio: false, enable_prompt_expansion: false }),
  },
  ltx13b: {
    label: 'LTX-Video 13B (cepat & murah, tanpa end-frame)',
    endpoint: 'fal-ai/ltx-video-13b-distilled/image-to-video',
    cost: 0.05, seconds: 4, endFrame: false,
    input: ({ prompt, image, negative }) => ({ prompt, image_url: image, negative_prompt: negative, resolution: '480p', aspect_ratio: '1:1', num_frames: 97, frame_rate: 24 }),
  },
  custom: {
    label: 'Custom endpoint fal.ai…',
    endpoint: null, cost: null, seconds: null, endFrame: true,
    input: ({ prompt, image, end }, s) => {
      let extra = {};
      try { extra = JSON.parse(s.customExtra || '{}'); } catch { /* validated in settings */ }
      const o = { prompt, [s.customImageField || 'image_url']: image, ...extra };
      if (end && s.customEndField) o[s.customEndField] = end;
      return o;
    },
  },
};

export function currentModel() {
  const s = getSettings();
  const m = VIDEO_MODELS[s.model] || VIDEO_MODELS.hailuo02;
  return { ...m, id: s.model in VIDEO_MODELS ? s.model : 'hailuo02', endpoint: s.model === 'custom' ? s.customEndpoint.trim() : m.endpoint };
}

// ---------------------------------------------------------------- fal queue client
const QUEUE = 'https://queue.fal.run/';

async function falFetch(url, opts = {}) {
  const key = getSettings().falKey.trim();
  if (!key) throw new Error('API key fal.ai belum diisi. Buka Pengaturan (⚙).');
  let res;
  try {
    res = await fetch(url, { ...opts, headers: { Authorization: `Key ${key}`, ...(opts.body ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers || {}) } });
  } catch (e) {
    throw new Error('Tidak bisa terhubung ke fal.ai (cek koneksi internet).');
  }
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* non-json */ }
  if (!res.ok && res.status !== 202) {
    const detail = json && (typeof json.detail === 'string' ? json.detail : JSON.stringify(json.detail || json.error || json)) || text.slice(0, 300);
    if (res.status === 401) throw new Error('API key fal.ai tidak valid (401).');
    if (res.status === 403) throw new Error('fal.ai menolak (403): ' + detail + ' — cek saldo/billing akun fal.ai kamu.');
    if (res.status === 404) throw new Error('Model tidak ditemukan di fal.ai (404). Model mungkin sudah dihapus — pilih model lain di Pengaturan.');
    if (res.status === 422) throw new Error('Parameter ditolak model (422): ' + detail);
    throw new Error(`fal.ai error ${res.status}: ${detail}`);
  }
  return json;
}

export async function falSubmit(endpoint, input) {
  if (!endpoint) throw new Error('Endpoint model kosong.');
  const r = await falFetch(QUEUE + endpoint.replace(/^\/+/, ''), { method: 'POST', body: JSON.stringify(input) });
  if (!r || !r.request_id) throw new Error('Respons fal.ai tidak berisi request_id.');
  return { requestId: r.request_id, statusUrl: r.status_url, responseUrl: r.response_url };
}

/** Polls until COMPLETED, then returns the result JSON. onStatus(text, queuePos). */
export async function falWait({ statusUrl, responseUrl }, { onStatus = () => {}, signal, interval = 2500 } = {}) {
  for (;;) {
    if (signal && signal.aborted) throw new Error('Dibatalkan');
    const st = await falFetch(statusUrl + (statusUrl.includes('?') ? '&' : '?') + 'logs=0');
    if (st.status === 'COMPLETED') {
      if (st.error) throw new Error('Generasi gagal: ' + st.error);
      return falFetch(responseUrl);
    }
    if (st.status === 'IN_QUEUE') onStatus(`Antre di fal.ai (posisi ${st.queue_position ?? '?'})`, st.queue_position);
    else onStatus('AI sedang membuat video…');
    await new Promise((r) => setTimeout(r, interval));
  }
}

export async function falRun(endpoint, input, opts) {
  const job = await falSubmit(endpoint, input);
  return falWait(job, opts);
}

/** Finds the first media URL in any model's result shape. */
export function findMediaUrl(result, kind = 'video') {
  const re = kind === 'video' ? /\.(mp4|webm|mov|m4v)(\?|$)/i : /\.(png|jpe?g|webp)(\?|$)/i;
  const seen = new Set();
  const walk = (o) => {
    if (!o || typeof o !== 'object' || seen.has(o)) return null;
    seen.add(o);
    if (typeof o.url === 'string' && (re.test(o.url) || String(o.content_type || '').startsWith(kind))) return o.url;
    for (const v of Object.values(o)) {
      if (typeof v === 'string' && /^https?:\/\//.test(v) && re.test(v)) return v;
      const f = walk(v);
      if (f) return f;
    }
    return null;
  };
  const direct = kind === 'video' ? result?.video?.url || result?.videos?.[0]?.url : result?.image?.url || result?.images?.[0]?.url;
  return direct || walk(result);
}

export async function fetchBlob(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Gagal mengunduh hasil (${res.status}). Link fal.ai mungkin kedaluwarsa.`);
  return res.blob();
}

// ---------------------------------------------------------------- image helpers on fal
export async function aiRemoveBackground(dataUrl, onStatus) {
  const r = await falRun('fal-ai/birefnet/v2', { image_url: dataUrl, model: 'General Use (Heavy)', operating_resolution: '1024x1024', refine_foreground: true, output_format: 'png' }, { onStatus });
  const url = findMediaUrl(r, 'image');
  if (!url) throw new Error('Hasil hapus background tidak ditemukan.');
  return fetchBlob(url);
}

export async function aiCreateCharacter(description, onStatus) {
  const prompt = `Full body 2D game character sprite, ${description}. Single character, front three-quarter view, standing in a neutral ready pose, entire body visible from head to feet, centered, clean cel-shaded game art, crisp outlines, plain flat pure white background, no shadow, no text.`;
  const r = await falRun('fal-ai/flux/schnell', { prompt, image_size: { width: 768, height: 768 }, num_inference_steps: 4, output_format: 'png', num_images: 1 }, { onStatus });
  const url = findMediaUrl(r, 'image');
  if (!url) throw new Error('Gambar karakter tidak ditemukan di hasil.');
  return fetchBlob(url);
}

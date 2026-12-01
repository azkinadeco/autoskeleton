/**
 * Free & Freemium AI Providers (Lazy-loaded ONLY when selected in Animate!)
 * - Hugging Face Gradio Spaces (LTX-Video / Wan 2.1 I2V — 100% Free ZeroGPU) -> Auto-extract 5x5 transparent Sprite Sheet!
 * - Spriterrific API (~500 free credits) & SpriteCook API (40 free credits / 30 days)
 * - ComfyUI Local / Google Colab REST API (100% Free Unlimited)
 */

import { removeBackground, normalizeCharacterCanvas } from './imageProcessing.js';

const LS_HF_TOKEN = 'as_hf_token';
const LS_ST_KEY = 'as_spriterrific_key';
const LS_SC_KEY = 'as_spritecook_key';
const LS_COMFY_URL = 'as_comfy_url';

export const HF_SPACES = {
  ltx: {
    name: 'LTX-Video (Cepat & Gratis)',
    host: 'https://lightricks-ltx-video-distilled.hf.space',
    pageUrl: 'https://huggingface.co/spaces/Lightricks/LTX-Video-Playground',
  },
  wan: {
    name: 'Wan 2.1 I2V (Kualitas Anime Tinggi)',
    host: 'https://wan-ai-wan2-1.hf.space',
    pageUrl: 'https://huggingface.co/spaces/Wan-AI/Wan2.1',
  },
};

export function getProviderKey(provider) {
  if (provider === 'hf') return (localStorage.getItem(LS_HF_TOKEN) || '').trim();
  if (provider === 'spriterrific') return (localStorage.getItem(LS_ST_KEY) || '').trim();
  if (provider === 'spritecook') return (localStorage.getItem(LS_SC_KEY) || '').trim();
  if (provider === 'comfy') return (localStorage.getItem(LS_COMFY_URL) || 'http://127.0.0.1:8188').trim();
  return '';
}

export function setProviderKey(provider, val) {
  const clean = (val || '').trim();
  const map = { hf: LS_HF_TOKEN, spriterrific: LS_ST_KEY, spritecook: LS_SC_KEY, comfy: LS_COMFY_URL };
  const lsKey = map[provider];
  if (!lsKey) return;
  if (clean) localStorage.setItem(lsKey, clean);
  else localStorage.removeItem(lsKey);
}

function proxyFreeUrl(targetUrl) {
  if (location.protocol.startsWith('http')) {
    return '/api/free?url=' + encodeURIComponent(targetUrl);
  }
  return targetUrl;
}

/**
 * Composites a transparent character sprite onto a solid chroma-key green background
 * so Image-to-Video AI keeps a clean background that removes effortlessly afterwards.
 */
function spriteToSolidBgBlob(spriteCanvas, bgHex = '#00ff55') {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, size, size);
  const s = Math.min((size * 0.78) / spriteCanvas.width, (size * 0.78) / spriteCanvas.height);
  const dw = spriteCanvas.width * s;
  const dh = spriteCanvas.height * s;
  ctx.drawImage(spriteCanvas, (size - dw) * 0.5, (size - dh) * 0.52, dw, dh);
  return new Promise((resolve) => c.toBlob(resolve, 'image/png'));
}

/**
 * Headless Video -> Transparent 5x5 Sprite Sheet extractor!
 * Takes any AI-generated MP4/WebM blob and slices it into a crisp 5x5 PNG Sprite Sheet DataURL.
 */
export async function extractVideoBlobToSheet(videoBlob, { cols = 5, rows = 5, frameSize = 256, removeBg = true, onProgress = () => {} } = {}) {
  const url = URL.createObjectURL(videoBlob);
  try {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.src = url;

    await new Promise((resolve, reject) => {
      video.onloadedmetadata = resolve;
      video.onerror = () => reject(new Error('Gagal membaca video hasil AI.'));
    });

    const duration = Math.max(0.4, video.duration || 2.0);
    const total = cols * rows;
    const sheet = document.createElement('canvas');
    sheet.width = cols * frameSize;
    sheet.height = rows * frameSize;
    const sctx = sheet.getContext('2d');

    const tmp = document.createElement('canvas');
    tmp.width = Math.min(384, video.videoWidth || 384);
    tmp.height = Math.min(384, video.videoHeight || 384);
    const tctx = tmp.getContext('2d', { willReadFrequently: true });

    for (let i = 0; i < total; i++) {
      onProgress(`Memotong frame ${i + 1} / ${total} & hapus background...`);
      const targetTime = Math.min(duration - 0.02, (i / Math.max(1, total - 1)) * duration);
      video.currentTime = targetTime;
      await new Promise((resolve) => {
        const done = () => { video.removeEventListener('seeked', done); resolve(); };
        video.addEventListener('seeked', done);
      });

      tctx.clearRect(0, 0, tmp.width, tmp.height);
      tctx.drawImage(video, 0, 0, tmp.width, tmp.height);

      let frameCanvas = tmp;
      if (removeBg) {
        const cleaned = removeBackground(tmp, { tolerance: 46, feather: 1, removeInteriorPockets: true });
        frameCanvas = normalizeCharacterCanvas(cleaned, 0.12);
      }

      const col = i % cols;
      const row = Math.floor(i / cols);
      const scale = Math.min((frameSize * 0.9) / frameCanvas.width, (frameSize * 0.9) / frameCanvas.height);
      const dw = frameCanvas.width * scale;
      const dh = frameCanvas.height * scale;
      sctx.drawImage(
        frameCanvas,
        col * frameSize + (frameSize - dw) * 0.5,
        row * frameSize + (frameSize - dh) * 0.5,
        dw,
        dh
      );
    }

    return {
      pngUrl: sheet.toDataURL('image/png'),
      cols,
      rows,
      totalFrames: total,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * 1. Hugging Face Gradio Space API (100% Free ZeroGPU: LTX-Video / Wan 2.1)
 */
export async function generateViaHuggingFace({
  spriteCanvas,
  spaceKey = 'ltx',
  kind = 'attack',
  prompt = '',
  hfToken = '',
  onProgress = () => {},
}) {
  const space = HF_SPACES[spaceKey] || HF_SPACES.ltx;
  const authHeaders = hfToken ? { Authorization: `Bearer ${hfToken}` } : {};

  onProgress(`Menyiapkan gambar & mengupload ke ${space.name}...`);
  const imgBlob = await spriteToSolidBgBlob(spriteCanvas, '#00ff55');
  const fd = new FormData();
  fd.append('files', imgBlob, 'sprite.png');

  const upRes = await fetch(proxyFreeUrl(`${space.host}/gradio_api/upload`), {
    method: 'POST',
    headers: authHeaders,
    body: fd,
  });
  if (!upRes.ok) {
    throw new Error(`Space ${space.name} sedang tidur atau sibuk (HTTP ${upRes.status}). Buka langsung link Space di bawah atau coba lagi nanti.`);
  }
  const uploaded = await upRes.json();
  const serverPath = Array.isArray(uploaded) ? uploaded[0] : uploaded?.path;
  if (!serverPath) throw new Error('Upload ke Hugging Face Space gagal.');

  const motionPrompt = prompt.trim()
    || `2D game sprite animation of this exact character performing a smooth ${kind} action loop, fixed camera, solid bright green #00ff55 background, crisp anime shading`;

  onProgress(`Menjalankan AI ${space.name} (antrean ZeroGPU gratis)...`);
  const callEndpoint = spaceKey === 'ltx' ? '/image_to_video' : '/predict';
  const payload = spaceKey === 'ltx'
    ? {
        data: [
          motionPrompt,
          'worst quality, blurry, watermark, changing background, camera zoom',
          { path: serverPath },
          512,
          512,
          2,
          true,
          42,
        ],
      }
    : {
        data: [
          { path: serverPath },
          motionPrompt,
        ],
      };

  const callRes = await fetch(proxyFreeUrl(`${space.host}/gradio_api/call${callEndpoint}`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders },
    body: JSON.stringify(payload),
  });
  if (!callRes.ok) {
    throw new Error(`Space ${space.name} menolak panggilan API (HTTP ${callRes.status}). ZeroGPU publik mungkin sedang penuh — coba ganti Space atau gunakan link langsung.`);
  }
  const { event_id } = await callRes.json();
  if (!event_id) throw new Error('Event ID tidak diterima dari Hugging Face Space.');

  onProgress(`Menunggu hasil video dari ${space.name} (bisa 30–90 detik)...`);
  const sseRes = await fetch(proxyFreeUrl(`${space.host}/gradio_api/call${callEndpoint}/${event_id}`), {
    headers: authHeaders,
  });
  const sseText = await sseRes.text();
  const videoMatch = sseText.match(/https?:\/\/[^"\\\s]+\.(mp4|webm)(\?[^"\\\s]*)?/i)
    || sseText.match(/"url"\s*:\s*"([^"]+)"/i);

  if (!videoMatch) {
    if (/error|quota|exceeded/i.test(sseText)) {
      throw new Error('Kuota gratis ZeroGPU HF harian tercapai. Masukkan Token HF gratis atau gunakan ComfyUI / AutoSprite.');
    }
    throw new Error('Video tidak ditemukan di respon Space. Coba generate manual lewat link Space lalu drop ke tab Video → Sheet.');
  }

  let videoUrl = videoMatch[1] && videoMatch[0].startsWith('"url"') ? videoMatch[1] : videoMatch[0];
  if (videoUrl.startsWith('/')) videoUrl = space.host + videoUrl;

  onProgress('Mengunduh video hasil AI...');
  const vidRes = await fetch(proxyFreeUrl(videoUrl), { headers: authHeaders });
  if (!vidRes.ok) throw new Error('Gagal mengunduh video hasil AI.');
  const videoBlob = await vidRes.blob();

  const sheet = await extractVideoBlobToSheet(videoBlob, {
    cols: 5,
    rows: 5,
    frameSize: 256,
    removeBg: true,
    onProgress,
  });

  return { ...sheet, kind, provider: `hf_${spaceKey}` };
}

/**
 * 2. Spriterrific (~500 free credits) & SpriteCook (40 free credits / 30 days)
 */
export async function generateViaSpriteApi({
  provider = 'spriterrific',
  apiKey = '',
  spriteCanvas,
  kind = 'attack',
  prompt = '',
  isHumanoid = true,
  onProgress = () => {},
}) {
  if (!apiKey.trim()) {
    throw new Error(`Masukkan API Key ${provider === 'spriterrific' ? 'Spriterrific' : 'SpriteCook'} terlebih dahulu.`);
  }

  const blob = await new Promise((resolve) => spriteCanvas.toBlob(resolve, 'image/png'));
  const baseUrl = provider === 'spriterrific'
    ? 'https://api.spriterrific.com/v1'
    : 'https://api.spritecook.ai/v1';

  onProgress(`Mengirim sprite ke ${provider}...`);
  const fd = new FormData();
  fd.append('image', blob, 'sprite.png');
  fd.append('animation', kind);
  fd.append('kind', kind);
  fd.append('humanoid', isHumanoid ? 'true' : 'false');
  if (prompt.trim()) fd.append('prompt', prompt.trim());

  const res = await fetch(proxyFreeUrl(`${baseUrl}/spritesheets`), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey.trim()}`,
      'x-api-key': apiKey.trim(),
    },
    body: fd,
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = { raw: text }; }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${data.error?.message || data.error || data.message || text.slice(0, 140)}`);
  }

  const urls = [...new Set(JSON.stringify(data).match(/https?:\/\/[^"\\\s]+/g) || [])];
  const pngUrl = urls.find((u) => /\.png(\?|$)/i.test(u)) || urls[0] || '';
  if (!pngUrl) throw new Error('URL Sprite Sheet tidak ditemukan pada respon API.');

  return {
    pngUrl,
    jsonUrl: urls.find((u) => /\.json(\?|$)/i.test(u)) || '',
    gifUrl: urls.find((u) => /\.gif(\?|$)/i.test(u)) || '',
    urls,
    cols: 5,
    rows: 5,
    kind,
    provider,
  };
}

/**
 * 3. ComfyUI Local / Google Colab Connection Check
 */
export async function checkComfyStatus(baseUrl = 'http://127.0.0.1:8188') {
  const clean = baseUrl.replace(/\/+$/, '');
  const r = await fetch(`${clean}/system_stats`);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return await r.json();
}

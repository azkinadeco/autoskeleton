/**
 * Hugging Face LTX-Video Distilled (100% Free ZeroGPU -> Auto 5x5 Transparent Sprite Sheet)
 * - Uses the exact 13-parameter schema verified from `lightricks-ltx-video-distilled.hf.space/gradio_api/info`.
 * - Calls Hugging Face Space directly from the browser (avoids Vercel's 10s serverless timeout during 30-90s SSE!).
 */

import { removeBackground, normalizeCharacterCanvas } from './imageProcessing.js';

const LS_HF_TOKEN = 'as_hf_token';
export const LTX_SPACE_HOST = 'https://lightricks-ltx-video-distilled.hf.space';

export function getHfToken() {
  return (localStorage.getItem(LS_HF_TOKEN) || '').trim();
}

export function setHfToken(val) {
  const clean = (val || '').trim();
  if (clean) localStorage.setItem(LS_HF_TOKEN, clean);
  else localStorage.removeItem(LS_HF_TOKEN);
}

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

export async function generateViaLtxVideo({
  spriteCanvas,
  kind = 'attack',
  prompt = '',
  hfToken = '',
  onProgress = () => {},
}) {
  const authHeaders = hfToken ? { Authorization: `Bearer ${hfToken}` } : {};

  onProgress('Mengupload sprite ke Hugging Face LTX-Video...');
  const imgBlob = await spriteToSolidBgBlob(spriteCanvas, '#00ff55');
  const fd = new FormData();
  fd.append('files', imgBlob, 'sprite.png');

  const upRes = await fetch(`${LTX_SPACE_HOST}/gradio_api/upload`, {
    method: 'POST',
    headers: authHeaders,
    body: fd,
  });
  if (!upRes.ok) {
    throw new Error(`LTX-Video Space sedang sibuk (HTTP ${upRes.status}). Coba lagi beberapa saat atau buka link Space langsung.`);
  }
  const uploaded = await upRes.json();
  const serverPath = Array.isArray(uploaded) ? uploaded[0] : uploaded?.path;
  if (!serverPath) throw new Error('Upload ke Hugging Face gagal.');

  const motionPrompt = prompt.trim()
    || `2D game sprite animation of this exact character performing a smooth ${kind} action loop, fixed camera, solid bright green #00ff55 background, crisp anime shading`;

  // Exact 13 parameters verified from lightricks-ltx-video-distilled.hf.space/gradio_api/info
  const payload = {
    data: [
      motionPrompt,                                                // 1. prompt
      'worst quality, blurry, watermark, camera zoom, changing bg', // 2. negative_prompt
      { path: serverPath, meta: { _type: 'gradio.FileData' } },    // 3. input_image_filepath
      null,                                                        // 4. input_video_filepath
      512,                                                         // 5. height_ui
      512,                                                         // 6. width_ui
      'image-to-video',                                            // 7. mode
      2,                                                           // 8. duration_ui
      9,                                                           // 9. ui_frames_to_use
      42,                                                          // 10. seed_ui
      true,                                                        // 11. randomize_seed
      1.0,                                                         // 12. ui_guidance_scale
      true,                                                        // 13. improve_texture_flag
    ],
  };

  onProgress('Mengirim job ke ZeroGPU LTX-Video (gratis)...');
  const callRes = await fetch(`${LTX_SPACE_HOST}/gradio_api/call/image_to_video`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders },
    body: JSON.stringify(payload),
  });
  if (!callRes.ok) {
    throw new Error(`LTX-Video menolak request (HTTP ${callRes.status}). Antrean ZeroGPU mungkin penuh.`);
  }
  const { event_id } = await callRes.json();
  if (!event_id) throw new Error('Event ID tidak diterima dari LTX-Video.');

  onProgress('Menunggu ZeroGPU merender video (30–90 detik)...');
  const sseRes = await fetch(`${LTX_SPACE_HOST}/gradio_api/call/image_to_video/${event_id}`, {
    headers: authHeaders,
  });
  const sseText = await sseRes.text();

  const videoMatch = sseText.match(/https?:\/\/[^"\\\s]+\.(mp4|webm)(\?[^"\\\s]*)?/i)
    || sseText.match(/"url"\s*:\s*"([^"]+)"/i);

  if (!videoMatch) {
    if (/quota|exceeded|ZeroGPU/i.test(sseText)) {
      throw new Error('Kuota gratis ZeroGPU HF harian tercapai. Masukkan Token HF gratis atau gunakan AutoSprite AI.');
    }
    throw new Error('Video tidak diterima dari Space (ZeroGPU sibuk). Coba generate di link LTX-Video lalu drop ke tab Video → Sheet.');
  }

  let videoUrl = videoMatch[1] && videoMatch[0].startsWith('"url"') ? videoMatch[1] : videoMatch[0];
  if (videoUrl.startsWith('/')) videoUrl = LTX_SPACE_HOST + videoUrl;

  onProgress('Mengunduh video hasil AI...');
  const vidRes = await fetch(videoUrl, { headers: authHeaders });
  if (!vidRes.ok) throw new Error('Gagal mengunduh video hasil AI.');
  const videoBlob = await vidRes.blob();

  const sheet = await extractVideoBlobToSheet(videoBlob, {
    cols: 5,
    rows: 5,
    frameSize: 256,
    removeBg: true,
    onProgress,
  });

  return { ...sheet, kind, provider: 'hf_ltx' };
}

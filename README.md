# Auto Skeleton — Gambar Karakter → Sprite Sheet Animasi

Upload satu gambar karakter, pilih aksi (idle, walk, run, jump, attack, 40+ preset combat/senjata/skill/emote, atau prompt bebas),
lalu dapatkan sprite sheet siap pakai untuk Unity, Godot, Phaser, PixiJS, GameMaker.

Cara kerjanya sama dengan AutoSprite: **AI image-to-video** menggambar gerakannya, lalu browser memotong frame,
menghapus background, dan menyusun sprite sheet. Rig tulang tidak dipakai lagi.

## Menjalankan

```bash
npm run dev        # http://127.0.0.1:4173  (tanpa npm install, tanpa build)
```
Deploy: Vercel/Netlify/GitHub Pages cukup menyajikan folder `public/` sebagai situs statis.

## API key (opsional)
Generate otomatis memakai **fal.ai** (bayar per pakai, tanpa langganan): buat key di https://fal.ai/dashboard/keys,
lalu isi di ⚙ Pengaturan. Key hanya tersimpan di browser (localStorage) dan hanya dikirim ke fal.ai.

| Model | ±Biaya/animasi | Catatan |
|---|---|---|
| Hailuo 02 · 512P (default) | $0.10 | 6 dtk, end-frame → loop mulus |
| Kling 2.6 Pro | $0.35 | kualitas terbaik |
| Wan 3.0 · 480p | $0.25 | seimbang |
| LTX-Video 13B | ~$0.05 | cepat, tanpa end-frame |
| Custom | — | endpoint image-to-video fal.ai apa pun |

**Mode gratis tanpa API (semua diproses offline di browser):**
- **🎨 Pose AI gratis**: salin prompt dari web, buat gambar pose (mis. 12 pose attack) di Gemini/ChatGPT/Copilot, lalu upload.
  Web mendeteksi tiap pose (baris/grid, latar hijau/putih), menghapus background (chroma keyer + despill), menyamakan kaki,
  lalu menyusun animasi. Pose bisa dibuang, di-ping-pong, atau ditahan per frame.
- **⚡ Instan (offline)**: napas, berangin, melayang, bounce, kena hit, lompat, mati, dan muncul dari gambar asli, tanpa AI.

**Import video (gratis):** di halaman karakter pilih *Import video sendiri*. Unduh frame awal, salin prompt, buat videonya
di layanan AI mana saja, lalu upload MP4/WebM/MOV/GIF hasilnya.

## Pipeline
1. Gambar → hapus BG → trim → ditaruh di kanvas chroma polos (hijau, atau magenta/biru jika karakternya hijau).
2. Prompt sprite (kamera diam, full body, background polos). Untuk aksi loop, gambar yang sama dikirim sebagai end-frame.
3. Video → analisis gerak (auto-trim aksi / cari titik loop) → 16–64 frame diambil merata.
4. Keying per frame (YCbCr + flood fill + un-mix + despill + buang noise).
5. Satu skala & crop untuk semua frame, kaki dikunci di baseline yang sama, anti-drift opsional, pixel-art opsional.
6. Export: PNG grid/strip, JSON atlas (TexturePacker hash), Godot `.tres`, GIF transparan, frame PNG, ZIP.

Semua data (karakter, video sumber, sheet) tersimpan di IndexedDB browser. Ekstraksi ulang gratis.

## Struktur
```
public/index.html, styles.css
public/src/main.js                 router
public/src/core/                   db (IndexedDB), providers (fal.ai), jobs, actions (preset + prompt)
public/src/pipeline/               image, matte (keying), video (decode/analisis), sheet (komposisi),
                                   poses (deteksi pose sheet), procedural (animasi instan)
public/src/export/                 gif, zip, formats (atlas/godot/readme)
public/src/views/                  library, newChar, character, editor, settings, guide
tools/server.js                    server statis lokal
```

import { h } from '../ui/dom.js';
import { VIDEO_MODELS } from '../core/providers.js';

export function renderGuide(root) {
  root.append(h('div', { class: 'page guide' },
    h('h1', {}, 'Cara kerja Auto Skeleton'),
    h('p', { class: 'lead' }, 'Sama seperti AutoSprite: setiap animasi dibuat oleh model AI image-to-video, lalu video itu diolah jadi sprite sheet. Rig tulang tidak dipakai lagi, karena tidak bisa menggambar ulang pose, rambut, jubah, dan efek tebasan.'),
    h('ol', { class: 'pipeline' },
      li('Siapkan karakter', 'Background dihapus, karakter dipangkas, lalu ditaruh di tengah kanvas persegi berwarna chroma (hijau, atau magenta jika karakternya hijau) dengan ruang untuk gerakan.'),
      li('Prompt sprite', 'Aksi yang dipilih dirangkai jadi prompt khusus sprite: kamera diam, seluruh badan terlihat, background polos, desain karakter dipertahankan. Untuk loop (idle/walk/run), gambar yang sama dipakai sebagai frame akhir sehingga loop-nya mulus.'),
      li('Video AI', 'fal.ai menjalankan model video (Hailuo / Kling / Wan / LTX). Pekerjaan tersimpan di browser, jadi aman kalau halaman di-refresh.'),
      li('Ekstraksi frame', 'Gerakan dianalisis: aksi sekali main dipangkas ke bagian yang bergerak, loop dicari titik ulangnya. Lalu 16–64 frame diambil merata.'),
      li('Hapus background per frame', 'Warna latar diukur dari tepi tiap frame, lalu dihapus dengan flood-fill di ruang warna YCbCr. Tepi dibersihkan (un-mix & despill), dan bintik noise dibuang.'),
      li('Sprite sheet konsisten', 'Semua frame memakai SATU skala dan crop yang sama, dengan kaki dikunci di garis dasar yang sama. Karakter tidak membesar-mengecil dan tidak goyang antar frame.'),
      li('Export', 'PNG grid/strip, JSON atlas (Phaser/Pixi), Godot SpriteFrames, GIF transparan, frame PNG satuan, dan ZIP semua animasi.')),
    h('h2', {}, 'Mode gratis (tanpa API berbayar)'),
    h('ol', { class: 'pipeline' },
      li('🎨 Pose AI gratis', 'Di halaman karakter pilih aksi dan jumlah pose, salin prompt, lalu buka Gemini/ChatGPT/Copilot. Upload gambar karaktermu, tempel prompt, dan unduh hasilnya. Upload gambar itu ke langkah 3. Web ini mendeteksi tiap pose (baris atau grid, latar hijau/putih/polos), menghapus background, dan menyamakan posisi kaki. Pose yang wajahnya beda bisa dibuang, lalu jadi animasi. Semua diproses offline di PC.'),
      li('⚡ Instan (offline)', 'Tanpa AI dan tanpa internet: gambar aslimu digerakkan per baris piksel (kaki tetap, rambut dan jubah bergerak). Ada napas, berangin, melayang, bounce, kena hit, lompat, mati, dan muncul. Cocok untuk idle/hurt/death, bukan untuk jalan/lari/serang.'),
      li('🎬 Import video sendiri', 'Punya video dari layanan AI gratis? Upload saja, frame-nya diolah sama seperti mode Video AI.')),
    h('p', { class: 'hint' }, 'Tips Pose AI: minta 6–12 pose dengan latar hijau polos. Kalau ada dua pose menempel, isi "Jumlah pose" di editor atau pakai Grid manual. Untuk loop jalan/idle, aktifkan Ping-pong.'),
    h('h2', {}, 'Tips hasil terbaik'),
    h('ul', { class: 'tips' },
      h('li', {}, 'Pakai gambar full body dengan satu karakter dan pose netral. Gambar yang terpotong di lutut membuat AI mengarang kakinya.'),
      h('li', {}, 'Untuk game side-scroller, gambar karakter yang menghadap kanan, atau pilih arah "Side view". Arah kiri cukup di-flip di engine.'),
      h('li', {}, 'Untuk lompat atau tebasan lebar, perkecil "Ukuran karakter di frame AI" (60% → 48%) agar gerakan tidak terpotong.'),
      h('li', {}, 'Untuk aksi custom, tulis urutan gerakan secara konkret dalam bahasa Inggris, misalnya "slashes twice, then raises the shield".'),
      h('li', {}, 'Kalau ada sisa warna hijau di tepi, naikkan Toleransi BG atau aktifkan Kikis tepi 1px. Kalau bagian tubuh ikut hilang, turunkan toleransinya.'),
      h('li', {}, 'Ekstraksi ulang (jumlah frame, ukuran, rentang) gratis dan tidak memanggil AI lagi.')),
    h('h2', {}, 'Model & biaya (perkiraan)'),
    h('table', { class: 'cost-table' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Model'), h('th', {}, 'Durasi'), h('th', {}, 'Loop end-frame'), h('th', {}, '±Biaya/animasi'))),
      h('tbody', {}, Object.values(VIDEO_MODELS).filter((m) => m.endpoint).map((m) => h('tr', {},
        h('td', {}, m.label), h('td', {}, m.seconds + ' dtk'), h('td', {}, m.endFrame ? 'ya' : 'tidak'), h('td', {}, '$' + m.cost.toFixed(2)))))),
    h('p', { class: 'hint' }, 'Harga dari halaman pricing fal.ai (Des 2026) dan bisa berubah. Tanpa API key, pakai "Import video sendiri": unduh frame awal, salin prompt, buat videonya di layanan AI mana saja, lalu upload hasilnya.'),
    h('p', {}, h('a', { class: 'btn btn-primary', href: '#/' }, 'Mulai buat sprite →'))));
  return null;
}

function li(t, d) { return h('li', {}, h('strong', {}, t), h('span', {}, d)); }

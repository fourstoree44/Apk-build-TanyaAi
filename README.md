# Tanya AI 3.0

Chat AI dengan akun, riwayat, memori, baca foto/file/project, pencarian web, skill, koneksi MCP, GitHub, Google Drive, dan API kompatibel OpenAI. Model: satu API key cloud (opsional) dan Qwen3.5 4B + mmproj di server sendiri.

## Baru di 3.1
- Tampilan gelap bergaya aplikasi HP: menu samping, Pengaturan berkelompok, halaman Konektor, Skill, dan API key.
- Daya ingat: mencari di chat lama milik user itu sendiri, mengingat awal chat yang panjang, menyimpan fakta otomatis, dan bisa dimatikan di Pengaturan > Tanya AI Anda.
- Upgrade dari 3.0: timpa semua file (ada `memory.js`, `public/ui.js`), lalu restart. `.env` dan `data.db` tetap dipakai.

## Jalankan di panel (Node.js)
1. Node minimal 22.13. Disk kosong sekitar 5 GB, RAM 8 GB disarankan (6 GB kalau `LOCAL_MMPROJ=off`).
2. Upload dan extract zip (file start: `index.js`). `secrets.env` berisi kunci Keenable, ikut diupload.
3. Belum punya `.env`: salin `.env.example`, isi `JWT_SECRET`, `APP_URL`, dan email.
4. Startup: `npm install && npm start`.
5. Start pertama mengunduh llama-server, model, dan mmproj (sekitar 3,7 GB).

## Upgrade dari versi 2
Timpa file lama. `.env` dan `data.db` tetap dipakai; tabel baru dibuat otomatis. Cek tiga hal di `.env`:
- `JWT_SECRET`: kalau sama dengan yang dulu tertulis di `.env.example`, ganti. Semua orang harus masuk ulang, dan API key admin di panel harus diisi ulang.
- `LOCAL_MAX_TOKENS=2048` dan `MAX_TOKENS=8192`.
- `APP_URL` diawali `https://`.

## API
Pengaturan > API key. Base URL: `APP_URL/v1`.
- `GET /v1/models`
- `POST /v1/chat/completions` (biasa dan `stream: true`, mendukung `tools`)

Endpoint ini meneruskan permintaan ke model apa adanya: skill, memori, dan pencarian web hanya berlaku di chat web.

## Koneksi
- **Pencarian web**: Keenable lewat MCP (`KEENABLE_API_KEY`). Satu kunci dipakai semua user, dibatasi `WEB_TOOL_LIMIT` per user per hari.
- **GitHub**: tiap user menempel token sendiri. Alamat bawaan hanya-baca.
- **Google Drive**: pengelola mengisi `GOOGLE_CLIENT_ID` dan `GOOGLE_CLIENT_SECRET`; hanya-baca. Selama aplikasi Google belum diverifikasi, hanya akun "test user" yang bisa menyambungkan.
- **MCP lain**: server HTTPS dengan token di header. Server yang mewajibkan login OAuth belum didukung.

## Kalau model lokal gagal
- Pesan errornya ada di konsol panel.
- RAM habis: `LOCAL_CTX=4096` atau `LOCAL_MMPROJ=off`.
- GitHub menolak unduhan llama.cpp: isi `LLAMA_URL`.
- Library hilang (misalnya `libgomp.so.1`): pakai image Node berbasis Debian.
- llama-server lama tanpa dukungan Qwen3.5: kosongkan `LLAMA_BIN` supaya diunduh versi terbaru.

## Batasan
- CPU tanpa GPU lambat, baca foto lebih lambat lagi. Permintaan antre satu per satu.
- Model lokal konteksnya kecil: alat MCP yang dikirim dibatasi yang paling relevan.

# Undangan Pernikahan & Buku Tamu

Undangan pernikahan digital dengan CMS: sampul berisi nama tamu, jadwal acara, galeri, buku tamu dengan RSVP dan pesan suara, amplop digital, kartu tamu ber-QR, meja penerima tamu dengan pemindai QR, dan kamera Photo Moments untuk tamu yang sudah hadir.

Arah visual (Jawa / Nusantara modern, motif kawung, palet batik) dan alasan tiap keputusan ada di [`DESIGN.md`](DESIGN.md).

## Menjalankan di lokal

Prasyarat: Node.js 20+ dan Yarn 1.

```bash
yarn install         # sekaligus membuat Prisma Client
yarn dev:local       # http://localhost:3000
```

`yarn dev:local` tidak butuh `DATABASE_URL` dan tidak butuh PostgreSQL terpasang. Skrip ini menyalakan PostgreSQL bawaan (PGlite) di `127.0.0.1:54329`, menyimpan datanya di folder `.local-db/`, menjalankan migrasi Prisma, mengisi data demo bila database masih kosong, lalu menyalakan server. Data tetap ada setelah server dimatikan. Untuk mulai dari nol: `yarn db:reset-local`.

File `.env` bersifat opsional untuk lokal. Salin `.env.example` bila ingin mengganti kata sandi admin (bawaan `admin` / `admin123`).

- Undangan: `/`. Tautan pribadi tamu: `/?to=Nama%20Tamu&c=KODE`
- CMS: `/cms` (login dengan `ADMIN_USERNAME` / `ADMIN_PASSWORD`)
- Kamera tamu: `/photo-moments?c=KODE` (secara bawaan cukup kode undangan; bisa diwajibkan check-in dulu di CMS)

## Template undangan

Pilih di CMS, menu **Template & musik**. Semua template membaca data yang sama (mempelai, acara, kisah, galeri, buku tamu, RSVP dengan pesan suara, amplop digital, kartu tamu ber-QR, kamera Photo Moments), jadi berganti template tidak perlu mengisi ulang apa pun.

| Template | Karakter |
|---|---|
| Nusantara | Kertas mori, motif kawung, preset warna batik (Sogan, Wedel, Gadung, Jambon). |
| Gulungan Kenangan | Kisah cinta dicetak di gulungan film, tiket per acara, hitung mundur bioskop, contact sheet galeri. |
| Bilik Foto | Mesin photobooth mencetak strip foto, papan huruf jadwal, struk lokasi, ucapan dicetak sebagai strip. |
| Cozy Home | Dunia kecil di hutan: papan kayu, rambu penunjuk, panel berbingkai kayu, surat yang mengetik sendiri. |

Foto yang tampil di template selalu foto pasangan dari menu Mempelai, Kisah, dan Galeri. Alamat lengkap dan amplop digital tetap hanya terbuka untuk tamu yang memasukkan kode undangan.

## Formulir CMS

- **Unggah berkas:** semua kolom foto, video, dan lagu memakai dropzone: tarik berkas atau pilih dari perangkat (juga lewat papan ketik), dengan progres dan tombol batal, pratinjau foto, video, dan audio, serta pesan yang jelas untuk jenis atau ukuran yang salah. Foto dikecilkan otomatis. Peringatan muncul bila resolusi foto terlalu rendah. Lagu latar kini diunggah sebagai berkas (MP3 atau M4A, maks. 15 MB); tautan dari situs lain tetap bisa dipakai. Unggah banyak di Galeri menampilkan miniatur dan progres tiap berkas.
- **Telepon:** papan angka di HP, hanya karakter nomor yang diterima, dirapikan ke `0812-3456-7890` saat kolom ditinggalkan, dan baris "Terbaca sebagai +62 …" memberi tahu bila salah ketik. Server memeriksa dan merapikan nomor juga. Nomor WhatsApp tujuan tersimpan sebagai `62812…` untuk tautan `wa.me`.
- **Kolom lain:** Instagram (tautan profil ditempel dirapikan), tanggal dan jam acara dengan pemilih bawaan peramban dan zona waktu, tautan Google Maps (kode sematkan lengkap dipotong ke `src`), nomor rekening (angka, saran nama bank), tahun kisah, kata sandi dengan tombol tampilkan, peringatan Caps Lock, dan indikator kekuatan.
- **Validasi:** pesan ada di bawah kolom yang salah, kolom diberi garis merah, fokus pindah ke kolom pertama yang salah, dan penghitung karakter muncul di kolom bertajuk panjang.

## Daftar tamu di CMS

- **Kirim undangan:** tombol *Kirim WA* per tamu, atau *Kirim berurutan* yang menyiapkan tamu satu per satu (hanya yang punya nomor dan belum terkirim), menandainya terkirim, lalu lanjut ke tamu berikutnya. Isi pesan bisa diubah lewat tombol *Pesan* dengan penanda `{nama}`, `{kode}`, `{link}`, `{mempelai}`; tersimpan di perangkat yang dipakai.
- **Ekspor CSV:** daftar tamu (lengkap dengan status kirim dan check-in) serta ucapan & RSVP, siap dibuka di Excel atau Google Sheets.
- **Ucapan:** satu ucapan per kode undangan; tamu hanya bisa mengirim dengan kode yang valid, dan jumlah kursi dibatasi sesuai daftar.

## Mode offline

Setelah tamu membuka undangan **satu kali dengan internet**, undangan itu tetap bisa dibuka tanpa sinyal atau saat server mati. Ini memakai service worker (hanya aktif di build produksi dan lewat HTTPS atau localhost).

- **Tersimpan di HP tamu:** halaman dan semua template, data undangan, foto (hero, mempelai, kisah, galeri) yang diambil di latar belakang, ucapan terakhir, kode undangan tamu, serta alamat acara dan rekening amplop untuk tamu yang sudah memasukkan kode. Kartu tamu dan QR tetap tampil. Halaman kamera juga terbuka, dan foto yang dijepret antre di HP lalu terkirim saat sinyal kembali.
- **Saat online, data selalu yang terbaru:** halaman dan data diambil dari server lebih dulu. Salinan tersimpan hanya dipakai bila server tidak menjawab (atau lambat lebih dari 3,5 detik, atau memberi error 5xx).
- **Versi baru:** setelah deploy, tamu melihat pita "Versi baru undangan tersedia" dan menekan *Muat ulang*. Versi baru tidak mengambil alih sendiri, supaya halaman yang sedang terbuka tidak kehilangan berkasnya.
- **Video dan musik ikut tersimpan:** video sampul, video galeri, dan musik latar yang diunggah lewat CMS (alamat `/uploads/`) diunduh utuh di latar belakang setelah undangan dibuka sekali, urut dari video sampul, lalu musik, lalu video lain. Sesudah itu video dan musik diputar tanpa sinyal persis seperti saat online (Service Worker melayani permintaan Range dari berkas tersimpan). Batas: 80 MB per file dan 200 MB total; dilewati bila pengguna menyalakan penghemat data atau jaringannya 2G. Video amplop pembuka dan font Layar Perak sudah ikut paket aplikasi.
- **Tidak tersimpan offline:** peta Google Maps tersemat (diganti keterangan saat offline), serta video, musik, dan foto yang ditautkan dari alamat luar (bukan unggahan; unggah langsung lewat CMS agar tersimpan). Memuat foto tamu lain dan konfirmasi hadir lewat lokasi butuh sinyal; pesan yang tampil menyebut bahwa koneksi tidak ada.
- **RSVP dan ucapan saat offline:** bila sinyal hilang, konfirmasi dan ucapan (termasuk pesan suara) disimpan di HP tamu dan terkirim sendiri begitu sinyal kembali: saat halaman masih terbuka, atau saat undangan dibuka lagi. Tamu melihat kartu "Tersimpan di HP Anda" dengan tombol *Kirim sekarang* dan *Batalkan dan ubah*. Server mencatat satu ucapan per kode, jadi pengiriman ulang tidak membuat dobel. Pengiriman tidak berjalan bila halaman ditutup; tamu perlu membukanya lagi.
- **Bisa dipasang seperti aplikasi:** peramban menawarkan "Tambahkan ke layar utama" (ikon dan manifest sudah ada).
- **Yang tidak pernah disimpan:** halaman CMS, login, dan semua permintaan tulis.

Kunjungan pertama tetap butuh internet, jadi kirim tautan undangan beberapa hari sebelum acara, dan sarankan tamu membukanya sekali di rumah.

## Kehadiran oleh tamu

Di CMS, *Meja penerima tamu*, panel *Konfirmasi kehadiran oleh tamu*:

- **Tamu boleh konfirmasi hadir sendiri** (mati secara bawaan): tombol *Saya sudah di lokasi* muncul di kartu tamu dan di halaman kamera tamu.
- **Verifikasi lokasi** (aktif secara bawaan): peramban membaca posisi HP, dan server menerima konfirmasi hanya bila posisinya dalam radius (bawaan 150 m) dari koordinat lokasi acara. Isi koordinat dengan menempel dari Google Maps, tautan peta acara, atau tombol *Pakai lokasi saya sekarang*. Bila dimatikan, kode undangan yang valid sudah cukup.
- Check-in mandiri tercatat dengan metode *Mandiri* dan jumlah hadir sesuai jatah kursi, tanpa suvenir. Meja penerima tamu tetap bisa menyesuaikan jumlah orang dan suvenir.
- Lokasi dibaca dari peramban tamu, jadi ini mencegah konfirmasi dari rumah, bukan pengaman mutlak. Membaca lokasi butuh HTTPS (atau localhost) dan izin lokasi dari tamu.

## Kamera tamu (Photo Moments)

Kamera sekali pakai yang jalan di peramban HP tamu, tanpa aplikasi. Diatur di CMS, menu **Photo Moments**.

- **Masuk:** dari tautan undangan, atau dari kartu QR di meja (CMS > Photo Moments > Kartu QR untuk meja). Siapa yang boleh memotret: tamu berkode undangan, atau siapa saja yang menulis nama. Opsi *Tamu undangan wajib check-in dulu* (mati secara bawaan) menahan tamu berkode sampai kehadirannya tercatat, di meja penerima tamu atau lewat konfirmasi di HP mereka. Aturan ini juga diperiksa di server.
- **Potong gambar (CMS):** setiap unggah foto di CMS (foto mempelai, sampul, kisah, galeri, QR rekening) membuka pemotong: geser untuk posisi, cubit atau penggeser untuk zoom, putar 90°, dan pilih bentuk (1:1, 4:5, 3:4, 4:3, 16:9, 9:16, atau Asli). Bentuk awal menyesuaikan kolomnya. Hasil dipotong dari piksel asli lalu dikecilkan ke batas kolom; PNG transparan tetap PNG. "Pakai tanpa potong" mengunggah apa adanya. Unggahan bingkai acara dan unggah banyak di Galeri tidak lewat pemotong.
- **Kolase foto:** di kamera tamu, pilih 1, 2, 3 foto (disusun ke bawah) atau 4 foto (grid kotak). Tiap foto dipotong sesuai kotaknya, lalu lembar kolase masuk ke ruang gelap seperti satu foto: look, grain, dan bingkai acara (termasuk Story 9:16) ditempel di atas seluruh kolase. Satu kolase memakai satu frame kuota per foto di dalamnya (3 foto = 3 frame); pilihan susunan yang melebihi sisa frame dinonaktifkan. Bingkai acara dipakai otomatis dan bisa dimatikan lewat saklar di viewfinder dan ruang gelap. Debu dan Bleed menampilkan pratinjau pilihan, dan tombol Reset mengembalikan semua filter.
- **Daftar tamu skala besar (CMS):** daftar dipaging dan disaring di server (kategori, status kirim, kehadiran, urutan, 15–100 per halaman), baris bisa dipilih (termasuk "pilih semua yang cocok") untuk aksi massal: tandai terkirim, ubah kategori/kursi/meja, hapus. Impor dari file Excel (.xlsx), CSV, atau tempel dari spreadsheet; judul kolom dikenali otomatis, ada template Excel dan pilihan melewati tamu yang sudah ada. Ekspor Excel dan CSV.
- **Kartu QR (PDF):** di CMS, Photo Moments, *Kartu QR untuk meja*: pilih gaya (Nusantara dengan preset warnanya, Gulungan Kenangan, Bilik Foto, Cozy Home, atau Layar Perak; bawaannya mengikuti template aktif) dan ukuran kertas A4, A5, atau A6, lalu *Unduh PDF*. Resolusi 300 dpi, dan QR bisa diklik di pembaca PDF. Font diambil dari Google Fonts saat PDF dibuat, jadi butuh internet.
- **Jepret:** kamera depan atau belakang, atau ambil dari galeri HP (juga jalan keluar bila kamera diblokir). Hasil otomatis 4:5 dan masih bisa digeser, di-zoom, dan diputar.
- **Kamar gelap:** 20 look film (Terang, Kalem, Hangat, Nyeleneh) dengan slider kekuatan, lalu bisa ditumpuk: debu (5 taburan, ketuk lagi untuk ganti), light bleed (16 variasi), grain, 9 setelan manual, cap tanggal oranye, dan bingkai (putih, hitam, dua dengan teks keterangan, atau bingkai acara). **Bingkai acara berukuran 9:16 (1080 × 1920 px), pas untuk Story Instagram**: di viewfinder tamu bisa beralih dari 4:5 ke 9:16, dan foto dengan bingkai itu ikut berbentuk 9:16. Bingkai 4:5 lama tetap berfungsi dan menghasilkan foto 4:5.
- **Kirim:** foto masuk antrean di HP dan terkirim di belakang layar dengan bar progres; tamu langsung bisa jepret lagi. Tanpa sinyal, foto tersimpan di HP dan terkirim sendiri saat sinyal kembali. Ukuran asli disimpan untuk diunduh, salinan kecil untuk galeri.
- **Galeri:** reaksi, komentar, simpan ukuran asli. Penghitung frame seperti kamera sekali pakai (bawaan 15 per tamu).
- **Layar besar:** `/photo-moments/layar` untuk proyektor di lokasi: slideshow foto terbaru dengan QR untuk ikut memotret.
- **Setelah acara:** *Unduh semua foto (ZIP)* di CMS: satu folder per tamu, ukuran asli, plus daftar foto (CSV). Foto yang menunggu dicek muncul sebagai angka di menu, dan bisa ditayangkan sekaligus.
- **Aturan di CMS:** frame per tamu, tutup kamera, cek dulu sebelum tayang, siapa melihat apa, boleh unduh apa, look mana yang nyala, dan look awal. Foto yang menunggu dicek bisa ditayangkan atau disembunyikan, dan komentar bisa dihapus.

## Tes

```bash
yarn lint    # type check
yarn test    # tes unit dan tes database (PostgreSQL bawaan PGlite, tanpa konfigurasi)
```

Tes database memakai migrasi asli, jadi perubahan skema ikut teruji. CI (GitHub Actions) menjalankan lint, tes, dan build pada setiap push.

## Deploy produksi (Docker)

Satu server dengan Docker Compose: aplikasi dan PostgreSQL 17.

```bash
cp .env.example .env
# isi ADMIN_PASSWORD, JWT_SECRET, JWT_REFRESH_SECRET, POSTGRES_PASSWORD
# nilai acak: openssl rand -hex 32
docker compose up -d --build
docker compose ps        # app dan db harus "healthy"
```

Yang terjadi saat container `app` menyala: migrasi Prisma dijalankan (`prisma migrate deploy`), database kosong diisi data demo sekali (matikan dengan `SEED_DEMO=false`, lalu isi data lewat `yarn db:import-json`), lalu server berjalan di port 3000 sebagai user non-root.

- **Port:** aplikasi hanya dibuka di `127.0.0.1:3000` di host. Pasang reverse proxy dengan HTTPS di depannya (Caddy, Nginx, Traefik). Contoh Caddy: `undangan.example.com { reverse_proxy 127.0.0.1:3000 }`. Untuk membuka langsung tanpa proxy, set `APP_BIND=0.0.0.0`.
- **Data:** volume `pgdata` (database) dan `uploads` (foto, video, pesan suara, foto tamu). Keduanya tetap ada saat `docker compose down`, dan baru terhapus dengan `down -v`.
- **Health check:** `GET /api/health` mengembalikan `{"status":"ok"}` bila database terjangkau. Docker memakainya untuk status `healthy`.
- **Keamanan:** di produksi aplikasi menolak menyala bila `ADMIN_PASSWORD`, `JWT_SECRET`, atau `JWT_REFRESH_SECRET` kosong, jadi nilai bawaan dari repo tidak pernah terpakai. PostgreSQL tidak dibuka ke host.
- **Pembatasan & unggahan:** login, pengecekan kode undangan, ucapan, komentar, dan unggahan tamu dibatasi per alamat IP (atur `TRUST_PROXY` di belakang reverse proxy, kalau tidak semua pengunjung dianggap satu alamat). Jenis file unggahan dibaca dari isinya (gambar, video, audio saja), nama file diacak, dan file tamu yang tidak pernah dipakai dihapus otomatis setelah 24 jam. Alamat acara, tautan peta, dan rekening amplop hanya dikirim server setelah kode undangan valid. Tombol reset data demo mati di produksi kecuali `ALLOW_DEMO_RESET=true`.
- **Cache:** file di `/assets` diberi cache 1 tahun (namanya sudah ber-hash), sedangkan `index.html` selalu divalidasi ulang, sehingga deploy baru langsung terlihat.
- **Backup:** `./scripts/backup.sh` mencadangkan database dan folder unggahan, `./scripts/restore.sh` memulihkannya. Panduan lengkap, jadwal untuk hari H, dan cara menyimpan di luar server ada di [`docs/BACKUP.md`](docs/BACKUP.md).
- **Berhenti:** `docker stop` mengirim SIGTERM; server menyelesaikan request yang sedang berjalan lalu menutup koneksi database.

Perintah harian:

```bash
docker compose logs -f app                                   # log aplikasi
git pull && docker compose up -d --build                     # update; migrasi baru jalan otomatis
docker compose exec db pg_dump -U undangan undangan > backup.sql   # backup database
docker run --rm -v undangan_uploads:/u -v "$PWD":/b busybox tar czf /b/uploads.tgz -C /u .   # backup unggahan
```

Menjalankan lebih dari satu replika: set `SKIP_MIGRATIONS=1` pada container aplikasi dan jalankan migrasi sekali sebagai langkah rilis (`docker compose run --rm -e SKIP_MIGRATIONS=0 app true`). Unggahan disimpan di disk, jadi replika perlu berbagi volume `uploads`.

### Tanpa Docker

Siapkan PostgreSQL dan isi `DATABASE_URL` serta rahasia di `.env`, lalu:

```bash
yarn install --frozen-lockfile
yarn build
NODE_ENV=production yarn start   # menjalankan migrasi, lalu server
```

Perintah lain:

| Perintah | Fungsi |
|---|---|
| `yarn dev` | Server pengembangan memakai `DATABASE_URL` dari `.env`. |
| `yarn db:migrate` | Menjalankan migrasi Prisma (`prisma migrate deploy`). |
| `yarn db:seed` | Mengganti seluruh isi database dengan data demo. |
| `yarn db:import-json <file>` | Memindahkan data dari versi lama (`data/wedding_data.json`) ke PostgreSQL. |
| `yarn lint` | Pemeriksaan TypeScript untuk server dan klien. |

Mengubah `prisma/schema.prisma`: buat migrasi baru terhadap PostgreSQL biasa dengan `yarn prisma migrate dev --name <nama>` (PGlite tidak mendukung shadow database yang dibutuhkan perintah ini).

## Variabel environment

| Nama | Fungsi |
|---|---|
| `DATABASE_URL` | Koneksi PostgreSQL. Wajib untuk `yarn dev` dan produksi tanpa Docker; Docker Compose menyusunnya sendiri; tidak perlu untuk `yarn dev:local`. |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | Akun admin utama. Kata sandinya hanya bisa diubah di sini. `ADMIN_PASSWORD` wajib di produksi. |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | Kunci tanda tangan sesi admin. Wajib di produksi. |
| `POSTGRES_PASSWORD` | Docker Compose: kata sandi PostgreSQL (huruf dan angka saja). |
| `APP_PORT`, `APP_BIND` | Docker Compose: port dan alamat di host, bawaan `3000` dan `127.0.0.1`. |
| `TRUST_PROXY` | Jumlah reverse proxy di depan aplikasi (Compose: bawaan `1`). |
| `SKIP_MIGRATIONS` | `1` agar container tidak menjalankan migrasi saat menyala. |
| `GEMINI_API_KEY` | Opsional. Menyalin pesan suara tamu menjadi teks. |
| `PORT` | Port server, bawaan 3000. |
| `UPLOAD_DIR` | Folder file unggahan, bawaan `./uploads`. |
| `LOCAL_DB_PORT`, `LOCAL_DB_DIR` | Opsional, hanya untuk `yarn dev:local`. Bawaan `54329` dan `.local-db`. |

## Struktur

Server memakai lapisan yang saling bergantung ke dalam: route HTTP hanya memanggil service, service hanya memanggil repository, dan hanya repository yang mengenal Prisma.

```
prisma/               schema.prisma, migrasi SQL
scripts/dev-local.ts  PostgreSQL bawaan (PGlite) untuk yarn dev:local
shared/               tipe, daftar template, preset bingkai foto (dipakai server dan klien)
server/
  index.ts            titik masuk: Prisma, seed bila kosong, listen
  app.ts              komposisi: repository -> service -> route; Express + Vite
  config.ts           env dan path
  infrastructure/     Prisma Client (adapter pg), Gemini
  repositories/       akses data per tabel, memetakan baris Prisma ke tipe domain
  services/           aturan bisnis: undangan, buku tamu, tamu & presensi, Photo Moments, auth
  http/               route() pembungkus galat, middleware admin, unggahan, routes/
  db/                 data demo, seed, impor JSON lama
src/
  features/invitation/
    InvitationContext.tsx  data undangan, tamu terverifikasi, sampul, musik, kartu tamu
    hooks/            useGuestAccess, useGuestbook, useRsvpForm, useUnlockForm (React Query)
    templates/        registry + nusantara/, gulungan/, bilik/, cozy/, shared/
  lib/                api.ts (klien HTTP), queryKeys, format, theme, calendar
  components/ui/      Button, Field, Modal, Lightbox, StateView, Kawung
  components/wedding/ seksi template Nusantara, buku tamu, Photo Moments
  components/cms/     komponen CMS
  pages/              halaman undangan, Photo Moments, CMS
```

Template tidak menerima props: semua dibaca dari `InvitationContext` dan hook di `features/invitation/hooks`, jadi menambah template baru cukup membuat satu folder dan mendaftarkannya di `templates/registry.ts` dan `shared/templates.ts`.

## Optimasi media

- **Unggahan CMS diperkecil di server** (butuh `ffmpeg`, sudah ada di image Docker; matikan dengan `--build-arg INSTALL_FFMPEG=false`): video menjadi MP4 H.264/AAC sisi terpanjang 1280 px, maks. 30 fps, bitrate dibatasi, dan *fast start* (bisa diputar sebelum selesai diunduh); musik (WAV/OGG/MP3 berat) menjadi MP3 112 kbps; foto JPEG/WebP di atas 2400 px atau 700 KB diperkecil. Hasil dipakai hanya bila minimal 8% lebih kecil, dan bila ffmpeg tidak ada atau gagal, berkas asli disimpan apa adanya. Uji coba: video 1080p60 sebesar 27 MB menjadi 1,4 MB, WAV 7,7 MB menjadi 0,56 MB.
- **Foto diproses di peramban sebelum diunggah:** dipotong dan dikecilkan, lalu disimpan sebagai WebP bila peramban bisa menulisnya (JPEG bila tidak). PNG transparan tetap PNG.
- **Media lama:** jalankan `yarn media:optimize` (tambahkan `--dry` untuk melihat dulu) untuk memperkecil MP4, JPEG, dan WebP yang sudah ada di folder unggahan tanpa mengubah namanya. Format lain (MOV, WebM, WAV) perlu diunggah ulang lewat CMS agar berubah menjadi MP4/MP3.

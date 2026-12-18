# Wragad

Pencatat pengeluaran pribadi yang mengisi dirinya dari email transaksi bank. Bank mengirim email tiap transaksi, aplikasi ini membacanya dan mencatat pengeluarannya, kamu tinggal meninjau. Jalan di komputermu sendiri, datanya tidak keluar dari sana, kecuali kamu sendiri menyalakan pintu MCP untuk klien AI (lihat bagian Server MCP).

"Wragad" adalah kata Jawa halus untuk biaya. Nama ini masih nama kerja.

## Status

Tahap awal. Transaksi sudah bisa dicatat dengan tangan, email dari bank sudah bisa ditarik dari Gmail, dan email itu bisa dibaca menjadi transaksi oleh model AI pilihanmu. Hasil bacanya menunggu di layar Tinjau sampai kamu memeriksanya. Parser aturan per bank belum ada.

- Yang sudah jalan: menyimpan email mentah, pintu webhook, mencatat transaksi lewat formulir, layar Transaksi dan ringkasan per bulan, aturan pengirim yang bisa diubah di layar Sumber, kategori dan nama di layar Pengaturan, server MCP untuk klien AI, menarik email dari Gmail lewat IMAP (baca saja), pembaca AI yang bisa dipilih (mati secara bawaan), layar Tinjau, mencatat dengan tangan dari halaman email, jalan lewat Docker.
- Yang belum ada: parser aturan per bank, yang membaca email tanpa AI.
- Yang direncanakan: parser aturan, masuk dengan akun Google, dan catat dari foto struk.

Rencana lengkapnya ada di [docs/07-rencana-lokal.md](docs/07-rencana-lokal.md).

## Menjalankan

Butuh Docker.

```bash
docker compose up --build
```

Buka `http://localhost:8787`. Halaman hanya bisa dibuka dari komputer ini, karena aplikasinya tidak punya login.

Data disimpan di volume Docker bernama `wragad-data` dan bertahan walau container dihapus. `docker compose down -v` menghapus volume itu beserta datanya.

### Pengaturan

Rahasia dan cara aplikasi dijalankan diatur lewat berkas `.env`. Berkas itu boleh tidak ada.

```bash
cp .env.example .env
```

Isi `WEBHOOK_SECRET` kalau ingin mencoba pintu webhook. Tanpa nilai itu webhook menolak semua permintaan.

### Mengirim email uji

Setelah `WEBHOOK_SECRET` diisi dan aplikasi jalan, satu email uji bisa dikirim dengan `curl`. Perintah pertama membaca secret dari `.env` ke dalam variabel, supaya nilainya tidak tertulis di riwayat terminal. Contoh ini memakai port Docker, 8787. Kalau aplikasinya dijalankan dengan `npm run dev`, ganti menjadi 8788.

```bash
RAHASIA=$(grep '^WEBHOOK_SECRET=' .env | cut -d= -f2)
```

```bash
curl -X POST http://localhost:8787/webhooks/email -H "Authorization: Bearer $RAHASIA" -H "Content-Type: application/json" -d '{"messageId":"uji-1","from":"pengirim@contoh.test","subject":"[UJI] Email pertama","text":"Isi uji"}'
```

Jawaban `{"status":"baru"}` berarti email tersimpan dan muncul di halaman daftar. Mengirim perintah yang sama sekali lagi dijawab `{"status":"ganda"}`.

Aplikasi hanya menjawab kalau dibuka lewat `localhost` atau `127.0.0.1`. Kalau kamu membukanya dengan nama lain, daftarkan nama itu di `ALLOWED_HOSTS`.

### Dua mode

| | Development | Production |
|---|---|---|
| Dijalankan dengan | `npm run dev` | `docker compose up` |
| Alamat | `http://localhost:8788` | `http://localhost:8787` |
| Database | `./data/wragad.db` | Volume Docker `wragad-data` |
| Halaman error | Menampilkan pesan aslinya | Pesan umum, rinciannya hanya di log |

Modenya ditentukan `NODE_ENV`. Kalau kosong, aplikasi menganggap dirinya production. Docker selalu production: `compose.yaml` menetapkan `NODE_ENV`, `HOST`, `PORT`, dan `DB_PATH` sendiri, jadi isi `.env` untuk keempat nilai itu hanya berlaku di `npm run dev`. Keduanya bisa jalan bersamaan karena port dan databasenya berbeda.

### Menjalankan uji

```bash
npm test
```

Daftar kasus dan cara membacanya ada di [docs/08-kasus-uji.md](docs/08-kasus-uji.md).

### Memeriksa kode

```bash
npm run lint
```

Lint memakai Biome dengan aturan bawaannya. Pengaturannya ada di `biome.json`.

### Pemantauan (opsional)

Prometheus, Loki, Alloy, dan Grafana bisa dijalankan di samping aplikasi lewat berkas compose kedua. Isi dulu `GRAFANA_ADMIN_PASSWORD` di `.env`, tanpa itu compose menolak jalan. Cara menjalankan, angka yang tersedia, dan harga keamanannya ada di [docs/09-pemantauan.md](docs/09-pemantauan.md).

```bash
docker compose -f compose.yaml -f compose.pantau.yaml up -d --build
```

### Menarik email dari Gmail

Bagian ini berlaku untuk jalur Docker dan Node. Di Cloudflare tidak ada penarik, karena email datang lewat Email Routing.

Wragad membaca kotak suratmu lewat IMAP dalam mode baca saja. Ia tidak menghapus, tidak memindah, dan tidak menandai email sudah dibaca. Yang diminta ke Gmail hanya email dari penyedia yang aktif di halaman Sumber.

1. Nyalakan verifikasi dua langkah di akun Google-mu, kalau belum.
2. Buat app password di `https://myaccount.google.com/apppasswords`. Beri nama yang mudah dikenali, misalnya Wragad.
3. Isi dua baris ini di `.env`, lalu jalankan ulang aplikasi:

```
GMAIL_USER=alamat-gmail-mu
GMAIL_APP_PASSWORD=enam belas huruf dari langkah 2
```

Setelah itu email ditarik saat aplikasi mulai, lalu berulang dengan jeda `SYNC_INTERVAL_MINUTES` menit (bawaan 15, paling lama 1440). Kalau nilainya 0, tidak ada penarikan otomatis sama sekali, termasuk saat mulai: email hanya ditarik lewat tombol. Seberapa jauh ke belakang email dicari diatur lewat `SYNC_SINCE_DAYS` (bawaan 30). Di halaman Email masuk ada tombol "Tarik email sekarang" dan kabar penarikan terakhir.

Tiga hal yang perlu kamu tahu:

- App password membuka seluruh kotak surat, bukan hanya email bank. Ia tersimpan sebagai teks di `.env`. Jangan menaruhnya di tempat lain, dan cabut dari akun Google kalau komputermu berpindah tangan.
- Penarik ini baru dicoba terhadap server IMAP tiruan, belum terhadap Gmail yang sungguhan. Setelah penarikan pertama, periksa di Gmail bahwa emailmu masih berstatus belum dibaca.
- Email yang ditarik baru disimpan dan diberi status. Isinya belum dibaca menjadi transaksi.

### Melatih pengenal email transaksi (opsional)

Aturan di halaman Sumber memilah email menurut pengirim dan subjek. Untuk memilah menurut isinya, ada notebook yang melatih model kecil dari emailmu sendiri.

```bash
npm run ekspor-latih
```

Perintah itu membaca database di `./data/wragad.db` (atau `DB_PATH`) dan menulis `privat/latih/email.csv`, satu baris per email. Kolom `tebakan` berisi dugaan aplikasi dari status email. Itu petunjuk, bukan jawaban: periksa tiap baris, lalu tulis `transaksi` atau `bukan` di kolom `label`. Ekspor ulang menghitung ulang `tebakan` dan tidak menyentuh `label`. Setelah itu buka `notebooks/pengenal-transaksi.ipynb`. Pustaka Python-nya ada di `notebooks/requirements.txt`.

Kalau aplikasinya jalan lewat Docker, databasenya ada di dalam volume, bukan di folder ini. Salin dulu keluar, dengan aplikasi dihentikan sebentar supaya salinannya utuh:

```bash
docker compose stop && mkdir -p data && docker compose cp wragad:/data/wragad.db data/wragad.db && docker compose start
```

Notebook itu menjelaskan tiap langkah: pembanding dari aturan yang ada, TF-IDF dan regresi logistik, validasi silang, memilih ambang, dan membaca kesalahan. Butuh paling sedikit 20 email per label.

- Data latih dan model tinggal di `privat/`, yang tidak masuk git. Isinya email bankmu, dan berkasnya dibuat hanya terbaca oleh akunmu di komputer ini.
- Notebook masuk git tanpa keluaran. Sebelum commit, jalankan `jupyter nbconvert --clear-output --inplace notebooks/pengenal-transaksi.ipynb`. Uji menolak notebook yang masih menyimpan keluaran.
- Aplikasi belum memakai model ini. Status awal email masih ditentukan aturan di halaman Sumber, lalu berubah menjadi terbaca saat emailnya dicatat sebagai transaksi.

### Pembaca AI (opsional)

Pembaca AI meminta model bahasa membaca email berstatus Belum diproses menjadi transaksi. Mati secara bawaan. Nyalakan dengan mengisi `AI_BASE_URL` dan `AI_MODEL` di `.env`, ditambah `AI_API_KEY` untuk penyedia awan (contohnya ada di `.env.example`), lalu jalankan ulang aplikasi. Bentuk permintaannya chat completions ala OpenAI, yang juga diterima Ollama, Gemini, dan Claude, jadi berganti penyedia cukup dengan mengganti tiga variabel itu.

Yang paling aman untuk email bank adalah model di komputer sendiri lewat [Ollama](https://ollama.com): pasang Ollama, jalankan `ollama pull gemma2:2b`, lalu isi `AI_BASE_URL=http://localhost:11434/v1` dan `AI_MODEL=gemma2:2b`. Kalau Wragad jalan di Docker, alamatnya `http://host.docker.internal:11434/v1`. `compose.yaml` sudah memetakan nama itu, jadi jalan juga di Docker Engine Linux. Di Linux, Ollama bawaannya hanya mendengar di `127.0.0.1`, yang tidak bisa dicapai container. Arahkan ke alamat jembatan Docker, biasanya `OLLAMA_HOST=172.17.0.1`. Jangan pakai `0.0.0.0`: itu membuka Ollama ke seluruh jaringan. Jalur Linux ini belum dicoba.

Email dibaca saat kamu menekan "Baca email yang menunggu" di layar Tinjau, sesudah tiap penarikan otomatis dari Gmail, atau satu per satu lewat "Baca dengan AI" di halaman email. Sekali baca paling banyak 10 email.

Yang perlu kamu tahu sebelum menyalakannya:

- Penyedia awan (OpenAI, Gemini, Claude) menerima isi email bankmu: pengirim, subjek, dan isinya. Header dan Message-ID tidak dikirim. Dokumentasi Claude menyebut jalur ini terutama untuk mencoba dan membandingkan, belum untuk pemakaian jangka panjang.
- Model bisa salah baca. Saat dicoba, model kecil membaca pembayaran QRIS sebagai uang masuk sebelum perintahnya diperjelas. Karena itu hasilnya tidak dihitung sampai kamu tekan Benar di layar Tinjau.
- Isi email ditulis orang lain dan bisa memerintah model. Saat dicoba, `gemma2:2b` menurut pada email karangan yang menyuruhnya mencatat uang masuk Rp99.999.999. Yang menahan adalah dua hal: hanya email dari penyedia yang aktif di layar Sumber yang dibaca, dan semua hasil menunggu di Tinjau.

Rinciannya ada di [docs/15-spesifikasi-tinjau-ai.md](docs/15-spesifikasi-tinjau-ai.md). Pembaca AI hanya ada di jalur Docker dan Node.

### Server MCP (opsional)

MCP adalah cara klien AI seperti Claude memanggil fungsi di program lain. Lewat pintu ini klien bisa membaca transaksi, membaca email yang masuk, dan mencatat transaksi. Model AI-nya milik klien itu. Wragad sendiri tidak memanggil model apa pun.

Pintunya tidak ada sampai kamu mengisi `MCP_TOKEN` di `.env` (buat dengan `openssl rand -hex 32`, paling pendek 32 huruf), lalu menjalankan ulang aplikasi. Alamatnya `http://localhost:8787/mcp`, dan tiap permintaan harus membawa header `Authorization: Bearer` berisi token itu.

Alatnya lima: `list_transactions`, `month_summary`, `list_emails`, `get_email`, dan `add_transaction`.

Dua hal yang perlu kamu tahu sebelum menyalakannya:

- Apa pun yang dibaca klien lewat pintu ini ikut dikirim ke penyedia model yang dipakai klien itu. Itu termasuk isi email bankmu kalau klien memanggil `get_email`.
- Isi email ditulis orang lain. Email bisa memuat kalimat yang mencoba memerintah AI. Transaksi yang dicatat lewat MCP langsung dihitung, tidak lewat layar Tinjau, jadi periksa lagi di layar Transaksi. Layar itu belum menampilkan sumbernya. Di database, kolom `sumber` berisi `mcp`.

Pintu MCP hanya ada di jalur Docker dan Node, tidak di Cloudflare Workers.

### Tanpa Docker

Butuh Node 26.

```bash
npm install
npm run dev
```

Database dibuat di `./data/wragad.db`.

### Di Cloudflare Workers

Kode yang sama jalan di Cloudflare Workers dengan D1 sebagai database. Jalur ini dirawat pemilik untuk pemakaian pribadi dan tidak diuji CI. Untuk mencobanya di laptop:

```bash
cp .dev.vars.example .dev.vars
npm run migrate:cf-local
npm run dev:cf
```

Panduan memasangnya di akun Cloudflare belum ditulis.

## Susunan kode

| Berkas | Tugas |
|---|---|
| `src/app.ts` | Rute. Tidak tahu ia jalan di Docker atau Cloudflare |
| `src/ingest.ts` | Menerima email yang sudah dibuka dan menyimpannya |
| `src/sync.ts`, `src/imap.ts` | Menarik email dari kotak surat. Yang pertama mengatur, yang kedua berbicara IMAP |
| `src/ai.ts` | Pembaca AI: perintah ke model, pemeriksaan jawabannya, dan mencatat hasilnya |
| `src/routes-tinjau.ts`, `src/web-tinjau.tsx` | Rute dan halaman layar Tinjau |
| `src/store.ts` | Bentuk penyimpanan dan semua SQL |
| `src/store-sqlite.ts`, `src/store-d1.ts` | Dua implementasi penyimpanan |
| `src/web.tsx` | Halaman |
| `src/node.ts`, `src/worker.ts` | Pintu masuk untuk Docker dan untuk Cloudflare |
| `scripts/ekspor-latih.mjs` | Mengekspor email tersimpan menjadi data latih di `privat/` |
| `notebooks/` | Notebook Python untuk melatih pengenal email transaksi |
| `migrations/` | Perubahan skema, satu berkas per langkah |

## Dokumen

| Berkas | Isi |
|---|---|
| [docs/01-rancangan.md](docs/01-rancangan.md) | Masalah, aplikasi sejenis, MCP atau webhook, arsitektur awal, fase |
| [docs/02-glosarium.md](docs/02-glosarium.md) | Istilah teknis dengan contoh dari proyek ini |
| [docs/03-pedoman-desain.md](docs/03-pedoman-desain.md) | SOLID, Gestalt, HIG, dan antislop yang diterapkan di sini |
| [docs/05-strategi-parser.md](docs/05-strategi-parser.md) | Algoritma ekstraksi, penyedia yang didukung, lapis ekstraksi |
| [docs/06-rencana-fase-1.md](docs/06-rencana-fase-1.md) | Rencana jalur ingest versi Cloudflare. Langkah 8 ke atas sudah diganti |
| [docs/07-rencana-lokal.md](docs/07-rencana-lokal.md) | Arah saat ini: versi Docker, fitur per fase, pengaturan, alasan tiap pilihan teknologi |
| [docs/08-kasus-uji.md](docs/08-kasus-uji.md) | Daftar uji white box dan black box, hasil terakhir, dan yang belum diuji |
| [docs/09-pemantauan.md](docs/09-pemantauan.md) | Prometheus, Loki, Alloy, Grafana: cara jalan, kueri contoh, dan harga keamanannya |
| [docs/10-spesifikasi-tampilan.md](docs/10-spesifikasi-tampilan.md) | Syarat bernomor untuk tampilan dasar dan cara memeriksa tiap syarat |
| [docs/11-desain-teknis.md](docs/11-desain-teknis.md) | Dokumen desain teknis: susunan, data, antarmuka, keamanan, keputusan dan harganya |
| [docs/12-spesifikasi-transaksi.md](docs/12-spesifikasi-transaksi.md) | Syarat bernomor untuk transaksi, formulir, dan dua layarnya |
| [docs/13-cerita-pengguna.md](docs/13-cerita-pengguna.md) | Cerita pengguna, statusnya, dan aplikasi rujukan alur |
| [docs/14-spesifikasi-sinkron.md](docs/14-spesifikasi-sinkron.md) | Syarat bernomor untuk menarik email dari Gmail |
| [docs/15-spesifikasi-tinjau-ai.md](docs/15-spesifikasi-tinjau-ai.md) | Syarat bernomor untuk layar Tinjau dan pembaca AI, dan hasil mencobanya dengan Ollama |
| [DESIGN.md](DESIGN.md) | Arah visual: warna dengan rasio kontrasnya, huruf, bentuk, tata letak. Masih draf |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Konvensi kode, cabang, commit, pull request, aturan fixture |
| [CLAUDE.md](CLAUDE.md) | Aturan yang dibaca Claude di tiap sesi |

## Berkontribusi

Baca [CONTRIBUTING.md](CONTRIBUTING.md) dulu, terutama bagian data pribadi. Jangan pernah menempel email bank asli di issue atau pull request.

## Lisensi

AGPL-3.0, lihat [LICENSE](LICENSE). Kamu bebas memakai dan mengubahnya. Kalau versi ubahanmu kamu bagikan atau kamu jalankan sebagai layanan untuk orang lain, kodenya harus ikut dibuka.

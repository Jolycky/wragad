# Rancangan: tracker pengeluaran dari email transaksi

Status: rancangan awal, 6 Desember 2026. Nama kerja proyek sekarang Wragad, di dokumen ini masih disebut "tracker".

Catatan: bagian 3, 4, dan 6 ditulis untuk jalur Cloudflare. Pemilik kemudian memilih versi lokal dengan Docker. Yang berubah ada di `07-rencana-lokal.md`. Bagian lain masih berlaku.

## 1. Masalah dan business case

Mencatat pengeluaran secara manual gagal karena orang lupa. Bank dan e-wallet sudah mengirim bukti tiap transaksi, jadi datanya ada, hanya tersebar.

Ada tiga tempat bukti itu muncul:

| Sumber | Bisa diambil otomatis? | Catatan |
|---|---|---|
| Push notification di HP | Android bisa, iOS tidak | iOS tidak mengizinkan aplikasi membaca notifikasi aplikasi lain. Di Android perlu aplikasi native dengan izin khusus. |
| SMS | Android bisa, iOS tidak | Bank di Indonesia makin jarang kirim SMS per transaksi. |
| Email | Bisa, di semua perangkat | Email sudah di server, tidak perlu aplikasi di HP. Bisa diteruskan otomatis dengan filter. |

Email dipilih karena tidak bergantung pada HP dan tidak perlu membuat aplikasi native.

Risiko terbesar proyek ini bukan teknis: tidak semua transaksi menghasilkan email. Pembayaran QRIS dari m-banking sering hanya muncul sebagai notifikasi. Sebelum menulis kode, cek dulu berapa persen transaksimu yang punya email (lihat `04-tugas-manual.md`, tugas 1). Kalau di bawah separuh, rancangan ini perlu ditambah sumber kedua (bagian 8).

## 2. Aplikasi sejenis yang bisa dipelajari

Jumlah bintang diambil dari GitHub API pada 6 Desember 2026.

### Aplikasi keuangan besar (untuk belajar model data dan UI)

| Proyek | Bintang | Lisensi | Yang layak dipelajari |
|---|---|---|---|
| [Actual Budget](https://github.com/actualbudget/actual) | 30.712 | MIT | Local-first, aturan kategorisasi otomatis, UI daftar transaksi yang padat. |
| [Firefly III](https://github.com/firefly-iii/firefly-iii) | 25.409 | AGPL-3.0 | Model akun double-entry, "rules" untuk kategorisasi, importer terpisah dari aplikasi inti. |
| [Sure](https://github.com/we-promise/sure) | 19.172 | AGPL-3.0 | Lanjutan komunitas dari Maybe Finance. Contoh dashboard keuangan pribadi. |
| [ezBookkeeping](https://github.com/mayswind/ezbookkeeping) | 6.220 | MIT | Ringan, satu binary, ramah HP. Paling dekat dengan skala proyek ini. |
| [Cashew](https://github.com/jameskokoska/Cashew) | 4.861 | GPL-3.0 | Aplikasi HP, pencatatan manual yang cepat. Bagus untuk ide interaksi. |

Tidak satu pun dari kelima ini membaca email transaksi. Mereka mengandalkan impor CSV atau agregator bank yang tidak tersedia di Indonesia. Di sinilah celah proyek ini.

### Proyek yang membaca email, SMS, atau notifikasi (untuk belajar cara ingest)

| Proyek | Bintang | Cara kerja |
|---|---|---|
| [PennyWise AI](https://github.com/sarim2000/pennywiseai-tracker) | 635 | Android, baca SMS bank di perangkat. Punya kumpulan parser per bank, struktur parsernya layak ditiru. |
| [Biyete](https://github.com/NinjasCL/biyete) | 10 | Google Apps Script yang baca Gmail lalu tulis ke Sheets. Kecil, bisa dibaca habis dalam 15 menit. |
| [Sage](https://github.com/katefike/sage) | 5 | Server email sendiri (postfix/dovecot) untuk menerima email alert bank. Contoh jalur yang terlalu berat untuk kita. |
| [AutoSpendTracker](https://github.com/BabakBar/AutoSpendTracker) | 3 | Gmail API + AI untuk ekstraksi, hasil ke Sheets. |
| [ExpenseCC](https://github.com/jojoclt/ExpenseCC) | belum dicek | Android NotificationListenerService dengan regex per aplikasi bank. Referensi kalau nanti menambah sumber notifikasi. |

Pelajaran: proyek pembaca email semuanya kecil dan terikat pada format satu bank. Tidak ada yang "tinggal pakai" untuk bank Indonesia, jadi parser harus ditulis sendiri. Itu wajar dan justru bagian belajarnya.

### Produk komersial di Indonesia

BCA punya Catatan Finansial di myBCA, Jago mencatat otomatis lewat Kantong, Finku dan Moni menghubungkan beberapa bank dan e-wallet. Semuanya terkunci di satu bank atau butuh menyerahkan kredensial ke pihak ketiga. Tracker ini berbeda di dua hal: lintas bank, dan datanya di tanganmu.

## 3. MCP atau webhook?

Keduanya bukan pilihan yang setara, karena menjawab pertanyaan yang berbeda.

Webhook adalah cara sistem lain memberi tahu aplikasimu bahwa sesuatu terjadi. Arahnya masuk (push), jalan sendiri tanpa ada yang menunggu.

MCP adalah cara sebuah AI (misalnya Claude) memanggil fungsi di aplikasimu. Arahnya ditarik (pull), dan hanya jalan ketika ada sesi AI yang aktif dan memintanya.

Untuk mencatat transaksi saat email datang, MCP tidak cocok: harus ada sesi Claude yang hidup terus dan tiap email memakan token. Webhook cocok: gratis, instan, tidak butuh AI.

**Keputusan: ingest lewat jalur push (email masuk langsung ke aplikasi). MCP dijadikan fitur opsional di fase akhir, untuk bertanya ke data, bukan untuk mengisinya.**

Contoh guna MCP nanti: di Claude kamu mengetik "bulan ini makan di luar habis berapa?" dan Claude memanggil tool `ringkas_pengeluaran` di server MCP milikmu.

### Empat cara email bisa sampai ke aplikasi

| Cara | Push/poll | Biaya | Kerumitan | Putusan |
|---|---|---|---|---|
| A. Cloudflare Email Routing + Email Worker | Push | Gratis | Rendah, tapi butuh domain di Cloudflare | **Utama** |
| B. Google Apps Script membaca label Gmail, lalu POST ke webhook | Poll, tiap 5 sampai 15 menit | Gratis | Rendah, tanpa domain | **Cadangan** |
| C. Layanan inbound (Postmark, Mailgun) yang POST ke webhook | Push | Berbayar setelah kuota | Rendah | Tidak dipakai, tetap kompatibel |
| D. Gmail API `users.watch` + Pub/Sub | Push | Gratis | Tinggi | Ditolak |

Alasan D ditolak: scope Gmail termasuk "restricted", perlu Pub/Sub, `watch` harus diperbarui minimal tiap 7 hari, dan notifikasinya hanya bilang "ada perubahan" sehingga masih harus memanggil `history.list`. Terlalu banyak bagian bergerak untuk satu pengguna.

Cara A dan B masuk lewat fungsi yang sama di aplikasi. A lewat handler `email()`, B dan C lewat endpoint `POST /webhooks/email`. Jadi "opsional 2" yang kamu minta terpenuhi tanpa menulis dua sistem.

## 4. Arsitektur

```mermaid
flowchart LR
  bank[Bank / e-wallet] -->|email transaksi| gmail[Gmail kamu]
  gmail -->|filter: teruskan otomatis| cf[Alamat ingest di domainmu]
  cf -->|handler email| ingest
  gas[Apps Script, cadangan] -->|POST /webhooks/email| ingest
  subgraph Worker [Satu Cloudflare Worker]
    ingest[1. Simpan email mentah] --> parse[2. Pilih parser, ekstrak]
    parse --> store[3. Simpan transaksi]
    web[Halaman web]
  end
  store --> db[(D1 / SQLite)]
  ingest --> db
  web --> db
  kamu[Kamu di browser] --> web
```

Alurnya tiga langkah, urutannya penting:

1. **Simpan mentah dulu.** Email disimpan utuh sebelum diapa-apakan. Kalau parser salah, data asli tidak hilang dan bisa di-parse ulang.
2. **Parse.** Tiap bank punya satu file parser. Parser menerima email, mengembalikan transaksi atau `null`.
3. **Simpan transaksi.** Yang berhasil di-parse berstatus `perlu_ditinjau` sampai kamu konfirmasi. Yang gagal tetap terlihat di layar, tidak hilang diam-diam.

### Stack yang disarankan

| Bagian | Pilihan | Alasan |
|---|---|---|
| Runtime | Cloudflare Workers | Handler email dan HTTP hidup di satu deploy. |
| Framework | Hono, HTML dirender di server (`hono/jsx`) | Satu bahasa, tanpa build frontend terpisah, sedikit file. |
| Database | D1 (SQLite) | Cukup untuk satu orang, bisa diekspor jadi satu file. |
| Parser email (MIME) | `postal-mime` | Dipakai luas di Workers. |
| Login | Cloudflare Access | Nol kode auth. Untuk data keuangan, lebih aman tidak menulis login sendiri. |
| Tes | Vitest + contoh email asli yang sudah disamarkan | Parser adalah bagian yang paling sering rusak. |

Ini usulan, bukan keharusan. Kalau kamu sudah nyaman dengan stack lain (Laravel, Next.js, Go), pakai itu dan gunakan cara B atau C untuk ingest. Arsitektur tiga langkah di atas tetap berlaku.

Batas yang perlu diketahui: Workers paket gratis memberi 10 ms CPU per request. Mem-parse email HTML yang besar bisa melewatinya. Kalau itu terjadi, pilihannya pindah ke paket berbayar (USD 5 per bulan) atau menyederhanakan parsing. Ukur dulu di fase 1, jangan diantisipasi sekarang.

### Model data

Tiga tabel untuk memulai:

```
email_mentah
  id, message_id (unik), diterima_pada, pengirim, subjek,
  isi_teks, isi_html, status (baru | terparse | gagal | diabaikan), pesan_error

transaksi
  id, email_mentah_id, terjadi_pada (UTC), jumlah (integer, rupiah),
  arah (keluar | masuk), merchant, akun, kategori_id,
  status (perlu_ditinjau | dikonfirmasi), catatan, kunci_dedup (unik)

kategori
  id, nama
```

Tiga aturan data:

- Uang disimpan sebagai integer rupiah, tidak pernah float.
- Waktu disimpan UTC, ditampilkan WIB.
- `message_id` dan `kunci_dedup` unik, supaya email yang terkirim dua kali tidak jadi dua transaksi (lihat "idempotensi" di glosarium).

### Keamanan

- Alamat ingest dirahasiakan dan acak (bukan `transaksi@domainmu`).
- Handler email hanya menerima email yang diteruskan dari alamat Gmail-mu.
- Endpoint webhook memeriksa secret di header. Tanpa secret, tolak dengan 401.
- Halaman web di belakang Cloudflare Access.
- Contoh email untuk tes disamarkan dulu sebelum masuk git (nomor rekening, nama, saldo).

## 5. Layar

Tiap layar dibangun dari satu keputusan yang kamu ambil di situ, bukan dari kerangka dashboard umum.

| Layar | Keputusan pengguna | Isi utama |
|---|---|---|
| Tinjau | "Transaksi ini benar atau tidak?" | Antrean transaksi `perlu_ditinjau` dan email yang gagal di-parse. Ini layar pembuka. |
| Transaksi | "Ke mana uang saya pergi?" | Daftar per hari, filter bulan dan kategori, edit di tempat. |
| Bulan ini | "Saya masih aman bulan ini?" | Total keluar, rincian per kategori. Tanpa grafik sampai ada pertanyaan yang grafik jawab lebih baik daripada angka. |
| Sumber | "Sistemnya masih jalan?" | Email terakhir diterima kapan, parser mana yang gagal, tombol parse ulang. |

Tiap layar punya tiga keadaan yang ditulis jelas: kosong (kenapa kosong dan apa langkah berikutnya), memuat, dan gagal (apa yang gagal dan harus bagaimana).

Arah visual belum ada. Lihat `03-pedoman-desain.md` bagian "Arah desain".

## 6. Tahapan

Tiap fase menghasilkan sesuatu yang jalan dan bisa dicoba. Jangan mulai fase berikutnya sebelum fase sekarang dipakai dengan data asli.

| Fase | Hasil | Yang dipelajari |
|---|---|---|
| 0. Persiapan (kamu, manual) | Daftar bank, contoh email, domain, `DESIGN.md` | Memahami data sebelum merancang |
| 1. Jalur ingest | Email yang diteruskan dari Gmail muncul di satu halaman daftar email mentah | Email routing, webhook, MIME, deploy Worker, D1 |
| 2. Satu parser | Satu bank ter-parse jadi transaksi, dengan tes | Regex, fixture test, idempotensi |
| 3. Layar inti | Tinjau, Transaksi, Bulan ini | HTML server-side, aksesibilitas, state kosong/gagal |
| 4. Perluasan | Parser bank lain, aturan kategori otomatis, ekspor CSV | Prinsip open-closed dalam praktik |
| 5. Opsional | Server MCP, sumber notifikasi Android, fallback LLM | MCP, tool calling |

Fase 1 sengaja tidak punya parser. Tujuannya membuktikan satu jalur dari ujung ke ujung dulu (lihat "walking skeleton" di glosarium).

## 7. Yang sengaja tidak dibuat

- Multi-pengguna, registrasi, peran.
- Anggaran, tujuan menabung, investasi.
- Double-entry accounting.
- Queue, microservice, event bus. Satu Worker dan satu database cukup.
- Kategorisasi dengan AI di fase awal. Aturan "merchant mengandung X maka kategori Y" lebih murah dan bisa kamu debug sendiri.

Kalau salah satu dibutuhkan nanti, catat alasannya di `jurnal.md` sebelum membuatnya.

## 8. Kalau email saja tidak cukup

Karena aplikasi sudah punya endpoint webhook, sumber lain tinggal mengirim ke sana:

- **Notifikasi Android tanpa membuat aplikasi.** Aplikasi otomasi seperti MacroDroid atau Tasker bisa memicu aksi saat notifikasi dari aplikasi tertentu muncul, lalu mengirim isinya lewat HTTP ke webhook. Parser notifikasi ditulis seperti parser email.
- **iOS.** Tidak ada jalur resmi untuk membaca notifikasi aplikasi lain. Pilihan realistis: input manual cepat lewat Shortcuts yang memanggil webhook.
- **Mutasi rekening.** Unggah CSV atau PDF mutasi sebulan sekali untuk menambal yang terlewat.

Semua ini fase 5. Jangan dikerjakan sebelum data di fase 0 menunjukkan memang perlu.

## 9. Keputusan yang masih terbuka

1. Stack: pakai usulan (Workers + Hono + D1) atau stack yang sudah kamu kuasai?
2. Punya domain yang bisa dikelola di Cloudflare? Kalau tidak, mulai dari cara B.
3. Bank dan e-wallet mana yang jadi parser pertama? Pilih yang emailnya paling banyak.
4. Arah visual (lihat pedoman desain).
5. Bahasa antarmuka: Indonesia saja, atau dua bahasa?

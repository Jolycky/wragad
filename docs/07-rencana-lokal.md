# Rencana: versi lokal, fitur platform, dan tumpukan teknologi

Catatan 18 Desember 2026, kedua: pembaca AI dan layar Tinjau dibuat sebelum parser aturan, atas keputusan pemilik. Rinciannya di [dokumen 15](15-spesifikasi-tinjau-ai.md).

Catatan 18 Desember 2026: langkah 7 (penarik IMAP) sudah ditulis dan dicoba dengan server tiruan, syaratnya ada di [dokumen 14](14-spesifikasi-sinkron.md). Langkah 6 (app password) masih bagian pemilik. Pemilik juga memutuskan Gmail dibaca lewat dua jalan, OAuth dengan izin baca saja dan IMAP dengan app password. Dokumen ini ditulis saat hanya IMAP yang direncanakan dan belum ditulis ulang. Keputusan dan alasannya ada di [dokumen 13](13-cerita-pengguna.md).

Status: disetujui 6 Desember 2026. Fase 1 langkah 2 sampai 5 selesai dan diuji. Langkah 7 (penarik IMAP) sudah ditulis, belum dicoba dengan Gmail. Berikutnya langkah 6 (app password, bagian pemilik), lalu mencoba langkah 7 dengan akun itu.

Dokumen ini menggantikan langkah 8 sampai 13 di `06-rencana-fase-1.md` dan daftar fase di `01-rancangan.md` bagian 6.

## 1. Arah

Wragad jalan di komputer pemakainya lewat Docker, dan dibuka sebagai proyek open source berlisensi AGPL-3.0. Orang lain harus bisa memakainya dengan satu perintah, tanpa akun Cloudflare dan tanpa membeli domain.

Cloudflare tetap didukung sebagai cara jalan kedua, karena kodenya sudah ada dan pemilik masih memakainya untuk keperluan pribadi.

| | Docker (utama) | Cloudflare (kedua) |
|---|---|---|
| Email masuk | Ditarik dari Gmail lewat IMAP | Didorong lewat Email Routing |
| Database | Satu berkas SQLite | D1 |
| Pengaman halaman | Port hanya untuk `127.0.0.1` | Cloudflare Access |
| Diuji oleh | CI dan pemilik | Pemilik saja |
| Butuh | Docker | Akun Cloudflare dan domain |

## 2. Fitur platform

| Fitur | Isi | Fase |
|---|---|---|
| Pipa email | Tarik atau terima email, simpan mentah, tampilkan | 1 |
| Mesin aturan | Mengurai email bank berformat tetap. Gratis dan bisa diuji | 2 |
| Input manual | Formulir untuk tunai dan dompet tanpa email | 2 |
| Tinjau | Email yang gagal diurai atau hasil tebakan, untuk diperiksa manusia | 3 |
| Pengaturan sumber | Domain pengirim dan kata kunci subjek bisa diubah dari halaman web | 3 |
| Ekstraksi dengan AI | Pilihan. Hanya untuk email yang gagal diurai aturan | 4 |
| Server MCP | Claude atau klien MCP lain bisa bertanya dan mencatat transaksi | 5 |

Satu fase satu waktu. Tiap fase punya rencana sendiri yang disetujui sebelum dikerjakan.

## 3. Pengaturan: dua tempat, dua jenis

Pengaturan dipisah menurut siapa yang mengubahnya dan seberapa berbahaya kalau bocor.

| | Environment (`.env`) | Pengaturan sumber (database) |
|---|---|---|
| Isi | Rahasia dan hal yang menyangkut cara aplikasi dijalankan | Aturan mengenali email |
| Contoh | App password Gmail, secret webhook, port, lokasi database, jeda penarikan, alamat dan kunci penyedia AI, token MCP | Nama penyedia, domain pengirim, kata kunci subjek yang diterima dan ditolak, aktif atau tidak |
| Diubah lewat | Berkas, lalu jalankan ulang | Halaman "Sumber", langsung berlaku |
| Tampil di halaman web | Tidak pernah | Ya |
| Masuk cadangan database | Tidak | Ya |

Rahasia tidak pernah disimpan di database dan tidak pernah bisa diubah dari halaman web. Kalau halaman web suatu saat bocor, yang terlihat hanya aturan, bukan kunci.

### Bawaan

Aplikasi datang dengan daftar penyedia bawaan dalam satu berkas data, `src/providers/defaults.ts`. Saat database masih kosong, daftar itu disalin ke tabel. Setelah itu pemakai bebas mengubah, dan ada tombol untuk kembali ke bawaan.

| Penyedia | Domain pengirim | Bawaan aktif | Catatan |
|---|---|---|---|
| SeaBank | `seabank.co.id` | Ya | Parser pertama |
| Jago | `jago.com` | Ya | Label berbahasa Inggris |
| BNI (wondr) | `bni.co.id` | Ya | |
| Mandiri (Livin) | `bankmandiri.co.id` | Ya | "Tidak Berhasil" ditolak lewat subjek |
| OVO | `ovo.co.id` | Ya | `ovo.id` berisi promo, tidak dimasukkan |
| ShopeePay | `shopee.com` | Tidak | Nominal hanya ada di lampiran PDF |
| GoPay | `go-pay.co.id` | Tidak | Hanya ringkasan bulanan dan promo |
| DANA | tidak ada | Tidak | Tidak mengirim email. Dicatat manual |
| BCA, BRI | belum dicek | Tidak | Pemilik tidak memakainya, formatnya belum dilihat |

### Batas yang jujur

Mengubah domain dan kata kunci dari halaman web menentukan email mana yang diterima. Itu belum cukup untuk membaca nominalnya. Penyedia yang ditambahkan pemakai sendiri diurai oleh mesin umum (pasangan label dan nilai), dan kalau gagal oleh AI bila dinyalakan. Hasilnya selalu masuk Tinjau. Parser yang teliti untuk bank baru tetap berupa kontribusi kode dengan fixture dan tes.

## 4. AI dan MCP

**AI.** Mati secara bawaan. Dinyalakan dengan tiga variabel di `.env`: alamat, kunci, dan nama model. Bentuk yang diusulkan adalah API yang kompatibel dengan OpenAI, karena dengan satu bentuk itu pemakai bisa memilih model lokal lewat Ollama atau penyedia berbayar. Kalau variabelnya kosong, aplikasi jalan penuh tanpa AI. Detail API dicek dari dokumentasi saat fase 4 direncanakan.

**MCP.** Wragad menyediakan server MCP di alamat yang sama dengan halaman web, dijaga token dari `.env`. Alat yang diusulkan: daftar transaksi, ringkasan bulan, antrean Tinjau, dan tambah transaksi. Dengan alat terakhir itu, input manual bisa dilakukan lewat percakapan dengan Claude. Butuh satu dependensi, dipilih saat fase 5 direncanakan.

## 5. Kenapa tumpukan ini

| Pilihan | Alasan | Yang ditolak dan kenapa |
|---|---|---|
| TypeScript | Kesalahan bentuk data tertangkap sebelum jalan. Penting untuk data uang | JavaScript polos: salah ketik nama kolom baru ketahuan saat jalan |
| Node 26 | Sudah terpasang di laptop pemilik, dan punya modul SQLite serta pelari tes bawaan | Bun, Deno: alat baru untuk dipelajari tanpa keuntungan di sini |
| Hono | Jalan di Node dan di Cloudflare Workers tanpa diubah, jadi dua cara jalan memakai rute yang sama. Kecil | Express: tidak jalan di Workers. Next.js: terlalu besar untuk empat layar |
| HTML dari server (`hono/jsx`) | Tidak ada langkah build untuk tampilan, tidak ada state di browser, halaman tetap jalan tanpa JavaScript | React di browser: menambah bundler dan lapisan API untuk aplikasi satu pemakai |
| SQLite | Satu berkas. Cadangan berarti menyalin berkas itu. D1 juga SQLite, jadi SQL yang sama jalan di dua tempat | PostgreSQL: butuh container kedua dan perawatan untuk data satu orang |
| SQL ditulis tangan | Query-nya sedikit dan bisa dibaca apa adanya | ORM: lapisan tambahan yang harus dipelajari dan dirawat |
| `postal-mime` | Sudah dipakai dan diuji. Jalan di Node dan Workers | |
| `imapflow` (baru) | Klien IMAP untuk menarik email. Dicek lagi saat mengerjakan | Gmail API: butuh proyek Google Cloud dan OAuth per pemakai |
| `@hono/node-server` (baru) | Penghubung resmi Hono ke Node | |
| Docker Compose | Satu perintah, hasil sama di komputer siapa pun | Skrip pasang sendiri per sistem operasi |
| `tsc` untuk kompilasi | Sudah terpasang | Bundler: belum ada yang perlu dibundel |
| Pelari tes bawaan Node | Tanpa dependensi. Parser adalah fungsi murni, jadi tesnya sederhana | Vitest: baru dipertimbangkan kalau yang bawaan terasa kurang |
| GitHub Actions | Gratis untuk repo publik dan menyatu dengan pull request | |
| AGPL-3.0 | Keputusan pemilik. Siapa pun yang menjalankan versi ubahan sebagai layanan wajib membuka kodenya | MIT: membolehkan versi tertutup |

## 6. Menjaga SOLID tanpa berlebihan

Antarmuka hanya dibuat di tempat yang benar-benar punya lebih dari satu implementasi. Ada tiga:

| Antarmuka | Implementasi | Kenapa perlu |
|---|---|---|
| Penyimpanan | SQLite, D1 | Dua cara jalan |
| Sumber email | Tarik IMAP, handler email Cloudflare, webhook | Semuanya berakhir di fungsi `ingest` yang sama |
| Pengurai | Aturan, AI | AI bisa dimatikan tanpa mengubah yang lain |

Yang sengaja tidak dibuat: sistem plugin, wadah dependency injection, antrean pesan, banyak pemakai, dan API terpisah untuk tampilan. Parser tetap fungsi murni yang menerima email dan aturan, lalu mengembalikan transaksi atau `null`.

## 7. Fase 1 versi lokal: urutan kerja

| # | Langkah | Siapa |
|---|---|---|
| 1 | Setujui dokumen ini dan dua dependensi baru | Kamu |
| 2 | Pindahkan berkas ke folder proyek, `git init`, commit pertama | Kamu, Claude membantu |
| 3 | Antarmuka penyimpanan dengan dua implementasi (SQLite dan D1), dan pelari migrasi untuk SQLite | Claude |
| 4 | Pisahkan pintu masuk: satu berkas untuk Node, satu untuk Workers. Rute Hono dipakai keduanya | Claude |
| 5 | `Dockerfile`, `compose.yaml`, `.env.example`. Dicoba dengan `docker compose up` | Claude |
| 6 | Buat app password Gmail dan isi `.env` | Kamu |
| 7 | Penarik IMAP dalam mode baca saja. Tarik email SeaBank, lihat muncul di halaman | Claude, kamu yang menjalankan |
| 8 | README: cara pasang untuk orang yang baru datang | Claude |
| 9 | Isi jurnal | Kamu dan Claude |

### Selesai kalau

1. Dari folder yang baru di-clone, `docker compose up` menjalankan aplikasi tanpa memasang apa pun selain Docker.
2. Email SeaBank yang masuk ke Gmail muncul di halaman daftar tanpa disentuh.
3. Menjalankan ulang container tidak menghilangkan data dan tidak menggandakan email.
4. Halaman tidak bisa dibuka dari perangkat lain di jaringan yang sama.
5. Email di Gmail tetap berstatus belum dibaca setelah ditarik.
6. `npm run typecheck` tetap lolos untuk kedua pintu masuk.

## 8. Risiko yang perlu kamu tahu

- **App password membuka seluruh kotak surat**, bukan hanya email bank, dan tersimpan sebagai teks di `.env`. Pengamannya: berkas itu tidak masuk git, aplikasi hanya membaca, dan app password bisa dicabut dari akun Google kapan saja.
- **Dua cara jalan berarti dua tempat yang bisa rusak.** Cloudflare tidak diuji CI. Kalau suatu saat merawatnya terasa berat, ia yang dilepas lebih dulu.
- **AI berbayar mengirim isi email bank ke pihak ketiga.** Karena itu ia mati secara bawaan, dan model lokal didukung.

## 9. Yang belum pasti, dicek saat mengerjakan

- Cara `imapflow` mencari berdasarkan domain pengirim di Gmail, dan cara mengingat email terakhir yang sudah ditarik.
- Apakah `postal-mime` berperilaku sama di Node seperti di Workers. Baru terjawab saat penarik IMAP dibuat.
- Jalur Cloudflare belum pernah menerima satu email pun di produksi. Panduan pasangnya ditulis setelah itu terbukti. Sampai saat itu langkahnya ada di `06-rencana-fase-1.md` langkah 8 sampai 13.

## 10. Yang terjawab saat mengerjakan langkah 3 sampai 5

- `node:sqlite` di Node 26 jalan tanpa peringatan eksperimental, jadi tidak perlu dependensi untuk SQLite.
- Tipe untuk Node butuh satu alat pengembangan tambahan, `@types/node`. Ia tidak ikut ke image.
- `crypto.subtle.timingSafeEqual` hanya ada di Workers. Pembandingan secret sekarang ditulis tangan di atas dua hash yang sama panjang, supaya satu kode jalan di dua tempat.
- `wrangler types` tidak membuat tipe untuk secret kalau `.dev.vars` tidak ada, dan di CI berkas itu memang tidak ada. Karena itu `worker.ts` menulis sendiri bentuk binding-nya.
- Ukuran image 389 MB. Sebagian besar adalah image dasar `node:26-slim`. Belum dikecilkan.

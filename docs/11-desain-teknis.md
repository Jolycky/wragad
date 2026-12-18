# Dokumen desain teknis

Status: 18 Desember 2026. Menggambarkan sistem yang sudah ada kodenya di `main`. Yang masih rencana ditandai (rencana) dan rinciannya ada di `07-rencana-lokal.md`.

Dokumen ini untuk orang yang akan membaca atau mengubah kodenya. Ia menjawab: sistemnya terdiri dari apa, data mengalir ke mana, dan kenapa dibuat begitu.

## 1. Ringkasan

Wragad menerima email transaksi, menyimpannya utuh, lalu menampilkannya di halaman web. Mengurai email menjadi transaksi belum ada (rencana, fase 2).

Satu proses Node, satu berkas SQLite, satu pemakai. Kode yang sama juga bisa jalan di Cloudflare Workers dengan D1.

| Hal | Nilai |
|---|---|
| Bahasa | TypeScript, dijalankan Node 26 |
| Kerangka web | Hono, HTML dirender di server dengan `hono/jsx` |
| Database | SQLite lewat `node:sqlite`, atau D1 di Cloudflare |
| Dependensi saat jalan | `hono`, `@hono/node-server`, `postal-mime`, lalu `@modelcontextprotocol/sdk` dan `zod` untuk pintu MCP, dan `imapflow` untuk penarik Gmail (ketiganya hanya dimuat di jalur Node) |
| JavaScript di browser | Tidak ada |
| Uji | 166, dengan pelari tes bawaan Node |

## 2. Tujuan dan bukan tujuan

**Tujuan**

- Email yang masuk tidak pernah hilang, walau nanti parsernya salah.
- Email yang sama masuk dua kali tetap satu baris.
- Bisa dijalankan orang lain dengan satu perintah Docker.
- Kodenya bisa dibaca habis dan dirawat satu orang.

**Bukan tujuan**

- Banyak pemakai, login, atau peran.
- Antrean pesan, layanan terpisah, atau API khusus untuk tampilan.
- Aman dibuka ke internet. Aplikasi ini tidak punya login dan hanya untuk `127.0.0.1`.

## 3. Susunan

```mermaid
flowchart LR
    subgraph masuk[Pintu masuk]
        node[node.ts: Docker dan laptop]
        worker[worker.ts: Cloudflare]
    end
    subgraph inti[Inti, tidak tahu ia jalan di mana]
        app[app.ts: rute dan penjaga]
        ingest[ingest.ts: periksa dan simpan]
        web[web.tsx: halaman]
        metrics[metrics.ts: hitungan]
        sync[sync.ts: menarik email]
        ai[ai.ts: pembaca AI]
    end
    subgraph simpan[Penyimpanan]
        store[store.ts: bentuk dan SQL]
        sqlite[store-sqlite.ts]
        d1[store-d1.ts]
    end
    node --> app
    worker --> app
    worker --> ingest
    node --> sync
    node --> ai
    app --> ai
    ai --> store
    sync --> ingest
    app --> ingest
    app --> web
    app --> metrics
    ingest --> store
    app --> store
    store --- sqlite
    store --- d1
```

Aturan yang menjaga susunan ini: inti tidak membaca `process.env` dan tidak tahu database mana yang dipakai. Pintu masuk yang membaca pengaturan, membuka penyimpanan, lalu menyerahkannya ke `createApp` sebagai `Deps`.

| Berkas | Tugas | Tidak boleh |
|---|---|---|
| `src/node.ts` | Baca environment, buka SQLite, jalankan server, tangani SIGTERM | Berisi aturan bisnis |
| `src/worker.ts` | Pintu `fetch` dan `email` untuk Workers, mengurai MIME | Dipakai di jalur Docker |
| `src/app.ts` | Rute, pemeriksaan host, header keamanan, batas ukuran, secret, halaman error | Menyentuh SQL |
| `src/ingest.ts` | Memeriksa bentuk email, memotong kolom, menyimpan | Tahu soal HTTP |
| `src/store.ts` | Tipe `Store`, semua SQL, dan satu implementasinya di atas tipe `Db` | Tahu database mana yang jalan |
| `src/store-sqlite.ts` | Penghubung `Db` untuk SQLite dan pelari migrasi | Berisi SQL aplikasi |
| `src/store-d1.ts` | Penghubung `Db` untuk D1 | Berisi SQL aplikasi |
| `src/web.tsx` | Kerangka halaman, lembar gaya, halaman email | Mengambil data sendiri |
| `src/web-transaksi.tsx` | Halaman Transaksi, formulir, ringkasan bulan | Mengambil data sendiri |
| `src/routes-transaksi.ts` | Rute transaksi dan ringkasan bulan | Menyentuh SQL |
| `src/providers.ts` | Penyedia bawaan, `classify`, dan pemeriksa formulir penyedia | Menyentuh jaringan |
| `src/mcp.ts` | Server MCP dan lima alatnya. Satu-satunya berkas yang memuat SDK MCP | Memanggil model AI apa pun |
| `src/sync.ts` | Mengatur satu penarikan: memilih email yang belum tersimpan, mengunduh, menyerahkan ke `ingest`, mencatat hasilnya | Tahu soal IMAP |
| `src/imap.ts` | Sesi IMAP baca saja. Satu-satunya berkas yang memuat `imapflow` | Menulis apa pun ke kotak surat |
| `src/ai.ts` | Perintah ke model, pemeriksaan jawabannya lewat aturan formulir, mencatat hasilnya sebagai transaksi Perlu dicek | Menandai email gagal karena model tidak bisa dihubungi |
| `src/routes-tinjau.ts`, `src/web-tinjau.tsx` | Rute dan halaman layar Tinjau, tombol baca, tombol Benar | Menyentuh SQL |
| `src/routes-pengaturan.ts`, `src/web-pengaturan.tsx` | Rute dan halaman Sumber serta Pengaturan | Menyimpan rahasia |
| `src/transaksi-form.ts` | Memeriksa isi formulir. Fungsi murni | Menyentuh database |
| `src/money.ts`, `src/waktu.ts` | Membaca dan menulis rupiah, mengubah WIB ke UTC, rentang bulan | Bergantung pada jam komputer |
| `src/metrics.ts` | Hitungan di memori, format teks Prometheus | Menyimpan isi email |

## 4. Data

Lima tabel. `email_mentah` dibuat oleh `migrations/0001_email_mentah.sql`, `transaksi` dan `kategori` oleh `migrations/0002_transaksi.sql`, `penyedia` dan `pengaturan` oleh `migrations/0003_penyedia_pengaturan.sql`. Kolom `catatan_baca` ditambahkan oleh `migrations/0004_catatan_baca.sql`.

**email_mentah**

| Kolom | Jenis | Isi |
|---|---|---|
| `id` | integer, kunci utama | |
| `message_id` | teks, unik | Kunci idempotensi |
| `diterima_pada` | teks | UTC, ISO 8601 |
| `pengirim` | teks | Dari header From |
| `pengirim_amplop` | teks, boleh kosong | Pengirim di tingkat SMTP |
| `subjek` | teks, boleh kosong | |
| `isi_teks`, `isi_html` | teks, boleh kosong | Dikosongkan kalau gabungannya di atas 1.000.000 karakter |
| `header_json` | teks, boleh kosong | Dikosongkan kalau di atas 100.000 karakter |
| `ukuran` | integer | Jumlah karakter isi |
| `status` | teks, bawaan `baru` | `baru` atau `diabaikan`, ditentukan aturan penyedia saat email masuk. `terparse` dan `gagal` dipakai mulai ada pembaca isi email |
| `catatan_baca` | teks, boleh kosong | Kenapa statusnya begitu: alasan gagal dibaca, alasan AI menilainya bukan transaksi, atau siapa yang membacanya. Kosong untuk email yang belum pernah dibaca |

**transaksi**

| Kolom | Jenis | Isi |
|---|---|---|
| `id` | integer, kunci utama | |
| `email_mentah_id` | integer, boleh kosong | Email asalnya. Kosong untuk yang dicatat manual |
| `terjadi_pada` | teks | UTC, ISO 8601 |
| `jumlah` | integer, di atas nol | Rupiah bulat, selalu positif |
| `arah` | teks | `keluar` atau `masuk` |
| `merchant` | teks | Tempat atau orangnya |
| `akun` | teks, boleh kosong | Dibayar dengan apa |
| `kategori_id` | integer, boleh kosong | Menunjuk ke `kategori` |
| `status` | teks, bawaan `dikonfirmasi` | `perlu_ditinjau` dipakai nanti oleh parser |
| `catatan` | teks, boleh kosong | |
| `sumber` | teks | `manual`, `mcp`, atau `email` |
| `kunci_dedup` | teks, unik, boleh kosong | Mencegah transaksi yang sama tercatat dua kali |
| `dibuat_pada` | teks | UTC |
| `dihapus_pada` | teks, boleh kosong | Terisi berarti dihapus dan masih bisa dipulihkan |

`kategori` hanya berisi `id` dan `nama` yang unik.

**penyedia**

| Kolom | Jenis | Isi |
|---|---|---|
| `id` | integer, kunci utama | |
| `nama` | teks | Nama bank atau dompet |
| `domain` | teks, unik | Domain pengirim, huruf kecil. Subdomainnya ikut dikenali |
| `kata_terima` | teks | Dipisah koma. Kosong berarti semua subjek diterima |
| `kata_tolak` | teks | Dipisah koma |
| `aktif` | integer 0 atau 1 | |

`pengaturan` berisi pasangan `kunci` dan `nilai`: nama tampilan, dan tanda bahwa penyedia bawaan sudah pernah dipasang. Rahasia tidak pernah masuk ke tabel ini.

Saat email masuk, `classify` di `src/providers.ts` memberi status `baru` kalau pengirimnya penyedia yang aktif dan subjeknya lolos, selain itu `diabaikan`. Email yang diabaikan tetap disimpan utuh, jadi aturan yang salah tidak menghilangkan data.

Batasan `CHECK` dan kunci asing ditaruh di database, bukan hanya di formulir, supaya pintu lain seperti MCP tidak bisa memasukkan data yang salah bentuk.

Aturan data:

- Waktu disimpan UTC dan ditampilkan WIB.
- Uang disimpan sebagai integer rupiah. `src/money.ts` menolak koma dan pecahan saat membaca ketikan orang.
- Skema hanya berubah lewat berkas baru di `migrations/`. Di SQLite tiap berkas jalan dalam satu transaksi dan dicatat di tabel `_migrasi`. Di D1 migrasi dijalankan `wrangler`.

## 5. Antarmuka

| Rute | Isi | Penjaga |
|---|---|---|
| `GET /` | Daftar 50 email terbaru, dikelompokkan per hari, dengan kabar penarikan terakhir | Host |
| `POST /sinkron` | Menarik email dari Gmail sekarang. Hanya di jalur Node, dan hanya ada kalau akun Gmail diisi | Host, asal formulir |
| `GET /email/:id` | Rincian satu email | Host |
| `GET /sehat` | Teks `hidup` | Host |
| `GET /metrics` | Hitungan untuk Prometheus. Hanya di jalur Node | Host |
| `POST /webhooks/email` | Menerima satu email sebagai JSON | Host, batas 5 MB, secret |
| `GET /transaksi?bulan=` | Daftar transaksi satu bulan WIB | Host |
| `GET /transaksi/baru`, `POST /transaksi` | Formulir catat dan penyimpanannya | Host, asal formulir, batas 20 KB |
| `GET /transaksi/:id`, `POST /transaksi/:id` | Formulir ubah dan penyimpanannya | Sama |
| `POST /transaksi/:id/hapus`, `/pulihkan` | Menandai dihapus dan mengembalikannya | Sama |
| `GET /bulan?bulan=` | Jumlah keluar dan masuk, rincian per kategori | Host |
| `GET /sumber`, `GET /sumber/baru`, `GET /sumber/:id` | Daftar penyedia, hitungan email per status, formulirnya | Host |
| `POST /sumber`, `POST /sumber/:id`, `POST /sumber/bawaan` | Menambah, mengubah, dan memasang lagi penyedia bawaan | Host, asal formulir, batas 20 KB |
| `GET /pengaturan` | Nama tampilan dan daftar kategori | Host |
| `POST /mcp` | Pintu MCP untuk klien AI: lima alat untuk membaca dan mencatat. Hanya di jalur Node, dan hanya ada kalau `MCP_TOKEN` diisi | Host, batas 1 MB, token |
| `POST /pengaturan/nama`, `/pengaturan/kategori`, `/pengaturan/kategori/:id` | Menyimpan nama, menambah kategori, mengganti namanya | Host, asal formulir, batas 20 KB |

"Host" berarti nama di header Host harus `localhost`, `127.0.0.1`, `[::1]`, atau yang didaftarkan di `ALLOWED_HOSTS`.

**Kontrak webhook**

Permintaan: header `Authorization: Bearer <WEBHOOK_SECRET>` dan badan JSON.

| Kolom | Wajib | Catatan |
|---|---|---|
| `messageId` | Ya | Dipotong ke 1000 karakter |
| `from` | Ya | Dipotong ke 1000 karakter |
| `envelopeFrom`, `subject` | Tidak | Teks |
| `text`, `html` | Tidak | Teks |
| `headers` | Tidak | Objek berisi teks saja |

| Jawaban | Arti |
|---|---|
| 200 `{"status":"baru"}` | Tersimpan |
| 200 `{"status":"ganda"}` | Sudah pernah masuk, tidak disimpan lagi |
| 400 | Bentuk JSON salah |
| 401 | Secret salah, kosong, atau belum dipasang di server |
| 413 | Badan di atas 5 MB |
| 500 | Gagal menyimpan. Rinciannya hanya di log |

## 6. Alur email masuk

```mermaid
sequenceDiagram
    participant P as Pengirim
    participant A as app.ts
    participant I as ingest.ts
    participant S as Store
    P->>A: POST /webhooks/email
    A->>A: periksa host, ukuran, secret
    A->>I: parseIncoming(badan)
    I-->>A: email atau null
    A->>I: ingest(store, email)
    I->>I: potong kolom, buang isi yang terlalu besar
    I->>S: saveEmail
    S-->>I: true kalau baris baru
    I-->>A: baru atau ganda
    A->>A: hitung di metrics
    A-->>P: 200 dengan status
```

Di Cloudflare ada jalur kedua: handler `email` di `worker.ts` mengurai MIME dengan `postal-mime` lalu memanggil `ingest` yang sama. Email tanpa Message-ID diberi sidik jari SHA-256 dari isinya supaya tetap idempoten.

## 7. Pengaturan

| Variabel | Bawaan | Guna |
|---|---|---|
| `NODE_ENV` | production | `development` menampilkan pesan error asli di halaman 500 |
| `HOST` | `127.0.0.1` | Alamat yang didengar |
| `PORT` | 8787 | |
| `DB_PATH` | `./data/wragad.db` | |
| `WEBHOOK_SECRET` | kosong | Kosong berarti webhook menolak semua |
| `ALLOWED_HOSTS` | kosong | Nama host tambahan, dipisah koma |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD` | kosong | Akun untuk menarik email. Salah satu kosong berarti penarik tidak jalan |
| `IMAP_HOST`, `IMAP_PORT` | `imap.gmail.com`, 993 | Server surat. Selalu lewat TLS |
| `SYNC_INTERVAL_MINUTES` | 15 | Jeda penarikan otomatis. 0 berarti hanya lewat tombol |
| `SYNC_SINCE_DAYS` | 30 | Seberapa jauh ke belakang email dicari |
| `MCP_TOKEN` | kosong | Token pintu MCP, paling pendek 32 huruf |
| `AI_BASE_URL`, `AI_MODEL` | kosong | Alamat chat completions dan nama model. Salah satu kosong berarti pembaca AI mati |
| `AI_API_KEY` | kosong | Kunci penyedia awan. Boleh kosong untuk Ollama |
| `GRAFANA_ADMIN_PASSWORD` | kosong | Hanya untuk tumpukan pemantauan |

Di Docker, `compose.yaml` menetapkan `NODE_ENV`, `HOST`, `PORT`, dan `DB_PATH` sendiri, jadi isi `.env` untuk keempatnya hanya berlaku di `npm run dev`.

## 8. Keamanan

Model ancamannya: aplikasi tanpa login di komputer pemiliknya, berisi email keuangan.

| Ancaman | Penangkal | Di mana |
|---|---|---|
| Dibuka dari jaringan | Port diikat ke `127.0.0.1` | `compose.yaml`, `node.ts` |
| DNS rebinding | Nama host diperiksa | `app.ts` |
| Skrip di dalam isi email | Escaping bawaan JSX, lalu CSP `default-src 'none'` sebagai lapis kedua | `web.tsx`, `app.ts` |
| Halaman ditaruh di dalam bingkai situs lain | `frame-ancestors 'none'` | `app.ts` |
| Badan permintaan raksasa | Batas 5 MB sebelum dibaca, batas per kolom saat disimpan | `app.ts`, `ingest.ts` |
| Menebak secret lewat lama jawaban | Pembandingan lewat hash SHA-256 | `app.ts` |
| App password Gmail bocor | Hanya dibaca dari environment, tidak pernah masuk database, log, atau halaman. Kegagalan login disimpan sebagai jenisnya saja | `node.ts`, `sync.ts` |
| Penarik mengubah kotak surat | Kotak surat dibuka baca saja dan isi diambil tanpa menandai dibaca | `imap.ts` |
| Klien MCP tanpa izin membaca atau mencatat | Token dari `.env`, paling pendek 32 huruf, dibandingkan lewat SHA-256. Tanpa token, pintunya tidak ada | `node.ts` (panjang token), `app.ts` (pembandingan) |
| Isi email memerintah klien AI (prompt injection) | Deskripsi alat `get_email` menyebut isi email sebagai data. Ini hanya anjuran bagi klien, bukan jaminan | `mcp.ts` |
| Isi email memerintah pembaca AI (prompt injection) | Tidak ditangkal di model. Hasil yang dinilai transaksi selalu berstatus Perlu dicek dan tidak dihitung sampai ditandai benar. Hasil "bukan transaksi" langsung diabaikan, jadi email transaksi yang disamarkan bisa terlewat, tetapi tetap tersimpan dengan catatannya. Pembacaan massal hanya mengambil email Belum diproses, yaitu dari penyedia aktif. Tombol "Baca dengan AI" di halaman satu email sengaja bisa membaca email apa pun yang belum Terbaca, termasuk yang diabaikan, karena pemilik yang memilihnya | `ai.ts`, `store.ts` |
| Isi email bocor ke penyedia awan | Pembaca AI mati secara bawaan. Ollama lokal didukung. Header dan Message-ID tidak dikirim. Alamat tujuan ditulis di log saat mulai | `node.ts`, `ai.ts` |
| Kunci API bocor | Hanya dibaca dari environment, hanya dikirim di header, tidak pernah ke log, database, atau halaman | `node.ts`, `ai.ts` |
| Formulir dikirim dari situs lain (CSRF) | Header Origin atau Sec-Fetch-Site harus dari aplikasi sendiri | `app.ts` |
| Rincian error bocor | Halaman 500 di production hanya berisi pesan umum | `app.ts` |
| Container dibobol | Pengguna bukan root, sistem berkas baca-saja, semua hak Linux dicabut | `Dockerfile`, `compose.yaml` |

Yang belum ditangkal:

- Jawaban 403 dari pemeriksaan host tidak membawa header keamanan, karena pemeriksaan itu jalan lebih dulu.

## 9. Pemantauan

Opsional, lewat `compose.pantau.yaml`: Prometheus mengambil `/metrics`, Alloy mengirim log container ke Loki, Grafana menampilkan keduanya. Rincian dan harga keamanannya ada di `09-pemantauan.md`.

Log aplikasi sekarang hanya baris mulai, migrasi, dan error. Isi email tidak pernah dicatat.

## 10. Pengujian

| Jenis | Jumlah | Cara |
|---|---|---|
| White box | 138 | Mengimpor dari `dist/`, penyimpanan tiruan di memori atau SQLite sementara |
| Black box | 28 | Menjalankan `node dist/node.js` di port acak, hanya lewat HTTP |

CI di GitHub Actions menjalankan lint, typecheck, build, dan uji di tiap pull request. Daftar kasus ada di `08-kasus-uji.md`. Tampilan diperiksa dengan tangan menurut `10-spesifikasi-tampilan.md`.

Yang tidak punya uji otomatis: `worker.ts`, `store-d1.ts`, image Docker, dan tampilan di browser.

## 11. Cara jalan

| | Development | Production |
|---|---|---|
| Perintah | `npm run dev` | `docker compose up --build` |
| Alamat | `http://localhost:8788` | `http://localhost:8787` |
| Database | `./data/wragad.db` | Volume `wragad-data` |
| Halaman error | Pesan asli | Pesan umum |

Image dibangun tiga tahap: kompilasi, dependensi tanpa alat pengembangan, lalu image jalan tanpa `npm`.

## 12. Keputusan dan harganya

| Keputusan | Alasan | Harga |
|---|---|---|
| Simpan email mentah sebelum mengurai | Parser pasti pernah salah. Data asli harus bisa diurai ulang | Database lebih besar |
| HTML dirender server, tanpa JavaScript | Satu bahasa, sedikit berkas, CSP bisa sangat ketat | Tiap aksi memuat ulang halaman |
| Satu `Store` di atas penghubung `Db` yang kecil | Logika penyimpanan ditulis sekali. Yang berbeda antara SQLite dan D1 hanya dua fungsi | SQL harus cocok untuk keduanya, dan jalur D1 tetap tanpa uji otomatis |
| Hapus dengan menandai, bukan membuang baris | Salah hapus bisa diurungkan tanpa JavaScript | Baris yang dihapus tetap ada di berkas database |
| `node:sqlite` bawaan, bukan pustaka | Nol dependensi native | Butuh Node 26 |
| `/metrics` tulisan tangan | Tiga angka tidak butuh pustaka | Tidak ada metrik proses Node |
| Pelari tes bawaan Node | Nol dependensi, uji ditulis dalam JavaScript biasa | Uji mengimpor dari `dist/`, jadi harus build dulu |
| Tanpa login | Satu pemakai di komputernya sendiri | Tidak boleh dibuka ke jaringan, dan pemeriksaan host menjadi wajib |
| Hitungan metrik di memori | Sederhana | Kembali ke nol tiap mulai ulang, tidak berlaku di Workers |
| Pembaca AI lewat `fetch` dengan bentuk chat completions, tanpa `response_format` dan `temperature` | Satu cara untuk empat penyedia, tanpa dependensi | Model tidak dipaksa menjawab JSON, jadi jawabannya dicari dan diperiksa sendiri. Jawaban bisa sedikit berbeda tiap kali |
| Hasil baca AI tidak dihitung sampai ditandai benar | Model bisa salah dan bisa ditipu isi email | Satu langkah tambahan untuk tiap transaksi dari email |

## 13. Batas yang diketahui

- Daftar hanya menampilkan 50 email terbaru. Belum ada halaman berikutnya.
- `/email/0x1` dianggap sama dengan `/email/1`, karena nomor dibaca dengan `Number()`.
- Batas "1 MB" untuk isi email sebenarnya dihitung dalam karakter, bukan byte. Untuk teks berhuruf Latin keduanya hampir sama, untuk huruf lain bisa berbeda sampai beberapa kali lipat.
- Loki tidak menghapus log lama.
- Jalur Cloudflare tidak diuji CI.
- Penarik Gmail baru dicoba terhadap server IMAP tiruan, belum terhadap Gmail yang sungguhan.
- Tombol tarik membuat halaman menunggu sampai penarikan selesai. Batas 100 email baru per penarikan dimaksudkan menjaganya tetap singkat, tetapi lamanya belum pernah diukur terhadap Gmail, dan daftar ringkasan yang dibaca lebih dulu tidak dibatasi.
- Pembaca AI baru dicoba dengan Ollama dan model `gemma2:2b`. Model itu menurut pada perintah sisipan di email karangan.
- Tombol baca membuat halaman menunggu sampai pembacaan selesai: paling banyak sepuluh email, dan tidak ada email baru yang diambil sesudah 90 detik. Satu permintaan dibatasi 60 detik, jadi paling lama sekitar dua setengah menit. Dengan model lokal kecil, sepuluh email sekitar sepuluh detik. Jawaban model di atas 1 MB tidak dibaca.
- Notebook pengenal email (`notebooks/`) tidak dijalankan CI, karena butuh Python dan data pribadi. Yang dijaga CI hanya bahwa notebook tidak menyimpan keluaran.
- Semua tampilan masih draf sampai `DESIGN.md` disetujui.

## 14. Yang berikutnya

Urutannya di `07-rencana-lokal.md`. Yang paling dekat:

1. Mencoba penarik terhadap Gmail yang sungguhan, setelah pemilik mengisi app password.
2. Parser pertama sebagai fungsi murni dengan fixture yang sudah disamarkan (rencana, fase 2).
3. Mencoba pembaca AI pada email bank asli, dengan model lokal yang lebih besar dan dengan satu penyedia awan kalau pemilik memilihnya.

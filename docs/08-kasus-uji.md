# Kasus uji

Daftar semua uji otomatis dan cara menjalankannya. Tiap kasus punya nomor yang sama dengan nama ujinya di kode.

## Dua jenis uji

**White box** (kotak putih): uji ditulis dengan melihat isi kode. Tujuannya tiap cabang `if` dilewati setidaknya sekali. Fungsi dipanggil langsung, dan penyimpanan diganti tiruan di memori kalau itu membuat ujinya lebih sederhana.

**Black box** (kotak hitam): uji ditulis dari sudut pemakai, tanpa melihat kode. Aplikasi dijalankan sungguhan di port acak dengan database sementara, lalu hanya dihubungi lewat HTTP.

Keduanya saling menutup. White box menemukan cabang yang lupa diuji. Black box menemukan bagian yang benar sendiri-sendiri tetapi salah saat dirangkai.

## Menjalankan

```bash
npm test
```

Perintah itu mengompilasi dulu, lalu menjalankan semua berkas `test/*.test.js` dengan pelari tes bawaan Node. Tidak ada dependensi tambahan. Untuk melihat cakupan:

```bash
node --test --experimental-test-coverage "test/*.test.js"
```

Di tengah keluaran akan muncul beberapa `Error: no such table`. Itu disengaja: WB-60 sampai WB-62 memakai penyimpanan yang selalu gagal, dan aplikasi mencatat error itu ke log.

## Hasil terakhir

18 Desember 2026: 166 uji, 166 lolos. Angka cakupan terakhir diukur 6 Desember, saat ujinya masih 62: 100% baris dan 97% cabang untuk berkas yang dimuat uji. Belum diukur ulang setelah `/metrics`, transaksi, Sumber, Pengaturan, pintu MCP, penarik Gmail, dan pembaca AI ditambahkan.

Supaya yakin uji benar-benar menjaga, kode dirusak dengan sengaja sepuluh kali, satu per satu. Semuanya tertangkap:

| Kerusakan yang dibuat | Uji yang gagal |
|---|---|
| Pemeriksaan nama host dimatikan | WB-50, BB-12, BB-16 |
| Batas kolom pendek dinaikkan ke 2000 | WB-10 |
| `ROLLBACK` migrasi diganti `COMMIT` | WB-27 |
| Rincian error selalu ditampilkan | WB-60 |
| Urutan daftar dibalik | WB-24 |
| Pembanding secret selalu menjawab cocok | WB-41, BB-04, BB-05, BB-15 |
| Isi di atas 1 MB tetap disimpan | WB-12 |
| `ON CONFLICT` dibuang dari SQL | WB-22, BB-06 |
| Permintaan ke `/metrics` ikut dihitung | WB-72, BB-19 |
| Email tidak dihitung | WB-73, BB-20 |

## Yang belum diuji

- **Jalur Cloudflare**: `src/worker.ts` dan `src/store-d1.ts`. Keduanya butuh runtime Workers. Handler email, termasuk cabang email di atas 5 MB dan email tanpa Message-ID, belum punya uji otomatis.
- **Baris awal `src/node.ts`** hanya teruji lewat black box, jadi tidak ikut terhitung di angka cakupan.
- **Docker**: image, `compose.yaml`, dan `compose.pantau.yaml` diuji dengan tangan, belum otomatis.
- **Tampilan**: tidak ada uji otomatis di browser. Yang diperiksa uji hanya isi HTML. Lebar layar, tema, dan keyboard diperiksa dengan tangan menurut `10-spesifikasi-tampilan.md`.
- **Pintu MCP**: diuji dengan JSON-RPC langsung dan sekali dengan klien dari SDK MCP. Belum dicoba dengan klien sungguhan seperti Claude Desktop. Penolakan token yang lebih pendek dari 32 huruf ada di `src/node.ts` dan hanya dicoba dengan tangan. Image Docker dengan dependensi baru belum dibangun.
- **Pembaca AI dengan model sungguhan**: uji otomatis memakai model tiruan. Ollama dengan `gemma2:2b` dicoba dengan tangan pada email karangan, rinciannya di `15-spesifikasi-tinjau-ai.md`. Penyedia awan belum pernah dipanggil.
- **Sesi IMAP** (`src/imap.ts`): uji otomatisnya memakai klien tiruan, jadi percakapan dengan server surat tidak ikut teruji. Itu dicoba dengan tangan terhadap server IMAP tiruan, belum terhadap Gmail. Rinciannya di `14-spesifikasi-sinkron.md`. Penarikan otomatis tiap beberapa menit di `src/node.ts` juga belum diuji.
- **Notebook pengenal email**: isinya tidak dijalankan uji otomatis. Dijalankan dengan tangan sampai selesai memakai 160 baris karangan berlabel `[UJI]`, jadi yang terbukti hanya bahwa tiap sel jalan, bukan mutu modelnya.
- **Beban**: tidak ada uji banyak permintaan sekaligus.

## Daftar kasus


### White box: menerima dan menyimpan email (`src/ingest.ts`)

Berkas: `test/wb-ingest.test.js`

| No | Yang diperiksa |
|---|---|
| WB-01 | ParseIncoming menerima email paling sederhana |
| WB-02 | ParseIncoming menolak yang bukan objek |
| WB-03 | ParseIncoming menolak messageId atau from yang kosong |
| WB-04 | ParseIncoming menolak kolom pilihan yang bukan teks |
| WB-05 | ParseIncoming hanya menerima headers berupa objek berisi teks |
| WB-06 | Ingest menyimpan email baru dan mengembalikan "baru" |
| WB-07 | Ingest mengembalikan "ganda" untuk messageId yang sama |
| WB-08 | Ingest membuang spasi di tepi messageId dan pengirim |
| WB-09 | Ingest mengisi null untuk kolom yang tidak ada |
| WB-10 | Ingest memotong kolom pendek di 1000 karakter |
| WB-11 | Ingest menyimpan isi tepat di batas ukuran |
| WB-12 | Ingest tidak menyimpan isi di atas batas, tetapi mencatat ukurannya |
| WB-13 | Ingest menyimpan header sebagai JSON, dan membuangnya kalau terlalu besar |
| WB-14 | Fixture .eml diurai postal-mime lalu disimpan utuh |

### White box: penyimpanan SQLite dan migrasi (`src/store-sqlite.ts`, `src/store.ts`)

Berkas: `test/wb-store-sqlite.test.js`

| No | Yang diperiksa |
|---|---|
| WB-20 | Membuat folder database dan menjalankan migrasi |
| WB-21 | Membuka database yang sama dua kali tidak mengulang migrasi |
| WB-22 | SaveEmail mengembalikan true untuk baru, false untuk ganda |
| WB-23 | Baris yang dibaca punya nama kolom versi kode dan status bawaan |
| WB-24 | ListEmails mengurutkan dari yang terbaru dan menghormati batas |
| WB-25 | GetEmail mengembalikan null untuk id yang tidak ada |
| WB-26 | Teks berisi tanda kutip dan SQL disimpan apa adanya |
| WB-27 | Migrasi yang gagal dibatalkan utuh dan tidak dicatat |
| WB-28 | Berkas selain .sql di folder migrasi diabaikan, urutan menurut nama |

### White box: rute, halaman, dan hitungan (`src/app.ts`, `src/web.tsx`, `src/metrics.ts`)

Berkas: `test/wb-app.test.js`

| No | Yang diperiksa |
|---|---|
| WB-30 | /sehat menjawab "hidup" |
| WB-31 | Daftar kosong menampilkan state kosong |
| WB-32 | Daftar menampilkan subjek, pengirim, dan waktu dalam WIB |
| WB-33 | Email tanpa subjek diberi label |
| WB-34 | Halaman email menampilkan semua kolom |
| WB-35 | Halaman email: tiga keadaan isi teks |
| WB-36 | Isi dari luar ditampilkan sebagai huruf, bukan tag |
| WB-37 | Id yang bukan bilangan bulat positif dijawab 404 |
| WB-38 | Alamat yang tidak ada dijawab 404 dengan halaman penjelasan |
| WB-40 | Webhook: secret benar menyimpan, kiriman kedua "ganda" |
| WB-41 | Webhook: tanpa secret, secret salah, dan skema lain dijawab 401 |
| WB-42 | Webhook: secret yang belum dipasang menolak semua, termasuk secret kosong |
| WB-43 | Webhook: JSON rusak dan bentuk salah dijawab 400 |
| WB-44 | Webhook: badan di atas 5 MB dijawab 413 dan tidak disimpan |
| WB-45 | Webhook hanya menerima POST |
| WB-50 | Nama host di luar daftar ditolak di semua rute |
| WB-51 | Tanpa daftar host (Cloudflare), nama host tidak diperiksa |
| WB-52 | Header keamanan terpasang di halaman biasa dan 404 |
| WB-60 | Error database: production menyembunyikan rincian |
| WB-61 | Error database: development menampilkan rincian |
| WB-62 | Error di webhook dijawab JSON 500 tanpa rincian |
| WB-70 | Render memakai format teks Prometheus, status diurutkan |
| WB-71 | Tanpa metrics, /metrics dijawab 404 |
| WB-72 | Permintaan dihitung per status, termasuk 403 dan 500, kecuali /metrics sendiri |
| WB-73 | Email dihitung sebagai baru atau ganda, yang ditolak tidak dihitung |
| WB-74 | /metrics ditolak untuk nama host asing |
| WB-80 | Kerangka: nama Wragad, menu enam halaman, tautan lompat, landmark, catatan draf di kaki (TP-01..05) |
| WB-81 | Daftar dikelompokkan per hari menurut WIB (TP-10, TP-11) |
| WB-82 | Baris memuat subjek, pengirim, jam, dan status untuk manusia, dengan ringkasan di atas (TP-12, TP-13, TP-16) |
| WB-83 | Hanya status gagal yang memakai aksen, status asing ditampilkan apa adanya (TP-14, TP-15) |
| WB-84 | Rincian: yang dibaca manusia di atas, rincian teknis terlipat (TP-20, TP-21) |
| WB-85 | Halaman 500 berlencana "Butuh tindakan", halaman 404 tidak (TP-30) |
| WB-86 | Halaman tidak memuat skrip, gambar, font, atau lembar gaya dari luar (TP-40) |

### White box: uang, waktu, formulir, dan transaksi

Berkas: `test/wb-transaksi.test.js`. Menguji `src/money.ts`, `src/waktu.ts`, `src/transaksi-form.ts`, transaksi di `src/store.ts`, `src/routes-transaksi.ts`, dan `src/web-transaksi.tsx`, dengan SQLite sungguhan di folder sementara.

| No | Yang diperiksa |
|---|---|
| WB-90 | ParseRupiah menerima angka polos, titik ribuan, dan awalan Rp |
| WB-91 | ParseRupiah menolak koma, pecahan, nol, negatif, titik yang salah tempat, dan angka terlalu besar |
| WB-92 | FormatRupiah memakai titik ribuan tanpa spasi |
| WB-93 | WibToUtc menggeser tujuh jam dan menolak tanggal yang tidak ada |
| WB-94 | Bulan: rentang mengikuti WIB, geser melewati pergantian tahun, nama dalam bahasa Indonesia |
| WB-95 | Formulir yang sah menjadi kolom transaksi |
| WB-96 | Formulir: tiap isian yang salah mendapat pesannya sendiri, dan isian lama dikembalikan |
| WB-97 | Formulir menerima kategori yang ada |
| WB-100 | Penyimpanan: tambah, baca, dan daftar dalam rentang, terbaru dulu |
| WB-101 | Penyimpanan: kunci_dedup yang sama tidak tercatat dua kali, tanpa kunci boleh berulang |
| WB-102 | Penyimpanan: ubah, hapus, pulihkan |
| WB-103 | Penyimpanan: database menolak jumlah nol, arah asing, dan kategori yang tidak ada |
| WB-104 | Penyimpanan: kategori unik dan terurut, ringkasan menjumlah per arah dan kategori |
| WB-110 | Layar Transaksi kosong menyebut bulannya dan langkah berikutnya |
| WB-111 | Bulan yang tidak sah diganti bulan sekarang, bukan error |
| WB-112 | Formulir kosong berisi hari ini, arah keluar, dan tanpa pilihan kategori kalau belum ada kategori |
| WB-113 | Menyimpan transaksi: dialihkan ke bulannya, lalu tampil dengan tanda, jumlah, hari, dan jam WIB |
| WB-114 | Uang masuk diberi tanda tambah dan teks, tanpa kategori ditulis apa adanya |
| WB-115 | Isian salah: dijawab 400, tidak tersimpan, pesan tersambung ke kolomnya, isian lama tetap ada |
| WB-116 | Mengubah transaksi: formulir terisi nilai lama, lalu nilai baru tersimpan |
| WB-117 | Hapus lalu urungkan: hilang dari daftar, tombol Urungkan muncul, lalu kembali |
| WB-118 | Nomor transaksi yang tidak ada atau tidak sah dijawab 404 di semua rute |
| WB-119 | Formulir dari situs lain atau tanpa Origin ditolak 403 dan tidak tersimpan |
| WB-120 | Isi formulir ditampilkan sebagai huruf, bukan tag |
| WB-121 | Badan formulir di atas batas ditolak 413 |
| WB-122 | Layar Bulan ini kosong: dua jumlah nol, lalu blok yang menyebut kenapa dan langkah berikutnya |
| WB-123 | Layar Bulan ini menjumlah keluar dan masuk, lalu merinci uang keluar per kategori |
| WB-124 | Bulan yang hanya berisi uang masuk tidak menampilkan tabel kosong |
| WB-125 | Dasbor bulan menampilkan lima transaksi terakhir saja, dan hari tanpa uang keluar tetap punya jumlah |

### White box: aturan penyedia, Sumber, dan Pengaturan

Berkas: `test/wb-pengaturan.test.js`. Menguji `src/providers.ts`, `src/routes-pengaturan.ts`, `src/web-pengaturan.tsx`, dan bagian penyedia serta pengaturan di `src/store.ts`.

| No | Yang diperiksa |
|---|---|
| WB-130 | SenderDomain mengambil domain dari alamat polos maupun yang bernama |
| WB-131 | Classify: domain yang sama dan subdomainnya diterima, domain yang hanya mirip tidak |
| WB-132 | Classify: penyedia mati diabaikan, kata tolak menang, kata terima wajib ada kalau diisi |
| WB-133 | Formulir penyedia: alamat lengkap dipotong jadi domain, isian salah diberi pesan |
| WB-134 | Bawaan dipasang sekali saja: penyedia yang diubah pemakai tidak ditimpa lagi |
| WB-135 | Penyimpanan penyedia: domain unik saat menambah maupun mengubah, aktif kembali sebagai boolean |
| WB-136 | Penyimpanan pengaturan dan kategori: nilai ditimpa, ganti nama menolak nama kembar |
| WB-137 | Ingest memberi status menurut aturan, dan tanpa aturan semuanya baru |
| WB-140 | Layar Sumber: menjelaskan aturannya, memuat penyedia bawaan, dan jujur bahwa penarik Gmail belum ada |
| WB-141 | Layar Sumber menghitung email per status setelah ada yang masuk |
| WB-142 | Menambah penyedia: tersimpan, muncul di daftar, dan domain kembar ditolak dengan pesan di kolomnya |
| WB-143 | Mengubah penyedia: formulir terisi, centang yang dikosongkan mematikan, nomor asing dijawab 404 |
| WB-144 | Penyedia bawaan yang hilang bisa dipasang lagi tanpa menyentuh yang lain |
| WB-145 | Webhook memakai aturan penyedia yang tersimpan |
| WB-150 | Layar Pengaturan kosong: nama, keadaan kosong kategori, dan penjelasan soal rahasia |
| WB-151 | Nama tampilan: tersimpan, tampil di ringkasan bulan, boleh dikosongkan lagi, terlalu panjang ditolak |
| WB-152 | Kategori: tambah, kembar ditolak dengan pesan, ganti nama, nama kosong ditolak, nomor asing 404 |
| WB-153 | Isi formulir Sumber dan Pengaturan ditampilkan sebagai huruf, bukan tag |

### White box: pintu MCP

Berkas: `test/wb-mcp.test.js`. Menguji `src/mcp.ts` dan rute `/mcp` di `src/app.ts`, dengan JSON-RPC seperti yang dikirim klien MCP.

| No | Yang diperiksa |
|---|---|
| WB-160 | Pintu MCP tidak ada kalau token kosong, dan menolak token yang salah atau tidak dikirim |
| WB-161 | Perkenalan menyebut nama server, dan daftar alatnya lima |
| WB-162 | Mencatat lewat MCP: tersimpan dengan sumber mcp, lalu terbaca di daftar dan ringkasan |
| WB-163 | Isian yang salah ditolak dengan pesan dan tidak tersimpan |
| WB-164 | Membaca email lalu mencatatnya: email ditandai terbaca dan tidak bisa dicatat dua kali |
| WB-165 | Isi email yang sangat panjang dipotong dan ditandai terpotong |
| WB-166 | Daftar email menyaring di penyimpanan, jadi email lama yang cocok tidak hilang di balik yang baru |
| WB-167 | Badan permintaan MCP yang terlalu besar dijawab JSON 413, bukan halaman HTML |

### White box: menarik email dari Gmail

Berkas: `test/wb-sinkron.test.js`. Menguji `src/sync.ts` dengan kotak surat tiruan, tombol tarik di halaman Email masuk, dan `src/imap.ts` dengan klien IMAP tiruan.

| No | Yang diperiksa |
|---|---|
| WB-170 | Penarikan menyimpan email baru dengan waktu dari kotak surat, dan hanya meminta penyedia yang aktif |
| WB-171 | Penarikan kedua tidak mengunduh ulang dan tidak menggandakan |
| WB-172 | Tanpa penyedia yang aktif tidak ada sambungan yang dibuka |
| WB-173 | Email di atas 5 MB tidak diunduh, hanya pengirim dan subjeknya yang disimpan |
| WB-174 | Satu penarikan dibatasi, yang terbaru dulu, sisanya ditarik berikutnya |
| WB-175 | Kegagalan dicatat dengan jenisnya, masuk log, dan tampil di halaman tanpa pesan aslinya |
| WB-176 | Dua panggilan bersamaan hanya membuka satu sambungan |
| WB-177 | Email tanpa Message-ID diberi sidik jari dari isinya dan tetap tidak tergandakan |
| WB-178 | Tanpa penarik tidak ada tombol dan alamat /sinkron tidak ada |
| WB-179 | Tombol tarik menjalankan penarikan, kembali ke daftar, dan hasilnya tertulis di sana |
| WB-180 | Catatan penarikan yang rusak dianggap belum pernah menarik |
| WB-181 | Gagal menutup sambungan tidak menggantikan hasil penarikan |
| WB-182 | Sesi IMAP membuka kotak surat baca saja, di folder Semua Email kalau ada |
| WB-183 | Sesi IMAP membedakan login ditolak, sambungan gagal, pencarian ditolak, dan sambungan putus |

### White box: data latih dan notebook

Berkas: `test/wb-latih.test.js`. Menguji `scripts/ekspor-latih.mjs` dan menjaga notebook tetap tanpa keluaran.

| No | Yang diperiksa |
|---|---|
| WB-190 | Notebook di repo tidak menyimpan keluaran, karena keluarannya bisa memuat email asli |
| WB-191 | CSV bolak-balik utuh walau isinya memuat koma, tanda kutip, dan baris baru |
| WB-192 | Teks untuk model: HTML dibuang tagnya, spasi dirapikan, dan dipotong |
| WB-193 | Ekspor menulis satu baris per email dengan tebakan label dari yang sudah diketahui aplikasi |
| WB-194 | Ekspor ulang tidak menimpa label yang diisi tangan |

### White box: layar Tinjau dan pembaca AI

Berkas: `test/wb-tinjau.test.js`. Menguji `src/ai.ts` dengan model tiruan, layar Tinjau, dan mencatat dengan tangan dari halaman email. Syaratnya di `15-spesifikasi-tinjau-ai.md`.

| No | Kasus |
|---|---|
| WB-200 | Pesan ke model memuat pengirim, subjek, waktu WIB, dan isi yang dipotong, tanpa header (TA-11, TA-12) |
| WB-201 | Jawaban model diperiksa dengan aturan formulir, dan permintaannya tidak membawa kunci di badan (TA-03, TA-20, TA-26) |
| WB-202 | Membaca email Belum diproses: transaksi masuk antrean, bukan transaksi diabaikan, gagal tercatat (TA-10, TA-21..TA-25) |
| WB-203 | Model yang tidak bisa dihubungi menghentikan pembacaan, sisa email tetap Belum diproses (TA-24, TA-36) |
| WB-204 | Layar Tinjau: menu pertama, antrean, email gagal, dan keadaan kosong dengan atau tanpa AI (TA-02, TA-30, TA-31, TA-34, TA-37) |
| WB-205 | Aksi di Tinjau: Benar, Ubah, dan Bukan transaksi dengan Urungkan, semuanya kembali ke Tinjau (TA-32, TA-33) |
| WB-206 | Transaksi Perlu dicek tidak ikut dihitung sampai ditandai benar (TA-35) |
| WB-207 | Mencatat dengan tangan dan membaca dengan AI dari halaman email (TA-40..TA-43) |

### Black box: server sungguhan lewat HTTP

Berkas: `test/bb-server.test.js`

| No | Yang diperiksa |
|---|---|
| BB-01 | Server menyala dan /sehat menjawab |
| BB-02 | Tanpa NODE_ENV, aplikasi jalan sebagai production |
| BB-03 | Pemakai baru melihat daftar kosong |
| BB-04 | Webhook menolak tanpa secret dan dengan secret salah |
| BB-05 | Email yang dikirim muncul di daftar dan bisa dibuka |
| BB-06 | Email yang sama dikirim lagi tidak menambah baris |
| BB-07 | Kiriman yang salah bentuk ditolak dengan pesan |
| BB-08 | Kiriman di atas 5 MB ditolak |
| BB-09 | Isi berbahaya tampil sebagai huruf |
| BB-10 | Alamat yang salah dijawab 404 dengan jalan pulang |
| BB-11 | Metode selain yang disediakan dijawab 404 |
| BB-12 | Nama host asing ditolak, nama bawaan diterima |
| BB-13 | Header keamanan terkirim dan CORS tertutup |
| BB-14 | Secret tidak pernah muncul di log |
| BB-15 | SIGTERM menghentikan server dengan rapi, data bertahan setelah dinyalakan lagi |
| BB-16 | ALLOWED_HOSTS menambah nama host yang diterima |
| BB-17 | Tanpa WEBHOOK_SECRET, webhook menolak semua dan memberi tahu di log |
| BB-18 | NODE_ENV=development tercatat di log |
| BB-19 | /metrics menyajikan hitungan dan angkanya naik setelah ada permintaan |
| BB-20 | /metrics tidak memuat isi email |
| BB-21 | Mencatat transaksi lewat formulir, melihatnya di daftar dan di ringkasan bulan |
| BB-22 | Formulir dari situs lain ditolak dan tidak mengubah data |
| BB-23 | Transaksi bertahan setelah server dimatikan dan dinyalakan lagi, lalu bisa dihapus dan diurungkan |
| BB-24 | Menu membawa ke enam halaman yang semuanya ada |
| BB-25 | Email dari penyedia yang dikenali berstatus belum diproses, dari pengirim lain diabaikan |
| BB-26 | Penyedia yang dimatikan lewat layar Sumber membuat emailnya diabaikan, dan aturan itu bertahan |
| BB-27 | Kategori yang ditambah di Pengaturan muncul di formulir transaksi |
| BB-28 | Tanpa akun Gmail di environment tidak ada tombol tarik dan alamat /sinkron tidak ada |

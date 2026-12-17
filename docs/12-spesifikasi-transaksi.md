# Spesifikasi transaksi, formulir, dan dua layarnya

Ditulis 18 Desember 2026. Tiap syarat menunjuk ke uji atau pemeriksaan yang membuktikannya. Arah visual ada di [DESIGN.md](../DESIGN.md).

## Lingkup

Tabel `transaksi` dan `kategori`, mencatat transaksi lewat formulir, layar Transaksi, dan layar ringkasan bulan. Tanpa dependensi baru dan tanpa JavaScript di browser.

Di luar lingkup: parser email, layar Tinjau, mengelola kategori dari halaman web (PR berikutnya), dan server MCP.

## Tujuan yang bisa diuji

Pemilik bisa mencatat satu pengeluaran tunai dari HP dalam 30 detik, dan melihat jumlah uang keluar bulan ini dalam lima detik. Keduanya belum diuji pada pemiliknya.

## Syarat

### Uang dan waktu

| No | Syarat | Diperiksa dengan |
|---|---|---|
| TR-01 | Jumlah diketik sebagai angka polos, dengan titik ribuan, atau diawali Rp | WB-90 |
| TR-02 | Koma, pecahan, nol, negatif, dan angka di atas 999.999.999.999 ditolak | WB-91 |
| TR-03 | Jumlah ditampilkan sebagai `Rp25.000` | WB-92 |
| TR-04 | Tanggal dan jam diketik dalam WIB dan disimpan UTC. Tanggal yang tidak ada ditolak | WB-93 |
| TR-05 | Satu bulan dihitung menurut WIB, termasuk di pergantian tahun | WB-94 |

### Penyimpanan

| No | Syarat | Diperiksa dengan |
|---|---|---|
| TR-10 | Transaksi bisa ditambah, dibaca, dan didaftar per rentang waktu, terbaru dulu | WB-100 |
| TR-11 | Kunci dedup yang sama tidak tercatat dua kali | WB-101 |
| TR-12 | Hapus hanya menandai. Yang dihapus hilang dari semua daftar dan bisa dipulihkan | WB-102 |
| TR-13 | Database sendiri menolak jumlah nol, pecahan rupiah, arah asing, sumber asing, kategori yang tidak ada, dan email asal yang tidak ada | WB-103 |
| TR-14 | Ringkasan menjumlah per arah dan kategori, tanpa yang dihapus | WB-104 |
| TR-15 | Transaksi bertahan setelah aplikasi dimatikan dan dinyalakan lagi | BB-23 |

### Formulir

| No | Syarat | Diperiksa dengan |
|---|---|---|
| TR-20 | Formulir kosong berisi hari ini dan jam sekarang di WIB, dengan arah uang keluar | WB-112 |
| TR-21 | Tiap isian punya label yang terlihat | WB-112 |
| TR-22 | Isian salah dijawab 400, tidak ada yang tersimpan, dan ketikan lama tetap ada | WB-115 |
| TR-23 | Tiap pesan salah tersambung ke isiannya lewat `aria-describedby`, dan isiannya bertanda `aria-invalid`. Berlaku juga untuk jam dan untuk pilihan arah uang | WB-96, WB-115 |
| TR-24 | Pilihan kategori hanya muncul kalau sudah ada kategori | WB-112, WB-113 |
| TR-25 | Setelah tersimpan, browser dialihkan ke daftar bulan transaksi itu, dengan pemberitahuan | WB-113, BB-21 |
| TR-26 | Transaksi bisa diubah, dan formulirnya terisi nilai lama | WB-116 |
| TR-27 | Hapus bisa diurungkan lewat tombol di pemberitahuan | WB-117, BB-23 |

### Layar Transaksi

| No | Syarat | Diperiksa dengan |
|---|---|---|
| TR-30 | Dikelompokkan per hari menurut WIB dalam satu kartu per hari, dengan jumlah uang keluar hari itu di kepalanya (Rp0 kalau tidak ada), lalu tempat, kategori, jumlah, dan jam tiap transaksi | WB-113, WB-125 |
| TR-31 | Arah uang dibawa tanda dan teks, bukan warna | WB-113, WB-114 |
| TR-32 | Keadaan kosong berupa satu blok: bulannya, apa yang nanti muncul, dan satu tombol Catat transaksi | WB-110 |
| TR-33 | Bulan yang tidak sah diganti bulan sekarang | WB-111 |
| TR-34 | Ada tautan ke bulan sebelum dan sesudahnya | WB-110 |

### Layar ringkasan bulan

| No | Syarat | Diperiksa dengan |
|---|---|---|
| TR-40 | Menampilkan tiga angka bulan itu: uang keluar sebagai angka utama, uang masuk, dan selisihnya dengan tanda serta teks | WB-123, BB-21 |
| TR-41 | Merinci uang keluar per kategori, terbesar dulu, dengan batang dan persen bagiannya. Batang digambar CSS, tanpa JavaScript | WB-123 |
| TR-42 | Keadaan kosong tetap menampilkan tiga angka sebagai Rp0, lalu blok yang menyebut kenapa dan langkah berikutnya | WB-122 |
| TR-43 | Bulan tanpa uang keluar tidak menampilkan tabel kosong | WB-124 |
| TR-44 | Menampilkan paling banyak lima transaksi terakhir bulan itu, dengan tautan ke daftar lengkapnya | WB-123, WB-125 |

### Keamanan

| No | Syarat | Diperiksa dengan |
|---|---|---|
| TR-50 | Formulir dari situs lain atau tanpa Origin ditolak 403 dan tidak mengubah data | WB-119, BB-22 |
| TR-51 | Isi formulir ditampilkan sebagai huruf, bukan tag | WB-120 |
| TR-52 | Badan formulir di atas 20 KB ditolak | WB-121 |
| TR-53 | Nomor transaksi yang tidak ada atau tidak sah dijawab 404 di semua rute | WB-118 |
| TR-54 | Menu hanya memuat halaman yang ada | WB-80, BB-24 |

## Hasil pemeriksaan di browser, 18 Desember 2026

Memakai database sementara berisi transaksi berlabel `[UJI]`.

| Yang dicoba | Hasil |
|---|---|
| Layar Transaksi, formulir, dan ringkasan bulan di lebar 375 px, tema terang | Tidak ada geser mendatar. Semua tautan, tombol, dan isian setinggi 44 px atau lebih setelah tautan bulan diperbaiki |
| Mengirim formulir dengan jumlah `12,5`, lebar 1280 px, tema gelap | Dijawab 400, pesan "Belum tersimpan" muncul, isian jumlah bertanda salah, isian lain tetap |
| Memperbaiki jumlah lalu mengirim dengan Enter | Dialihkan ke daftar, pemberitahuan "Transaksi tersimpan." muncul |
| Hapus dengan Enter, lalu Urungkan dengan Enter | Hilang dari daftar, lalu kembali |

Yang belum diperiksa:

- Halaman ubah dan ringkasan bulan dalam tema gelap.
- Lebar 320 dan 768 px untuk tiga layar baru.
- Pembaca layar dan pembesaran 200%.
- Mencatat dari HP sungguhan dalam 30 detik.
- Jalur Cloudflare di Cloudflare sungguhan. Penghubung D1 ditulis ulang di PR ini dan tidak punya uji otomatis. Yang dicoba dengan tangan lewat `wrangler dev`: dua migrasi terpasang, formulir menyimpan satu transaksi berlabel `[UJI]`, dan transaksi itu muncul di daftar serta di ringkasan bulan.

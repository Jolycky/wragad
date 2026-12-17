# Spesifikasi tampilan dasar

Dokumen ini ditulis sebelum kodenya, pada 18 Desember 2026. Tiap syarat punya nomor, dan tiap nomor punya cara memeriksanya. Pekerjaan dianggap selesai kalau semua syarat lolos.

Arah visualnya ada di [DESIGN.md](../DESIGN.md). Dokumen ini hanya memuat apa yang harus benar.

## Lingkup

Dua halaman yang sudah ada (daftar email, rincian email) dan halaman pesan (404, 500). Tidak ada layar baru, tidak ada rute baru, tidak ada perubahan skema, tidak ada dependensi baru. Semua tetap di `src/web.tsx`.

## Tujuan yang bisa diuji

Pemilik bisa tahu dalam lima detik, di HP, apakah ada email yang perlu perhatiannya hari ini.

- Ukuran utama: uji lima detik pada halaman daftar. Belum dijalankan, karena butuh pemiliknya.
- Yang tidak boleh memburuk: tidak ada geser mendatar di lebar 320 px, kontras AA, seluruh alur bisa dengan keyboard.

## Syarat

### Kerangka halaman

| No | Syarat | Diperiksa dengan |
|---|---|---|
| TP-01 | Nama di kepala halaman adalah "Wragad", sebagai teks | WB-80 |
| TP-02 | Navigasi hanya berisi halaman yang ada: "Email masuk" | WB-80 |
| TP-03 | Ada tautan "Langsung ke isi" sebagai elemen pertama yang bisa difokus | WB-80, keyboard |
| TP-04 | Dokumen punya `lang="id"`, satu `h1`, `header`, `nav`, `main`, `footer` | WB-80 |
| TP-05 | Catatan draf ada di kaki halaman, bukan di atas judul | WB-80 |

### Daftar email

| No | Syarat | Diperiksa dengan |
|---|---|---|
| TP-10 | Email dikelompokkan per hari menurut WIB, tiap kelompok punya judul tanggal | WB-81 |
| TP-11 | Email yang diterima 17.30 UTC masuk kelompok hari berikutnya di WIB | WB-81 |
| TP-12 | Tiap baris menampilkan subjek, pengirim, jam, dan lencana status | WB-82 |
| TP-13 | Status ditulis untuk manusia: `baru` menjadi "Belum diproses" | WB-82 |
| TP-14 | Hanya status `gagal` yang memakai lencana aksen | WB-83 |
| TP-15 | Status yang tidak dikenal ditampilkan apa adanya, tidak disembunyikan | WB-83 |
| TP-16 | Di atas daftar ada satu kalimat: jumlah email yang ditampilkan dan kapan yang terakhir masuk | WB-82 |
| TP-17 | Keadaan kosong menyebut kenapa kosong dan langkah berikutnya | WB-31 |

### Rincian email

| No | Syarat | Diperiksa dengan |
|---|---|---|
| TP-20 | Di atas: subjek, lencana status, pengirim, waktu diterima | WB-84 |
| TP-21 | Message-ID, pengirim dari server, dan ukuran isi ada di dalam "Rincian teknis" yang terlipat | WB-84 |
| TP-22 | Tiga keadaan isi tetap ada: ada teks, tanpa versi teks, tidak disimpan karena terlalu besar | WB-34 (ada teks), WB-35 (dua lainnya) |

### Halaman pesan

| No | Syarat | Diperiksa dengan |
|---|---|---|
| TP-30 | Halaman 500 memakai lencana aksen "Butuh tindakan". Halaman 404 tidak | WB-85 |
| TP-31 | Judul dan kalimat pertama halaman 404 dan 500 tidak berubah | WB-37, WB-38, WB-60, WB-61. Kalimat langkah berikutnya tidak punya uji |

### Keamanan dan data

| No | Syarat | Diperiksa dengan |
|---|---|---|
| TP-40 | Tidak ada JavaScript, font, atau gambar dari luar. CSP tidak dilonggarkan | WB-52 untuk CSP, WB-86 untuk isi halaman |
| TP-41 | Isi email tetap di-escape | WB-36 |
| TP-42 | Tidak ada angka, nama, atau transaksi karangan di tampilan | Tinjauan kode |

### Diperiksa dengan tangan di browser

| No | Syarat |
|---|---|
| TP-50 | Tidak ada geser mendatar di lebar 320, 375, 768, dan 1280 px |
| TP-51 | Tampilan terang dan gelap sama-sama utuh |
| TP-52 | Tab melewati semua tautan menurut urutan tampilan, fokus selalu terlihat |
| TP-53 | Semua pasangan warna yang dipakai ada di tabel kontras DESIGN.md dan lolos |
| TP-54 | Target sentuh minimal 44 x 44 px |

## Yang tidak dikerjakan

- Keadaan memuat. Halaman dirender di server, jadi yang sampai ke browser sudah berisi atau sudah berupa pesan gagal.
- Tombol ganti tema.
- Layar Tinjau, Transaksi, Bulan ini, dan Sumber. Itu fase 3.

## Hasil pemeriksaan, 18 Desember 2026

Uji otomatis: 75 dari 75 lolos, termasuk WB-80 sampai WB-85.

Pemeriksaan di browser memakai database sementara berisi empat email berlabel `[UJI]`, satu untuk tiap status.

| No | Hasil | Bukti |
|---|---|---|
| TP-50 | Lolos | Lebar isi sama dengan lebar layar di 320, 375, dan 768 px. Di 1280 px tidak ada geser mendatar |
| TP-51 | Lolos | Daftar dilihat dalam terang (375, 768, 1280 px) dan gelap (320 px). Rincian dilihat dalam gelap |
| TP-52 | Lolos | Tab berurutan: Langsung ke isi, Email masuk, lalu tiap email dari atas. Cincin fokus terlihat. Enter membuka `/email/1` |
| TP-53 | Lolos | Semua warna di `src/web.tsx` berasal dari tabel di DESIGN.md |
| TP-54 | Lolos | Semua tautan dan dua pelipat setinggi 44 px atau lebih |

Yang belum diperiksa:

- Halaman 500 di browser. Hanya diperiksa lewat uji WB-85.
- Keadaan kosong di browser. Hanya diperiksa lewat uji WB-31.
- Halaman rincian dalam tema terang.
- Pembesaran teks 200%.
- Pembaca layar.
- Uji lima detik, yang butuh pemiliknya.

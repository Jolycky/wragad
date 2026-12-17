# Pedoman desain

Dua bagian: desain sistem (kode) dan desain antarmuka. Tiap prinsip ditulis sebagai aturan yang bisa dicek di proyek ini, bukan teori.

## A. Desain sistem

### SOLID, diterapkan di sini

| Prinsip | Artinya di tracker | Tanda dilanggar |
|---|---|---|
| **S**ingle responsibility | Empat modul, satu tugas masing-masing: `ingest` (terima dan simpan mentah), `parsers` (ekstrak), `db` (query), `web` (tampilkan). | Parser menulis ke database. Halaman web mem-parse email. |
| **O**pen-closed | Menambah bank = menambah satu file parser dan satu baris di daftar. Alur ingest tidak disentuh. | Ada `if (bank === 'bca')` di luar folder `parsers`. |
| **L**iskov substitution | Semua parser punya bentuk yang sama: terima email, kembalikan transaksi atau `null`. Tidak ada parser yang melempar error khusus atau butuh perlakuan istimewa. | Pemanggil harus tahu parser mana yang sedang jalan. |
| **I**nterface segregation | Parser hanya menerima yang ia butuhkan (`pengirim`, `subjek`, `isi`), bukan seluruh objek request. | Tes parser butuh database atau request palsu. |
| **D**ependency inversion | `ingest` bergantung pada "sesuatu yang bisa mem-parse" dan "sesuatu yang bisa menyimpan", yang dioper sebagai argumen. | Tes ingest tidak bisa jalan tanpa D1 sungguhan. |

### Batas SOLID, supaya tidak overengineering

SOLID diterapkan di tempat yang memang akan berubah. Di proyek ini hanya satu: parser. Di luar itu:

- Tidak ada dependency injection container. Oper lewat argumen fungsi.
- Tidak ada interface untuk hal yang implementasinya cuma satu.
- Tidak ada lapisan "repository" per tabel. Satu berkas `db.ts` berisi fungsi query.
- Tiga baris yang mirip lebih baik daripada abstraksi yang ditebak. Buat abstraksi saat pola yang sama muncul untuk ketiga kalinya.

### Pedoman lain di luar SOLID

1. **Simpan mentah sebelum mengolah.** Email asli adalah sumber kebenaran. Semua yang lain bisa dibangun ulang darinya.
2. **Idempoten di pintu masuk.** Email yang sama masuk dua kali, hasilnya tetap satu baris.
3. **Gagal dengan terlihat.** Email yang tidak bisa di-parse muncul di layar Tinjau dengan alasannya. Tidak ada `catch` kosong.
4. **Uang integer, waktu UTC.** Lihat rancangan bagian model data.
5. **Hak akses sekecil mungkin.** Aplikasi tidak pernah memegang password atau token Gmail. Ia hanya menerima email yang kamu teruskan.
6. **Konfigurasi di luar kode.** Secret lewat `wrangler secret`, tidak di git.
7. **Tes di tempat yang rapuh.** Tiap parser punya tes dengan fixture email asli. Halaman web cukup dicoba dengan tangan di awal.
8. **Satu keputusan, satu catatan.** Tiap keputusan arsitektur ditulis di `jurnal.md` dengan alasannya.
9. **Bisa dijelaskan tanpa membuka kode.** Kalau kamu tidak bisa menjelaskan alur sebuah fitur dalam tiga kalimat, fiturnya terlalu rumit.

### Struktur folder yang diusulkan

```
src/
  index.ts          pintu masuk: handler fetch dan email
  ingest.ts         simpan mentah, panggil parser, simpan transaksi
  parsers/
    index.ts        daftar parser
    bca.ts          satu file per bank
  db.ts             semua query
  web/              halaman
migrations/         skema SQL bernomor
test/
  fixtures/         contoh email yang sudah disamarkan
docs/               dokumen ini
```

## B. Desain antarmuka

### Arah desain

Catatan 18 Desember 2026: arahnya sekarang ditulis di `DESIGN.md`, berstatus draf sampai pemilik menyetujuinya. Usulan dan pertanyaan di bawah ini dibiarkan sebagai catatan asal-usulnya.

Aturan antislop R-37 melarang membangun UI tanpa arah. Sampai `DESIGN.md` disetujui, semua UI yang dibuat berstatus draf.

Usulan saya sebagai titik awal, boleh kamu tolak:

> Dibaca sebagai: aplikasi pribadi untuk satu orang yang membukanya sebentar tiap hari di HP, bergaya tenang dan padat informasi, dial ENERGY 1 / RHYTHM 2 / MOTION 1.

Pertanyaan yang waktu itu harus dijawab. Semuanya sekarang sudah dijawab di `DESIGN.md`:

- Tiga kata sifat untuk rasa aplikasinya (contoh: tenang, jujur, cepat).
- Satu warna aksen dan alasannya. Warna ini hanya dipakai untuk satu hal: yang butuh tindakanmu.
- Typeface dan alasannya. Font sistem sah kalau alasannya "angka harus terbaca cepat dan aplikasi harus ringan".
- Terang, gelap, atau dua-duanya dengan toggle.
- Logo: belum ada. Sampai ada, pakai nama proyek sebagai teks (R-23).

### Prinsip Gestalt, diterapkan di sini

| Prinsip | Penerapan |
|---|---|
| Proximity (kedekatan) | Transaksi di hari yang sama rapat, antar hari diberi jarak lebih lebar. Jarak yang mengelompokkan, bukan garis. |
| Similarity (kesamaan) | Semua jumlah uang punya gaya yang sama: rata kanan, angka tabular. Uang keluar dan masuk dibedakan dengan tanda dan label, bukan warna saja. |
| Common region (wilayah bersama) | Kotak atau latar hanya untuk hal yang benar-benar satu kelompok, misalnya satu transaksi yang sedang diedit. Bukan kartu di mana-mana. |
| Figure-ground | Satu hal menonjol per layar. Di layar Tinjau: transaksi yang sedang ditinjau. |
| Continuity (kesinambungan) | Jumlah uang sejajar dalam satu kolom lurus supaya mata bisa turun membandingkan. |
| Closure dan Prägnanz | Bentuk paling sederhana yang cukup. Daftar tidak butuh garis di keempat sisi. |
| Hierarchy (bukan Gestalt klasik, tapi pasangannya) | Urutan baca: jumlah, merchant, baru metadata. |

### Human Interface Guidelines, yang relevan untuk web

HIG ditulis untuk platform Apple, tapi beberapa prinsipnya berlaku umum. Ini dipakai sebagai acuan perilaku, bukan untuk meniru tampilan iOS (R-30 melarang mengkloning produk lain).

- **Clarity.** Teks terbaca di semua ukuran, ikon punya label, fungsi lebih penting daripada hiasan.
- **Deference.** Antarmuka mengalah pada isi. Isinya adalah angka dan nama merchant.
- **Feedback.** Tiap aksi dijawab. Konfirmasi transaksi langsung terlihat berubah, simpan gagal bilang gagal.
- **Target sentuh minimal 44 x 44.** Sama dengan R-03.
- **Aksi destruktif bisa dibatalkan.** Hapus transaksi memberi kesempatan urungkan.
- **Konsisten.** Kontrol yang sama terlihat dan berperilaku sama di semua layar.
- **Hormati pengaturan pengguna.** Ukuran teks, mode gelap, dan reduce motion mengikuti sistem.

### Aturan antislop yang paling sering kena di aplikasi seperti ini

| Aturan | Artinya di sini |
|---|---|
| R-17, R-38 | Tidak ada angka contoh yang tampak asli. Layar kosong menampilkan state kosong, bukan "Rp 4.250.000" karangan. |
| R-27 | Tiap layar punya state kosong, memuat, gagal, dengan sebab dan langkah berikutnya. |
| R-25 | Semua pasangan warna teks dicek dengan contrast checker dari `antislop-human`, bukan dikira-kira. |
| R-32, R-39 | Seluruh alur tinjau bisa dikerjakan dengan keyboard. Aksi pakai `<button>`, navigasi pakai `<a href>`. |
| R-03 | Dirancang untuk HP dulu. Tidak ada scroll horizontal. |
| R-26, R-24 | Tidak ada tombol atau menu ke fitur yang belum ada. |
| R-02, R-16, R-15 | Teks antarmuka tanpa em dash, tanpa kata promosi, tombol menyebut aksinya ("Konfirmasi", "Parse ulang"). |
| "Default dashboard shell" | Bukan sidebar + empat kartu statistik + grafik + tabel. Layar dibangun dari keputusan pengguna (lihat rancangan bagian 5). |
| R-35 | Sebelum dinyatakan selesai, aplikasi dijalankan dan tiap kontrol diklik. Hasilnya dicatat. |

### Gaya teks antarmuka

- Bahasa Indonesia sehari-hari, kalimat pendek, subjek jelas: "Email dari BCA gagal dibaca" bukan "Terjadi kesalahan".
- Pesan error menyebut apa yang gagal dan apa yang bisa dilakukan.
- Huruf kapital hanya di awal kalimat dan nama diri.
- Tanpa emoji di antarmuka.

### Skill mana dipakai kapan

| Saat | Skill |
|---|---|
| Selalu, untuk pekerjaan UI apa pun | `antislop:antislop` |
| Membuat atau mengubah tampilan | `antislop:antislop-ui` |
| Tata letak HP ke desktop | `antislop:antislop-layoutmobile` |
| Kontras, keyboard, fokus, state | `antislop:antislop-human` |
| Menulis teks antarmuka, README, pesan error | `antislop:antislop-copywriting` |
| Merapikan komentar kode | `antislop:antislop-code` |

`CLAUDE.md` di akar proyek sudah memuat aturan ini, jadi Claude memuatnya sendiri di tiap sesi.

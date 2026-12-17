# Arah desain Wragad

Status: draf. Disusun 18 Desember 2026 dari pilihan pemilik, belum ditinjau pemilik setelah jadi tampilan. Selama status ini draf, kaki halaman aplikasi menyebutnya.

## Dibaca sebagai

Aplikasi kerja pribadi untuk satu developer yang membukanya sebentar tiap hari, bergaya terang dan lapang dengan daftar yang rapi.

Dial: ENERGY 1 / RHYTHM 2 / MOTION 1

| Dial | Nilai | Artinya di sini |
|---|---|---|
| ENERGY | 1 | Tenang. Tidak ada elemen yang berteriak, karena isinya soal uang. |
| RHYTHM | 2 | Daftar dan rincian punya susunan berbeda, tetapi memakai jarak dan huruf yang sama. |
| MOTION | 1 | Hanya perubahan saat disentuh atau difokus. Tidak ada animasi. |

## Tiga kata sifat

Tenang, jujur, cepat.

- **Tenang**: latar netral hangat, satu warna aksen yang jarang muncul.
- **Jujur**: tidak ada angka contoh, tidak ada menu ke layar yang belum ada, status ditulis apa adanya.
- **Cepat**: jawaban atas "ada yang perlu saya lihat?" terbaca dalam lima detik di HP.

## Warna

Semua rasio diukur dengan `contrast-check.py` dari skill antislop-human, bukan dikira-kira.

| Token | Terang | Gelap | Dipakai untuk |
|---|---|---|---|
| `--bg` | `#ffffff` | `#161513` | Latar halaman |
| `--surface` | `#f6f5f2` | `#211f1c` | Kotak isi email, lencana netral, baris yang disorot |
| `--fg` | `#1c1b19` | `#eceae5` | Teks utama, tautan di dalam isi, menu yang sedang dibuka, cincin fokus |
| `--muted` | `#5c5a55` | `#a9a59c` | Teks pendukung, dan menu yang tidak sedang dibuka |
| `--garis` | `#e3e0d9` | `#33302c` | Garis pemisah. Hiasan, tidak membawa arti |
| `--batas` | `#85827a` | `#8c887f` | Tepi lencana dan kotak. Membawa arti, jadi minimal 3:1 |
| `--aksen` | `#8a3c06` | `#f5b783` | Teks lencana "butuh tindakan" |
| `--aksen-latar` | `#fdebd9` | `#3a2312` | Latar lencana "butuh tindakan" |
| `--aksen-batas` | `#b4530b` | `#d98a47` | Tepi lencana "butuh tindakan" |

| Pasangan | Terang | Gelap | Batas |
|---|---|---|---|
| `--fg` di `--bg` | 17,21 | 15,18 | 4,5 |
| `--fg` di `--surface` | 15,79 | 13,67 | 4,5 |
| `--muted` di `--bg` | 6,89 | 7,43 | 4,5 |
| `--muted` di `--surface` | 6,32 | 6,69 | 4,5 |
| `--aksen` di `--aksen-latar` | 6,62 | 8,39 | 4,5 |
| `--batas` di `--bg` | 3,84 | 5,16 | 3 |
| `--batas` di `--surface` | 3,52 | 4,65 | 3 |
| `--aksen-batas` di `--aksen-latar` | 4,32 | 5,37 | 3 |

**Aksen: oranye tua.** Dipakai untuk satu hal saja: yang butuh tindakan pemilik. Sekarang itu berarti email berstatus gagal dan halaman error 500. Oranye terbaca sebagai "perhatikan ini" tanpa terasa seperti alarm. Tautan dan fokus sengaja tidak memakainya, supaya saat aksen muncul, ia berarti sesuatu.

Netralnya condong hangat, bukan abu-abu murni, supaya halaman putih tidak terasa seperti formulir kosong.

## Huruf

Font sistem (`system-ui`). Alasannya dua: aturan keamanan aplikasi (CSP) melarang font dari luar, dan angka harus terbaca cepat tanpa menunggu berkas font. Jam dan judul tanggal memakai angka tabular supaya sejajar ke bawah.

| Peran | Ukuran | Tebal |
|---|---|---|
| Judul halaman | `clamp(1.5rem, 1.25rem + 1.2vw, 2rem)` | 700 |
| Judul kelompok hari | 0,875rem | 600 |
| Teks utama | 1rem | 400, subjek email 600 |
| Teks pendukung dan lencana | 0,875rem | 400, lencana 600 |

Huruf kapital hanya di awal kalimat dan nama diri. Tidak ada label kapital dengan jarak huruf lebar.

## Bentuk dan jarak

- **Sudut 6 px** untuk lencana dan kotak isi. Satu nilai saja. Baris daftar tidak bersudut.
- **Jarak antar bagian** dari satu skala: 0,25 / 0,5 / 0,75 / 1 / 1,5 / 2,5 rem. Dalam satu hari rapat, antar hari 2,5 rem. Di luar skala itu hanya ada tiga nilai, masing-masing dengan alasan: 0,125 rem untuk isi lencana, 0,625 rem supaya pelipat setinggi 44 px, dan 2 rem di atas judul bagian.
- **Tanpa bayangan, tanpa gradasi, tanpa kartu.** Pengelompokan memakai jarak dan satu garis tipis.

## Motif identitas: garis buku kas

Tiap kelompok hari dibuka dengan tanggal, lalu satu garis tipis yang memanjang sampai tepi kanan, seperti kepala halaman buku kas. Jam berdiri di kolom kanan dengan angka tabular. Motif ini akan dipakai lagi di layar Transaksi.

Logo belum ada. Nama "Wragad" ditulis sebagai teks.

## Tata letak

HP dulu. Tiga keadaan, ditentukan oleh kapan isinya berhenti muat:

| Lebar | Daftar email |
|---|---|
| Di bawah 34rem | Satu kolom: subjek, pengirim, lalu lencana dan jam sebaris |
| 34rem ke atas | Dua kolom: subjek dan pengirim di kiri, lencana dan jam di kanan |
| 56rem ke atas | Sama, dengan lebar isi berhenti di 56rem dan jarak tepi lebih lega |

Navigasi adalah bilah atas. Ini ditinjau lagi pada 18 Desember 2026 saat menunya bertambah, dan pemilik memilih tetap bilah atas: di layar sempit barisnya digeser ke samping, isi halaman tetap selebar layar. Menunya lima: Email masuk, Transaksi, Bulan ini, Sumber, Pengaturan.

## Formulir dan tombol

- **Tombol utama** berlatar `--fg` dengan teks `--bg`. Satu per layar. Tombol kedua berbingkai `--batas` di atas `--bg`.
- Tombol tidak memakai aksen. Aksen tetap hanya untuk yang butuh tindakan, dan di formulir itu berarti pesan isian yang salah.
- **Isian** setinggi minimal 44 px, berbingkai `--batas`, dengan label yang selalu terlihat di atasnya. Petunjuk di bawah label, pesan salah di bawah petunjuk.
- **Pesan salah** berupa teks yang diawali "Perlu diperbaiki:", berwarna `--aksen`, dan isiannya berbingkai lebih tebal. Artinya tidak dibawa warna saja.
- **Jumlah uang** rata kanan dengan angka tabular. Arahnya dibawa tanda minus atau plus dan teks untuk pembaca layar, tanpa warna.
- **Pemberitahuan** setelah menyimpan atau menghapus berlatar `--surface`. Setelah menghapus, tombol Urungkan ada di dalamnya.

## Keadaan kosong

Layar yang belum punya isi tidak dibiarkan berupa satu kalimat abu-abu. Tiap daftar kosong diganti satu blok yang sama bentuknya di semua layar.

- **Satu bidang, satu kelompok.** Judul, alasan, dan tombol ditaruh dalam satu bidang berlatar `--surface`. Jaraknya ke dalam lebih rapat daripada jaraknya ke isi lain, jadi ketiganya terbaca sebagai satu hal (kedekatan dan bidang bersama dalam prinsip Gestalt).
- **Bingkai putus-putus** berarti tempat ini menunggu isi. Pemberitahuan memakai bingkai utuh, supaya keduanya tidak tertukar.
- **Urutan baca tetap:** apa yang kosong (judul, tebal), kenapa atau apa yang nanti muncul (satu sampai dua kalimat, `--muted`), lalu paling banyak satu tombol utama. Kalau langkah berikutnya adalah isian yang sudah ada tepat di bawah blok, seperti menambah kategori, blok tidak membawa tombol dan kalimatnya menunjuk ke isian itu.
- **Satu tombol utama per layar.** Saat kosong, tombol di luar blok disembunyikan. Tombol di dalam blok menjadi satu-satunya ajakan.
- **Kerangka tetap tampil kalau isinya memang benar.** Ringkasan bulan yang kosong tetap menampilkan dua jumlah sebagai Rp0, karena nol adalah jumlah yang benar. Data contoh karangan tidak pernah dipakai untuk mengisi layar.
- Blok yang berada di dalam bagian berjudul memakai judul satu tingkat di bawahnya, supaya urutan judul tidak melompat.

## Tema

Terang dan gelap, mengikuti pengaturan sistem. Tidak ada tombol ganti tema: aplikasi ini tanpa JavaScript, dan pengaturan sistem sudah menjawabnya.

## Teks antarmuka

- Bahasa Indonesia sehari-hari, kalimat pendek, subjek jelas.
- Status ditulis untuk manusia: "Belum diproses", bukan `baru`.
- Pesan gagal menyebut apa yang gagal dan langkah berikutnya.
- Tanpa emoji, tanpa em dash, tanpa kata promosi.

## Yang sengaja tidak ada

Kartu statistik, grafik, sidebar, ikon, ilustrasi, animasi, dan menu ke layar yang belum dibuat.

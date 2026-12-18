# Arah desain Wragad

Status: draf. Disusun 18 Desember 2026 dari pilihan pemilik, belum ditinjau pemilik setelah jadi tampilan. Selama status ini draf, kaki halaman aplikasi menyebutnya.

## Dibaca sebagai

Aplikasi kerja pribadi untuk satu developer yang membukanya sebentar tiap hari, bergaya terang dan lapang dengan daftar yang rapi.

Dial: ENERGY 2 / RHYTHM 2 / MOTION 1

ENERGY dinaikkan dari 1 ke 2 pada 18 Desember 2026. Pemilik menilai tampilan pertama terlalu datar.

| Dial | Nilai | Artinya di sini |
|---|---|---|
| ENERGY | 2 | Tetap tenang, tetapi punya kedalaman: isi berdiri di atas kanvas, dan tiap layar punya satu titik fokus yang jelas paling berat. |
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
| `--kanvas` | `#f3f1ec` | `#0f0e0d` | Latar halaman, lapis paling belakang |
| `--bg` | `#ffffff` | `#161513` | Latar kartu dan bilah atas, lapis depan |
| `--surface` | `#f6f5f2` | `#211f1c` | Kepala kartu, kotak isi email, lencana netral, baris yang disorot |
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
| `--fg` di `--kanvas` | 15,25 | 16,04 | 4,5 |
| `--bg` di `--fg` (kartu angka utama) | 17,21 | 15,18 | 4,5 |
| `--muted` di `--bg` | 6,89 | 7,43 | 4,5 |
| `--muted` di `--surface` | 6,32 | 6,69 | 4,5 |
| `--muted` di `--kanvas` | 6,10 | 7,85 | 4,5 |
| `--aksen` di `--aksen-latar` | 6,62 | 8,39 | 4,5 |
| `--batas` di `--bg` | 3,84 | 5,16 | 3 |
| `--batas` di `--surface` | 3,52 | 4,65 | 3 |
| `--batas` di `--kanvas` | 3,40 | 5,46 | 3 |
| `--aksen-batas` di `--aksen-latar` | 4,32 | 5,37 | 3 |

**Aksen: oranye tua.** Dipakai untuk satu hal saja: yang butuh tindakan pemilik. Sekarang itu berarti email berstatus gagal, penarikan Gmail yang gagal, pembacaan AI yang berhenti, dan halaman error 500. Oranye terbaca sebagai "perhatikan ini" tanpa terasa seperti alarm. Tautan dan fokus sengaja tidak memakainya, supaya saat aksen muncul, ia berarti sesuatu.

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

- **Sudut 6 px** untuk lencana, tombol, dan isian. **Sudut 10 px** untuk kartu, karena kartu membungkus benda bersudut 6 px dan sudut luar perlu lebih besar supaya lengkungnya sejajar. Baris daftar tidak bersudut. Nilai 10 px ini baru dan belum dipilih pemilik.
- **Jarak antar bagian** dari satu skala: 0,25 / 0,5 / 0,75 / 1 / 1,5 / 2,5 rem. Dalam satu kartu rapat, antar kartu 1 rem. Sebelum ada kartu jarak antar hari 2,5 rem, karena jarak itulah satu-satunya pemisah. Sekarang tepi kartu yang memisahkan. Di luar skala itu hanya ada tiga nilai, masing-masing dengan alasan: 0,125 rem untuk isi lencana, 0,625 rem supaya pelipat setinggi 44 px, dan 2 rem di atas judul bagian.
- **Dua lapis permukaan.** Kanvas di belakang, kartu di depan. Kartu berlatar `--bg`, bergaris tepi `--garis`, dan punya satu bayangan tipis. Di tema gelap bayangan tidak terlihat, jadi yang membedakan lapis adalah beda terang latar dan garis tepinya.
- **Bayangan hanya untuk yang berdiri di atas kanvas:** kartu, tombol utama, dan pemberitahuan. Blok kosong sengaja tidak berbayang dan tidak berlatar, supaya terbaca sebagai tempat yang belum terisi.
- **Jarak ke dalam kartu** 1 rem di kiri dan kanan, sama untuk kepala, baris daftar, dan isi, supaya judul kartu segaris dengan isinya.
- **Menu yang bisa digeser** di layar sempit tidak punya bilah gulir. Tandanya bayangan tipis di tepi yang masih punya isi.
- **Kepala kartu** berlatar `--surface`: judul kelompok di kiri, ringkasan kelompok itu di kanan (jumlah email, atau uang keluar hari itu).
- **Tanpa gradasi.**

## Motif identitas: lembar buku kas

Tiap hari adalah satu lembar: kartu dengan kepala berisi tanggal di kiri dan jumlah hari itu di kanan, lalu baris-barisnya dipisah garis tipis. Jam dan jumlah uang berdiri di kolom kanan dengan angka tabular. Motif yang sama dipakai di Email masuk dan di Transaksi.

## Titik fokus

Tiap layar punya satu benda yang paling berat, dan hanya satu.

- **Bulan ini:** kartu Uang keluar. Latarnya `--fg` (warna tinta), angkanya paling besar di halaman. Uang masuk dan Selisih berdiri di sebelahnya dengan kartu biasa dan angka lebih kecil.
- **Transaksi dan Email masuk:** judul halaman, lalu lembar hari terbaru.
- **Formulir:** kartu formulirnya, dengan satu tombol utama di bawah.
- **Layar kosong:** blok kosong dan tombolnya.

Warna tinta sebagai latar hanya dipakai untuk kartu angka utama dan tombol utama. Aksen jingga tetap hanya untuk yang butuh tindakan.

## Rincian per kategori

Daftar, bukan tabel: nama kategori dan jumlahnya di satu baris, di bawahnya batang yang panjangnya sebanding dengan bagian kategori itu dari seluruh uang keluar, lalu keterangan jumlah transaksi dan persennya. Batang berwarna `--fg` di atas lintasan `--garis`. Batangnya hiasan bagi pembaca layar, karena persennya sudah tertulis sebagai teks.

## Rujukan

Satu layar dasbor aplikasi keuangan pribadi (Monarch) dilihat di Mobbin pada 18 Desember 2026. Akun gratis hanya membuka dua layar per pencarian, jadi rujukannya memang hanya itu. Yang diambil adalah prinsipnya, bukan rupanya: isi dikelompokkan dalam kartu di atas kanvas, tiap kartu punya kepala dengan judul di kiri dan ringkasan di kanan, bagian anggaran digambar sebagai batang, dan transaksi terakhir tampil di sebelah ringkasan. Yang tidak diambil: sidebar, ikon kategori, grafik garis, dan warna mereknya.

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
- **Pemberitahuan** setelah menyimpan atau menghapus berlatar `--bg` dengan bayangan, seperti kartu kecil. Setelah menghapus, tombol Urungkan ada di dalamnya.
- **Antrean Tinjau** memakai kelas `antrean`, bukan `daftar`: barisnya tidak bisa diklik seluruhnya, karena tiap baris punya tiga aksi. Benar satu-satunya tombol tinta di baris itu, Bukan transaksi tombol kedua, Ubah tautan biasa. Jumlah uang lebih besar dari teks baris (1,125rem), karena angka itulah yang diperiksa.
- **Kabar baca** di layar Tinjau mengikuti aturan kabar penarikan di bawah, termasuk warna aksen saat pembacaan berhenti karena model tidak bisa dihubungi.
- **Kabar penarikan** di halaman Email masuk selalu ada selama penarik diatur: kapan terakhir ditarik, hasilnya, dan tombol tarik. Garisnya setenang kartu. Kalau penarikan gagal, kabar itu memakai warna aksen, karena butuh tindakan. Saat daftar kosong tombol tariknya menjadi tombol utama halaman, dan blok kosong tidak membawa tombol sendiri.

## Keadaan kosong

Layar yang belum punya isi tidak dibiarkan berupa satu kalimat abu-abu. Tiap daftar kosong diganti satu blok yang sama bentuknya di semua layar.

- **Satu bidang, satu kelompok.** Judul, alasan, dan tombol ditaruh dalam satu bidang berbingkai. Jaraknya ke dalam lebih rapat daripada jaraknya ke isi lain, jadi ketiganya terbaca sebagai satu hal (kedekatan dan bidang bersama dalam prinsip Gestalt).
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

Grafik, sidebar, ikon, ilustrasi, animasi, dan menu ke layar yang belum dibuat. Kartu angka di Bulan ini ada sejak 18 Desember 2026, dan isinya selalu jumlah sungguhan.

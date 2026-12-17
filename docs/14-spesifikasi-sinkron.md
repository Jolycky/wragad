# Spesifikasi menarik email dari Gmail

Ditulis 18 Desember 2026. Tiap syarat menunjuk ke uji atau pemeriksaan yang membuktikannya.

## Lingkup

Menarik email dari kotak surat Gmail lewat IMAP dengan app password, secara otomatis tiap beberapa menit dan lewat tombol di halaman Email masuk. Satu dependensi baru, `imapflow`.

Di luar lingkup: membaca isi email menjadi transaksi (parser), layar Tinjau, masuk dengan akun Google, dan membaca Gmail lewat OAuth. Keempatnya fase sendiri. Jalur Cloudflare tidak punya penarik, karena di sana email datang lewat Email Routing.

## Kenapa IMAP lebih dulu

Pemilik memilih dua jalan, OAuth dan IMAP (lihat [dokumen 13](13-cerita-pengguna.md)). IMAP dikerjakan lebih dulu karena tidak butuh proyek Google Cloud: cukup satu app password di `.env`. Harganya, app password membuka seluruh kotak surat, bukan hanya email bank. Karena itu penarik dibatasi tiga hal: hanya membaca, hanya meminta email dari penyedia yang aktif, dan tidak pernah menyimpan kata sandinya di database.

## Syarat

### Hanya membaca

| No | Syarat | Dibuktikan oleh |
|---|---|---|
| SK-01 | Kotak surat dibuka dalam mode baca saja (perintah `EXAMINE`), jadi server menolak perubahan apa pun | WB-182 memeriksa `readOnly`. Perintah `EXAMINE` terlihat di server IMAP tiruan, lihat "Yang dicoba dengan tangan" |
| SK-02 | Isi email diambil tanpa menandainya sudah dibaca (`BODY.PEEK[]`) | WB-182 memeriksa bahwa yang diminta adalah `source`. Perintah `BODY.PEEK[]` terlihat di server IMAP tiruan |
| SK-03 | Penarik tidak punya perintah menghapus, memindah, atau menandai email | Dibaca dari `src/imap.ts`: selain menyambung, mengunci kotak surat, dan pamit, yang dipanggil hanya operasi baca, yaitu `list`, `search`, `fetch`, dan `fetchOne` |

### Apa yang ditarik

| No | Syarat | Dibuktikan oleh |
|---|---|---|
| SK-10 | Yang diminta ke server hanya email dari domain penyedia yang aktif di halaman Sumber. Pencarian di server mencocokkan potongan teks, jadi hasilnya disaring lagi: hanya alamat dengan domain itu atau subdomainnya yang diunduh | WB-170, WB-182 |
| SK-11 | Tanpa penyedia yang aktif, sambungan tidak dibuka sama sekali | WB-172 |
| SK-12 | Email dicari paling jauh `SYNC_SINCE_DAYS` hari ke belakang, bawaan 30 | WB-170 |
| SK-13 | Email yang sudah tersimpan tidak diunduh lagi. Pengenalnya `Message-ID`. Email tanpa `Message-ID` diunduh lagi tiap penarikan, karena baru bisa dikenali setelah isinya dibaca | WB-171 |
| SK-14 | Email tanpa `Message-ID` diberi sidik jari dari isinya, jadi tetap tidak tergandakan. Pengecualian: yang juga di atas 5 MB tidak diunduh, jadi pengenalnya pengirim dan waktu terima. Dua email besar tanpa `Message-ID` dari pengirim yang sama pada detik yang sama akan dianggap satu | WB-177, WB-173 |
| SK-15 | Email di atas 5 MB tidak diunduh. Yang disimpan hanya pengirim dan subjeknya | WB-173 |
| SK-16 | Satu penarikan memproses paling banyak 100 email baru, yang terbaru dulu, termasuk yang terlalu besar. Sisanya ditarik berikutnya | WB-174 |
| SK-17 | Waktu masuk yang disimpan adalah waktu Gmail menerima email itu, bukan waktu ditarik | WB-170 |
| SK-18 | Email yang ditarik melewati aturan penyedia yang sama dengan pintu lain | WB-170 |
| SK-19 | Di Gmail yang dibuka adalah folder Semua Email, supaya email yang sudah diarsipkan atau diberi label ikut terbaca. Server tanpa folder itu memakai INBOX | Dicoba dengan server IMAP tiruan |

### Kapan ditarik

| No | Syarat | Dibuktikan oleh |
|---|---|---|
| SK-20 | Penarik hanya jalan kalau `GMAIL_USER` dan `GMAIL_APP_PASSWORD` diisi | WB-178, BB-28 |
| SK-21 | Otomatis sekali saat aplikasi mulai, lalu tiap `SYNC_INTERVAL_MINUTES` menit, bawaan 15, paling lama 1440. Nilai 0 berarti hanya lewat tombol. Nilai yang bukan angka diganti bawaannya | Dibaca dari `src/node.ts`, dan dicoba dengan tangan memakai nilai `abc`. Belum diuji otomatis |
| SK-22 | Tombol "Tarik email sekarang" di halaman Email masuk menjalankan satu penarikan lalu kembali ke daftar | WB-179 |
| SK-23 | Hanya satu penarikan dalam satu waktu. Penarikan otomatis dan tombol tidak saling menabrak | WB-176 |
| SK-24 | Tombol dijaga pemeriksaan asal yang sama dengan formulir lain | WB-179 |

### Yang terlihat pemakai

| No | Syarat | Dibuktikan oleh |
|---|---|---|
| SK-30 | Halaman Email masuk menulis kapan terakhir ditarik dan hasilnya: berapa baru, berapa sudah ada | WB-179 |
| SK-31 | Penarikan yang gagal tampil dengan warna aksen, menyebut jenis penyebabnya dan apa yang harus dilakukan. Login ditolak, sambungan gagal atau putus, dan pencarian ditolak server dibedakan dari kotak surat yang kosong | WB-175, WB-183, dilihat di browser |
| SK-32 | Pesan asli dari server hanya masuk log aplikasi. Tidak disimpan di database dan tidak tampil di halaman | WB-175 |
| SK-33 | Tanpa penarik tidak ada tombol, dan keadaan kosong menyebut apa yang perlu diisi | WB-31, WB-178 |
| SK-34 | Saat daftar masih kosong, menarik email adalah satu-satunya tombol utama. Setelah ada isi, tombolnya menjadi tombol kedua | WB-179 |
| SK-35 | Catatan penarikan yang rusak atau bentuknya salah tidak merusak halaman | WB-180 |
| SK-36 | Gagal menutup sambungan tidak menggantikan hasil penarikan yang sudah tersimpan | WB-181 |

### Rahasia

| No | Syarat | Dibuktikan oleh |
|---|---|---|
| SK-40 | App password hanya dibaca dari environment. Tidak ditulis ke database, log, atau halaman | Dibaca dari `src/node.ts` dan `src/imap.ts`. WB-175 memeriksa bahwa yang disimpan hanya jenis kegagalan |

## Yang dicoba dengan tangan

Uji otomatis untuk `src/imap.ts` memakai klien tiruan (WB-182, WB-183), jadi yang terbukti di sana adalah panggilan ke pustaka, bukan percakapan dengan server. Untuk itu ia dicoba terhadap server IMAP tiruan di komputer ini, dengan sertifikat buatan sendiri. Perintah yang diterima server itu dari penarik:

```
LOGIN
LIST "" "*"
EXAMINE "[Gmail]/Semua Email"
UID SEARCH SINCE 17-Nov-2026 OR OR OR FROM bni.co.id FROM jago.com OR FROM bankmandiri.co.id FROM ovo.co.id FROM seabank.co.id
UID FETCH 11 (UID ENVELOPE INTERNALDATE RFC822.SIZE)
UID FETCH 11 (BODY.PEEK[] UID)
LOGOUT
```

Lewat aplikasi yang jalan, tombol ditekan di browser, satu email berlabel `[UJI]` masuk ke daftar, dan kabarnya tertulis. Setelah server tiruan dimatikan, tombol yang sama menampilkan kegagalan sambungan. Login yang ditolak juga dicoba dan terbaca sebagai kegagalan login.

## Yang belum dibuktikan

- **Gmail yang sungguhan.** Server tiruan menjawab sesuai yang saya tulis sendiri, jadi ia membuktikan perintah yang dikirim, bukan jawaban Gmail. Yang belum dilihat: nama folder Semua Email di akun pemilik, pencarian `FROM` dengan banyak domain di Gmail, dan apakah email tetap belum dibaca setelah ditarik.
- **Penarikan otomatis tiap beberapa menit** belum dibiarkan jalan lama.
- **Kotak surat yang besar.** Batas 100 email per penarikan dipilih dengan perkiraan, belum diukur.
- **Docker.** Image dengan dependensi baru belum dibangun.

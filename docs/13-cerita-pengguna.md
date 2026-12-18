# Cerita pengguna dan rujukan alur

Ditulis 18 Desember 2026 dari permintaan pemilik. Dokumen ini menjawab satu pertanyaan: cerita mana yang sudah bisa dijalani, mana yang belum, dan apa yang menahannya.

Tujuan akhirnya dua. Pertama, mencatat keuangan pemilik sendiri. Kedua, sistemnya bisa dipasang dan dipakai orang lain dengan mudah. Yang membedakan Wragad dari aplikasi sejenis adalah satu hal: transaksi tercatat sendiri dari email bank dan dompet.

## Cerita pengguna

Status "Jalan" berarti ada uji otomatis yang membuktikannya. "Sebagian" berarti ada bagian yang jalan dan ada yang belum. "Belum" berarti belum ada kodenya.

| No | Sebagai pengguna, saya bisa | Status | Bukti atau yang menahan |
|---|---|---|---|
| CP-01 | Mencatat transaksi dengan tangan | Jalan | TR-20 sampai TR-27 di [dokumen 12](12-spesifikasi-transaksi.md) |
| CP-02 | Mendapat transaksi tercatat sendiri dari email akun yang sudah login | Sebagian | Email sudah ditarik sendiri dari Gmail lewat IMAP ([dokumen 14](14-spesifikasi-sinkron.md)), baru dicoba dengan server tiruan. Kalau pembaca AI dinyalakan, tiap email berakhir di salah satu dari tiga: menjadi transaksi yang menunggu di layar Tinjau, dinilai bukan transaksi dan diabaikan, atau gagal dibaca dan tampil di Tinjau dengan alasannya ([dokumen 15](15-spesifikasi-tinjau-ai.md)). Yang belum: parser aturan tanpa AI, dan jalan OAuth |
| CP-03 | Mengandalkan sistem untuk memilah email mana yang transaksi | Sebagian | Aturan pengirim dan subjek jalan (SP-01 sampai SP-05). Pengenal dari isi email bisa dilatih lewat notebook (CP-12), tetapi belum dipakai aplikasi |
| CP-04 | Mencatat dari foto struk | Belum | Lapisan penyedia AI sudah ada, tetapi membaca gambar butuh model yang bisa melihat. Model lokal di komputer pemilik belum ada yang bisa, dan unggah berkas butuh batas ukuran serta penyimpanan sendiri |
| CP-05 | Memakainya di berbagai perangkat | Sebagian | Layar email diperiksa dari 320 sampai 1280 px. Layar transaksi, ringkasan, Sumber, dan Pengaturan baru diperiksa di 375 dan 1280 px. Aplikasinya masih hanya bisa dibuka dari komputer tempat ia jalan. Membukanya dari HP butuh login lebih dulu |
| CP-06 | Memilih LLM yang dipakai, atau menyambungkan lewat MCP | Sebagian | Lewat MCP jalan untuk klien yang berbicara MCP lewat HTTP dengan header Bearer (WB-161 sampai WB-164). Baru dicoba dengan klien dari SDK MCP, belum dengan Claude Desktop atau klien lain. Isi email yang dibaca klien ikut terkirim ke penyedia model klien itu. Pembaca AI di dalam Wragad bisa memakai Ollama, OpenAI, Gemini, atau Claude lewat `.env` (TA-01, WB-201). Baru dicoba dengan Ollama |
| CP-07 | Mengatur email pengirim mana yang dibaca | Jalan | SP-01 sampai SP-09. Domain penyedia yang aktif juga menentukan email mana yang diminta ke Gmail (SK-10). Kata kunci subjek baru berlaku setelah email diunduh |
| CP-08 | Memakainya tanpa belajar dulu | Sebagian | Alurnya mengikuti pola di bagian rujukan. Uji lima detik pada pemilik belum dijalankan |
| CP-09 | Menyimpan data secara persisten | Jalan | BB-23, BB-26 |
| CP-10 | Menekan tombol untuk menyinkronkan email sekarang juga | Jalan | SK-22, SK-23, SK-30 di [dokumen 14](14-spesifikasi-sinkron.md). Tombol tarik hanya menarik. Membaca lewat tombol di layar Tinjau terbukti oleh WB-203 dan dicoba di browser. Kalau AI dinyalakan, penarikan otomatis disusul pembacaan, tetapi jalur otomatis itu belum dicoba dengan penarikan sungguhan |
| CP-11 | Menyinkronkan dan membaca transaksi lewat MCP | Sebagian | Membaca email yang sudah masuk dan mencatatnya jalan (WB-160 sampai WB-167). Email yang dicatat ditandai terbaca dan tidak bisa dicatat dua kali. Menarik email baru dari Gmail lewat MCP belum ada: penariknya sudah ada, tetapi belum dibuka sebagai alat MCP |
| CP-12 | Mengandalkan model pembelajaran mesin untuk mengenali email transaksi, dengan notebook yang bisa dijalankan ulang | Sebagian | Skrip ekspor dan notebook ada (WB-190 sampai WB-194). Notebook dijalankan sampai selesai dengan data karangan, belum dengan email asli. Aplikasi belum memakai modelnya: itu menunggu angka dari data pemilik |
| CP-13 | Memasangnya untuk diri sendiri walaupun bukan pemilik proyek | Sebagian | Jalan dengan satu perintah Docker, satu pemakai per pemasangan (sudah diputuskan). Yang belum: panduan memasang bagi orang lain, termasuk membuat OAuth client sendiri |

## Syarat layar Sumber dan Pengaturan

| No | Syarat | Diperiksa dengan |
|---|---|---|
| SP-01 | Email dari domain penyedia yang aktif, termasuk subdomainnya, berstatus Belum diproses. Domain yang hanya mirip tidak dikenali | WB-131, BB-25 |
| SP-02 | Email dari pengirim lain tetap disimpan dan berstatus Diabaikan | WB-137, WB-145, BB-25 |
| SP-03 | Kata tolak menang atas kata terima. Kalau kata terima diisi, subjek harus memuat salah satunya | WB-132 |
| SP-04 | Penyedia bawaan dipasang sekali. Yang sudah diubah pemakai tidak ditimpa | WB-134 |
| SP-05 | Aturan bertahan setelah aplikasi dinyalakan ulang | BB-26 |
| SP-06 | Penyedia bisa ditambah dan diubah. Domain kembar ditolak dengan pesan di kolomnya | WB-135, WB-142, WB-143 |
| SP-07 | Alamat lengkap yang ditempel dipotong menjadi domainnya | WB-133 |
| SP-08 | Penyedia bawaan yang hilang bisa dipasang lagi | WB-144 |
| SP-09 | Layar Sumber menghitung email per status dan menyebut kapan yang terakhir masuk | WB-141 |
| SP-10 | Nama tampilan bisa disimpan, dikosongkan, dan tampil di ringkasan bulan | WB-151 |
| SP-11 | Kategori bisa ditambah dan diganti namanya. Nama kembar dan nama kosong ditolak | WB-136, WB-152, BB-27 |
| SP-12 | Halaman Pengaturan menyatakan bahwa rahasia tidak diatur dari web | WB-150 |
| SP-13 | Isi formulir ditampilkan sebagai huruf, dan formulir dari situs lain ditolak | WB-153, BB-27 |

## Syarat keadaan kosong

| No | Syarat | Diperiksa dengan |
|---|---|---|
| KK-01 | Tiap daftar yang kosong menampilkan satu blok: judul yang menyebut apa yang kosong, kalimat alasan, dan paling banyak satu tombol | WB-31, WB-110, WB-122, WB-140, WB-150 |
| KK-02 | Layar yang kosong hanya punya satu tombol utama | WB-31, WB-110 |
| KK-03 | Ringkasan bulan yang kosong tetap menampilkan dua jumlah sebagai Rp0 | WB-122 |
| KK-04 | Tidak ada data contoh karangan di layar mana pun | Dibaca dari kode: tidak ada teks contoh di `src/` |
| KK-05 | Teks di dalam blok dan bingkainya lolos kontras | Diukur: teks 6,32:1 terang dan 6,69:1 gelap. Bingkai 3,52:1 terang dan 4,65:1 gelap |

## Rujukan alur

Dikumpulkan lewat riset web pada 18 Desember 2026. Yang tidak bisa diverifikasi dari situs atau halaman bantuan produknya tidak dimasukkan.

Pola yang dipakai kebanyakan aplikasi pencatat keuangan, dan sikap Wragad terhadapnya:

| Pola | Terlihat di | Di Wragad |
|---|---|---|
| Impor otomatis berdampingan dengan catat manual, tidak menggantikannya | [Bankless Budget](https://banklessbudget.com/), [FinArt](https://finart.app/), [YNAB](https://support.ynab.com/en_us/how-to-add-transactions-in-ynab-HyDwA_byi) | Diikuti. Catat manual sudah jalan lebih dulu |
| Empat sampai enam bagian utama: beranda atau ringkasan, daftar transaksi, pengaturan | Bankless Budget, FinArt, YNAB | Diikuti. Lima menu |
| Kategori disarankan sistem, lalu dibetulkan di transaksinya | Bankless Budget, FinArt | Direncanakan bersama pembaca email |
| Hasil impor tetap bisa diubah | Bankless Budget, FinArt, [Equilibrio](https://workspace.google.com/marketplace/app/equilibrio/1022979622650) | Diikuti. Formulir ubah sama untuk semua sumber |
| Impor melaporkan jumlahnya, misalnya berapa email dibaca dan berapa transaksi ditambah | Bankless Budget, [YNAB](https://support.ynab.com/en_us/linked-accounts-in-ynab-B1991f2Cc) | Jalan di tombol tarik: berapa email baru dan berapa yang sudah ada (SK-30). Jumlah transaksi belum, karena pembaca isi belum ada |
| Antrean konfirmasi sebelum transaksi dihitung | Hanya YNAB dan Equilibrio | Dipakai sebagian: hanya untuk hasil baca yang meragukan (status `perlu_ditinjau`) |
| Foto struk sebagai jalan masuk kedua | Money Lover, Finma | Direncanakan (CP-04) |

Yang membaca email melakukannya dengan tiga cara berbeda: membaca satu label Gmail yang dibuat pemakai (Bankless Budget), membaca seluruh kotak masuk lewat OAuth ([Receiptle](https://github.com/FedericoDeniard/money-tracker)), atau pemakai mengirim satu email dengan tangan (Equilibrio). Beberapa penjual mengakui sendiri bahwa tidak semua format email bank terbaca. Itu alasan Wragad menyimpan email mentah lebih dulu dan menampilkan yang gagal dibaca.

Batasan Gmail yang menentukan rancangan:

- Izin membaca Gmail (`gmail.readonly`) termasuk golongan terbatas. Aplikasi publik yang memakainya harus lolos pemeriksaan Google, dan pemeriksaan keamanan tahunan kalau datanya disimpan di server ([sumber](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification)).
- Pemakaian pribadi dan status Testing dikecualikan. Di status Testing paling banyak 100 pemakai uji, dan izinnya kedaluwarsa setelah 7 hari ([sumber](https://support.google.com/cloud/answer/15549945)).
- App password butuh verifikasi dua langkah, tidak disarankan Google, dan memberi akses ke seluruh akun, bukan hanya membaca ([sumber](https://support.google.com/mail/answer/185833)).

Artinya untuk CP-13: orang lain yang memasang Wragad harus membuat OAuth client miliknya sendiri di Google Cloud, atau memakai app password. Tidak ada jalan "klik login lalu jalan" untuk orang banyak tanpa pemeriksaan Google.

## Keputusan pemilik, 18 Desember 2026

| Pertanyaan | Keputusan | Akibatnya |
|---|---|---|
| Cara membaca Gmail | Keduanya: OAuth dengan izin baca saja sebagai jalan utama, IMAP dengan app password sebagai pilihan | Satu dependensi IMAP. Dokumen 07 sudah diberi catatan tentang keputusan ini. Rincian alurnya ditulis saat fase itu direncanakan |
| Penyedia AI | Bisa dipilih lewat `.env` (Claude, Gemini, OpenAI, atau Ollama lokal), mati secara bawaan | Dipakai hanya saat aturan gagal membaca email, dan untuk foto struk. Kalau penyedia awan dipilih, isi email dan foto dikirim ke sana |
| Data latih model pengenal email | Notebook dan skrip ekspor. Pemilik menjalankannya sendiri pada emailnya | Data dan model tinggal di `privat/`. Notebook masuk repo tanpa keluaran |
| Dipakai orang lain | Satu pemakai per pemasangan | Tidak ada kolom pemilik di tabel, tidak ada pendaftaran akun |

# Strategi parser

Cara mengubah email dari banyak bank dan e-wallet menjadi transaksi, dengan satu mesin umum dan konfigurasi kecil per penyedia.

Status: rancangan. Pengirim, subjek, dan bentuk email di bagian 1 sudah dicek dari kotak masuk pemilik pada 6 Desember 2026. Tanggal, jam, dan nominal yang jadi contoh di dokumen ini karangan: hanya bentuknya yang mengikuti email asli. Yang dibaca adalah versi teks, bukan HTML mentah, jadi struktur tabel HTML tetap harus dipastikan dari berkas `.eml` saat membuat fixture.

## 1. Temuan dari kotak masuk

### Ringkasan per penyedia

| Penyedia | Pengirim | Email per transaksi? | Bentuk | Putusan |
|---|---|---|---|---|
| SeaBank | `alerts@seabank.co.id` | Ya, paling banyak | Tabel rapi | **Parser pertama** |
| Jago | `noreply@jago.com` | Ya | Tabel, label bahasa Inggris. Kartu debit berbentuk kalimat | Parser kedua |
| BNI (wondr) | `wondr@bni.co.id` | Ya | Tabel bertingkat dengan judul bagian | Parser ketiga |
| Mandiri (Livin) | `noreply.livin@bankmandiri.co.id` | Ya | Tabel | Parser keempat |
| OVO | `noreply@ovo.co.id` | Ya, tapi sangat jarang | Tabel | Ditunda, volume terlalu kecil |
| ShopeePay | `booking.id@shopee.com` | Ya, tapi isinya hanya nomor pesanan. Jumlah ada di lampiran PDF | Tidak bisa dibaca dari isi email | Diabaikan dulu |
| GoPay | `no-reply@customers.go-pay.co.id` | **Tidak.** Hanya ringkasan bulanan | | Tidak bisa lewat email |
| DANA | Tidak ditemukan | **Tidak ada email sama sekali** | | Tidak bisa lewat email |
| BCA, BRI | Belum diketahui | Kamu tidak memakainya | | Menunggu contoh email |

Dari delapan penyedia yang kamu pakai, empat bisa diandalkan lewat email: SeaBank, Jago, BNI, Mandiri. GoPay dan DANA tidak mengirim email per transaksi, dan ShopeePay menyembunyikan jumlahnya di PDF.

Celah ini sebagian tertutup sendiri. Belanja Shopee yang dibayar lewat SeaBank Bayar Instan tetap muncul di email SeaBank dengan merchant "Shopee". Top up ke DANA, GoPay, dan ShopeePay juga muncul di email bank sumbernya. Yang benar-benar hilang adalah belanja memakai saldo e-wallet itu sendiri. Untuk itu lihat rancangan bagian 8.

### Subjek yang ditemukan

Subjek menentukan jenis dan arah transaksi, jadi ini bahan konfigurasi.

| Penyedia | Subjek transaksi | Subjek yang harus diabaikan |
|---|---|---|
| SeaBank | "Notifikasi Transaksi SeaBank Bayar Instan", "Notifikasi Transfer SeaBank", "Notifikasi Top Up e-Wallet di SeaBank", "Notifikasi Transaksi Virtual Account SeaBank", "Pengembalian Dana Berhasil" | |
| Jago | "You have made a payment to ...", "You have made a transfer", "You have made a transaction using your debit card", "Yay! You've received some money", "Your Jago Pocket has received some money from ...", "Money has been reversed" | Kunci dan buka kartu, Pocket baru, ubah detail kartu |
| BNI | "Transaksi berhasil!", "Top-up berhasil!" | "Kode tarik tunai siap digunakan!", "Quick Access ...", "Pengkinian data ..." |
| Mandiri | "Top-up Berhasil", "Transfer Berhasil", "Pembayaran Berhasil" (dengan dan tanpa tanda seru) | Semua "... Tidak Berhasil", blokir kartu, laporan bulanan dari `consolidatedstatement@` |
| OVO | "OVO QR Payment Receipt" | Semua dari `noreply@ovo.id`, itu promosi |

### Label dan format yang ditemukan

| Penyedia | Jumlah | Tujuan | Waktu | Referensi |
|---|---|---|---|---|
| SeaBank | "Jumlah", "Biaya" | "Nama Merchant" | "Waktu Transaksi": `01 Jan 2026 09:00`, tanpa zona | "No. Referensi" |
| Jago | "Amount", "Tip Amount" | "To" | "Transaction Date": `01 January 2026, 09:00 WIB`, kadang tanpa koma | Tidak ada |
| BNI | "Nominal", "Biaya transaksi", "Total" | Di bawah judul bagian "Tujuan" atau "Penerima", bukan pasangan label dan nilai | "Tanggal" dan "Waktu" di dua baris terpisah. Dua format tanggal: `01-November-2026` dan `02 Desember 2026` | "Ref ID" atau "Nomor Jurnal" |
| Mandiri | "Nominal Top-up", "Biaya Transaksi", "Total Transaksi" | Di bawah judul "Penyedia Jasa" | "Tanggal" `01 Nov 2026` dan "Jam" `09:00:00 WIB` terpisah | "No. Referensi" |
| OVO | "Pembayaran", "Tip", "Total" | "Nama Toko" | Di judul email, bukan di tabel | "No. Referensi" |

Format rupiah yang muncul: `Rp 12.300`, `Rp50.000`, `Rp 45.000,00`. Ketiganya sudah tercakup aturan di bagian 4.

### Apa artinya untuk algoritma

Dugaan "kebanyakan berbentuk tabel" terbukti untuk kelima penyedia yang emailnya bisa dibaca. Algoritma B tetap menjadi inti. Tetapi mesinnya perlu empat kemampuan yang tidak ada di rancangan awal:

1. **Daftar subjek yang diizinkan, bukan daftar yang diabaikan.** Mandiri mengirim "Top-up Tidak Berhasil" dengan tabel yang sama persis seperti yang berhasil. Kalau hanya menyaring kata "promo" dan "OTP", transaksi gagal akan tercatat sebagai pengeluaran. Jadi tiap penyedia mendaftar subjek yang sah, dan sisanya diabaikan.
2. **Tanggal dan jam di baris terpisah.** BNI dan Mandiri memisahkannya. Mesin menggabungkan kolom `tanggal` dan `jam` sebelum mengubahnya jadi waktu.
3. **Nilai di bawah judul bagian.** Tujuan pada BNI dan Mandiri bukan pasangan label dan nilai, melainkan baris setelah judul "Tujuan" atau "Penyedia Jasa". Ini ditangani dengan pola regex di konfigurasi penyedia (algoritma A sebagai pelengkap, seperti yang direncanakan).
4. **Label ganda dan urutan pilihan.** BNI menulis "Total" dua kali. Untuk jumlah, urutannya: total, lalu nominal. Total dipilih karena sudah termasuk biaya admin, yang memang uang keluar.

Dua pengecualian dari tabel: email kartu debit Jago berbentuk satu kalimat tanpa merchant dan tanpa waktu (waktu diambil dari tanggal email, merchant dikosongkan untuk kamu isi saat meninjau), dan ShopeePay yang butuh pembacaan PDF.

### Di luar daftar: struk dari merchant

Kotak masukmu juga berisi struk dari Grab, Apple, Google Play, MyPertamina, dan Midtrans. Ini bukan sumber dana, jadi menurut aturan di bagian 5 tidak dicatat sebagai transaksi. Catatan: kalau pembayarannya memakai GoPay, DANA, atau kartu yang tidak mengirim email, struk inilah satu-satunya jejaknya. Ini bahan pertimbangan untuk fase 4, bukan sekarang.

## 2. Alur per email

```
email mentah
  1. normalisasi     HTML jadi teks, sel tabel tetap terpisah
  2. kenali penyedia dari domain pengirim
  3. saring jenis    transaksi, atau promo/OTP/login (diabaikan)
  4. ekstrak         pasangan label dan nilai, lalu petakan ke kolom
  5. validasi        jumlah, waktu, arah harus ada
  6. simpan          lengkap: perlu_ditinjau. Kurang: gagal, tampil di Tinjau
```

Langkah 1, 5, dan 6 sama untuk semua penyedia. Langkah 2, 3, dan 4 dibaca dari konfigurasi penyedia.

## 3. Mengenali penyedia

Pakai domain pengirim, bukan isi email. Alasannya: domain pengirim pasti dan pengecekannya satu pencarian di tabel, sedangkan isi email berubah tiap bank merombak templat.

```
bankmandiri.co.id -> mandiri
jago.com          -> jago
```

Tiga catatan:

- Auto-forward Gmail mempertahankan header `From` asli, jadi domain bank tetap terbaca setelah diteruskan.
- Cocokkan domain, bukan alamat lengkap. Satu bank sering punya beberapa alamat (`noreply@`, `info@`, `notifikasi@`).
- Domain pengirim bisa dipalsukan. Pengaman utamanya tetap alamat ingest yang rahasia dan syarat "diteruskan dari Gmail-ku". Semua transaksi juga lewat tinjauanmu dulu.

Email dari domain yang tidak dikenal disimpan dengan status `diabaikan`, tidak dibuang. Kalau ternyata itu bank baru, tinggal tambah konfigurasi dan parse ulang.

## 4. Mengekstrak: lima algoritma

| | Algoritma | Cara kerja | Kuat | Lemah |
|---|---|---|---|---|
| A | Regex ke seluruh teks | Satu pola per kolom per bank, contoh `Nominal\s*:?\s*Rp\s?([\d.,]+)` | Paling mudah ditulis dan dipahami | Patah saat bank mengubah urutan atau susunan kalimat. Tiap bank butuh pola sendiri untuk tiap kolom |
| B | Pasangan label dan nilai | Email diubah jadi daftar `{label: nilai}`, lalu label dipetakan ke kolom lewat kamus sinonim | Satu mesin untuk semua bank. Tahan terhadap perubahan urutan dan tampilan | Tidak jalan untuk email berbentuk kalimat |
| C | Heuristik umum | Cari semua angka berawalan `Rp`, beri skor: dekat kata "total" naik, dekat "saldo" atau "biaya admin" turun | Jalan untuk bank yang belum dikenal | Sering salah pilih angka. Tidak bisa menebak merchant |
| D | LLM | Kirim isi email ke model, minta JSON | Tahan terhadap format apa pun | Berbayar per email, data keuangan keluar ke pihak ketiga, hasil tidak selalu sama, sulit dites |
| E | Pembelajaran templat atau NER | Sistem mempelajari templat dari contoh | Tidak perlu aturan tangan | Butuh banyak data berlabel. Berlebihan untuk satu orang |

### Yang dipakai: B sebagai inti, A sebagai pelengkap, C sebagai jaring pengaman

Email bukti transaksi di Indonesia umumnya berbentuk tabel rincian: baris "Nominal", "Penerima", "Tanggal", "No. Referensi". Algoritma B memanfaatkan bentuk itu. Pengecekan kotak masuk (bagian 1) membenarkannya untuk SeaBank, Jago, BNI, Mandiri, dan OVO.

Susunannya:

1. **B dulu.** Kalau jumlah, waktu, dan arah dapat, selesai.
2. **A untuk kolom yang tidak dapat dari B.** Misalnya email berbentuk kalimat: "Kamu telah membayar Rp25.000 ke Warung X". Pola regex ditulis di konfigurasi penyedia itu saja.
3. **C kalau penyedia tidak dikenal atau B dan A gagal.** Hasilnya selalu ditandai "tebakan" di layar Tinjau, tidak pernah dikonfirmasi otomatis.
4. **D tidak dibuat sekarang.** Kalau nanti dipakai, gunanya membantumu menyusun draf konfigurasi untuk bank baru dari satu contoh email, bukan memproses tiap email yang masuk.

### Cara kerja algoritma B

**Langkah 1, ambil pasangan.** Dari HTML: tiap baris tabel yang punya dua sel menjadi satu pasangan. Dari teks: tiap baris berbentuk `Label : nilai` menjadi satu pasangan.

```
Nominal          Rp 150.000,00      -> {"nominal": "Rp 150.000,00"}
Penerima         WARUNG X           -> {"penerima": "WARUNG X"}
Tanggal          06 Des 2026 14:03  -> {"tanggal": "06 Des 2026 14:03"}
```

**Langkah 2, petakan label.** Satu kamus sinonim bersama, yang bisa ditimpa per penyedia.

| Kolom | Label yang dikenali (awal, akan bertambah) |
|---|---|
| jumlah | nominal, jumlah, total, total pembayaran, total transaksi, amount |
| merchant | penerima, nama penerima, merchant, tujuan, dibayar ke, beneficiary |
| waktu | tanggal, waktu, tanggal transaksi, date, time |
| akun | rekening sumber, sumber dana, dari rekening, source |
| referensi | no. referensi, nomor referensi, id transaksi, reference |

**Langkah 3, ubah nilai jadi tipe.** Dua fungsi kecil yang dites paling ketat, karena dipakai semua penyedia.

*Rupiah.* Format yang harus ditangani: `Rp 1.250.000,00`, `Rp1.250.000`, `IDR 1,250,000.00`. Aturannya: buang simbol mata uang. Kalau pemisah terakhir diikuti tepat dua digit, itu desimal dan dibuang. Semua pemisah lain adalah pemisah ribuan. Hasilnya integer.

*Waktu.* Format yang harus ditangani: `06 Des 2026 14:03:22 WIB`, `6 Desember 2026`, `06/12/2026 14:03`. Nama bulan Indonesia dan Inggris. WIB, WITA, WIT diubah ke UTC. Kalau email tidak menyebut zona, anggap WIB. Kalau tidak ada waktu sama sekali, pakai waktu email diterima dan tandai.

### Bentuk konfigurasi satu penyedia

Satu berkas per penyedia, isinya sebagian besar data:

```ts
export const jago: Provider = {
  id: 'jago',
  domains: ['jago.com'],
  subjects: [                         // hanya subjek ini yang diproses
    { match: /^You have made a payment to/i, direction: 'keluar' },
    { match: /^You have made a transfer/i, direction: 'keluar' },
    { match: /using your debit card/i, direction: 'keluar' },
    { match: /received some money/i, direction: 'masuk' },
    { match: /^Money has been reversed/i, direction: 'masuk' },
  ],
  labels: {                           // tambahan di luar kamus bersama
    amount: ['amount'],
    merchant: ['to'],
    time: ['transaction date'],
  },
  patterns: {                         // untuk email kartu debit yang berbentuk kalimat
    amount: /transaction of (Rp\s?[\d.,]+)/i,
  },
}
```

Ini masih sesuai aturan "satu bank satu berkas". Bedanya: menambah bank kebanyakan berarti mengisi data, bukan menulis logika baru. Itulah prinsip open-closed dalam bentuk paling sederhana.

## 5. Tiga jebakan khas Indonesia

**Satu belanja, tiga email.** Beli di Shopee dan bayar dengan SeaBank bisa menghasilkan email pesanan Shopee, email ShopeePay, dan email SeaBank. Kalau ketiganya dicatat, pengeluaran terhitung tiga kali.

Aturannya: yang dicatat sebagai pengeluaran hanya email dari sumber dana (bank atau e-wallet yang saldonya berkurang). Email pesanan marketplace tidak menjadi transaksi. Nanti boleh dipakai untuk melengkapi nama barang, di fase 4.

**Top up bukan pengeluaran.** Isi saldo GoPay dari Mandiri menghasilkan "keluar" di Mandiri dan "masuk" di GoPay. Uangmu tidak berkurang, hanya pindah.

Aturannya: kolom `arah` punya nilai ketiga, `pindah`. Di awal kamu yang menandainya saat meninjau. Setelah polanya terlihat dari data asli, baru dibuat aturan otomatis (misal: keluar dari bank dengan tujuan mengandung "GOPAY" atau "TOPUP").

**Email yang sama, dua kali.** Sudah ditangani `message_id`. Tambahan: `kunci_dedup` dibentuk dari penyedia + nomor referensi kalau ada, supaya email pengingat dengan nomor referensi yang sama tidak menjadi transaksi kedua.

## 6. Yang berubah di rancangan

- `transaksi.arah` menjadi `keluar | masuk | pindah`.
- `transaksi` mendapat kolom `penyedia`, `referensi`, dan `tebakan` (benar kalau hasil algoritma C).
- `src/parsers/` berisi: `engine.ts` (algoritma B), `rupiah.ts`, `waktu.ts`, `fallback.ts` (algoritma C), dan `providers/` satu berkas per penyedia.

## 7. Urutan mengerjakan

1. Unduh contoh `.eml` untuk SeaBank, Jago, BNI, dan Mandiri, minimal satu per subjek di tabel bagian 1. Samarkan sebelum disimpan.
2. Tulis `rupiah.ts` dan `waktu.ts` beserta tesnya. Format yang harus lulus sudah terdaftar di bagian 1.
3. Tulis mesin B dengan SeaBank: volumenya terbesar dan tabelnya paling rapi.
4. Tambah Jago, lalu BNI, lalu Mandiri. Tiap penyedia: fixture dulu, tes, lalu konfigurasi.
5. OVO, BCA, dan BRI menyusul kalau ada kebutuhan dan contoh email.
6. ShopeePay, GoPay, dan DANA tidak dikerjakan lewat email. Putuskan jalurnya setelah empat parser pertama dipakai sebulan dan terlihat berapa banyak yang terlewat.

## 8. Pembaruan 6 Desember: pengirim tambahan dan usulan lapis ekstraksi

Status: usulan, belum disetujui. Tidak ada kode yang berubah.

### Laporan dari sesi Claude lain

Pemilik mencoba pencatatan lewat sesi Claude lain dan membawa daftar pengirim. Yang cocok dengan bagian 1 tidak diulang di sini.

| Pengirim | Isi menurut laporan | Status |
|---|---|---|
| `consolidatedstatement@bankmandiri.co.id` | Mutasi bulanan, PDF berpassword | Belum saya cek. Dilewati: bukan transaksi satuan |
| `no-reply@flip.id` | Transfer lewat Flip | Belum saya cek |
| `no-reply@customers.go-pay.co.id` | Kebanyakan promo | Sejalan dengan bagian 1 |
| `info@mail.shopee.co.id` | Pesanan Shopee | Belum saya cek. Bukan sumber dana, rawan catat ganda dengan ShopeePay |
| `no-reply@grab.com` | Struk Grab | Belum saya cek |
| `noreply@pertamina.com` | Struk MyPertamina | Belum saya cek |
| `noreply@midtrans.com` | QRIS banyak merchant, nama merchant di nama pengirim | Belum saya cek |
| `payments-noreply@google.com`, `no_reply@email.apple.com`, alamat `billing+...@stripe.com`, `no-reply@blibli.com` | Tagihan dan langganan | Belum saya cek |

Dua hal di laporan itu tidak cocok dengan kotak masuk:

- **SeaBank ada emailnya.** Laporan menyebut SeaBank tanpa email. Pencarian `from:seabank.co.id` hari ini menemukan banyak email dari `alerts@seabank.co.id`. SeaBank tetap parser pertama.
- **OVO punya dua domain.** `noreply@ovo.id` berisi promo, struk datang dari `noreply@ovo.co.id`. Pencocokan domain harus menyebut `ovo.co.id`, bukan `ovo.id`.

Yang diambil dari laporan: cocokkan pengirim berdasarkan domain (sudah begitu di bagian 3), dan subjek "Money has been reversed" dari Jago masuk daftar yang dikecualikan bersama "Tidak Berhasil" dari Mandiri. Allowlist subjek sudah menolak keduanya tanpa aturan tambahan.

### Usulan: empat lapis, dari yang paling murah

Pemilik ingin input manual tersedia, dan terbuka pada AI atau machine learning supaya lebih akurat.

| Lapis | Untuk apa | Biaya | Hasilnya |
|---|---|---|---|
| 1. Input manual | Tunai, DANA, GoPay, apa pun yang tidak punya email | Nol | Langsung sah |
| 2. Aturan (mesin B di bagian 4) | Bank dengan format tetap: SeaBank, Jago, BNI, Mandiri | Nol | Sah kalau semua kolom wajib terisi |
| 3. LLM sebagai cadangan | Email yang lolos pengirim tetapi gagal di lapis 2, dan pengirim berekor panjang (Midtrans, Grab, Pertamina, Stripe, Apple, Google) | Per email, hanya untuk yang gagal | Selalu ditandai tebakan, masuk Tinjau |
| 4. Claude lewat MCP | Mengisi riwayat lama sekali jalan, dan bertanya tentang data | Kuota langganan | Dikerjakan manusia bersama Claude |

Alasan urutannya:

- **Aturan lebih tepat daripada LLM untuk format tetap.** Email bank berbentuk tabel yang sama tiap kali. Aturan membaca angka persis seperti tertulis dan bisa diuji dengan fixture. LLM bisa salah baca digit, dan salahnya tidak terlihat.
- **LLM unggul di ekor panjang.** Sepuluh merchant dengan sepuluh format tidak sepadan ditulis sepuluh parser. Satu panggilan dengan keluaran terstruktur menggantikan semuanya, asal hasilnya ditinjau.
- **Model machine learning sendiri ditolak.** Ia butuh ratusan email berlabel dan dilatih ulang tiap format berubah. LLM mengerjakan hal yang sama tanpa dilatih.
- **MCP bukan jalur harian.** Ia butuh sesi Claude yang terbuka. Untuk riwayat lama justru cocok, karena dikerjakan sekali dan diawasi.

Lapis 3 mengubah keputusan lama "tanpa LLM per email" menjadi "LLM hanya untuk email yang gagal diurai aturan". Parser tetap fungsi murni: panggilan LLM terjadi di luar parser, setelah parser mengembalikan `null`.

### Yang harus diputuskan pemilik sebelum lapis 3 dibuat

- **Isi email bank dikirim ke penyedia model.** Workers AI: data tetap di Cloudflare, tanpa kunci tambahan, modelnya lebih kecil. Claude API: lebih teliti, butuh kunci API dan biaya per pemakaian, isi email dikirim ke Anthropic.
- **Biaya belum dihitung.** Volumenya kecil karena hanya email yang gagal, tetapi angkanya dicek dari halaman harga saat merencanakan, bukan dikira-kira.

### Catatan 18 Desember 2026

Pemilik memilih membuat lapis 3 lebih dulu, sebelum parser aturan, karena parser aturan menunggu contoh email darinya. Penyedia model bisa dipilih lewat `.env`, dengan Ollama di komputer sendiri sebagai pilihan yang tidak mengirim data ke luar. Rinciannya di [dokumen 15](15-spesifikasi-tinjau-ai.md).

### Akibat ke tahapan

Rencana semula, sebelum catatan 18 Desember di atas: input manual butuh tabel transaksi, jadi ia masuk fase 2 bersama parser pertama. Lapis 3 dikerjakan setelah empat parser bank jalan, supaya terlihat dulu berapa email yang benar-benar gagal. Urutan lapis 3 sudah diganti, urutan input manual sudah terjadi.

# Cara berkontribusi

Wragad mencatat pengeluaran dari email transaksi bank. Proyek ini kecil dan dirawat satu orang, jadi aturannya dibuat supaya kode tetap bisa dibaca dan dirawat dengan tangan.

Status dokumen: draf pertama, 6 Desember 2026. Repo belum publik.

## Sebelum mulai

- **Perbaikan kecil** (salah ketik, bug yang jelas): langsung buat pull request.
- **Parser bank baru, fitur, atau perubahan skema**: buka issue dulu. Jelaskan masalahnya, bukan hanya solusinya. Tunggu jawaban sebelum menulis kode, supaya kerjamu tidak sia-sia.
- Baca bagian "Yang sengaja tidak dibuat" di [docs/01-rancangan.md](docs/01-rancangan.md). Usulan yang masuk daftar itu kemungkinan besar ditolak.

## Data pribadi: aturan yang tidak bisa ditawar

Proyek ini bekerja dengan email bank. Satu fixture yang lolos tanpa disamarkan berarti data keuangan seseorang terbuka selamanya di riwayat git.

- Jangan pernah menempel email asli di issue, pull request, atau commit.
- Fixture di `test/fixtures/` harus sudah disamarkan sebelum di-commit.
- Email asli untuk percobaan sendiri disimpan di `test/fixtures/asli/`. Folder itu tidak masuk git.
- Jangan menulis secret (app password, kunci API) ke berkas yang masuk git.

Yang diganti saat menyamarkan fixture:

| Data | Diganti dengan |
|---|---|
| Nama orang | `NAMA PENGIRIM`, `NAMA PENERIMA` |
| Nomor rekening, kartu, telepon | Angka pengganti dengan panjang dan pola bintang yang sama |
| Alamat email | `pemilik@example.com` |
| Saldo dan nominal | Angka lain dengan format yang sama (titik, koma, `Rp`) |
| Nomor referensi | Karakter pengganti dengan panjang yang sama |
| Message-ID dan header penerima | Nilai buatan |

Yang tidak boleh diubah: struktur HTML, label, urutan baris, dan format tanggal. Parser diuji terhadap bentuk itu.

Pull request yang memuat data yang tampak asli ditutup tanpa di-merge, dan cabangnya diminta dihapus.

## Konvensi kode

- Uang disimpan sebagai integer rupiah. Tidak ada pecahan.
- Waktu disimpan dalam UTC dan ditampilkan dalam WIB.
- Email mentah disimpan dulu, baru diurai. Ingest idempoten lewat `message_id`.
- Satu penyedia satu berkas di `src/parsers/`.
- Parser adalah fungsi murni: menerima email, mengembalikan transaksi atau `null`. Tanpa akses database, tanpa akses jaringan.
- Tiap parser punya tes dengan fixture.
- Email yang gagal diurai harus terlihat di layar Tinjau. Tidak ada `catch` kosong.
- Skema berubah hanya lewat berkas baru di `migrations/`. Berkas migrasi yang sudah di-merge tidak diedit.
- Jangan menambah dependensi tanpa dibahas di issue.
- Nama variabel dan fungsi dalam bahasa Inggris. Dokumen, teks antarmuka, dan komentar dalam bahasa Indonesia.
- Komentar menjelaskan alasan, bukan mengulang apa yang sudah terbaca dari kodenya.

Aturan antarmuka ada di [docs/03-pedoman-desain.md](docs/03-pedoman-desain.md).

## Cabang

Proyek ini memakai GitHub Flow: satu cabang utama dan cabang kerja yang berumur pendek.

- `main` selalu bisa dijalankan. Tidak ada yang commit langsung ke `main`, termasuk pemilik.
- Tiap pekerjaan dibuat di cabang sendiri yang bercabang dari `main`, lalu masuk lewat pull request.
- Tidak ada cabang `develop` atau cabang rilis. Rilis ditandai dengan tag.

Nama cabang: `jenis/ringkasan-pendek`, huruf kecil, kata dipisah tanda hubung.

| Awalan | Untuk | Contoh |
|---|---|---|
| `feat/` | Fitur baru | `feat/manual-entry` |
| `parser/` | Parser baru atau perubahan parser | `parser/seabank` |
| `fix/` | Perbaikan bug | `fix/duplicate-ingest` |
| `docs/` | Dokumen saja | `docs/install-guide` |
| `chore/` | Perkakas, dependensi, konfigurasi | `chore/docker-compose` |

## Pesan commit

Bentuknya `jenis: ringkasan`, dengan jenis yang sama seperti awalan cabang ditambah `test`. Ringkasan ditulis dalam bahasa Indonesia, kalimat perintah, tanpa titik, paling panjang 72 karakter.

```
parser: tambah parser SeaBank untuk transfer keluar
fix: tolak email dengan message_id kosong
docs: jelaskan cara membuat app password
```

Kalau alasannya tidak terbaca dari ringkasan, tulis di badan commit setelah satu baris kosong.

## Pull request

- Satu pull request satu hal. Parser baru dan perbaikan bug yang tidak berhubungan dipisah.
- Judul memakai bentuk yang sama dengan pesan commit.
- Deskripsi menjawab tiga hal: apa yang berubah, kenapa, dan bagaimana kamu mengujinya.
- `npm run lint`, `npm run typecheck`, dan `npm test` harus lolos. CI menjalankan ketiganya di tiap pull request.
- Perubahan perilaku menyertakan uji. Beri nomor lanjutan (`WB-` atau `BB-`) dan tambahkan barisnya ke `docs/08-kasus-uji.md`.
- Penyedia bawaan diubah di `src/providers/defaults.ts`, bukan lewat percabangan di kode.
- Perubahan antarmuka menyertakan tangkapan layar dalam mode terang dan gelap.
- Perubahan perilaku ikut memperbarui dokumen yang menyebutnya.
- Pull request di-merge dengan squash, jadi satu pull request menjadi satu commit di `main`. Cabangnya dihapus setelah merge.

Daftar periksa untuk parser baru:

- [ ] Satu berkas di `src/parsers/`, tanpa akses database dan jaringan
- [ ] Pengirim dikenali dari domain, bukan dari alamat lengkap
- [ ] Subjek yang diterima ditulis sebagai allowlist
- [ ] Fixture sudah disamarkan sesuai tabel di atas
- [ ] Ada tes untuk tiap subjek di allowlist, dan satu tes untuk email yang harus ditolak
- [ ] Penyedia ditambahkan ke tabel di `docs/05-strategi-parser.md`

## Versi

Versi mengikuti semver dan ditandai dengan tag `v0.1.0`, `v0.2.0`, dan seterusnya. Selama masih `0.x`, skema dan konfigurasi boleh berubah di antara versi, dan perubahannya ditulis di catatan rilis.

## Melaporkan celah keamanan

Jangan membuka issue publik untuk celah keamanan. Pakai tombol "Report a vulnerability" di tab Security repo, supaya laporannya hanya terbaca pemelihara sampai ada perbaikan.

## Sikap

Bahas kodenya, bukan orangnya. Pertanyaan pemula diterima. Pemelihara boleh menutup diskusi yang berubah menjadi serangan pribadi.

## Lisensi

Wragad berlisensi AGPL-3.0, lihat [LICENSE](LICENSE). Artinya untuk kamu:

- Kamu bebas memakai, mengubah, dan membagikan Wragad.
- Kalau kamu membagikan versi ubahanmu, atau menjalankannya sebagai layanan yang dipakai orang lain lewat jaringan, kode ubahan itu harus kamu buka dengan lisensi yang sama.
- Memakainya sendiri di komputermu tidak mewajibkan apa pun.

Dengan mengirim pull request, kamu setuju kontribusimu dilisensikan dengan syarat yang sama. Tidak ada perjanjian tambahan yang perlu ditandatangani. Dependensi baru harus berlisensi yang cocok dengan AGPL-3.0, misalnya MIT, BSD, atau Apache-2.0.

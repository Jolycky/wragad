# Petunjuk untuk Claude di proyek ini

Tracker pengeluaran pribadi yang mengisi dirinya dari email transaksi bank. Satu pengguna. Pemiliknya developer yang memakai proyek ini untuk belajar, jadi kode harus bisa ia rawat sendiri dengan tangan.

## Baca dulu

- `docs/01-rancangan.md`: arsitektur, fase, yang sengaja tidak dibuat.
- `docs/03-pedoman-desain.md`: aturan sistem dan UI.
- `docs/07-rencana-lokal.md`: arah saat ini, versi lokal dengan Docker.
- `CONTRIBUTING.md`: konvensi kode, cabang, commit, aturan menyamarkan fixture. Berlaku juga untuk Claude.
- `DESIGN.md`: arah visual. Kalau berkas ini belum ada, semua UI berstatus draf dan harus diberi label begitu.

## Skill

Mode antislop: during.

- Pekerjaan UI apa pun: muat `antislop:antislop`, `antislop:antislop-ui`, `antislop:antislop-human`. Untuk tata letak responsif tambah `antislop:antislop-layoutmobile`.
- Menulis teks untuk manusia (antarmuka, pesan error, README, dokumen): muat `antislop:antislop-copywriting`.
- Merapikan komentar kode: `antislop:antislop-code`.
- Jalankan Delivery Gate sebelum menyatakan pekerjaan UI selesai, dan sertakan laporannya.

## Cara kerja

- Rencanakan dulu, tunggu persetujuan, baru kerjakan. Satu fase satu waktu.
- Jelaskan istilah baru saat pertama muncul, dan tambahkan ke `docs/02-glosarium.md`.
- Tiap selesai sesi, tambah entri di `privat/jurnal.md` (catatan pemilik, tidak masuk git): yang dikerjakan, keputusan dan alasannya, yang belum diverifikasi. Jangan isi bagian "Yang saya pahami sekarang", itu milik pemilik.
- Pilih solusi yang paling sedikit berkasnya dan paling mudah dibaca. Jangan tambah dependensi, abstraksi, atau alat tanpa diminta. Kalau ragu, tanya.
- Jangan kerjakan apa pun di daftar "Yang sengaja tidak dibuat" tanpa persetujuan.

## Aturan kode

- Uang: integer rupiah. Waktu: simpan UTC, tampilkan WIB.
- Email mentah disimpan sebelum di-parse. Ingest idempoten lewat `message_id`.
- Satu bank satu berkas di `src/parsers/`. Parser adalah fungsi murni: terima email, kembalikan transaksi atau `null`. Tanpa akses database, tanpa akses jaringan.
- Tiap parser punya tes dengan fixture di `test/fixtures/`.
- Email yang gagal di-parse harus terlihat di layar Tinjau. Tidak ada `catch` kosong.
- Skema berubah hanya lewat berkas di `migrations/`.

## Data pribadi

- Fixture harus sudah disamarkan. Kalau menemukan nomor rekening, nama, atau saldo yang tampak asli di repo, berhenti dan beri tahu pemilik.
- Jangan menulis secret ke berkas apa pun yang masuk git.
- Jangan mengarang angka, transaksi, atau merchant contoh untuk UI. Pakai state kosong atau placeholder yang jelas berlabel.

## Bahasa

Dokumen dan teks antarmuka dalam bahasa Indonesia. Nama variabel dan fungsi dalam bahasa Inggris.

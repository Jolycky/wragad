# Rencana fase 1: jalur ingest

Status: disetujui 6 Desember 2026. Langkah 2 sampai 6 selesai dan diuji di laptop. Langkah 8 dikerjakan sebagian (database, Worker tanpa alamat, secret). Setelah itu pemilik memilih versi lokal, jadi langkah 8 sampai 13 diganti oleh `07-rencana-lokal.md`.

## Tujuan

Satu email bank yang diteruskan dari Gmail muncul di halaman web milikmu, tanpa kamu sentuh. Tidak ada parser, tidak ada transaksi. Fase ini hanya membuktikan pipanya tersambung dari ujung ke ujung.

## Selesai kalau

1. Email dari SeaBank yang masuk ke Gmail muncul di halaman daftar dalam waktu kurang dari satu menit.
2. Email yang sama dikirim dua kali tetap menjadi satu baris.
3. Halaman tidak bisa dibuka tanpa login, dicoba dari jendela incognito.
4. `POST /webhooks/email` tanpa secret dijawab 401, dengan secret dijawab 200.
5. Waktu CPU per email terlihat di log Cloudflare, dan kita tahu apakah paket gratis cukup.
6. Kamu bisa menjelaskan alurnya dalam tiga kalimat tanpa membuka kode.

## Yang dibuat

```
src/
  index.ts        handler email() dan fetch(), rute Hono
  ingest.ts       satu fungsi: terima email yang sudah diurai, simpan
  db.ts           tiga query: simpan, daftar, ambil satu
  web.tsx         dua halaman: daftar dan detail
migrations/
  0001_email_mentah.sql
wrangler.jsonc
package.json
```

Tujuh berkas. Dependensi: `hono` dan `postal-mime`. Alat pengembangan: `wrangler` dan `typescript`.

### Dua pintu, satu fungsi

```
email() handler ──┐
                  ├──> ingest(email) ──> D1
POST /webhooks/email ─┘
```

Handler `email()` mengurai MIME dengan `postal-mime`, lalu memanggil `ingest`. Endpoint webhook menerima JSON dengan bentuk yang sama, memeriksa secret di header, lalu memanggil `ingest` yang sama. Inilah pola adapter dari glosarium.

Pintu webhook dibuat sekarang walau belum ada yang memakainya, karena dua alasan: ia cara termudah mencoba ingest dari laptop dengan `curl`, dan dengan membuatnya kamu melihat sendiri apa itu webhook.

### Tabel

```sql
CREATE TABLE email_mentah (
  id            INTEGER PRIMARY KEY,
  message_id    TEXT NOT NULL UNIQUE,
  diterima_pada TEXT NOT NULL,      -- UTC, ISO 8601
  pengirim      TEXT NOT NULL,      -- dari header From
  pengirim_amplop TEXT,             -- pengirim di tingkat SMTP
  subjek        TEXT,
  isi_teks      TEXT,
  isi_html      TEXT,
  header_json   TEXT,
  ukuran        INTEGER,
  status        TEXT NOT NULL DEFAULT 'baru'
);
```

Idempotensi dikerjakan database: `INSERT ... ON CONFLICT(message_id) DO NOTHING`. Tidak ada kode pengecekan "sudah ada atau belum".

### Halaman

| Rute | Isi |
|---|---|
| `/` | Daftar email, terbaru di atas: waktu (WIB), pengirim, subjek. |
| `/email/:id` | Satu email: header penting dan isi teks. HTML ditampilkan sebagai teks sumber, tidak dirender. |

HTML email tidak dirender karena email adalah masukan dari luar. Merender HTML orang lain di halamanmu membuka celah keamanan, dan untuk fase ini kamu memang perlu melihat sumbernya.

`DESIGN.md` belum ada, jadi kedua halaman berstatus draf tanpa arah dan diberi label begitu di halamannya, dengan dial ENERGY 1 / RHYTHM 1 / MOTION 1. Aturan yang tetap berlaku penuh: tiga keadaan (kosong, memuat, gagal), kontras, keyboard, dan tampilan HP.

Keadaan kosong di halaman daftar menjelaskan langkah berikutnya: "Belum ada email. Teruskan satu email dari Gmail ke alamat ingest untuk mencobanya."

## Empat keputusan kecil

| Keputusan | Alasan | Ditolak |
|---|---|---|
| Simpan teks, HTML, dan header. Lampiran dibuang | Cukup untuk parse ulang. Baris D1 punya batas ukuran, dan lampiran PDF ShopeePay sekitar 200 KB | Menyimpan MIME mentah di R2 |
| Email di atas 1 MB hanya disimpan metadatanya | Email bank berukuran belasan KB. Yang besar hampir pasti bukan transaksi | |
| Belum ada tes otomatis di fase ini | Yang bisa salah di sini adalah konfigurasi, bukan logika. Tes mulai di fase 2 bersama parser | Memasang kerangka tes Workers sekarang |
| Domain `workers.dev` dimatikan, hanya domainmu yang aktif | Cloudflare Access hanya menjaga domain yang didaftarkan. Alamat `workers.dev` akan jadi pintu belakang | |

## Yang belum pasti, dicek saat mengerjakan

- **Cara mengenali "diteruskan dari Gmail-ku".** Saat Gmail meneruskan, pengirim amplop berubah dan header `From` tetap. Bentuk pastinya belum saya lihat. Karena itu kolom `pengirim_amplop` disimpan, dan aturan penolakannya baru ditulis setelah ada beberapa email asli di tabel. Sampai saat itu pengamannya adalah alamat ingest yang acak.
- **Rute webhook dan Cloudflare Access.** Webhook harus bisa dipanggil tanpa login (ia dijaga secret), sedangkan halaman harus dijaga Access. Pengaturan pengecualian per rute dicek di dokumentasi Access.
- **Cara mengirim email uji ke `wrangler dev`.** Wrangler punya jalur untuk memicu handler email secara lokal. Perintah persisnya dicek di dokumentasi saat itu.
- **Waktu CPU `postal-mime`.** Diukur dari log Cloudflare setelah deploy. Tidak bisa diukur dari dalam kode, karena jam di Workers tidak maju selama kode berjalan.

## Urutan kerja

| # | Langkah | Siapa | Yang dipelajari |
|---|---|---|---|
| 1 | Pindahkan dokumen ke folder proyek, `git init`, commit pertama | Kamu | |
| 2 | Kerangka Worker dengan satu rute yang menjawab "hidup", jalan di `wrangler dev` | Claude | Worker, Hono, wrangler |
| 3 | Migrasi tabel dan `db.ts`, dicoba di D1 lokal | Claude | Migration, D1 |
| 4 | `ingest.ts` dan pintu webhook. Dicoba dengan `curl` dari laptop, termasuk kirim ganda dan tanpa secret | Claude, kamu yang menjalankan `curl` | Webhook, secret, idempotensi |
| 5 | Halaman daftar dan detail, dengan tiga keadaan | Claude | HTML server-side, antislop |
| 6 | Handler `email()` dengan `postal-mime`, dicoba lokal | Claude | MIME, Email Worker |
| 7 | Baca diff seluruhnya, tanya yang tidak jelas | Kamu | |
| 8 | Buat database D1, simpan secret, deploy ke domainmu, matikan `workers.dev` | Kamu, Claude memandu | Deploy, secret |
| 9 | Aktifkan Email Routing, buat alamat ingest acak yang mengarah ke Worker | Kamu | MX record, routing |
| 10 | Pasang Cloudflare Access, uji dari incognito | Kamu | Access |
| 11 | Tambah alamat forward di Gmail. Kode konfirmasinya muncul di halaman daftar | Kamu | Ini uji ujung ke ujung yang pertama |
| 12 | Buat satu filter Gmail untuk `alerts@seabank.co.id`, tunggu transaksi berikutnya | Kamu | Filter Gmail |
| 13 | Lihat waktu CPU di `wrangler tail` dan `pengirim_amplop` dari email asli, tulis aturan penolakan pengirim | Claude | |
| 14 | Isi jurnal | Kamu dan Claude | |

Langkah 2 sampai 6 semuanya di laptop, tanpa menyentuh akun Cloudflare. Kalau kamu berhenti di langkah 7, tidak ada yang perlu dibersihkan.

Langkah 8 sampai 12 menyentuh akun, DNS, dan Gmail-mu, jadi kamu yang mengerjakan. Langkah 9 mengubah MX record: kalau domain itu sudah dipakai untuk email, pakai subdomain.

## Di luar fase ini

Parser, tabel transaksi, kategori, layar Tinjau, dan filter Gmail untuk bank selain SeaBank. Semuanya fase 2 dan seterusnya.

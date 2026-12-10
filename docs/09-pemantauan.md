# Pemantauan: Prometheus, Loki, Alloy, Grafana

Tumpukan ini opsional. Aplikasi jalan normal tanpanya, dan untuk satu pemakai `docker compose logs` sebenarnya sudah cukup. Ia ada di sini sebagai bahan belajar: cara aplikasi dipantau di tempat kerja.

## Dua jenis data

| Jenis | Menjawab | Contoh di Wragad | Disimpan di |
|---|---|---|---|
| Metrik | Berapa banyak, seberapa sering | Jumlah permintaan yang dijawab 500 | Prometheus |
| Log | Apa persisnya yang terjadi | Baris `Migrasi 0002 gagal` | Loki |

Metrik murah disimpan dan cepat dihitung, tetapi tidak memuat cerita. Log memuat cerita, tetapi mahal kalau harus dihitung. Karena itu keduanya dipakai bersama: metrik memberi tahu ada yang salah, log menjelaskan apa.

## Siapa mengerjakan apa

```mermaid
flowchart LR
  wragad[Wragad] -->|/metrics, diambil tiap 15 detik| prom[Prometheus]
  wragad -->|log container| alloy[Alloy]
  alloy -->|kirim| loki[Loki]
  prom --> grafana[Grafana]
  loki --> grafana
  kamu[Kamu di browser] --> grafana
```

| Layanan | Tugas | Alamat |
|---|---|---|
| Prometheus | Mengambil angka dari `/metrics` tiap 15 detik dan menyimpannya | http://localhost:9090 |
| Loki | Menyimpan log | Tidak dibuka ke luar |
| Alloy | Membaca log container lewat soket Docker, mengirimnya ke Loki | Tidak dibuka ke luar |
| Grafana | Tempat melihat keduanya | http://localhost:3000 |

Arah datanya berbeda. Prometheus menarik: ia yang mendatangi aplikasi. Loki menerima kiriman: Alloy yang mendorong log kepadanya.

## Menjalankan

1. Isi kata sandi admin Grafana di `.env`. Buat nilai acak dengan `openssl rand -hex 16`:

   ```
   GRAFANA_ADMIN_PASSWORD=
   ```

2. Jalankan aplikasi bersama tumpukannya:

   ```bash
   docker compose -f compose.yaml -f compose.pantau.yaml up -d --build

   `--build` membangun ulang image aplikasi. Image lama belum punya `/metrics`.
   ```

3. Buka http://localhost:3000, masuk sebagai `admin` dengan kata sandi tadi.

Untuk berhenti, pakai dua berkas yang sama. Data tetap tersimpan di volume:

```bash
docker compose -f compose.yaml -f compose.pantau.yaml down
```

## Angka yang disediakan aplikasi

Alamat `/metrics` hanya ada di jalur Docker dan laptop. Kodenya di `src/metrics.ts`.

| Nama | Jenis | Isi |
|---|---|---|
| `wragad_http_requests_total{status}` | Penghitung | Permintaan yang dijawab, per kode status. Permintaan ke `/metrics` sendiri tidak dihitung. |
| `wragad_emails_total{result}` | Penghitung | Email yang diterima pintu webhook: `baru` atau `ganda` |
| `wragad_start_time_seconds` | Pengukur | Saat aplikasi mulai jalan |

Hitungan disimpan di memori dan kembali ke nol tiap aplikasi dinyalakan ulang. Itu tidak merusak grafik: fungsi `rate()` dan `increase()` di Prometheus mengenali penghitung yang mulai dari nol lagi.

## Mencoba di Grafana

Buka menu Explore, pilih sumber datanya, lalu ketik kueri.

Sumber Prometheus, bahasa kuerinya PromQL:

```
wragad_http_requests_total
sum by (status) (increase(wragad_http_requests_total[1h]))
time() - wragad_start_time_seconds
```

Baris kedua: jumlah permintaan per status dalam satu jam terakhir. Baris ketiga: sudah berapa detik aplikasi hidup.

Sumber Loki, bahasa kuerinya LogQL:

```
{service="wragad"}
{service="wragad"} |= "gagal"
```

Baris kedua hanya menampilkan baris log yang memuat kata "gagal".

Belum ada dasbor siap pakai. Susun panelnya dari kueri di atas setelah ada data aslimu.

## Keamanan

- **Semua port diikat ke `127.0.0.1`.** Prometheus tidak punya login, jadi ia tidak boleh terlihat dari jaringan.
- **`/metrics` tanpa secret.** Penjaganya sama dengan halaman lain: port hanya dibuka untuk komputer ini, dan nama host diperiksa. Isinya hanya jumlah. Uji BB-20 memastikan alamat pengirim, subjek, dan Message-ID tidak muncul di sana.
- **Container lain bisa membuka aplikasi.** Selama tumpukan ini jalan, nama `wragad` diterima pemeriksaan host. Jadi Prometheus, Loki, Alloy, dan Grafana bisa membuka semua halaman aplikasi tanpa login, termasuk daftar email. Kalau salah satunya dibobol, isi email ikut terbaca.
- **Log bisa memuat data pribadi.** Sekarang aplikasi hanya mencatat baris mulai dan error. Kalau nanti parser mencatat sesuatu, jangan catat isi email, jumlah uang, atau nama merchant: semua yang masuk log ikut tersimpan di Loki.
- **Alloy memegang soket Docker.** Ini harga terbesar tumpukan ini. Siapa pun yang membobol Alloy bisa memerintah Docker di komputermu, dan `:ro` di compose tidak mencegahnya. Alloy juga jalan sebagai root, tanpa pencabutan hak seperti layanan lain. Kalau harga itu terlalu mahal, hapus layanan `alloy` dan baca log dengan `docker compose logs`.
- **Statistik pemakaian dimatikan** di Grafana, Loki, dan Alloy. Bawaannya ketiganya mengirim laporan ke Grafana Labs. Pemeriksaan versi baru di Grafana juga dimatikan. Ini bukan berarti ketiganya terputus dari internet: fitur lain, misalnya memasang plugin Grafana, tetap bisa mengambil data dari luar.
- **Kata sandi Grafana tidak sampai ke aplikasi.** `.env` dibaca aplikasi juga, jadi `compose.yaml` mengosongkan `GRAFANA_ADMIN_PASSWORD` untuk layanan `wragad`.
- **Versi image dikunci** di `compose.pantau.yaml`. Memperbaruinya berarti mengubah angka di sana lewat pull request.

## Yang perlu diketahui

- **Memori**: keempat layanan memakai sekitar 550 MB saat baru menyala, 360 MB di antaranya Grafana. Aplikasinya sendiri 26 MB.
- **Log di Loki tidak dihapus otomatis.** Pengaturan bawaan image tidak punya batas umur. Untuk membuang semuanya: `docker volume rm wragad_loki-data` saat tumpukan mati.
- **Prometheus menyimpan 15 hari**, bawaannya.
- **Nama host `wragad` ditambahkan ke `ALLOWED_HOSTS`** oleh `compose.pantau.yaml`, karena Prometheus memanggil aplikasi dengan nama itu.
- **Jalur Cloudflare tidak punya `/metrics`.** Hitungan di memori tidak bertahan antar permintaan di Workers.

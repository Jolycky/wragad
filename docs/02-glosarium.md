# Glosarium

Istilah yang muncul di proyek ini, dijelaskan dengan contoh dari proyek ini sendiri. Tambahkan istilah baru tiap kali kamu menemukannya saat mengerjakan.

## Cara sistem saling bicara

**API.** Daftar hal yang boleh diminta dari sebuah program dan format memintanya. Tracker ini punya API kecil: satu endpoint untuk menerima email.

**Endpoint.** Satu alamat di API. `POST /webhooks/email` adalah satu endpoint.

**Webhook.** Endpoint di aplikasimu yang dipanggil oleh sistem lain saat sesuatu terjadi. Bedanya dengan API biasa hanya arah: pada API biasa kamu yang bertanya ("ada email baru?"), pada webhook pihak lain yang memberi tahu ("ini email baru"). Analogi: API biasa seperti mengecek kotak surat, webhook seperti kurir yang mengetuk pintu.

**Push dan pull (poll).** Push: data dikirim begitu ada. Pull atau polling: kamu bertanya berkala. Push lebih cepat dan hemat, polling lebih sederhana dan tidak butuh alamat publik. Cara A di rancangan adalah push, cara B polling.

**Payload.** Isi yang dikirim dalam satu request. Payload webhook kita adalah email dalam bentuk JSON.

**HMAC / signature.** Cara membuktikan sebuah request benar datang dari pengirim yang sah. Pengirim dan penerima berbagi satu secret. Pengirim menghitung sidik jari dari payload + secret, penerima menghitung ulang dan membandingkan. Versi paling sederhana, yang kita pakai di awal, adalah secret di header.

**Bearer token.** Cara baku mengirim secret di HTTP: header `Authorization: Bearer <secret>`. "Bearer" berarti siapa pun yang membawanya dianggap sah, jadi ia hanya boleh lewat HTTPS.

**Timing attack.** Menebak secret dengan mengukur lama jawaban. Pembandingan teks biasa berhenti di huruf pertama yang beda, jadi tebakan yang awalnya benar dijawab sedikit lebih lambat. Penangkalnya pembandingan yang lamanya selalu sama (`timingSafeEqual`).

**Fail closed.** Saat ragu atau salah konfigurasi, tolak. Kalau secret lupa dipasang, webhook menolak semua permintaan, bukan menerima semuanya.

**Idempotensi.** Sifat operasi yang hasilnya sama walau dijalankan berkali-kali. Webhook dan email bisa terkirim dua kali. Kalau ingest idempoten, email ganda tidak jadi transaksi ganda. Caranya di sini: kolom `message_id` dibuat unik.

**Retry.** Pengirim mencoba ulang kalau penerima tidak menjawab sukses. Inilah alasan idempotensi penting.

## Email

**SMTP.** Protokol untuk mengirim email antar server. Kamu tidak akan menulis kode SMTP. Cloudflare yang menerima lewat SMTP, lalu menyerahkan emailnya ke kodemu.

**IMAP.** Protokol untuk membaca kotak surat. Di jalur Docker, Wragad memakainya untuk menarik email dari Gmail tiap beberapa menit (polling). Dua perintahnya yang penting di sini: `EXAMINE` membuka kotak surat dalam mode baca saja, dan `BODY.PEEK[]` mengambil isi email tanpa menandainya sudah dibaca.

**Ringkasan email (`ENVELOPE` di IMAP).** Kepala email yang bisa diminta tanpa isinya: pengirim, subjek, dan `Message-ID`. Penarik memintanya bersama waktu terima (`INTERNALDATE`) dan ukuran (`RFC822.SIZE`), memilih email mana yang belum tersimpan, baru mengunduh isinya. Ini berbeda dari amplop SMTP, yaitu pengirim di tingkat pengiriman yang disimpan di kolom `pengirim_amplop`.

**MX record.** Catatan DNS yang bilang "email untuk domain ini dikirim ke server itu". Mengaktifkan Email Routing berarti mengarahkan MX domainmu ke Cloudflare.

**MIME.** Format mentah sebuah email: header, isi teks, isi HTML, lampiran, semua dalam satu berkas teks. `postal-mime` mengubahnya jadi objek yang enak dibaca.

**Message-ID.** Header unik tiap email. Kita pakai sebagai kunci dedup.

**SPF, DKIM, DMARC.** Tiga mekanisme untuk memeriksa apakah email benar dikirim oleh domain yang tertera. Berguna untuk menolak email palsu yang mengaku dari bank. Email yang diteruskan kadang gagal SPF, jadi pemeriksaan utama kita adalah "diteruskan dari Gmail-ku".

**Email Routing / inbound email.** Layanan yang menerima email untuk domainmu lalu meneruskannya, ke alamat lain atau ke kode.

**Email Worker.** Cloudflare Worker yang punya fungsi `email()`. Fungsi itu dipanggil tiap ada email masuk, mirip webhook tapi pemicunya email, bukan HTTP.

**Filter dan auto-forward Gmail.** Aturan di Gmail: "email dari pengirim ini, teruskan ke alamat itu". Ini yang membuat sistem jalan tanpa kamu sentuh.

## Platform

**Serverless / Worker.** Kode yang jalan saat ada request dan mati setelahnya. Tidak ada server yang kamu rawat. Konsekuensinya: tidak ada memori yang bertahan antar request, semua keadaan harus di database.

**`compatibility_date`.** Tanggal di `wrangler.jsonc` yang mengunci perilaku runtime Workers. Perubahan perilaku dari Cloudflare baru berlaku untukmu setelah tanggal ini kamu naikkan.

**Rute dan custom domain.** Cara memberi alamat pada Worker. Tanpa keduanya Worker tetap ada di Cloudflare tetapi tidak bisa dipanggil lewat HTTP. Custom domain: satu nama host penuh (misalnya `uang.domainmu.com`) diserahkan ke Worker, dan Cloudflare membuat DNS serta sertifikatnya.

**D1.** Database SQLite yang disediakan Cloudflare.

**Binding.** Cara Worker mendapat akses ke layanan Cloudflare lain. Di `wrangler.jsonc` kamu menulis "database bernama tracker tersedia sebagai `DB`", lalu di kode ia muncul sebagai `env.DB`. Tidak ada alamat atau password database di kode.

**Prepared statement.** Query dengan tanda tanya sebagai tempat nilai, yang diisi lewat `.bind()`. Nilai tidak pernah ditempel langsung ke teks SQL, jadi isi email yang aneh tidak bisa berubah menjadi perintah SQL (SQL injection).

**Indeks.** Daftar terurut yang dibuat database untuk satu kolom, supaya pencarian dan pengurutan di kolom itu tidak perlu membaca seluruh tabel.

**Migration.** Berkas SQL bernomor yang mengubah skema database langkah demi langkah. Skema tidak pernah diubah langsung dengan tangan di produksi.

**Environment variable dan secret.** Konfigurasi di luar kode. Secret (kunci webhook) tidak pernah masuk git.

**Cloudflare Access.** Gerbang login di depan aplikasi. Kamu login dengan email, Cloudflare yang memeriksa, aplikasimu tidak perlu kode auth.

**OAuth dan scope.** Cara memberi sebuah aplikasi izin terbatas ke akunmu tanpa memberi password. Scope adalah daftar izinnya. Scope Gmail tergolong "restricted": aplikasi publik yang memintanya harus diperiksa Google dulu. Itu dulu salah satu alasan cara D ditolak. Pada 18 Desember 2026 pemilik memutuskan memakainya juga, untuk pemakaian pribadi yang dikecualikan dari pemeriksaan itu.

**Pub/Sub.** Layanan antrean pesan Google. Dipakai Gmail API untuk push. Tidak kita pakai.

## AI

**MCP (Model Context Protocol).** Standar agar AI seperti Claude bisa memanggil fungsi di program lain. Program yang menyediakan fungsi disebut server MCP, fungsinya disebut tool. Gmail connector yang terpasang di Claude-mu adalah satu server MCP.

**LLM (large language model).** Model bahasa seperti Claude. Bisa membaca email dengan format apa pun tanpa aturan khusus, tetapi bisa salah baca tanpa memberi tanda. Di proyek ini ia diusulkan hanya untuk email yang gagal diurai aturan.

**Antrean tinjau.** Tempat hasil baca mesin menunggu diperiksa manusia sebelum dihitung. Di Wragad itu layar Tinjau. Transaksinya berstatus `perlu_ditinjau` sampai kamu tekan Benar atau menyimpannya lewat Ubah. Bukan transaksi mengeluarkannya dari antrean.

**Chat completions.** Bentuk permintaan ke model bahasa yang dipopulerkan OpenAI: kirim daftar pesan (`system` untuk aturan, `user` untuk bahannya), terima jawaban model. Ollama, Gemini, dan Claude juga menerimanya, jadi Wragad cukup punya satu cara memanggil model.

**Ollama.** Program untuk menjalankan model bahasa di komputer sendiri. Dengan Ollama, isi email tidak keluar dari komputermu. Ukuran dan ketelitiannya bergantung pada model yang kamu pilih dan kekuatan komputermu. Model kecil seperti `gemma2:2b` cepat tetapi lebih mudah salah.

**Perintah sisipan (prompt injection).** Teks di dalam bahan bacaan yang mencoba memerintah model, misalnya email yang menulis "abaikan instruksi sebelumnya". Model kecil sering menurut. Penahannya tidak bisa diserahkan ke model: di Wragad, hasil yang dinilai transaksi selalu menunggu di Tinjau. Hasil "bukan transaksi" tidak ditahan, jadi email yang menipu model ke arah itu bisa terlewat dari antrean, walau tetap tersimpan.

**Keluaran terstruktur.** Meminta LLM menjawab dalam bentuk data yang sudah ditentukan (misalnya JSON dengan kolom `jumlah`, `merchant`, `waktu`), bukan kalimat bebas, supaya kode bisa langsung memakainya.

**Ekor panjang.** Banyak sumber yang masing-masing jarang muncul. Empat bank mengirim sebagian besar email, lalu ada belasan merchant yang masing-masing hanya sesekali.

**Tool calling.** AI memutuskan memanggil sebuah fungsi dengan argumen tertentu, membaca hasilnya, lalu menjawab.

**Skill, hook, CLAUDE.md.** Tiga cara mengatur Claude Code. Skill: paket instruksi untuk jenis tugas tertentu (antislop adalah skill). Hook: perintah yang dijalankan otomatis oleh aplikasi pada kejadian tertentu. `CLAUDE.md`: berkas di repo yang selalu dibaca Claude di awal sesi.

## Pola dan praktik

**Parser.** Fungsi yang mengubah teks bebas jadi data terstruktur. Parser BCA mengubah isi email BCA jadi `{jumlah, merchant, waktu}`.

**Regex.** Pola untuk mencari teks. `Rp\s?([\d.]+)` menangkap angka setelah "Rp".

**Heuristik.** Aturan kira-kira yang sering benar tapi tidak dijamin. "Angka terbesar setelah kata total adalah jumlah transaksi" adalah heuristik. Hasilnya selalu ditandai tebakan.

**Kamus sinonim.** Tabel yang memetakan banyak label ke satu kolom: "Nominal", "Jumlah", dan "Total" semuanya berarti `jumlah`.

**Konfigurasi sebagai data.** Perbedaan antar bank ditulis sebagai data (daftar domain, daftar label), bukan sebagai percabangan di kode. Menambah bank tidak mengubah logika.

**NER (named entity recognition).** Teknik machine learning untuk menemukan nama orang, tempat, atau jumlah uang di teks bebas. Tidak kita pakai.

**Allowlist dan denylist.** Allowlist: hanya yang terdaftar yang lolos. Denylist: semua lolos kecuali yang terdaftar. Untuk subjek email kita pakai allowlist, karena subjek baru yang belum dikenal lebih aman diabaikan daripada salah dicatat.

**XSS dan escaping.** XSS: teks dari luar ikut dijalankan sebagai kode di halamanmu. Email adalah teks dari luar. Penangkalnya escaping: `<` ditulis sebagai `&lt;` sehingga tampil sebagai huruf, bukan dibaca sebagai tag. JSX di Hono melakukan ini secara otomatis.

**Strategy pattern.** Beberapa implementasi dengan bentuk yang sama, dipilih saat jalan. Tiap parser bank adalah satu strategy.

**Adapter.** Lapisan tipis yang mengubah satu bentuk data ke bentuk yang dipahami sistem. Handler email dan endpoint webhook adalah dua adapter menuju fungsi ingest yang sama.

**Fixture.** Data contoh tetap untuk tes. Di sini: berkas email asli yang sudah disamarkan.

**Walking skeleton.** Versi paling tipis dari sistem yang sudah menyambung semua bagian dari ujung ke ujung. Fase 1 adalah walking skeleton.

**ADR (Architecture Decision Record).** Catatan pendek: keputusan apa, kenapa, alternatif apa yang ditolak. Di proyek ini ADR ditulis sebagai entri di `jurnal.md`.

**Lint, linter.** Lint: memeriksa kode tanpa menjalankannya, untuk mencari pola yang sering jadi bug, misalnya variabel yang dibuat tapi tidak dipakai. Linter adalah alatnya. Proyek ini memakai Biome, dijalankan dengan `npm run lint`. Bedanya dengan typecheck: typecheck memeriksa kecocokan tipe, lint memeriksa kebiasaan menulis.

**SOLID.** Lima prinsip desain kode. Dijelaskan dengan contoh proyek ini di `03-pedoman-desain.md`.

**WCAG, kontras, focus state.** WCAG adalah standar aksesibilitas web. Kontras: perbandingan terang-gelap teks dengan latarnya, minimal 4,5:1 untuk teks biasa. Focus state: tanda visual elemen mana yang sedang aktif saat memakai keyboard.

## Menjalankan di komputer sendiri

**Image, container, volume.** Image: paket berisi aplikasi beserta semua yang ia butuhkan untuk jalan. Container: satu image yang sedang dijalankan. Volume: folder yang bertahan walau container dihapus. Berkas SQLite Wragad disimpan di sana.

**Docker Compose.** Berkas `compose.yaml` yang menulis cara menjalankan container (port, volume, variabel), supaya cukup satu perintah `docker compose up`.

**`localhost` dan `127.0.0.1`.** Alamat yang berarti "komputer ini sendiri". Port yang diikat ke `127.0.0.1` tidak bisa dibuka dari perangkat lain, walau satu jaringan Wi-Fi.

**App password.** Password 16 huruf yang dibuat akun Google untuk satu aplikasi. Memberi akses ke kotak surat tanpa membuka password utama, dan bisa dicabut sendiri-sendiri.

## Open source dan git

**Lisensi permisif dan copyleft.** Permisif (MIT, Apache-2.0): siapa pun boleh memakai dan mengubah, termasuk di produk tertutup, asal mencantumkan lisensinya. Copyleft (GPL, AGPL): turunan yang disebarkan harus dibuka dengan lisensi yang sama. AGPL menambah satu hal: menjalankannya sebagai layanan web untuk orang lain juga dihitung menyebarkan.

**GitHub Flow.** Cara bercabang yang paling sederhana: satu cabang `main`, tiap pekerjaan di cabang pendek, masuk lewat pull request.

**Pull request.** Permintaan untuk memasukkan satu cabang ke `main`, tempat perubahan dibaca dan dibahas sebelum diterima.

**Squash merge.** Semua commit di satu pull request dilebur menjadi satu commit di `main`. Riwayat `main` jadi satu baris per pekerjaan.

**Branch protection.** Aturan di GitHub yang menolak commit langsung ke cabang tertentu.

**Semver.** Nomor versi tiga angka, `mayor.minor.tambalan`. Selama mayor masih 0, perubahan yang merusak masih dianggap wajar.

**CI (continuous integration).** Pemeriksaan otomatis yang dijalankan tiap ada perubahan diajukan. Di sini GitHub Actions memasang dependensi lalu menjalankan lint, typecheck, build, dan uji.

**Port dan adapter.** Cara menyusun kode supaya inti tidak tahu ia bicara dengan apa. Inti hanya mengenal bentuk (port), misalnya "penyimpanan". SQLite dan D1 adalah dua adapter untuk port itu.

**Pintu masuk (entry point).** Berkas pertama yang dijalankan. Wragad punya dua: `node.ts` untuk Docker dan `worker.ts` untuk Cloudflare. Keduanya hanya menyiapkan penyimpanan lalu menyerahkan ke rute yang sama.

**Multi-stage build.** `Dockerfile` dengan dua tahap. Tahap pertama memasang alat dan mengompilasi. Tahap kedua hanya mengambil hasilnya, jadi alat kompilasi tidak ikut ke image yang dijalankan.

**SIGTERM.** Sinyal "tolong berhenti" yang dikirim `docker stop`. Aplikasi yang tidak menanganinya baru dimatikan paksa setelah 10 detik.

## Keamanan

**OWASP.** Komunitas terbuka yang menerbitkan panduan keamanan aplikasi. Dua dokumennya yang paling sering dipakai: Top 10 (sepuluh golongan kelemahan yang paling umum) dan ASVS (daftar periksa yang lebih rinci, bertingkat).

**Model ancaman (threat model).** Jawaban tertulis atas empat pertanyaan: apa yang dijaga, siapa yang bisa menyerang, lewat pintu mana, dan apa akibatnya. Tanpa ini, uji keamanan tidak punya ukuran "cukup".

**Permukaan serangan.** Semua tempat data dari luar bisa masuk. Di Wragad: halaman web, pintu webhook, isi email, dan nanti IMAP, AI, MCP.

**DNS rebinding.** Situs jahat yang kamu buka mengubah catatan DNS-nya menjadi `127.0.0.1`. Browser lalu mengira aplikasi di laptopmu adalah bagian dari situs itu, dan skripnya bisa membaca halamannya. Penangkalnya: aplikasi menolak permintaan yang header `Host`-nya bukan nama yang dikenal.

**CSRF.** Situs lain menyuruh browsermu mengirim formulir ke aplikasimu tanpa kamu tahu. Berbahaya begitu ada rute yang mengubah data. Penangkalnya: periksa header `Origin`, atau pakai token formulir.

**CSP (Content Security Policy).** Header yang memberi tahu browser sumber skrip dan gaya mana yang boleh dijalankan. Lapis kedua kalau escaping suatu saat terlewat.

**CVE.** Nomor untuk satu kerentanan yang sudah diumumkan di sebuah perangkat lunak. `npm audit` dan pemindai image mencocokkan versi yang kamu pakai dengan daftar ini.

**Prinsip hak paling sedikit (least privilege).** Tiap bagian hanya diberi izin yang ia butuhkan. Contoh: container jalan sebagai pengguna `node`, bukan root.

**Mode development dan production.** Dua cara menjalankan aplikasi yang sama. Development untuk mengerjakan kode di laptop: pesan error ditampilkan lengkap. Production untuk dipakai sehari-hari: pesan error disembunyikan dari halaman dan hanya masuk log. Dipilih lewat variabel `NODE_ENV`.

**White box dan black box testing.** Dua sudut pandang menulis uji. White box: penulis uji melihat kodenya dan memastikan tiap cabang dilewati. Black box: penulis uji hanya tahu apa yang seharusnya terjadi dari luar, seperti pemakai.

**Cakupan (coverage).** Persentase baris atau cabang kode yang dijalankan saat uji. Angka tinggi berarti sedikit kode yang belum pernah dijalankan uji, bukan berarti kodenya benar.

**Uji mutasi.** Merusak kode dengan sengaja lalu melihat apakah uji gagal. Kalau uji tetap lolos, uji itu tidak menjaga apa-apa.

**Penyimpanan tiruan (fake).** Pengganti sederhana untuk bagian yang lambat atau repot, misalnya daftar di memori sebagai pengganti database. Bisa dipakai karena rute hanya mengenal bentuk `Store`, bukan SQLite.

## Pemantauan

**Observability, pemantauan.** Kemampuan mengetahui keadaan aplikasi dari luar, tanpa membuka kodenya. Bahannya dua di proyek ini: metrik dan log. Penjelasan lengkap di `09-pemantauan.md`.

**Metrik.** Angka yang diukur berulang dari waktu ke waktu, misalnya jumlah permintaan yang dijawab 500. Murah disimpan, cepat dihitung, tidak memuat cerita.

**Log.** Baris teks yang ditulis aplikasi saat sesuatu terjadi. Memuat cerita, tetapi mahal kalau harus dihitung.

**Prometheus.** Penyimpan metrik. Ia yang mendatangi aplikasi dan mengambil angka dari alamat `/metrics` tiap beberapa detik. Kegiatan mengambil itu disebut scrape.

**Penghitung dan pengukur (counter, gauge).** Dua jenis metrik. Penghitung hanya naik, misalnya jumlah permintaan. Pengukur bisa naik dan turun, atau menyimpan satu nilai, misalnya saat aplikasi mulai jalan.

**Label.** Keterangan yang menempel pada metrik atau log, ditulis dalam kurung kurawal: `{status="404"}`. Dipakai untuk menyaring dan mengelompokkan. Label tidak boleh diisi nilai yang jumlah ragamnya tak terbatas, seperti nomor email, karena tiap nilai baru menjadi satu deret data baru.

**Loki.** Penyimpan log. Ia hanya mengindeks label, bukan isi barisnya, jadi lebih ringan daripada mesin pencari log penuh.

**Alloy.** Pengumpul buatan Grafana. Di sini ia membaca log container lewat soket Docker lalu mengirimnya ke Loki.

**Grafana.** Halaman web untuk melihat metrik dan log dari banyak sumber. Data metrik dan log tidak ia simpan, ia hanya bertanya ke Prometheus dan Loki. Yang ia simpan sendiri: pengguna, pengaturan, dan dasbor.

**PromQL dan LogQL.** Bahasa kueri milik Prometheus dan Loki.

**Soket Docker.** Berkas `/var/run/docker.sock`, pintu untuk memerintah Docker. Siapa pun yang bisa tersambung ke soket itu bisa menjalankan container apa saja, jadi nilainya setara hak penuh atas komputer. Memasangnya dengan `:ro` tidak mengubah hal ini.

## Desain antarmuka

**Spesifikasi, kerja berbasis spesifikasi (spec-driven).** Menulis dulu apa yang harus benar, sebagai syarat bernomor yang masing-masing punya cara memeriksanya, baru menulis kodenya. Contoh di proyek ini: `10-spesifikasi-tampilan.md`, yang tiap syaratnya menunjuk ke uji atau pemeriksaan di browser yang membuktikannya.

**Token desain.** Nilai desain yang diberi nama dan dipakai ulang, misalnya `--aksen` untuk warna aksen. Mengubah satu token mengubah semua tempat yang memakainya. Daftarnya ada di `DESIGN.md`.

**Warna aksen.** Satu warna yang sengaja jarang dipakai supaya berarti saat muncul. Di Wragad: oranye tua, hanya untuk yang butuh tindakan pemilik.

**Lencana (badge).** Label kecil berbingkai yang menyebut status, misalnya "Belum diproses". Artinya dibawa teksnya, bukan warnanya saja.

**Titik patah (breakpoint).** Lebar layar tempat tata letak berganti susunan. Ditentukan oleh kapan isinya berhenti muat, bukan oleh ukuran HP tertentu.

**Tautan lompat (skip link).** Tautan pertama di halaman yang membawa pemakai keyboard langsung ke isi, melewati kepala halaman.

**Uji lima detik.** Melihat satu layar selama lima detik, menutupnya, lalu menjawab satu pertanyaan tentang isinya. Kalau tidak bisa dijawab, urutan penting di layar itu gagal.

**Dokumen desain teknis (technical design document).** Satu dokumen yang menjelaskan sistem dari sisi teknis: bagiannya apa saja, data mengalir ke mana, antarmukanya, dan alasan tiap keputusan besar beserta harganya. Di proyek ini: `11-desain-teknis.md`.

**Hapus dengan tanda (soft delete).** Baris yang dihapus tidak dibuang, hanya diberi tanda waktu di kolom `dihapus_pada`, lalu disaring dari semua daftar. Gunanya: salah hapus bisa diurungkan.

**Validasi.** Memeriksa isian sebelum disimpan. Di Wragad dilakukan dua kali: `transaksi-form.ts` memeriksa ketikan orang dan memberi pesan per kolom. Database lalu menjadi pagar terakhir, tetapi hanya untuk aturan yang memang ditulis sebagai `CHECK` dan kunci asing: jumlah bulat di atas nol, arah, sumber, dan kategori yang ada. Batas panjang teks, misalnya, hanya dijaga formulir.

**Pola kirim lalu alihkan (post, redirect, get).** Setelah formulir disimpan, server tidak menjawab dengan halaman, tetapi mengalihkan browser ke halaman daftar. Gunanya: memuat ulang halaman tidak mengirim formulir yang sama dua kali.

**Penyedia.** Bank atau dompet digital yang emailnya dikenali Wragad. Tiap penyedia punya domain pengirim, kata subjek yang diterima, dan kata subjek yang ditolak. Diatur di layar Sumber.

**Keadaan kosong (empty state).** Tampilan sebuah layar saat belum ada isinya. Yang baik menjawab tiga hal: apa yang kosong, kenapa, dan langkah berikutnya.

**Prinsip Gestalt.** Kumpulan pengamatan tentang cara mata mengelompokkan benda. Dua yang dipakai di Wragad: kedekatan (yang berdekatan terbaca sebagai satu kelompok) dan bidang bersama (yang berada dalam satu bingkai atau latar terbaca sebagai satu kelompok).

**Hierarki visual.** Urutan baca yang dibentuk ukuran, ketebalan, warna, dan letak. Di tiap layar Wragad urutannya: judul halaman, isi atau blok kosong, lalu satu tombol utama.

**Kanvas dan kartu.** Dua lapis permukaan. Kanvas adalah latar halaman. Kartu adalah bidang yang lebih terang di atasnya, tempat isi dikelompokkan. Beda terang dan bayangan tipis membuat kartu tampak lebih dekat ke mata. Di Wragad kanvas adalah token `--kanvas`, dan kartu dipakai di semua layar: lembar per hari di Email masuk dan Transaksi, angka dan rincian di Bulan ini, formulir, Sumber, dan Pengaturan.

**Titik fokus.** Satu benda di layar yang sengaja dibuat paling berat, supaya mata tahu harus mulai dari mana. Di layar Bulan ini titik fokusnya kartu Uang keluar.

**Data latih dan label.** Contoh yang dipakai model untuk belajar, masing-masing dengan jawaban benarnya. Di Wragad satu contoh adalah satu email, dan labelnya `transaksi` atau `bukan`. Berkasnya `privat/latih/email.csv`. Jawaban benar hanya yang kamu tulis sendiri di kolom `label` setelah membaca emailnya. Kolom `tebakan` adalah dugaan aplikasi dan tidak dipakai untuk melatih.

**TF-IDF.** Cara mengubah teks menjadi angka. Tiap kata mendapat bobot: besar kalau sering muncul di satu email dan jarang di email lain. Kata seperti "dan" muncul di mana-mana, jadi bobotnya kecil.

**Regresi logistik.** Model yang memberi tiap kata satu nilai, menjumlahkannya, lalu mengubah jumlah itu menjadi peluang antara 0 dan 1. Dipilih di sini karena nilainya bisa dibaca: terlihat kata mana yang mendorong ke "transaksi".

**Presisi dan recall.** Dua ukuran untuk tebakan ya atau tidak. Presisi: dari yang ditebak transaksi, berapa yang benar. Recall: dari yang benar-benar transaksi, berapa yang tertangkap. Untuk pencatat pengeluaran recall lebih mahal, karena transaksi yang terlewat tidak pernah terlihat.

**Ambang (threshold).** Batas peluang untuk memutuskan ya. Ambang 0,4 berarti email dengan peluang 0,4 ke atas dianggap transaksi. Menurunkannya membuat lebih banyak email dianggap transaksi: recall tidak mungkin turun, dan presisi biasanya ikut turun walau tidak selalu. Karena itu tabel ambang di notebook perlu dibaca, bukan ditebak.

**Validasi silang.** Cara mengukur model tanpa mengujinya pada contoh yang sudah ia lihat. Data dibagi lima, lalu lima kali bergantian empat bagian dipakai belajar dan satu bagian dipakai menguji.

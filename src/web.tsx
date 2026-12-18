import type { Context } from 'hono'
import { getCookie } from 'hono/cookie'
import type { Child } from 'hono/jsx'
import { createContext, useContext } from 'hono/jsx'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { Store, StoredEmail } from './store.js'
import type { AiProblem } from './ai.js'
import { MAX_BODY_BYTES } from './ingest.js'
import { type Notice, noticeState } from './notifikasi.js'
import type { SyncResult } from './sync.js'

const SITE = 'Wragad'

// Arah visual dan alasan tiap nilai ada di DESIGN.md. Rasio kontras tiap pasangan diukur di sana.
// --garis hanya hiasan. --batas membawa arti (tepi lencana dan kotak), jadi minimal 3:1.
// --aksen hanya untuk yang butuh tindakan pemilik. Tautan dan fokus sengaja memakai --fg.
// Nilai tema gelap ditulis sekali dan dipasang di dua tempat: untuk yang memilih Dark lewat tombol,
// dan untuk yang belum memilih tetapi perangkatnya gelap.
const DARK = `
    --bg: #161513; --surface: #211f1c; --fg: #eceae5; --muted: #a9a59c;
    --garis: #33302c; --batas: #8c887f;
    --kanvas: #0f0e0d; --bayang: none;
    --aksen: #f5b783; --aksen-latar: #3a2312; --aksen-batas: #d98a47;
    --k1: #338ced; --k2: #00a888; --k3: #d28e05; --k4: #e24d8b; --k5: #0aac23; --k6: #9887ef; --k7: #eb6263;
`
const css = `
:root {
  color-scheme: light dark;
  --bg: #ffffff; --surface: #f6f5f2; --fg: #1c1b19; --muted: #5c5a55;
  --garis: #e3e0d9; --batas: #85827a;
  --aksen: #8a3c06; --aksen-latar: #fdebd9; --aksen-batas: #b4530b;
  --sudut: 6px; --sudut-kartu: 10px;
  /* Dua lapis permukaan: kanvas di belakang, kartu di depan. Bayangan hanya untuk kartu. */
  --kanvas: #f3f1ec; --bayang: 0 1px 2px rgb(28 27 25 / 0.07), 0 8px 20px -12px rgb(28 27 25 / 0.18);
  /* Tujuh warna kategori, urutan tetap. Diuji dengan validate_palette.js, hasilnya di docs/17-spec-categories.md. */
  --k1: #257de0; --k2: #00b894; --k3: #f2a600; --k4: #ee7fac; --k5: #008a17; --k6: #6a4ce2; --k7: #ec4647;
}
/* Tema: cookie "theme" mengisi data-theme di <html>. Tanpa cookie, tema mengikuti perangkat. */
:root[data-theme="light"] { color-scheme: light; }
:root[data-theme="dark"] { color-scheme: dark; ${DARK} }
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) { ${DARK} }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--kanvas); color: var(--fg); font: 1rem/1.5 system-ui, sans-serif; }
.lebar { max-width: 56rem; margin: 0 auto; padding-inline: 1rem; }
a, summary { cursor: pointer; }
a { color: var(--fg); text-underline-offset: 0.2em; }
a:hover { text-decoration-thickness: 3px; }
a:active, summary:active, button:active { opacity: 0.7; }
:focus-visible { outline: 3px solid var(--fg); outline-offset: 2px; border-radius: 2px; }

.lompat { position: absolute; left: -999rem; }
.lompat:focus { position: static; display: inline-block; padding: 0.75rem 1rem; }

/* Rangka halaman, alasannya di docs/16-spec-layout.md. Di layar sempit: bilah atas tipis, isi, lalu tab
   yang menempel di bawah. Mulai 60rem tab diganti menu di kiri. Tanpa JavaScript: semuanya tautan. */
.atas-sempit { display: flex; align-items: center; min-height: calc(3rem + env(safe-area-inset-top)); padding: env(safe-area-inset-top) 1rem 0; border-bottom: 1px solid var(--garis); background: var(--bg); }
.samping { display: none; }
.situs { margin: 0; font-weight: 700; font-size: 1.125rem; letter-spacing: -0.01em; }
.kembali { display: inline-flex; align-items: center; min-height: 44px; }
/* Tab bawah: lima tujuan, tiap tab punya ikon dan label yang selalu terlihat. Tinggi bilah dicadangkan
   di bawah halaman, supaya baris dan tombol terakhir tidak tertutup. */
body { padding-bottom: calc(3.5rem + env(safe-area-inset-bottom)); }
.tab { position: fixed; inset: auto 0 0 0; z-index: 1; display: grid; grid-template-columns: repeat(5, 1fr); padding-bottom: env(safe-area-inset-bottom); border-top: 1px solid var(--garis); background: var(--bg); }
.tab a { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.125rem; min-height: 3.5rem; padding: 0.375rem 0.25rem; color: var(--muted); font-size: 0.75rem; line-height: 1.2; text-decoration: none; }
.tab a:hover { color: var(--fg); }
.tab a[aria-current="page"] { color: var(--fg); font-weight: 700; }
.tab a:focus-visible { outline-offset: -3px; }
/* Ikon digambar di sini supaya tidak ada berkas dari luar (CSP). Tiap ikon menggambarkan halamannya sendiri.
   Satu gaya garis (docs/22): kisi 24, garis 2, ujung bulat. Ikon halaman yang sedang dibuka menjadi padat:
   bentuk bertanda .isi diisi warna teks, dan rincian bertanda .ko digambar dengan warna latar butirnya (--ko). */
.ikon { width: 1.375rem; height: 1.375rem; flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
[aria-current="page"] .ikon .isi { fill: currentColor; }
[aria-current="page"] .ikon .ko { stroke: var(--ko, var(--bg)); }
/* Angka yang menunggu tindakan pemilik, jadi memakai aksen. Artinya juga dibawa teks tersembunyi. */
.hitung { display: inline-flex; align-items: center; justify-content: center; min-width: 1.25rem; height: 1.25rem; padding: 0 0.3rem; border: 1px solid var(--aksen-batas); border-radius: 0.625rem; background: var(--aksen-latar); color: var(--aksen); font-size: 0.75rem; font-weight: 700; font-variant-numeric: tabular-nums; }
.tab .hitung { position: absolute; top: 0.25rem; left: calc(50% + 0.375rem); }
/* Lonceng di bar atas HP: tombol yang membuka panel notifikasi, target 44 px, angka menempel di pojok kanan atas ikon. */
.lonceng { position: relative; display: inline-flex; align-items: center; justify-content: center; min-width: 44px; min-height: 44px; padding: 0; border: 0; border-radius: var(--sudut); background: transparent; color: var(--fg); font: inherit; cursor: pointer; }
.lonceng:hover { background: var(--surface); }
/* Tombol tema: dua tombol, Light dan Dark. Yang aktif diberi latar. Sebelum ada pilihan, yang aktif
   ditentukan perangkat, jadi tampilannya tetap benar tanpa JavaScript. */
.tema { display: inline-flex; gap: 0.25rem; margin: 0; padding: 0.125rem; border: 1px solid var(--batas); border-radius: var(--sudut); background: var(--bg); }
.tema button { display: inline-flex; align-items: center; justify-content: center; gap: 0.5rem; min-width: 44px; min-height: 44px; padding: 0 0.75rem; border: 0; border-radius: 4px; background: transparent; color: var(--muted); font: inherit; font-size: 0.875rem; cursor: pointer; }
.tema button:hover { color: var(--fg); }
.tema button[aria-pressed="true"], :root:not([data-theme]) .tema button[value="light"] { background: var(--surface); color: var(--fg); font-weight: 600; box-shadow: inset 0 0 0 1px var(--batas); }
@media (prefers-color-scheme: dark) {
  :root:not([data-theme]) .tema button[value="light"] { background: transparent; color: var(--muted); font-weight: 400; box-shadow: none; }
  :root:not([data-theme]) .tema button[value="dark"] { background: var(--surface); color: var(--fg); font-weight: 600; box-shadow: inset 0 0 0 1px var(--batas); }
}
.atas-sempit .tema { margin-left: auto; margin-right: 0.25rem; }
.atas-sempit .tema button { padding: 0; }
.tema .teks { display: none; }
.samping .tema .teks { display: inline; }
.lonceng .hitung { position: absolute; top: 0.125rem; right: 0; }
/* Batang anggaran: panjang sesuai bagian yang terpakai, warna kategori. Penuh atau lewat memakai aksen. */
.batang { --k: var(--batas); display: block; height: 0.5rem; margin: 0.375rem 0 0.25rem; border-radius: 0.25rem; background: var(--surface); box-shadow: inset 0 0 0 1px var(--garis); overflow: hidden; }
.batang > span { display: block; height: 100%; border-radius: 0.25rem; background: var(--k); }
.batang.lewat > span { background: var(--aksen-batas); }
.status-anggaran { display: block; font-size: 0.875rem; color: var(--muted); }
.status-anggaran.tindakan { color: var(--aksen); font-weight: 600; }
.daftar-notifikasi { list-style: none; margin: 1rem 0 0; padding: 0; }
.daftar-notifikasi li { padding: 1rem; }
.daftar-notifikasi li + li { border-top: 1px solid var(--garis); }
.daftar-notifikasi p { margin: 0; }
.aksi-notifikasi { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1rem; margin-top: 0.5rem; }
.aksi-notifikasi a { display: inline-flex; align-items: center; min-height: 44px; }
.aksi-notifikasi form { margin: 0; }
/* Panel notifikasi (docs/22): dialog modal yang dibuka tombol lonceng atau butir menu Notifications. Di bawah
   34rem ia menutupi layar, mulai 34rem ia menempel di kanan dengan latar yang redup dan buram. Yang membuatnya
   display: flex hanya saat terbuka, supaya dialog yang tertutup tetap tersembunyi. Tanpa animasi: dial MOTION adalah 1. */
dialog.panel { position: fixed; inset: 0; width: 100%; height: 100%; max-width: none; max-height: none; margin: 0; padding: 0; border: 0; background: var(--bg); color: var(--fg); overflow: hidden; }
dialog.panel[open] { display: flex; flex-direction: column; }
dialog.panel::backdrop { background: rgb(0 0 0 / 0.45); backdrop-filter: blur(4px); }
html:has(dialog.panel[open]) { overflow: hidden; }
.panel-kepala { display: flex; flex: none; align-items: center; justify-content: space-between; gap: 1rem; padding: env(safe-area-inset-top) 0.5rem 0 1rem; border-bottom: 1px solid var(--garis); background: var(--surface); }
.panel-kepala h2 { margin: 0; font-size: 1rem; }
.panel-kepala form { margin: 0; }
.panel-tutup { display: inline-flex; align-items: center; justify-content: center; min-width: 44px; min-height: 44px; padding: 0; border: 0; border-radius: var(--sudut); background: transparent; color: var(--fg); cursor: pointer; }
.panel-tutup:hover { background: var(--bg); }
.panel-badan { flex: 1; overflow-y: auto; padding-bottom: env(safe-area-inset-bottom); }
.panel .daftar-notifikasi { margin: 0; }
.panel .kosong { margin: 1rem; }
@media (min-width: 34rem) {
  dialog.panel { inset: 0.75rem 0.75rem 0.75rem auto; width: 26rem; height: auto; border: 1px solid var(--garis); border-radius: var(--sudut-kartu); box-shadow: var(--bayang); }
}
/* Chip kategori: ikon tinta di atas warna kategori yang dipudarkan, dalam cincin warna penuh. Cincinnya
   yang menyambungkan baris ke potongan grafik. Tanpa kategori: chip netral. */
.chip { --k: var(--batas); display: inline-flex; align-items: center; justify-content: center; flex: none; width: 2.25rem; height: 2.25rem; border: 2px solid var(--k); border-radius: 50%; background: color-mix(in oklab, var(--k) 18%, var(--bg)); color: var(--fg); }
.chip .ikon { width: 1.125rem; height: 1.125rem; }
.k1 { --k: var(--k1); } .k2 { --k: var(--k2); } .k3 { --k: var(--k3); } .k4 { --k: var(--k4); }
.k5 { --k: var(--k5); } .k6 { --k: var(--k6); } .k7 { --k: var(--k7); }
/* Baris transaksi dengan chip di depannya. */
.daftar a.berchip { grid-template-columns: auto 1fr; align-items: center; column-gap: 0.75rem; }
.daftar a.berchip > .sisi { grid-column: 2; }
/* Grafik donat pengeluaran per kategori. Potongannya digambar sebagai conic-gradient di atribut style,
   dengan celah tipis sewarna kartu di antara potongan. Lubangnya dibuat dengan mask. */
.grafik { display: grid; gap: 1.25rem; align-items: center; }
.donat { width: 9rem; aspect-ratio: 1; margin: 0 auto; border-radius: 50%; mask: radial-gradient(circle, transparent 56%, #000 57%); }
.legenda { display: grid; gap: 0.75rem; list-style: none; margin: 0; padding: 0; }
.legenda li { display: grid; grid-template-columns: auto 1fr; column-gap: 0.75rem; align-items: center; }
.legenda .rinci-atas { min-width: 0; }
.legenda .pengirim { grid-column: 2; }
.legenda a { display: inline-flex; align-items: center; justify-content: center; min-width: 44px; min-height: 44px; }
/* Pilihan ikon dan warna di halaman ubah kategori. */
.pilih-ikon { display: grid; grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr)); gap: 0.5rem; }
.isian .pilih-ikon label { display: flex; flex-direction: column; align-items: center; gap: 0.25rem; min-height: 44px; padding: 0.5rem 0.25rem; border: 1px solid var(--garis); border-radius: var(--sudut); font-size: 0.875rem; font-weight: 400; text-align: center; cursor: pointer; }
.pilih-ikon input { position: absolute; opacity: 0; width: 1px; height: 1px; }
.isian .pilih-ikon label:has(input:checked) { border: 2px solid var(--fg); font-weight: 600; }
.pilih-ikon label:has(input:focus-visible) { outline: 3px solid var(--fg); outline-offset: 2px; }
.pilih-ikon label:hover { background: var(--surface); }

/* Pindah bulan di Ringkasan dan Transaksi. */
.periode { display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem 1rem; margin: 0.25rem 0 0; }
.periode a { display: inline-flex; align-items: center; min-height: 44px; }
.periode strong { font-variant-numeric: tabular-nums; }

main { padding-top: 1.5rem; padding-bottom: 2.5rem; }
h1 { font-size: clamp(1.5rem, 1.25rem + 1.2vw, 2rem); line-height: 1.2; letter-spacing: -0.015em; margin: 0 0 0.5rem; overflow-wrap: anywhere; }
.ringkas { margin: 0; color: var(--muted); }
.kaki { border-top: 1px solid var(--garis); color: var(--muted); font-size: 0.875rem; }
.kaki p { margin: 0; padding: 1rem 0 1.5rem; }

/* Kartu: satu kelompok isi di atas kanvas. Kepalanya berlatar lebih gelap sedikit, seperti kepala
   kolom di buku kas, dan memuat judul di kiri serta ringkasan kelompok itu di kanan. */
.kartu { margin-top: 1rem; border: 1px solid var(--garis); border-radius: var(--sudut-kartu); background: var(--bg); box-shadow: var(--bayang); overflow: hidden; }
.kartu-kepala { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0.125rem 1rem; padding: 0.625rem 1rem; border-bottom: 1px solid var(--garis); background: var(--surface); }
.kartu-kepala h2 { margin: 0; font-size: 1rem; }
.kartu-kepala a { display: inline-flex; align-items: center; min-height: 44px; font-size: 0.875rem; }
.isi { padding: 1.25rem 1rem; }
.isi > :first-child { margin-top: 0; }
/* Formulir di dalam kartu selebar kartu, supaya garis pemisahnya sampai ke tepi. Isiannya tetap dibatasi 30rem. */
.isi > form.isian { max-width: none; }
.isi > form.isian > * { max-width: 30rem; }
.isi > form.isian + form.isian { padding-top: 1.5rem; border-top: 1px solid var(--garis); }
.kartu .hari { font-size: 0.875rem; font-weight: 600; color: var(--muted); font-variant-numeric: tabular-nums; }
.daftar { list-style: none; margin: 0; padding: 0; }
.daftar a { display: grid; gap: 0.25rem 1rem; min-height: 44px; padding: 0.75rem 1rem; text-decoration: none; }
.daftar li + li { border-top: 1px solid var(--garis); }
/* Kartu memotong apa pun yang keluar dari tepinya, jadi cincin fokus baris digambar ke dalam. */
.daftar a:focus-visible { outline-offset: -3px; }
.daftar a:hover { background: var(--surface); }
.daftar a:hover .subjek { text-decoration: underline; text-decoration-thickness: 3px; }
.subjek { display: block; font-weight: 600; overflow-wrap: anywhere; }
.pengirim { display: block; color: var(--muted); font-size: 0.875rem; overflow-wrap: anywhere; }
.sisi { display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem 0.75rem; }
.jam { color: var(--muted); font-size: 0.875rem; font-variant-numeric: tabular-nums; white-space: nowrap; }

.lencana { display: inline-block; padding: 0.125rem 0.5rem; border: 1px solid var(--batas); border-radius: var(--sudut); background: var(--surface); color: var(--muted); font-size: 0.875rem; font-weight: 600; line-height: 1.4; white-space: nowrap; }
.lencana.tindakan { border-color: var(--aksen-batas); background: var(--aksen-latar); color: var(--aksen); }

.atas { margin: 0.75rem 0 1.5rem; }
h2 { font-size: 1.125rem; margin: 2rem 0 0.5rem; }
/* Keadaan kosong. Bingkai putus-putus menandai tempat yang menunggu isi, dan membedakannya dari
   pemberitahuan yang bingkainya utuh. Judul, alasan, dan satu tombol dikumpulkan dalam satu bidang
   supaya terbaca sebagai satu kelompok, dengan urutan baca dari atas: apa, kenapa, lalu langkahnya. */
.kosong { max-width: 36rem; margin: 1.5rem 0 0; padding: 1.25rem 1.25rem 1.5rem; border: 1px dashed var(--batas); border-radius: var(--sudut-kartu); }
/* Di dalam kartu, blok kosong tidak perlu bingkai kedua. */
.isi > .kosong { max-width: none; margin: 0; padding: 0; border: 0; }
.kosong h2, .kosong h3 { margin: 0; font-size: 1.125rem; }
.kosong p { margin: 0.5rem 0 0; color: var(--muted); }
.kosong .aksi { margin-top: 1rem; }
dl { display: grid; grid-template-columns: 1fr; gap: 0 1rem; margin: 0; }
dt { color: var(--muted); font-size: 0.875rem; }
dd { margin: 0 0 0.75rem; overflow-wrap: anywhere; }
pre { margin: 0; padding: 1rem; border: 1px solid var(--batas); border-radius: var(--sudut); background: var(--surface); white-space: pre-wrap; overflow-wrap: anywhere; font-size: 0.875rem; }
details { margin-top: 1.5rem; }
/* list-item mempertahankan segitiga bawaan browser: tanda bahwa bagian ini bisa dibuka. */
summary { display: list-item; padding: 0.625rem 0; font-weight: 600; }
summary:hover { text-decoration: underline; text-decoration-thickness: 3px; }
details > dl, details > pre { margin-top: 0.5rem; }

/* Jumlah uang: rata kanan, angka tabular. Arahnya dibawa tanda dan teks, bukan warna. */
/* Di layar sempit jam di kiri dan jumlah menempel di tepi kanan, supaya angka antarbaris sejajar. */
.jumlah { font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; margin-left: auto; order: 1; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.aksi { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1rem; margin: 1rem 0 0; }
.aksi a:not(.tombol) { display: inline-flex; align-items: center; justify-content: center; min-width: 44px; min-height: 44px; }
.tombol { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; padding: 0.5rem 1rem; border: 1px solid var(--fg); border-radius: var(--sudut); background: var(--fg); color: var(--bg); font: inherit; font-weight: 600; text-decoration: none; cursor: pointer; box-shadow: var(--bayang); }
.tombol:hover { text-decoration: underline; text-decoration-thickness: 3px; }
.tombol:active { opacity: 0.7; }
.tombol.kedua { border-color: var(--batas); background: var(--bg); color: var(--fg); box-shadow: none; }
.kabar { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1rem; margin: 1rem 0 0; padding: 0.75rem 1rem; border: 1px solid var(--batas); border-radius: var(--sudut); background: var(--bg); box-shadow: var(--bayang); }
.kabar p, .kabar form { margin: 0; }
/* Tautan di akhir kalimat kabar tetap target sentuh penuh (docs/03, 44 x 44). */
.kabar p a { display: inline-flex; align-items: center; min-height: 44px; }
/* Penarikan yang gagal butuh tindakan, jadi memakai warna aksen. */
/* Kabar penarikan selalu ada di halaman, jadi garisnya setenang kartu. Yang sementara (tersimpan, dihapus) lebih tegas. */
.kabar.tarik { border-color: var(--garis); }
.kabar + .ringkas { margin-top: 1rem; }
.kabar.gagal { border-color: var(--aksen-batas); background: var(--aksen-latar); box-shadow: none; }
.kabar.gagal p { color: var(--aksen); }
form.isian { display: grid; gap: 1.5rem; max-width: 30rem; margin-top: 1.5rem; }
form.isian.kartu { padding: 1.25rem 1rem; overflow: visible; }
.isian .aksi { margin-top: 0; }
.isian label, .isian legend { display: block; font-weight: 600; padding: 0; }
.petunjuk { display: block; color: var(--muted); font-size: 0.875rem; }
.salah { display: block; color: var(--aksen); font-size: 0.875rem; font-weight: 600; }
.isian input[type="text"], .isian input[type="password"], .isian input[type="date"], .isian input[type="time"], .isian select, .isian textarea { display: block; width: 100%; min-height: 44px; margin-top: 0.25rem; padding: 0.5rem 0.75rem; border: 1px solid var(--batas); border-radius: var(--sudut); background: var(--bg); color: var(--fg); font: inherit; }
.isian [aria-invalid="true"] { border: 2px solid var(--aksen-batas); }
.isian fieldset { margin: 0; padding: 0; border: 0; min-width: 0; }
.pilihan { display: flex; flex-wrap: wrap; gap: 0 1.5rem; }
.pilihan label { display: inline-flex; align-items: center; gap: 0.5rem; min-height: 44px; font-weight: 400; cursor: pointer; }
.pilihan input { width: 1.25rem; height: 1.25rem; margin: 0; accent-color: var(--fg); cursor: pointer; }
.berdua { display: grid; gap: 1.5rem; }
table { width: 100%; border-collapse: collapse; margin-top: 0.5rem; }
.kartu table { margin: 0; }
.kartu tbody tr:last-child td { border-bottom: 0; }
/* Batang bagian: panjangnya sebanding dengan bagian kategori itu dari seluruh uang keluar. */
.rinci { display: grid; gap: 1rem; list-style: none; margin: 0; padding: 0; }
.rinci-atas { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; }
th, td { padding: 0.5rem 0; border-bottom: 1px solid var(--garis); text-align: left; vertical-align: top; overflow-wrap: break-word; }
th { color: var(--muted); font-size: 0.875rem; font-weight: 600; }
.kanan { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; padding-left: 1rem; }
/* Kolom yang boleh turun baris di layar sempit, supaya kolom pertama tidak terjepit. */
.kanan.lentur { white-space: normal; }
/* Tiga angka bulan ini. Uang keluar adalah titik fokus halaman: kartunya berwarna tinta dan angkanya paling besar. */
/* Angka tidak boleh patah di tengah. "−Rp12.345.678" dengan huruf 1.25rem selebar 153 px, jadi kartu kecil butuh sekitar
   187 px dengan bantalan dan garisnya. Susunannya eksplisit: satu kolom di layar sempit, dua kartu kecil berdampingan
   mulai 34rem (sekitar 234 px), dan tiga sebaris hanya di dua rentang lebar di bawah (kartu kecil sekitar 200 px). */
.total { display: grid; grid-template-columns: 1fr; gap: 0.75rem; margin: 1.5rem 0 0; }
.angka { min-width: 0; padding: 1rem; border: 1px solid var(--garis); border-radius: var(--sudut-kartu); background: var(--bg); box-shadow: var(--bayang); }
.angka dt { font-size: 0.875rem; }
.angka dd { margin: 0.125rem 0 0; font-size: 1.25rem; font-weight: 700; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.angka.utama { grid-column: 1 / -1; border-color: var(--fg); background: var(--fg); color: var(--bg); }
.angka.utama dt { color: inherit; font-weight: 600; }
.angka.utama dd { font-size: clamp(1.75rem, 1.3rem + 2.4vw, 2.5rem); line-height: 1.15; letter-spacing: -0.02em; }
.dua { display: grid; gap: 0 1.5rem; }
/* Kolom di dalam .dua sempit, jadi barisnya selalu ditumpuk: nama di atas, waktu dan jumlah di bawahnya. */
.dua .daftar a:not(.berchip) { grid-template-columns: 1fr; }
/* Di kolom sempit baris berchip tetap dua kolom: chip, lalu nama dengan waktu dan jumlah di bawahnya. */
.dua .daftar a.berchip { grid-template-columns: auto 1fr; }
.dua .daftar a.berchip > .sisi { grid-column: 2; }
.dua .sisi { flex-direction: row; }
.dua .jumlah { margin-left: auto; order: 1; }

/* Satu transaksi di antrean Tinjau: isinya di atas, tiga aksi di bawah. Tombol Benar satu-satunya yang
   berwarna tinta di baris itu, karena itu langkah yang paling sering diambil. */
/* Kelas sendiri, bukan .daftar: tautan di baris ini adalah aksi kecil, bukan seluruh baris yang bisa diklik. */
.antrean { list-style: none; margin: 0; padding: 0; }
.antrean li + li { border-top: 1px solid var(--garis); }
.cek { display: grid; gap: 0.75rem; padding: 1rem; }
.cek-isi { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.125rem 1rem; }
.cek-isi .subjek { flex: 1 1 12rem; }
.cek-isi .jumlah { order: 0; margin-left: 0; font-size: 1.125rem; }
.cek-isi .pengirim, .cek-isi .asal { flex-basis: 100%; }
.cek-isi .asal { display: inline-flex; align-items: center; min-height: 44px; font-size: 0.875rem; }
.cek .aksi { margin: 0; }
.cek .aksi form { margin: 0; }
.cek .aksi a { display: inline-flex; align-items: center; min-height: 44px; }

/* Mulai 34rem subjek dan jam muat berdampingan. */
@media (min-width: 34rem) {
  .lebar, .atas-sempit { padding-inline: 1.5rem; }
  .total { grid-template-columns: 1fr 1fr; }
  .daftar a { grid-template-columns: 1fr auto; align-items: center; }
  .daftar a.berchip { grid-template-columns: auto 1fr auto; }
  .daftar a.berchip > .sisi { grid-column: 3; }
  .sisi { flex-direction: row-reverse; }
  .jumlah { margin-left: 0; order: 0; }
  dl { grid-template-columns: max-content 1fr; }
  .berdua { grid-template-columns: 1fr 1fr; }
  .grafik { grid-template-columns: 9rem 1fr; }
  .donat { margin: 0; }
  dt { font-size: 1rem; }
  dd { margin-bottom: 0.25rem; }
}
/* Tiga angka sebaris (1.4fr 1fr 1fr) hanya kalau dua kartu kecilnya masih sekitar 200 px: mulai 48rem tanpa menu samping,
   dan mulai 66rem karena menu samping (15rem) dan bantalan halaman (5rem) memakan tempat. Di antaranya tetap dua kolom. */
@media (min-width: 48rem) and (max-width: 59.99rem), (min-width: 66rem) {
  .total { grid-template-columns: 1.4fr 1fr 1fr; }
  .angka.utama { grid-column: auto; }
}
@media (min-width: 56rem) {
  .lebar, .atas-sempit { padding-inline: 2.5rem; }
  main { padding-top: 2.5rem; }
  .dua { grid-template-columns: 3fr 2fr; align-items: start; }
}
/* Mulai 60rem menu pindah ke kiri: setinggi jendela, ikut diam saat halaman digulir. Kelompok utama di
   atas, halaman pengaturan menempel di bawah. Halaman yang sedang dibuka ditandai latar dan tebal huruf. */
@media (min-width: 60rem) {
  body { padding-bottom: 0; }
  .atas-sempit, .tab { display: none; }
  .rangka { display: grid; grid-template-columns: 15rem minmax(0, 1fr); min-height: 100vh; }
  .samping { position: sticky; top: 0; display: flex; flex-direction: column; gap: 1rem; height: 100vh; padding: 1.25rem 0.75rem; border-right: 1px solid var(--garis); background: var(--bg); overflow-y: auto; }
  .samping .situs { padding: 0 0.75rem; }
  .samping .tombol { display: flex; margin: 0 0.25rem; }
  .menu { display: flex; flex: 1; flex-direction: column; }
  .menu ul { display: grid; gap: 0.125rem; list-style: none; margin: 0; padding: 0; }
  .menu ul + ul { margin-top: auto; padding-top: 1rem; border-top: 1px solid var(--garis); }
  .menu a, .menu button { display: flex; align-items: center; gap: 0.75rem; width: 100%; min-height: 44px; padding: 0.5rem 0.75rem; border: 0; border-radius: var(--sudut); background: transparent; color: var(--muted); font: inherit; text-align: left; text-decoration: none; cursor: pointer; }
  .menu a:hover, .menu button:hover { background: var(--surface); color: var(--fg); }
  .menu a[aria-current="page"], .menu button[aria-current="page"] { --ko: var(--surface); background: var(--surface); color: var(--fg); font-weight: 600; }
  .menu a:focus-visible, .menu button:focus-visible { outline-offset: -3px; }
  .menu .hitung { margin-left: auto; }
  .samping .tema { margin: 0 0.25rem; }
  .samping .tema button { flex: 1; }
}
`

const WIB = 'Asia/Jakarta'
const fullFormat = new Intl.DateTimeFormat('en-GB', { timeZone: WIB, dateStyle: 'medium', timeStyle: 'short' })
const dayFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: WIB,
  weekday: 'long',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})
const timeFormat = new Intl.DateTimeFormat('en-GB', { timeZone: WIB, hour: '2-digit', minute: '2-digit' })

export const formatWib = (iso: string) => `${fullFormat.format(new Date(iso))} WIB`
export const formatDay = (iso: string) => dayFormat.format(new Date(iso))
export const formatTime = (iso: string) => `${timeFormat.format(new Date(iso))} WIB`

// "1 email", "2 emails".
export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

// Status ditulis untuk manusia. Nilai yang tidak dikenal ditampilkan apa adanya,
// supaya status baru di database tidak hilang diam-diam dari layar.
export const STATUS_LABELS: Record<string, string> = {
  baru: 'Waiting to be read',
  terparse: 'Read',
  gagal: "Couldn't read",
  diabaikan: 'Ignored',
}

// Warna aksen hanya untuk yang butuh tindakan pemilik. Sekarang itu hanya status gagal.
function StatusBadge(props: { status: string }) {
  const needsAction = props.status === 'gagal'
  return <span class={needsAction ? 'lencana tindakan' : 'lencana'}>{STATUS_LABELS[props.status] ?? props.status}</span>
}

// Menu hanya memuat halaman yang sudah ada. Urutan dan alasannya ada di docs/16-spec-layout.md.
// Notifications satu-satunya butir yang bukan tautan: ia tombol yang membuka panel (docs/22).
const MAIN_MENU = [
  { key: 'overview', href: '/', label: 'Overview', icon: 'overview' },
  { key: 'transactions', href: '/transactions', label: 'Transactions', icon: 'transactions' },
  { key: 'accounts', href: '/accounts', label: 'Accounts', icon: 'accounts' },
  { key: 'budgets', href: '/budgets', label: 'Budgets', icon: 'budgets' },
  { key: 'review', href: '/review', label: 'Review', icon: 'review' },
  { key: 'notifications', href: '/notifications', label: 'Notifications', icon: 'notifications' },
] as const
const OTHER_MENU = [
  { key: 'inbox', href: '/inbox', label: 'Inbox', icon: 'inbox', about: 'Every email from your banks and wallets, showing whether it was read.' },
  { key: 'sources', href: '/sources', label: 'Senders', icon: 'sources', about: 'Which senders count as banks and wallets, and which subjects to accept.' },
  { key: 'settings', href: '/settings', label: 'Settings', icon: 'settings', about: 'Your display name and your categories.' },
] as const

// Isi halaman More: halaman utama yang tidak muat di tab, lalu halaman pengaturan.
const MORE_PAGES = [
  { key: 'accounts', href: '/accounts', label: 'Accounts', about: 'Cash, bank accounts, wallets, and cards, each with its balance.' },
  { key: 'budgets', href: '/budgets', label: 'Budgets', about: 'A monthly limit per category, and what is left of it.' },
  ...OTHER_MENU,
] as const

export type MenuKey = (typeof MAIN_MENU)[number]['key'] | (typeof OTHER_MENU)[number]['key'] | 'more'

// Garis ikon 24 x 24, tebal 2, ujung bulat (docs/22). Tiap ikon menggambarkan halamannya: rumah untuk ringkasan,
// kartu berdaftar untuk transaksi, kartu bergaris untuk akun, tiga batang untuk anggaran, kotak bercentang
// untuk Tinjau, amplop untuk email. Bentuk tertutup diberi kelas isi dan rincian di dalamnya kelas ko:
// keduanya hanya berubah saat halamannya sedang dibuka (lihat .ikon di css). Digambar sendiri, bukan salinan.
const ICONS = {
  overview: <path class="isi" d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5a1.5 1.5 0 0 0-1.5-1.5h-2A1.5 1.5 0 0 0 9.5 15v5H5a1 1 0 0 1-1-1z" />,
  transactions: <><rect class="isi" x="5" y="3" width="14" height="18" rx="2" /><path class="ko" d="M9 8h.01M9 12h.01M9 16h.01M12.5 8H16M12.5 12H16M12.5 16H16" /></>,
  budgets: <><rect class="isi" x="3.5" y="13" width="3" height="7" rx="1" /><rect class="isi" x="10.5" y="4" width="3" height="16" rx="1" /><rect class="isi" x="17.5" y="9" width="3" height="11" rx="1" /></>,
  notifications: <><path class="isi" d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z" /><path d="M10 20.5a2 2 0 0 0 4 0" /></>,
  accounts: <><rect class="isi" x="3" y="5" width="18" height="14" rx="2" /><path class="ko" d="M3 10h18M7 15h4" /></>,
  review: <><rect class="isi" x="4" y="4" width="16" height="16" rx="2" /><path class="ko" d="M8.5 12.5l2.5 2.5 4.5-5" /></>,
  add: <path d="M12 5v14M5 12h14" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  more: <><circle cx="5" cy="12" r="1.75" fill="currentColor" /><circle cx="12" cy="12" r="1.75" fill="currentColor" /><circle cx="19" cy="12" r="1.75" fill="currentColor" /></>,
  inbox: <><rect class="isi" x="3" y="5" width="18" height="14" rx="2" /><path class="ko" d="M3.5 7.5l8.5 6 8.5-6" /></>,
  sources: <path class="isi" d="M4 5h16l-6 7v6l-4 2v-8z" />,
  settings: <><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle class="isi" cx="16" cy="7" r="2" /><circle class="isi" cx="10" cy="17" r="2" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4" /></>,
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z" />,
}

function Icon(props: { name: keyof typeof ICONS }) {
  return (
    <svg class="ikon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {ICONS[props.name]}
    </svg>
  )
}

function Waiting(props: { n: number; label?: string }) {
  if (props.n === 0) return null
  return (
    <>
      <span class="hitung" aria-hidden="true">
        {props.n}
      </span>
      <span class="sr">, {props.n} {props.label ?? 'waiting'}</span>
    </>
  )
}

// Daftar notifikasi yang sama dipakai halaman Notifications dan panelnya (docs/22). Tombol Dismiss adalah
// formulir kecil, jadi bekerja tanpa JavaScript. back: halaman tempat pemilik berada, tujuan kembali sesudahnya.
export function NoticeList(props: { notices: Notice[]; back: string; inPanel?: boolean }) {
  if (props.notices.length === 0) {
    return (
      <EmptyState title="Nothing needs your attention" as={props.inPanel ? 'h3' : 'h2'}>
        <p>Budgets reaching 75%, 90%, or 100%, transactions waiting in Review, and emails that could not be read show up here.</p>
      </EmptyState>
    )
  }
  return (
    <ul class={props.inPanel ? 'daftar-notifikasi' : 'kartu daftar-notifikasi'}>
      {props.notices.map((n) => (
        <li>
          <p>{n.text}</p>
          <div class="aksi-notifikasi">
            <a href={n.href}>{n.action}</a>
            <form method="post" action="/notifications/dismiss">
              <input type="hidden" name="back" value={props.back} />
              <input type="hidden" name="key" value={n.key} />
              <button class="tombol kedua" type="submit">
                Dismiss
              </button>
            </form>
          </div>
        </li>
      ))}
    </ul>
  )
}

// Hono belum mengenal atribut command, commandfor (Invoker Commands API) dan closedby, jadi dipasang lewat sebaran
// objek. Browser lalu membuka dialog #notices sebagai modal tanpa satu baris JavaScript pun.
const OPEN_NOTICES = { command: 'show-modal', commandfor: 'notices' }
const CLOSE_ON_OUTSIDE_CLICK = { closedby: 'any' }

// Panel notifikasi di sisi kanan, seperti panel Activity di Spendee (docs/22). Browser yang menutupnya: tombol Close
// (formulir method="dialog"), tombol Escape, dan klik di latar yang redup (closedby="any"). Fokus kembali ke tombol
// yang membukanya. notices null: jumlahnya tidak bisa dihitung di halaman ini, jadi panel mengatakannya,
// bukan mengaku tidak ada apa-apa.
function NoticePanel(props: { notices: Notice[] | null; back: string }) {
  return (
    <dialog id="notices" class="panel" aria-labelledby="notices-title" {...CLOSE_ON_OUTSIDE_CLICK}>
      <header class="panel-kepala">
        <h2 id="notices-title">Notifications</h2>
        <form method="dialog">
          <button class="panel-tutup" type="submit" autofocus aria-label="Close notifications">
            <Icon name="close" />
          </button>
        </form>
      </header>
      <div class="panel-badan">
        {props.notices === null ? (
          <EmptyState title="Notifications are not available on this page" as="h3">
            <p>Open another page, such as Overview, and try the bell again. If it fails on every page, the cause is in the app log.</p>
          </EmptyState>
        ) : (
          <NoticeList notices={props.notices} back={props.back} inPanel />
        )}
      </div>
    </dialog>
  )
}

// Halaman tidak tahu apa-apa soal database. Penyimpan diberikan lewat konteks oleh render() di bawah,
// lalu Layout menghitung sendiri berapa yang menunggu di Tinjau untuk angka di menu.
type CountingStore = Pick<Store, 'countUnconfirmed' | 'emailStats' | 'listBudgets' | 'getSetting'>
const StoreContext = createContext<CountingStore | null>(null)

// Pilihan tema dan halaman yang sedang dibuka, supaya tombol tema bisa mengembalikan pemakai ke sini.
// Tema kosong berarti belum memilih: tampilan mengikuti perangkat.
export type Theme = 'light' | 'dark'
export const parseTheme = (value: string | undefined): Theme | undefined =>
  value === 'light' || value === 'dark' ? value : undefined
// Hanya jalur di aplikasi ini yang boleh jadi tujuan kembali. "//host" dan "/\host" akan keluar dari situs.
// Karakter kendali ditolak semuanya: browser membuang tab dan baris baru di dalam alamat, jadi "/<tab>//host"
// akan dibaca sebagai "//host".
const hasControl = (text: string) => [...text].some((ch) => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127)
export const safeBack = (value: unknown): string =>
  typeof value === 'string' && /^\/(?![/\\])/.test(value) && !hasControl(value) ? value : '/'
const ThemeContext = createContext<{ theme: Theme | undefined; back: string }>({ theme: undefined, back: '/' })

function ThemeSwitch(props: { theme: Theme | undefined; back: string }) {
  const { theme, back } = props
  return (
    <form class="tema" method="post" action="/theme" aria-label="Color mode">
      <input type="hidden" name="back" value={back} />
      <button type="submit" name="mode" value="light" aria-label="Light mode" aria-pressed={theme ? String(theme === 'light') : undefined}>
        <Icon name="sun" />
        <span class="teks">Light</span>
      </button>
      <button type="submit" name="mode" value="dark" aria-label="Dark mode" aria-pressed={theme ? String(theme === 'dark') : undefined}>
        <Icon name="moon" />
        <span class="teks">Dark</span>
      </button>
    </form>
  )
}

// Yang menunggu di Tinjau: transaksi Perlu dicek ditambah email yang gagal dibaca.
// Notifikasi yang belum ditutup dihitung dari keadaan yang sama (docs/19) dan dibawa utuh untuk panelnya (docs/22).
// shown null: tidak bisa dihitung di halaman ini (halaman error tanpa penyimpan, atau database gagal).
async function menuCounts(store: CountingStore | null): Promise<{ waiting: number; notices: number; shown: Notice[] | null }> {
  if (!store) return { waiting: 0, notices: 0, shown: null }
  try {
    const state = await noticeState(store, new Date().toISOString())
    return { waiting: state.waiting + state.failed, notices: state.shown.length, shown: state.shown }
  } catch (err) {
    // Angka di menu tidak boleh membuat seluruh halaman gagal. Penyebabnya tetap tercatat di log.
    console.error('Could not count items for the menu:', err instanceof Error ? err.message : err)
    return { waiting: 0, notices: 0, shown: null }
  }
}

// Pengganti c.html untuk halaman yang memakai Layout. Tanpa penyimpan (halaman error), angka menu tidak tampil.
export function render(c: Context, store: CountingStore | null, page: Child, status?: ContentfulStatusCode) {
  const theme = parseTheme(getCookie(c, 'theme'))
  // Tombol di dalam halaman (Light/Dark, Dismiss) kembali ke alamat halaman ini. Halaman jawaban sebuah POST
  // (formulir yang gagal) tidak punya alamat yang bisa dibuka lagi: jalurnya bisa tanpa rute GET, jadi kembalinya ke Overview.
  const url = new URL(c.req.url)
  const opensWithGet = c.req.method === 'GET' || c.req.method === 'HEAD'
  const back = opensWithGet ? safeBack(url.pathname + url.search) : '/'
  return c.html(
    <ThemeContext.Provider value={{ theme, back }}>
      <StoreContext.Provider value={store}>{page}</StoreContext.Provider>
    </ThemeContext.Provider>,
    status,
  )
}

export async function Layout(props: { title: string; current?: MenuKey; children: Child }) {
  // Konteks dibaca sebelum await pertama: sesudahnya Hono tidak menjamin nilainya masih ada.
  const { theme, back } = useContext(ThemeContext)
  const { waiting, notices, shown } = await menuCounts(useContext(StoreContext))
  const mark = (key: MenuKey) => (props.current === key ? 'page' : undefined)
  const inMore = props.current === 'more' || MORE_PAGES.some((item) => item.key === props.current)
  return (
    <html lang="en" data-theme={theme}>
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <title>{`${props.title} · ${SITE}`}</title>
        <style dangerouslySetInnerHTML={{ __html: css }} />
      </head>
      <body>
        <a class="lompat" href="#isi">
          Skip to content
        </a>
        <div class="atas-sempit">
          <p class="situs">{SITE}</p>
          <ThemeSwitch theme={theme} back={back} />
          <button class="lonceng" type="button" aria-haspopup="dialog" aria-current={mark('notifications')} {...OPEN_NOTICES}>
            <Icon name="notifications" />
            <span class="sr">Notifications</span>
            <Waiting n={notices} label="new" />
          </button>
        </div>
        <div class="rangka">
          <header class="samping">
            <p class="situs">{SITE}</p>
            <a class="tombol kedua" href="/transactions/new">
              Add transaction
            </a>
            <nav class="menu" aria-label="Main">
              <ul>
                {MAIN_MENU.map((item) => (
                  <li>
                    {item.key === 'notifications' ? (
                      <button type="button" aria-haspopup="dialog" aria-current={mark(item.key)} {...OPEN_NOTICES}>
                        <Icon name={item.icon} />
                        {item.label}
                        <Waiting n={notices} label="new" />
                      </button>
                    ) : (
                      <a href={item.href} aria-current={mark(item.key)}>
                        <Icon name={item.icon} />
                        {item.label}
                        {item.key === 'review' && <Waiting n={waiting} />}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
              <ul>
                {OTHER_MENU.map((item) => (
                  <li>
                    <a href={item.href} aria-current={mark(item.key)}>
                      <Icon name={item.icon} />
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
            <ThemeSwitch theme={theme} back={back} />
          </header>
          <div>
            <main id="isi" class="lebar">
              {props.children}
            </main>
            <footer class="kaki">
              <div class="lebar">
                <p>Draft design. The look of this app is still being refined.</p>
              </div>
            </footer>
          </div>
        </div>
        <nav class="tab" aria-label="Main">
          <a href="/" aria-current={mark('overview')}>
            <Icon name="overview" />
            Overview
          </a>
          <a href="/transactions" aria-current={mark('transactions')}>
            <Icon name="transactions" />
            Transactions
          </a>
          <a href="/transactions/new">
            <Icon name="add" />
            Add
          </a>
          <a href="/review" aria-current={mark('review')}>
            <Icon name="review" />
            Review
            <Waiting n={waiting} />
          </a>
          <a href="/more" aria-current={inMore ? 'page' : undefined}>
            <Icon name="more" />
            More
          </a>
        </nav>
        <NoticePanel notices={shown} back={back} />
      </body>
    </html>
  )
}

// Halaman yang tidak muat di tab bawah HP.
export function morePage() {
  return (
    <Layout title="More" current="more">
      <h1>More</h1>
      <section class="kartu">
        <ul class="daftar">
          {MORE_PAGES.map((item) => (
            <li>
              <a href={item.href}>
                <span>
                  <span class="subjek">{item.label}</span>
                  <span class="pengirim">{item.about}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      </section>
    </Layout>
  )
}

// Email datang terurut dari yang terbaru. Di sini dipecah menjadi kelompok per hari WIB,
// tanpa mengubah urutannya.
function groupByDay(emails: StoredEmail[]) {
  const groups: { day: string; emails: StoredEmail[] }[] = []
  for (const email of emails) {
    const day = formatDay(email.receivedAt)
    const last = groups.at(-1)
    if (last?.day === day) last.emails.push(email)
    else groups.push({ day, emails: [email] })
  }
  return groups
}

// Keadaan kosong dengan urutan tetap: apa yang kosong, kenapa, lalu paling banyak satu tombol.
export function EmptyState(props: {
  title: string
  as?: 'h2' | 'h3'
  action?: { href: string; label: string }
  children: Child
}) {
  const Heading = props.as ?? 'h2'
  return (
    <div class="kosong">
      <Heading>{props.title}</Heading>
      {props.children}
      {props.action && (
        <p class="aksi">
          <a class="tombol" href={props.action.href}>
            {props.action.label}
          </a>
        </p>
      )}
    </div>
  )
}

const SYNC_FAILURES = {
  login: 'Google no longer accepts the Gmail connection.',
  koneksi: 'The email server could not be reached. Check your internet connection, then pull again.',
  lain: 'The cause is written in the app log. Check that log, then pull again.',
}

export const AI_PROBLEMS: Record<AiProblem, string> = {
  koneksi: 'The model could not be reached. Check AI_BASE_URL in the .env file, or make sure Ollama is running, then read again.',
  ditolak: 'The model rejected the request. Check AI_MODEL and AI_API_KEY in the .env file. The details are in the app log.',
}

// canConnect: halaman Settings punya tombol Connect Gmail (jalur Node). Di Cloudflare tidak ada.
export type SyncView = { enabled: boolean; last: SyncResult | null; canConnect?: boolean }

// Kabar penarikan terakhir dan tombol untuk menarik sekarang. Tidak tampil kalau penarik belum diatur.
// primary: tombolnya menjadi tombol utama halaman. Dipakai saat daftar masih kosong, karena menarik email
// adalah langkah berikutnya yang paling masuk akal di sana.
function SyncBox(props: { sync: SyncView; primary: boolean }) {
  const { enabled, last } = props.sync
  if (!enabled) return null
  const when = last ? `${formatDay(last.at)} at ${formatTime(last.at)}` : ''
  const failed = last !== null && !last.ok
  return (
    <div class={failed ? 'kabar tarik gagal' : 'kabar tarik'} role="status">
      {last === null && <p>No emails have been pulled from Gmail yet.</p>}
      {last?.ok && (
        <p>
          Last pulled on {when}: {count(last.added, 'new email')}, {count(last.known, 'email')} already saved.
          {last.headerOnly > 0 &&
            ` ${count(last.headerOnly, 'email was', 'emails were')} too large, so only the sender and subject were saved.`}
          {last.more && ' Some older emails have not been pulled yet. Pull again to continue.'}
        </p>
      )}
      {last !== null && !last.ok && last.reason === 'tanpa-penyedia' && (
        <p>
          The pull on {when} fetched nothing, because no sender is active. Turn on at least one on the{' '}
          <a href="/sources">Senders</a> page.
        </p>
      )}
      {last !== null && !last.ok && last.reason !== 'tanpa-penyedia' && (
        <p>
          The pull on {when} failed. {SYNC_FAILURES[last.reason]}
          {last.reason === 'login' && (
            <>
              {' '}
              Connect Gmail again on the <a href="/settings#gmail">Settings</a> page.
            </>
          )}
        </p>
      )}
      <form method="post" action="/sync">
        <button class={props.primary ? 'tombol' : 'tombol kedua'} type="submit">
          {failed ? 'Try pulling again' : 'Pull emails now'}
        </button>
      </form>
    </div>
  )
}

export function listPage(emails: StoredEmail[], sync: SyncView = { enabled: false, last: null }) {
  return (
    <Layout title="Inbox" current="inbox">
      <h1>Inbox</h1>
      <SyncBox sync={sync} primary={emails.length === 0} />
      {emails.length === 0 ? (
        <EmptyState
          title="No emails have arrived yet"
          action={
            sync.enabled
              ? undefined
              : sync.canConnect
                ? { href: '/settings#gmail', label: 'Connect Gmail' }
                : { href: '/sources', label: 'Set up recognized senders' }
          }
        >
          <p>Transaction emails from banks and wallets will line up here by day, each showing whether it was read.</p>
          {sync.enabled ? (
            <p>
              Only emails from active senders are pulled. You can change the list on the <a href="/sources">Senders</a> page.
            </p>
          ) : (
            <p>
              {sync.canConnect
                ? 'Gmail is not connected. Connect it on the Settings page to pull emails from your active senders.'
                : 'Gmail is not connected here. On Cloudflare, emails arrive through Email Routing or the webhook, as the README describes.'}
            </p>
          )}
        </EmptyState>
      ) : (
        <>
          <p class="ringkas">
            Showing the latest {count(emails.length, 'email')}. The newest arrived on {formatDay(emails[0].receivedAt)} at{' '}
            {formatTime(emails[0].receivedAt)}.
          </p>
          {groupByDay(emails).map((group) => (
            <section class="kartu">
              <header class="kartu-kepala">
                <h2 class="hari">{group.day}</h2>
                <span class="jam">{count(group.emails.length, 'email')}</span>
              </header>
              <ul class="daftar">
                {group.emails.map((e) => (
                  <li>
                    <a href={`/email/${e.id}`}>
                      <span>
                        <span class="subjek">{e.subject || '(no subject)'}</span>
                        <span class="pengirim">{e.sender}</span>
                      </span>
                      <span class="sisi">
                        <span class="jam">{formatTime(e.receivedAt)}</span>
                        <StatusBadge status={e.status} />
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </Layout>
  )
}

// aiEnabled: tombol Baca dengan AI tampil. aiProblem: pembacaan terakhir dari halaman ini gagal menghubungi model.
export function emailPage(e: StoredEmail, opts: { aiEnabled?: boolean; aiProblem?: AiProblem } = {}) {
  const open = e.status !== 'terparse'
  const bodyDropped = e.text === null && e.html === null && (e.size ?? 0) > MAX_BODY_BYTES
  return (
    <Layout title={e.subject || '(no subject)'} current="inbox">
      <a class="kembali" href="/inbox">
        Back to inbox
      </a>
      <h1>{e.subject || '(no subject)'}</h1>
      <p class="atas">
        <StatusBadge status={e.status} />
      </p>
      <div class="kartu isi">
        <dl>
          <dt>Sender</dt>
          <dd>{e.sender}</dd>
          <dt>Received</dt>
          <dd>{formatWib(e.receivedAt)}</dd>
          {e.readNote && (
            <>
              <dt>Reading note</dt>
              <dd>{e.readNote}</dd>
            </>
          )}
        </dl>
      </div>
      {opts.aiProblem && (
        <div class="kabar gagal" role="status">
          <p>This email has not been read. {AI_PROBLEMS[opts.aiProblem]}</p>
        </div>
      )}
      {open && (
        <div class="aksi">
          <a class="tombol" href={`/transactions/new?email=${e.id}`}>
            Add transaction from this email
          </a>
          {opts.aiEnabled && (
            <form method="post" action={`/email/${e.id}/read`}>
              <button class="tombol kedua" type="submit">
                Read with AI
              </button>
            </form>
          )}
        </div>
      )}

      <h2>Text body</h2>
      {bodyDropped ? (
        <p>The email body was not saved because it is larger than 1 MB.</p>
      ) : e.text ? (
        <pre>{e.text}</pre>
      ) : (
        <p>This email has no text version.</p>
      )}

      <details>
        <summary>Technical details</summary>
        <dl>
          <dt>Message-ID</dt>
          <dd>{e.messageId}</dd>
          <dt>Sent from server</dt>
          <dd>{e.envelopeSender || 'not recorded'}</dd>
          <dt>Body size</dt>
          <dd>{count(e.size ?? 0, 'character')}</dd>
        </dl>
      </details>

      {e.html && (
        <details>
          <summary>HTML source</summary>
          <pre>{e.html}</pre>
        </details>
      )}
    </Layout>
  )
}

// Dipakai untuk 404 dan 500. Menyebut apa yang gagal dan langkah berikutnya.
// needsAction hanya untuk kegagalan yang harus diurus pemilik (500), bukan alamat salah ketik (404).
export function messagePage(title: string, what: string, next: string, needsAction = false) {
  return (
    <Layout title={title}>
      <h1>{title}</h1>
      {needsAction && (
        <p class="atas">
          <span class="lencana tindakan">Needs action</span>
        </p>
      )}
      <p>{what}</p>
      <p>{next}</p>
      <a class="kembali" href="/inbox">
        Back to inbox
      </a>
    </Layout>
  )
}

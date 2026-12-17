-- Transaksi dan kategorinya. Diisi lewat formulir, lewat MCP, dan nanti oleh parser email.

CREATE TABLE kategori (
  id   INTEGER PRIMARY KEY,
  nama TEXT NOT NULL UNIQUE
);

CREATE TABLE transaksi (
  id              INTEGER PRIMARY KEY,
  email_mentah_id INTEGER REFERENCES email_mentah (id),  -- kosong untuk yang dicatat manual
  terjadi_pada    TEXT NOT NULL,                         -- UTC, ISO 8601
  -- rupiah bulat, selalu positif. typeof dipakai karena INTEGER di SQLite hanya anjuran: 1.5 tetap bisa masuk.
  jumlah          INTEGER NOT NULL CHECK (jumlah > 0 AND typeof(jumlah) = 'integer'),
  arah            TEXT NOT NULL CHECK (arah IN ('keluar', 'masuk')),
  merchant        TEXT NOT NULL,
  akun            TEXT,
  kategori_id     INTEGER REFERENCES kategori (id),
  status          TEXT NOT NULL DEFAULT 'dikonfirmasi'
                  CHECK (status IN ('perlu_ditinjau', 'dikonfirmasi')),
  catatan         TEXT,
  sumber          TEXT NOT NULL CHECK (sumber IN ('manual', 'mcp', 'email')),
  kunci_dedup     TEXT UNIQUE,                           -- mencegah transaksi yang sama tercatat dua kali
  dibuat_pada     TEXT NOT NULL,
  dihapus_pada    TEXT                                   -- terisi berarti dihapus, masih bisa dipulihkan
);

CREATE INDEX transaksi_terjadi ON transaksi (terjadi_pada DESC);

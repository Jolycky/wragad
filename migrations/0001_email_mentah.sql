-- Email disimpan utuh sebelum di-parse, supaya bisa di-parse ulang kapan saja.
CREATE TABLE email_mentah (
  id              INTEGER PRIMARY KEY,
  message_id      TEXT NOT NULL UNIQUE,   -- kunci idempotensi
  diterima_pada   TEXT NOT NULL,          -- UTC, ISO 8601
  pengirim        TEXT NOT NULL,          -- dari header From
  pengirim_amplop TEXT,                   -- pengirim di tingkat SMTP
  subjek          TEXT,
  isi_teks        TEXT,
  isi_html        TEXT,
  header_json     TEXT,
  ukuran          INTEGER,
  status          TEXT NOT NULL DEFAULT 'baru'
);

CREATE INDEX email_mentah_diterima ON email_mentah (diterima_pada DESC);

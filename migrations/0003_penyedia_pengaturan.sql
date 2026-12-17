-- Aturan mengenali email (bisa diubah dari layar Sumber) dan pengaturan pribadi.
-- Rahasia tidak pernah disimpan di sini. Rahasia tinggal di .env.

CREATE TABLE penyedia (
  id          INTEGER PRIMARY KEY,
  nama        TEXT NOT NULL,
  domain      TEXT NOT NULL UNIQUE CHECK (domain = lower(domain)),  -- domain pengirim, huruf kecil
  kata_terima TEXT NOT NULL DEFAULT '',      -- dipisah koma. Kosong berarti semua subjek diterima
  kata_tolak  TEXT NOT NULL DEFAULT '',      -- dipisah koma
  aktif       INTEGER NOT NULL DEFAULT 1 CHECK (aktif IN (0, 1))
);

CREATE TABLE pengaturan (
  kunci TEXT PRIMARY KEY,
  nilai TEXT NOT NULL
);

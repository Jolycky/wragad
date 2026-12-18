-- Akun: nama dan saldo awal (docs/18-spec-accounts.md, AK-01). Saldonya dihitung saat dibaca dari
-- transaksi yang teks akunnya sama, tanpa membedakan huruf besar dan kecil, jadi tidak disimpan di sini.
CREATE TABLE akun (
  id INTEGER PRIMARY KEY,
  nama TEXT NOT NULL UNIQUE COLLATE NOCASE,
  saldo_awal INTEGER NOT NULL DEFAULT 0 CHECK (typeof(saldo_awal) = 'integer'),
  dibuat_pada TEXT NOT NULL
);

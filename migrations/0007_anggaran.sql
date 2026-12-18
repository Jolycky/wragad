-- Anggaran bulanan per kategori (docs/19-spec-budgets-notifications.md, AG-01). Jumlah yang sama berlaku
-- tiap bulan. Yang sudah terpakai dihitung saat dibaca dari transaksi, jadi tidak disimpan di sini.
CREATE TABLE anggaran (
  id INTEGER PRIMARY KEY,
  kategori_id INTEGER NOT NULL UNIQUE REFERENCES kategori (id),
  jumlah INTEGER NOT NULL CHECK (typeof(jumlah) = 'integer' AND jumlah > 0),
  dibuat_pada TEXT NOT NULL
);

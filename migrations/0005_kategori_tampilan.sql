-- Ikon dan warna kategori (docs/17-spec-categories.md, KT-01). Keduanya boleh kosong:
-- yang kosong ditampilkan dengan ikon label dan warna dari nomor kategori.
ALTER TABLE kategori ADD COLUMN ikon TEXT;
ALTER TABLE kategori ADD COLUMN warna INTEGER CHECK (warna BETWEEN 1 AND 7);

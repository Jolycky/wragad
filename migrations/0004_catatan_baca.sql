-- Kenapa sebuah email berstatus seperti sekarang: alasan gagal dibaca, alasan AI menilainya bukan transaksi,
-- atau siapa yang membacanya. Kosong untuk email yang belum pernah dibaca.
ALTER TABLE email_mentah ADD COLUMN catatan_baca TEXT;

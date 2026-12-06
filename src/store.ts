// Bentuk penyimpanan yang dikenal inti aplikasi, dan semua SQL-nya.
// Ada dua implementasi: store-sqlite.ts (Docker) dan store-d1.ts (Cloudflare).
// Keduanya SQLite, jadi SQL di berkas ini dipakai apa adanya oleh keduanya.

export type RawEmail = {
  messageId: string
  receivedAt: string // UTC, ISO 8601
  sender: string
  envelopeSender: string | null
  subject: string | null
  text: string | null
  html: string | null
  headersJson: string | null
  size: number | null
}

export type StoredEmail = RawEmail & { id: number; status: string }

export interface Store {
  // Mengembalikan false kalau message_id sudah ada. Email ganda tidak jadi baris baru.
  saveEmail(e: RawEmail): Promise<boolean>
  listEmails(limit?: number): Promise<StoredEmail[]>
  getEmail(id: number): Promise<StoredEmail | null>
}

const COLUMNS = `
  id, message_id AS messageId, diterima_pada AS receivedAt,
  pengirim AS sender, pengirim_amplop AS envelopeSender, subjek AS subject,
  isi_teks AS text, isi_html AS html, header_json AS headersJson,
  ukuran AS size, status`

export const SQL = {
  saveEmail: `
    INSERT INTO email_mentah
      (message_id, diterima_pada, pengirim, pengirim_amplop, subjek,
       isi_teks, isi_html, header_json, ukuran)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(message_id) DO NOTHING`,
  listEmails: `SELECT ${COLUMNS} FROM email_mentah ORDER BY diterima_pada DESC LIMIT ?`,
  getEmail: `SELECT ${COLUMNS} FROM email_mentah WHERE id = ?`,
}

// Urutan nilai untuk SQL.saveEmail. Satu tempat, supaya dua implementasi tidak berbeda urutan.
export const saveEmailValues = (e: RawEmail) => [
  e.messageId, e.receivedAt, e.sender, e.envelopeSender, e.subject,
  e.text, e.html, e.headersJson, e.size,
]

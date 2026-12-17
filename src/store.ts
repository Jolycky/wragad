// Bentuk penyimpanan yang dikenal inti aplikasi, dan semua SQL-nya.
// Docker memakai SQLite, Cloudflare memakai D1. Keduanya SQLite, jadi SQL di berkas ini
// dipakai apa adanya oleh keduanya. Yang berbeda hanya cara menjalankannya,
// dan itu dibungkus dalam tipe Db: lihat store-sqlite.ts dan store-d1.ts.

export type Db = {
  all(sql: string, params: unknown[]): Promise<Record<string, unknown>[]>
  run(sql: string, params: unknown[]): Promise<{ changes: number; lastId: number }>
}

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

export type Direction = 'keluar' | 'masuk'

// Yang bisa diisi orang lewat formulir atau MCP.
export type TransactionFields = {
  occurredAt: string // UTC, ISO 8601
  amount: number // rupiah bulat, selalu positif
  direction: Direction
  merchant: string
  account: string | null
  categoryId: number | null
  note: string | null
}

export type NewTransaction = TransactionFields & {
  source: 'manual' | 'mcp' | 'email'
  dedupKey?: string | null
  // Email mentah asalnya, untuk transaksi yang dibaca dari email.
  emailId?: number | null
}

export type Transaction = TransactionFields & {
  id: number
  category: string | null
  source: string
  status: string
  emailId: number | null
}

export type Category = { id: number; name: string }

export type SummaryRow = { direction: Direction; category: string | null; total: number; count: number }

export interface Store {
  // Mengembalikan false kalau message_id sudah ada. Email ganda tidak jadi baris baru.
  saveEmail(e: RawEmail): Promise<boolean>
  listEmails(limit?: number): Promise<StoredEmail[]>
  getEmail(id: number): Promise<StoredEmail | null>

  // Mengembalikan id baris baru, atau null kalau kunci_dedup sudah ada.
  addTransaction(t: NewTransaction, createdAt: string): Promise<number | null>
  updateTransaction(id: number, t: TransactionFields): Promise<boolean>
  getTransaction(id: number): Promise<Transaction | null>
  // Transaksi dengan from <= terjadi_pada < to, terbaru dulu. Yang dihapus tidak ikut.
  listTransactions(from: string, to: string): Promise<Transaction[]>
  // deletedAt terisi berarti menghapus, null berarti memulihkan.
  // Mengembalikan false kalau tidak ada yang berubah: nomornya tidak ada, sudah dihapus, atau memang belum dihapus.
  setTransactionDeleted(id: number, deletedAt: string | null): Promise<boolean>
  summarize(from: string, to: string): Promise<SummaryRow[]>

  listCategories(): Promise<Category[]>
  // Mengembalikan false kalau nama itu sudah ada.
  addCategory(name: string): Promise<boolean>
}

const EMAIL_COLUMNS = `
  id, message_id AS messageId, diterima_pada AS receivedAt,
  pengirim AS sender, pengirim_amplop AS envelopeSender, subjek AS subject,
  isi_teks AS text, isi_html AS html, header_json AS headersJson,
  ukuran AS size, status`

const TRANSACTION_COLUMNS = `
  t.id, t.terjadi_pada AS occurredAt, t.jumlah AS amount, t.arah AS direction,
  t.merchant, t.akun AS account, t.kategori_id AS categoryId, k.nama AS category,
  t.catatan AS note, t.sumber AS source, t.email_mentah_id AS emailId, t.status`

const TRANSACTION_FROM = 'FROM transaksi t LEFT JOIN kategori k ON k.id = t.kategori_id'

export const SQL = {
  saveEmail: `
    INSERT INTO email_mentah
      (message_id, diterima_pada, pengirim, pengirim_amplop, subjek,
       isi_teks, isi_html, header_json, ukuran)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(message_id) DO NOTHING`,
  listEmails: `SELECT ${EMAIL_COLUMNS} FROM email_mentah ORDER BY diterima_pada DESC LIMIT ?`,
  getEmail: `SELECT ${EMAIL_COLUMNS} FROM email_mentah WHERE id = ?`,

  addTransaction: `
    INSERT INTO transaksi
      (terjadi_pada, jumlah, arah, merchant, akun, kategori_id, catatan, sumber, kunci_dedup, email_mentah_id, dibuat_pada)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(kunci_dedup) DO NOTHING`,
  updateTransaction: `
    UPDATE transaksi
    SET terjadi_pada = ?, jumlah = ?, arah = ?, merchant = ?, akun = ?, kategori_id = ?, catatan = ?
    WHERE id = ? AND dihapus_pada IS NULL`,
  getTransaction: `SELECT ${TRANSACTION_COLUMNS} ${TRANSACTION_FROM} WHERE t.id = ? AND t.dihapus_pada IS NULL`,
  listTransactions: `
    SELECT ${TRANSACTION_COLUMNS} ${TRANSACTION_FROM}
    WHERE t.terjadi_pada >= ? AND t.terjadi_pada < ? AND t.dihapus_pada IS NULL
    ORDER BY t.terjadi_pada DESC, t.id DESC`,
  deleteTransaction: 'UPDATE transaksi SET dihapus_pada = ? WHERE id = ? AND dihapus_pada IS NULL',
  restoreTransaction: 'UPDATE transaksi SET dihapus_pada = NULL WHERE id = ? AND dihapus_pada IS NOT NULL',
  summarize: `
    SELECT t.arah AS direction, k.nama AS category, SUM(t.jumlah) AS total, COUNT(*) AS count
    ${TRANSACTION_FROM}
    WHERE t.terjadi_pada >= ? AND t.terjadi_pada < ? AND t.dihapus_pada IS NULL
    GROUP BY t.arah, k.nama ORDER BY total DESC`,

  listCategories: 'SELECT id, nama AS name FROM kategori ORDER BY nama COLLATE NOCASE',
  addCategory: 'INSERT INTO kategori (nama) VALUES (?) ON CONFLICT(nama) DO NOTHING',
}

// Satu implementasi Store untuk semua database. Hasil query dipercaya berbentuk sesuai kolom di atas.
export function createStore(db: Db): Store {
  const rows = async <T>(sql: string, params: unknown[]) => (await db.all(sql, params)) as T[]
  const fieldValues = (t: TransactionFields) => [
    t.occurredAt, t.amount, t.direction, t.merchant, t.account, t.categoryId, t.note,
  ]

  return {
    async saveEmail(e) {
      const result = await db.run(SQL.saveEmail, [
        e.messageId, e.receivedAt, e.sender, e.envelopeSender, e.subject,
        e.text, e.html, e.headersJson, e.size,
      ])
      return result.changes === 1
    },
    listEmails: (limit = 50) => rows<StoredEmail>(SQL.listEmails, [limit]),
    getEmail: async (id) => (await rows<StoredEmail>(SQL.getEmail, [id]))[0] ?? null,

    async addTransaction(t, createdAt) {
      const result = await db.run(SQL.addTransaction, [
        ...fieldValues(t), t.source, t.dedupKey ?? null, t.emailId ?? null, createdAt,
      ])
      return result.changes === 1 ? result.lastId : null
    },
    updateTransaction: async (id, t) => (await db.run(SQL.updateTransaction, [...fieldValues(t), id])).changes === 1,
    getTransaction: async (id) => (await rows<Transaction>(SQL.getTransaction, [id]))[0] ?? null,
    listTransactions: (from, to) => rows<Transaction>(SQL.listTransactions, [from, to]),
    async setTransactionDeleted(id, deletedAt) {
      const result =
        deletedAt === null
          ? await db.run(SQL.restoreTransaction, [id])
          : await db.run(SQL.deleteTransaction, [deletedAt, id])
      return result.changes === 1
    },
    summarize: (from, to) => rows<SummaryRow>(SQL.summarize, [from, to]),

    listCategories: () => rows<Category>(SQL.listCategories, []),
    addCategory: async (name) => (await db.run(SQL.addCategory, [name])).changes === 1,
  }
}

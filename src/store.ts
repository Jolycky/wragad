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
  // 'baru' atau 'diabaikan'. Ditentukan aturan penyedia saat email masuk.
  status?: string
}

// Status email itu tertutup. Yang lain dari empat ini adalah salah ketik.
export const EMAIL_STATUSES = ['baru', 'terparse', 'gagal', 'diabaikan'] as const
export type EmailStatus = (typeof EMAIL_STATUSES)[number]

// readNote: kenapa statusnya begitu. Misalnya alasan gagal dibaca. Kosong kalau belum pernah dibaca.
export type StoredEmail = Omit<RawEmail, 'status'> & { id: number; status: string; readNote: string | null }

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

// Perlu dicek: hasil baca mesin yang belum diperiksa manusia. Tidak ikut dihitung sampai ditandai benar.
export type TransactionStatus = 'perlu_ditinjau' | 'dikonfirmasi'

export type NewTransaction = TransactionFields & {
  source: 'manual' | 'mcp' | 'email'
  status?: TransactionStatus
  dedupKey?: string | null
  // Email mentah asalnya, untuk transaksi yang dibaca dari email.
  emailId?: number | null
}

export type Transaction = TransactionFields & {
  id: number
  category: string | null
  // Ikon dan warna kategori apa adanya di database. Yang kosong diisi bawaan oleh tampilan.
  categoryIcon: string | null
  categoryColor: number | null
  source: string
  status: string
  emailId: number | null
}

export type Account = { id: number; name: string; openingBalance: number }
// Akun beserta saldo dan banyak transaksinya, dihitung saat dibaca (AK-02).
export type AccountWithBalance = Account & { balance: number; count: number }

// Anggaran satu kategori beserta yang sudah terpakai dalam satu bulan (AG-02).
export type Budget = {
  id: number
  categoryId: number
  category: string
  categoryIcon: string | null
  categoryColor: number | null
  amount: number
  spent: number
}

export type Category = { id: number; name: string; icon: string | null; color: number | null }

// Satu aturan mengenali email: dari domain mana, dan subjek seperti apa yang diterima atau ditolak.
export type ProviderFields = {
  name: string
  domain: string
  acceptWords: string // dipisah koma. Kosong berarti semua subjek diterima
  rejectWords: string // dipisah koma
  active: boolean
}

export type Provider = ProviderFields & { id: number }

export type EmailStat = { status: string; count: number; latest: string }

export type SummaryRow = {
  direction: Direction
  categoryId: number | null
  category: string | null
  categoryIcon: string | null
  categoryColor: number | null
  total: number
  count: number
}

export interface Store {
  // Mengembalikan false kalau message_id sudah ada. Email ganda tidak jadi baris baru.
  saveEmail(e: RawEmail): Promise<boolean>
  // Dipakai penarik untuk melewati email yang sudah tersimpan, sebelum isinya diunduh.
  hasEmail(messageId: string): Promise<boolean>
  // status diisi berarti hanya email berstatus itu yang dihitung ke dalam limit.
  listEmails(limit?: number, status?: EmailStatus): Promise<StoredEmail[]>
  // note menggantikan catatan baca yang lama. Tanpa note, catatannya dikosongkan.
  setEmailStatus(id: number, status: EmailStatus, note?: string | null): Promise<boolean>
  getEmail(id: number): Promise<StoredEmail | null>

  // Mengembalikan id baris baru, atau null kalau kunci_dedup sudah ada.
  addTransaction(t: NewTransaction, createdAt: string): Promise<number | null>
  // Mengubah sekaligus menandai benar: orang yang menyimpan formulir sudah memeriksa isinya.
  updateTransaction(id: number, t: TransactionFields): Promise<boolean>
  confirmTransaction(id: number): Promise<boolean>
  getTransaction(id: number): Promise<Transaction | null>
  // Transaksi dengan from <= terjadi_pada < to, terbaru dulu. Yang dihapus dan yang belum dicek tidak ikut.
  // Tanpa limit berarti semua transaksi di rentang itu.
  listTransactions(from: string, to: string, limit?: number): Promise<Transaction[]>
  // deletedAt terisi berarti menghapus, null berarti memulihkan.
  // Mengembalikan false kalau tidak ada yang berubah: nomornya tidak ada, sudah dihapus, atau memang belum dihapus.
  setTransactionDeleted(id: number, deletedAt: string | null): Promise<boolean>
  // Yang dihitung hanya transaksi yang sudah benar.
  summarize(from: string, to: string): Promise<SummaryRow[]>
  // Antrean layar Tinjau: transaksi yang perlu dicek, terbaru dulu.
  listUnconfirmed(): Promise<Transaction[]>
  countUnconfirmed(): Promise<number>

  listAccounts(): Promise<AccountWithBalance[]>
  // Teks akun di transaksi yang belum punya akun, dengan banyak transaksinya (AK-11).
  listUnsetAccounts(): Promise<{ name: string; count: number }[]>
  getAccount(id: number): Promise<Account | null>
  // Mengembalikan false kalau nama itu sudah dipakai akun lain.
  addAccount(name: string, openingBalance: number, now: string): Promise<boolean>
  // Mengganti nama juga mengganti teks akun di transaksinya (AK-03). false kalau namanya dipakai akun lain.
  updateAccount(id: number, name: string, openingBalance: number): Promise<boolean>
  // Semua anggaran dengan pengeluaran terkonfirmasi kategorinya antara from dan to.
  listBudgets(from: string, to: string): Promise<Budget[]>
  // Mengembalikan false kalau kategori itu tidak ada atau sudah punya anggaran.
  addBudget(categoryId: number, amount: number, now: string): Promise<boolean>
  updateBudget(id: number, amount: number): Promise<boolean>
  deleteBudget(id: number): Promise<boolean>
  listCategories(): Promise<Category[]>
  // Mengembalikan false kalau nama itu sudah ada.
  addCategory(name: string): Promise<boolean>
  // Mengembalikan false kalau nama itu dipakai kategori lain, atau nomornya tidak ada.
  updateCategory(id: number, fields: { name: string; icon: string | null; color: number | null }): Promise<boolean>

  listProviders(): Promise<Provider[]>
  getProvider(id: number): Promise<Provider | null>
  // Mengembalikan false kalau domain itu sudah terdaftar.
  addProvider(p: ProviderFields): Promise<boolean>
  updateProvider(id: number, p: ProviderFields): Promise<boolean>

  getSetting(key: string): Promise<string | null>
  setSetting(key: string, value: string): Promise<void>

  // Jumlah email per status dan kapan yang terakhir masuk.
  emailStats(): Promise<EmailStat[]>
}

const EMAIL_COLUMNS = `
  id, message_id AS messageId, diterima_pada AS receivedAt,
  pengirim AS sender, pengirim_amplop AS envelopeSender, subjek AS subject,
  isi_teks AS text, isi_html AS html, header_json AS headersJson,
  ukuran AS size, status, catatan_baca AS readNote`

const TRANSACTION_COLUMNS = `
  t.id, t.terjadi_pada AS occurredAt, t.jumlah AS amount, t.arah AS direction,
  t.merchant, t.akun AS account, t.kategori_id AS categoryId, k.nama AS category,
  k.ikon AS categoryIcon, k.warna AS categoryColor,
  t.catatan AS note, t.sumber AS source, t.email_mentah_id AS emailId, t.status`

const PROVIDER_COLUMNS = 'id, nama AS name, domain, kata_terima AS acceptWords, kata_tolak AS rejectWords, aktif AS active'

const TRANSACTION_FROM = 'FROM transaksi t LEFT JOIN kategori k ON k.id = t.kategori_id'

export const SQL = {
  saveEmail: `
    INSERT INTO email_mentah
      (message_id, diterima_pada, pengirim, pengirim_amplop, subjek,
       isi_teks, isi_html, header_json, ukuran, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(message_id) DO NOTHING`,
  listEmails: `
    SELECT ${EMAIL_COLUMNS} FROM email_mentah
    WHERE (? IS NULL OR status = ?)
    ORDER BY diterima_pada DESC LIMIT ?`,
  getEmail: `SELECT ${EMAIL_COLUMNS} FROM email_mentah WHERE id = ?`,
  hasEmail: 'SELECT 1 AS ada FROM email_mentah WHERE message_id = ? LIMIT 1',
  setEmailStatus: 'UPDATE email_mentah SET status = ?, catatan_baca = ? WHERE id = ?',

  addTransaction: `
    INSERT INTO transaksi
      (terjadi_pada, jumlah, arah, merchant, akun, kategori_id, catatan, sumber, kunci_dedup, email_mentah_id, status, dibuat_pada)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(kunci_dedup) DO NOTHING`,
  updateTransaction: `
    UPDATE transaksi
    SET terjadi_pada = ?, jumlah = ?, arah = ?, merchant = ?, akun = ?, kategori_id = ?, catatan = ?, status = 'dikonfirmasi'
    WHERE id = ? AND dihapus_pada IS NULL`,
  confirmTransaction: "UPDATE transaksi SET status = 'dikonfirmasi' WHERE id = ? AND dihapus_pada IS NULL",
  getTransaction: `SELECT ${TRANSACTION_COLUMNS} ${TRANSACTION_FROM} WHERE t.id = ? AND t.dihapus_pada IS NULL`,
  listTransactions: `
    SELECT ${TRANSACTION_COLUMNS} ${TRANSACTION_FROM}
    WHERE t.terjadi_pada >= ? AND t.terjadi_pada < ? AND t.dihapus_pada IS NULL AND t.status = 'dikonfirmasi'
    ORDER BY t.terjadi_pada DESC, t.id DESC
    LIMIT ?`,
  listUnconfirmed: `
    SELECT ${TRANSACTION_COLUMNS} ${TRANSACTION_FROM}
    WHERE t.status = 'perlu_ditinjau' AND t.dihapus_pada IS NULL
    ORDER BY t.terjadi_pada DESC, t.id DESC`,
  countUnconfirmed: "SELECT COUNT(*) AS jumlah FROM transaksi WHERE status = 'perlu_ditinjau' AND dihapus_pada IS NULL",
  deleteTransaction: 'UPDATE transaksi SET dihapus_pada = ? WHERE id = ? AND dihapus_pada IS NULL',
  restoreTransaction: 'UPDATE transaksi SET dihapus_pada = NULL WHERE id = ? AND dihapus_pada IS NOT NULL',
  summarize: `
    SELECT t.arah AS direction, t.kategori_id AS categoryId, k.nama AS category, k.ikon AS categoryIcon,
      k.warna AS categoryColor, SUM(t.jumlah) AS total, COUNT(*) AS count
    ${TRANSACTION_FROM}
    WHERE t.terjadi_pada >= ? AND t.terjadi_pada < ? AND t.dihapus_pada IS NULL AND t.status = 'dikonfirmasi'
    GROUP BY t.arah, t.kategori_id ORDER BY total DESC`,

  listAccounts: `
    SELECT a.id, a.nama AS name, a.saldo_awal AS openingBalance, COUNT(t.id) AS count,
      a.saldo_awal + COALESCE(SUM(CASE t.arah WHEN 'masuk' THEN t.jumlah ELSE -t.jumlah END), 0) AS balance
    FROM akun a LEFT JOIN transaksi t
      ON t.akun = a.nama COLLATE NOCASE AND t.dihapus_pada IS NULL AND t.status = 'dikonfirmasi'
    GROUP BY a.id ORDER BY a.nama COLLATE NOCASE`,
  listUnsetAccounts: `
    SELECT MIN(t.akun) AS name, COUNT(*) AS count FROM transaksi t
    WHERE t.akun IS NOT NULL AND t.akun <> '' AND t.dihapus_pada IS NULL
      AND NOT EXISTS (SELECT 1 FROM akun a WHERE a.nama = t.akun COLLATE NOCASE)
    GROUP BY t.akun COLLATE NOCASE ORDER BY count DESC, name`,
  getAccount: 'SELECT id, nama AS name, saldo_awal AS openingBalance FROM akun WHERE id = ?',
  addAccount: 'INSERT INTO akun (nama, saldo_awal, dibuat_pada) VALUES (?, ?, ?) ON CONFLICT(nama) DO NOTHING',
  updateAccount: 'UPDATE OR IGNORE akun SET nama = ?, saldo_awal = ? WHERE id = ?',
  renameAccountOnTransactions: 'UPDATE transaksi SET akun = ? WHERE akun = ? COLLATE NOCASE',
  accountNameTaken: 'SELECT id FROM akun WHERE nama = ? COLLATE NOCASE AND id <> ?',
  listBudgets: `
    SELECT b.id, b.kategori_id AS categoryId, k.nama AS category, k.ikon AS categoryIcon, k.warna AS categoryColor,
      b.jumlah AS amount, COALESCE(SUM(t.jumlah), 0) AS spent
    FROM anggaran b JOIN kategori k ON k.id = b.kategori_id
    LEFT JOIN transaksi t ON t.kategori_id = b.kategori_id AND t.arah = 'keluar' AND t.status = 'dikonfirmasi'
      AND t.dihapus_pada IS NULL AND t.terjadi_pada >= ? AND t.terjadi_pada < ?
    GROUP BY b.id ORDER BY k.nama COLLATE NOCASE`,
  addBudget: `
    INSERT INTO anggaran (kategori_id, jumlah, dibuat_pada) SELECT id, ?, ? FROM kategori WHERE id = ?
    ON CONFLICT(kategori_id) DO NOTHING`,
  updateBudget: 'UPDATE anggaran SET jumlah = ? WHERE id = ?',
  deleteBudget: 'DELETE FROM anggaran WHERE id = ?',
  listCategories: 'SELECT id, nama AS name, ikon AS icon, warna AS color FROM kategori ORDER BY nama COLLATE NOCASE',
  addCategory: 'INSERT INTO kategori (nama) VALUES (?) ON CONFLICT(nama) DO NOTHING',
  updateCategory: 'UPDATE OR IGNORE kategori SET nama = ?, ikon = ?, warna = ? WHERE id = ?',

  listProviders: `SELECT ${PROVIDER_COLUMNS} FROM penyedia ORDER BY nama COLLATE NOCASE, domain`,
  getProvider: `SELECT ${PROVIDER_COLUMNS} FROM penyedia WHERE id = ?`,
  addProvider: `
    INSERT INTO penyedia (nama, domain, kata_terima, kata_tolak, aktif) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(domain) DO NOTHING`,
  updateProvider: `
    UPDATE OR IGNORE penyedia SET nama = ?, domain = ?, kata_terima = ?, kata_tolak = ?, aktif = ? WHERE id = ?`,

  getSetting: 'SELECT nilai FROM pengaturan WHERE kunci = ?',
  setSetting: 'INSERT INTO pengaturan (kunci, nilai) VALUES (?, ?) ON CONFLICT(kunci) DO UPDATE SET nilai = excluded.nilai',

  emailStats: 'SELECT status, COUNT(*) AS count, MAX(diterima_pada) AS latest FROM email_mentah GROUP BY status',
}

// Satu implementasi Store untuk semua database. Hasil query dipercaya berbentuk sesuai kolom di atas.
export function createStore(db: Db): Store {
  const rows = async <T>(sql: string, params: unknown[]) => (await db.all(sql, params)) as T[]
  const fieldValues = (t: TransactionFields) => [
    t.occurredAt, t.amount, t.direction, t.merchant, t.account, t.categoryId, t.note,
  ]

  // SQLite menyimpan benar dan salah sebagai 1 dan 0. Hanya di sini angka itu diubah menjadi boolean.
  type ProviderRow = Omit<Provider, 'active'> & { active: number }
  const toProvider = (p: ProviderRow): Provider => ({ ...p, active: p.active === 1 })
  const providerValues = (p: ProviderFields) => [p.name, p.domain, p.acceptWords, p.rejectWords, p.active ? 1 : 0]

  return {
    async saveEmail(e) {
      const result = await db.run(SQL.saveEmail, [
        e.messageId, e.receivedAt, e.sender, e.envelopeSender, e.subject,
        e.text, e.html, e.headersJson, e.size, e.status ?? 'baru',
      ])
      return result.changes === 1
    },
    listEmails: (limit = 50, status) => rows<StoredEmail>(SQL.listEmails, [status ?? null, status ?? null, limit]),
    setEmailStatus: async (id, status, note = null) => (await db.run(SQL.setEmailStatus, [status, note, id])).changes === 1,
    getEmail: async (id) => (await rows<StoredEmail>(SQL.getEmail, [id]))[0] ?? null,
    hasEmail: async (messageId) => (await rows<{ ada: number }>(SQL.hasEmail, [messageId])).length > 0,

    async addTransaction(t, createdAt) {
      const result = await db.run(SQL.addTransaction, [
        ...fieldValues(t), t.source, t.dedupKey ?? null, t.emailId ?? null, t.status ?? 'dikonfirmasi', createdAt,
      ])
      return result.changes === 1 ? result.lastId : null
    },
    updateTransaction: async (id, t) => (await db.run(SQL.updateTransaction, [...fieldValues(t), id])).changes === 1,
    confirmTransaction: async (id) => (await db.run(SQL.confirmTransaction, [id])).changes === 1,
    getTransaction: async (id) => (await rows<Transaction>(SQL.getTransaction, [id]))[0] ?? null,
    // Di SQLite, LIMIT -1 berarti tanpa batas.
    listTransactions: (from, to, limit = -1) => rows<Transaction>(SQL.listTransactions, [from, to, limit]),
    async setTransactionDeleted(id, deletedAt) {
      const result =
        deletedAt === null
          ? await db.run(SQL.restoreTransaction, [id])
          : await db.run(SQL.deleteTransaction, [deletedAt, id])
      return result.changes === 1
    },
    summarize: (from, to) => rows<SummaryRow>(SQL.summarize, [from, to]),
    listUnconfirmed: () => rows<Transaction>(SQL.listUnconfirmed, []),
    countUnconfirmed: async () => (await rows<{ jumlah: number }>(SQL.countUnconfirmed, []))[0].jumlah,

    listAccounts: () => rows<AccountWithBalance>(SQL.listAccounts, []),
    listUnsetAccounts: () => rows<{ name: string; count: number }>(SQL.listUnsetAccounts, []),
    getAccount: async (id) => (await rows<Account>(SQL.getAccount, [id]))[0] ?? null,
    addAccount: async (name, opening, now) => (await db.run(SQL.addAccount, [name, opening, now])).changes === 1,
    // Tanpa transaksi database, jadi urutannya dipilih supaya menyimpan ulang formulir yang sama
    // menyelesaikan penggantian yang gagal di tengah: transaksi lebih dulu, lalu akunnya.
    updateAccount: async (id, name, opening) => {
      const old = (await rows<Account>(SQL.getAccount, [id]))[0]
      if (!old) return false
      if ((await rows<{ id: number }>(SQL.accountNameTaken, [name, id])).length > 0) return false
      if (old.name !== name) await db.run(SQL.renameAccountOnTransactions, [name, old.name])
      return (await db.run(SQL.updateAccount, [name, opening, id])).changes === 1
    },
    listBudgets: (from, to) => rows<Budget>(SQL.listBudgets, [from, to]),
    addBudget: async (categoryId, amount, now) => (await db.run(SQL.addBudget, [amount, now, categoryId])).changes === 1,
    updateBudget: async (id, amount) => (await db.run(SQL.updateBudget, [amount, id])).changes === 1,
    deleteBudget: async (id) => (await db.run(SQL.deleteBudget, [id])).changes === 1,
    listCategories: () => rows<Category>(SQL.listCategories, []),
    addCategory: async (name) => (await db.run(SQL.addCategory, [name])).changes === 1,
    updateCategory: async (id, f) => (await db.run(SQL.updateCategory, [f.name, f.icon, f.color, id])).changes === 1,

    listProviders: async () => (await rows<ProviderRow>(SQL.listProviders, [])).map(toProvider),
    getProvider: async (id) => (await rows<ProviderRow>(SQL.getProvider, [id])).map(toProvider)[0] ?? null,
    addProvider: async (p) => (await db.run(SQL.addProvider, providerValues(p))).changes === 1,
    updateProvider: async (id, p) => (await db.run(SQL.updateProvider, [...providerValues(p), id])).changes === 1,

    getSetting: async (key) => (await rows<{ nilai: string }>(SQL.getSetting, [key]))[0]?.nilai ?? null,
    async setSetting(key, value) {
      await db.run(SQL.setSetting, [key, value])
    },

    emailStats: () => rows<EmailStat>(SQL.emailStats, []),
  }
}

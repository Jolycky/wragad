import { mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { SQL, saveEmailValues, type Store, type StoredEmail } from './store.js'

// Penyimpanan untuk Docker dan laptop: satu berkas SQLite.
// Membuka berkasnya, lalu menjalankan migrasi yang belum pernah dijalankan.
export function sqliteStore(path: string, migrationsDir: string): Store {
  mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  migrate(db, migrationsDir)

  // Baris dari node:sqlite tidak punya prototype. Disalin supaya jadi objek biasa.
  const plain = (row: unknown) => ({ ...(row as StoredEmail) })

  return {
    async saveEmail(e) {
      return db.prepare(SQL.saveEmail).run(...saveEmailValues(e)).changes === 1
    },
    async listEmails(limit = 50) {
      return db.prepare(SQL.listEmails).all(limit).map(plain)
    },
    async getEmail(id) {
      const row = db.prepare(SQL.getEmail).get(id)
      return row ? plain(row) : null
    },
  }
}

// Menjalankan berkas .sql di folder migrasi menurut urutan nama.
// Nama yang sudah dijalankan dicatat di tabel _migrasi, jadi tiap berkas jalan sekali.
// Satu berkas satu transaksi: kalau gagal di tengah, tidak ada yang tersimpan setengah.
function migrate(db: DatabaseSync, dir: string) {
  db.exec(`CREATE TABLE IF NOT EXISTS _migrasi (
    nama TEXT PRIMARY KEY,
    dijalankan_pada TEXT NOT NULL
  )`)
  const done = new Set(db.prepare('SELECT nama FROM _migrasi').all().map((r) => r.nama))
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()

  for (const file of files) {
    if (done.has(file)) continue
    db.exec('BEGIN')
    try {
      db.exec(readFileSync(join(dir, file), 'utf8'))
      db.prepare('INSERT INTO _migrasi (nama, dijalankan_pada) VALUES (?, ?)').run(
        file,
        new Date().toISOString(),
      )
      db.exec('COMMIT')
    } catch (err) {
      db.exec('ROLLBACK')
      throw new Error(`Migrasi ${file} gagal`, { cause: err })
    }
    console.log(`migrasi dijalankan: ${file}`)
  }
}

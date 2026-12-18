import { mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { createStore, type Store } from './store.js'

// Penyimpanan untuk Docker dan laptop: satu berkas SQLite.
// Membuka berkasnya, lalu menjalankan migrasi yang belum pernah dijalankan.
export function sqliteStore(path: string, migrationsDir: string): Store {
  mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  migrate(db, migrationsDir)

  return createStore({
    // Baris dari node:sqlite tidak punya prototype. Disalin supaya jadi objek biasa.
    async all(sql, params) {
      return db.prepare(sql).all(...(params as SQLInputValue[])).map((row) => ({ ...row }))
    },
    async run(sql, params) {
      const result = db.prepare(sql).run(...(params as SQLInputValue[]))
      return { changes: Number(result.changes), lastId: Number(result.lastInsertRowid) }
    },
  })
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
      throw new Error(`Migration ${file} failed`, { cause: err })
    }
    console.log(`migration applied: ${file}`)
  }
}

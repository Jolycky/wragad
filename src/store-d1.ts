import { SQL, saveEmailValues, type Store, type StoredEmail } from './store.js'

// Penyimpanan untuk Cloudflare. Skemanya dipasang lewat `wrangler d1 migrations apply`.
export function d1Store(db: D1Database): Store {
  return {
    async saveEmail(e) {
      const result = await db.prepare(SQL.saveEmail).bind(...saveEmailValues(e)).run()
      return result.meta.changes === 1
    },
    async listEmails(limit = 50) {
      const { results } = await db.prepare(SQL.listEmails).bind(limit).all<StoredEmail>()
      return results
    },
    async getEmail(id) {
      return db.prepare(SQL.getEmail).bind(id).first<StoredEmail>()
    },
  }
}

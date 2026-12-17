import { createStore, type Store } from './store.js'

// Penyimpanan untuk Cloudflare. Skemanya dipasang lewat `wrangler d1 migrations apply`.
export function d1Store(db: D1Database): Store {
  return createStore({
    async all(sql, params) {
      const { results } = await db.prepare(sql).bind(...params).all<Record<string, unknown>>()
      return results
    },
    async run(sql, params) {
      const { meta } = await db.prepare(sql).bind(...params).run()
      return { changes: meta.changes, lastId: meta.last_row_id }
    },
  })
}

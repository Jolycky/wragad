// Alat bantu yang dipakai lebih dari satu berkas uji.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Penyimpanan tiruan di memori. Bentuknya sama dengan Store di src/store.ts.
export function fakeStore() {
  const rows = []
  const providers = []
  const settings = new Map()
  return {
    rows,
    providers,
    // Aturan penyedia dan pengaturan, secukupnya untuk jalur menerima email.
    // Berbeda dari penyimpanan asli: daftar tidak diurutkan menurut nama, dan yang dikembalikan array yang sama.
    async listProviders() {
      return providers
    },
    async addProvider(p) {
      if (providers.some((x) => x.domain === p.domain)) return false
      providers.push({ id: providers.length + 1, ...p })
      return true
    },
    async setEmailStatus(id, status, note = null) {
      const row = rows.find((r) => r.id === id)
      if (row) Object.assign(row, { status, readNote: note })
      return Boolean(row)
    },
    async getSetting(key) {
      return settings.get(key) ?? null
    },
    async setSetting(key, value) {
      settings.set(key, value)
    },
    async saveEmail(e) {
      if (rows.some((r) => r.messageId === e.messageId)) return false
      rows.push({ id: rows.length + 1, status: 'baru', readNote: null, ...e })
      return true
    },
    async listEmails(limit = 50, status) {
      return [...rows].reverse().filter((r) => !status || r.status === status).slice(0, limit)
    },
    async getEmail(id) {
      return rows.find((r) => r.id === id) ?? null
    },
    async hasEmail(messageId) {
      return rows.some((r) => r.messageId === messageId)
    },
    // Dua hitungan yang dipakai angka Tinjau di menu.
    async emailStats() {
      const counts = Map.groupBy(rows, (r) => r.status)
      return [...counts].map(([status, list]) => ({
        status,
        count: list.length,
        latest: list.map((r) => r.receivedAt).sort().at(-1),
      }))
    },
    async countUnconfirmed() {
      return 0
    },
    async listCategories() {
      return []
    },
    async listBudgets() {
      return []
    },
    async listAccounts() {
      return []
    },
    async listUnsetAccounts() {
      return []
    },
  }
}

// Penyimpanan yang selalu gagal, untuk memicu halaman 500.
export function brokenStore() {
  const fail = async () => {
    throw new Error('no such table: email_mentah')
  }
  return { saveEmail: fail, listEmails: fail, getEmail: fail }
}

export const tempDir = () => mkdtempSync(join(tmpdir(), 'wragad-uji-'))

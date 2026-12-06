// Alat bantu yang dipakai lebih dari satu berkas uji.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Penyimpanan tiruan di memori. Bentuknya sama dengan Store di src/store.ts.
export function fakeStore() {
  const rows = []
  return {
    rows,
    async saveEmail(e) {
      if (rows.some((r) => r.messageId === e.messageId)) return false
      rows.push({ id: rows.length + 1, status: 'baru', ...e })
      return true
    },
    async listEmails() {
      return [...rows].reverse()
    },
    async getEmail(id) {
      return rows.find((r) => r.id === id) ?? null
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

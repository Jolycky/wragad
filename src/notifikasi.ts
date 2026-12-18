// Notifikasi di dalam aplikasi (docs/19-spec-budgets-notifications.md, NT-xx). Tidak ada tabel: daftar
// dihitung dari keadaan sekarang tiap kali halaman dibaca. Yang sudah ditutup disimpan di pengaturan.
import { formatRupiah } from './money.js'
import type { Budget, Store } from './store.js'
import { formatMonth, monthRange, wibParts } from './waktu.js'

export type Notice = {
  // Kunci yang sama untuk hal yang sama, misalnya satu anggaran di satu bulan.
  key: string
  // Seberapa parah. Notifikasi yang ditutup muncul lagi hanya kalau angka ini naik (NT-11).
  weight: number
  text: string
  href: string
  action: string
}

export const DISMISSED_SETTING = 'notifikasi_tutup'
const LEVELS = [100, 90, 75]

// Tingkat tertinggi yang sudah tercapai, atau null kalau belum 75%. Dihitung dengan bilangan bulat,
// supaya 74,99% tidak terbulatkan menjadi 75%.
export function budgetLevel(b: Pick<Budget, 'spent' | 'amount'>): number | null {
  return LEVELS.find((level) => b.spent * 100 >= level * b.amount) ?? null
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export function buildNotices(input: { month: string; budgets: Budget[]; waiting: number; failed: number }): Notice[] {
  const notices: Notice[] = []
  for (const b of input.budgets) {
    const level = budgetLevel(b)
    if (level === null) continue
    const used = `${formatRupiah(b.spent)} of ${formatRupiah(b.amount)}`
    notices.push({
      key: `budget:${b.categoryId}:${input.month}`,
      weight: level,
      text:
        level === 100
          ? `${b.category} has used its whole budget for ${formatMonth(input.month)}: ${used}.`
          : `${b.category} has used ${level}% of its budget for ${formatMonth(input.month)}: ${used}.`,
      href: '/budgets',
      action: 'Open Budgets',
    })
  }
  if (input.waiting > 0) {
    notices.push({
      key: 'review',
      weight: input.waiting,
      text: `${plural(input.waiting, 'transaction is', 'transactions are')} waiting for you to check in Review.`,
      href: '/review',
      action: 'Open Review',
    })
  }
  if (input.failed > 0) {
    notices.push({
      key: 'failed',
      weight: input.failed,
      text: `${plural(input.failed, 'email', 'emails')} could not be read. Review shows why.`,
      href: '/review',
      action: 'Open Review',
    })
  }
  return notices
}

// Isi pengaturan yang rusak tidak boleh membuat halaman gagal: dianggap belum ada yang ditutup, dan dicatat.
export function readDismissed(raw: string | null): Record<string, number> {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('not an object')
    return Object.fromEntries(Object.entries(parsed).filter(([, v]) => typeof v === 'number'))
  } catch (err) {
    console.error('Dismissed notifications setting is unreadable, starting empty:', err instanceof Error ? err.message : err)
    return {}
  }
}

export const isShown = (n: Notice, dismissed: Record<string, number>) => (dismissed[n.key] ?? 0) < n.weight

type NoticeStore = Pick<Store, 'countUnconfirmed' | 'emailStats' | 'listBudgets' | 'getSetting'>

// Semua yang dibutuhkan menu dan halaman Notifications, untuk bulan WIB saat `now`.
export async function noticeState(store: NoticeStore, now: string) {
  const month = wibParts(now).month
  const { from, to } = monthRange(month)
  const [budgets, waiting, stats, raw] = await Promise.all([
    store.listBudgets(from, to),
    store.countUnconfirmed(),
    store.emailStats(),
    store.getSetting(DISMISSED_SETTING),
  ])
  const failed = stats.find((s) => s.status === 'gagal')?.count ?? 0
  const all = buildNotices({ month, budgets, waiting, failed })
  const dismissed = readDismissed(raw)
  return { waiting, failed, all, dismissed, shown: all.filter((n) => isShown(n, dismissed)) }
}

// Menutup satu notifikasi. Entri yang notifikasinya sudah tidak ada dibuang, supaya kalau hal itu muncul
// lagi dari nol, ia tampil lagi (NT-11).
export function dismiss(all: Notice[], dismissed: Record<string, number>, key: string): Record<string, number> {
  const kept = Object.fromEntries(Object.entries(dismissed).filter(([k]) => all.some((n) => n.key === k)))
  const target = all.find((n) => n.key === key)
  if (target) kept[key] = target.weight
  return kept
}

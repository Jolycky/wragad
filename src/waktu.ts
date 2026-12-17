// Waktu disimpan UTC dan ditampilkan WIB. WIB tetap UTC+7 sepanjang tahun, tanpa jam musim panas,
// jadi selisihnya boleh ditulis sebagai angka.

const WIB_OFFSET = '+07:00'
const WIB_MS = 7 * 60 * 60 * 1000

// "2026-12-18" dan "09.30" atau "09:30" di WIB menjadi waktu UTC. null kalau bukan tanggal sungguhan.
export function wibToUtc(date: string, time: string): string | null {
  const t = time.replace('.', ':')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(t)) return null
  const parsed = new Date(`${date}T${t}:00${WIB_OFFSET}`)
  if (Number.isNaN(parsed.getTime())) return null
  // new Date menerima 2026-02-31 dan menggesernya ke Maret. Itu ditolak di sini.
  return wibParts(parsed.toISOString()).date === date ? parsed.toISOString() : null
}

// Kebalikan wibToUtc: tanggal dan jam WIB dari waktu UTC, dalam bentuk yang dipakai <input>.
export function wibParts(iso: string): { date: string; time: string; month: string } {
  const shifted = new Date(new Date(iso).getTime() + WIB_MS).toISOString()
  return { date: shifted.slice(0, 10), time: shifted.slice(11, 16), month: shifted.slice(0, 7) }
}

// Hanya tahun 2000 sampai 2999. Di luar itu tautan bulan bisa menghasilkan tahun yang bentuknya rusak.
export const isMonth = (text: string) => /^2\d{3}-(0[1-9]|1[0-2])$/.test(text)

// Awal dan akhir satu bulan WIB sebagai waktu UTC. Akhir tidak termasuk.
export function monthRange(month: string): { from: string; to: string } {
  const start = (m: string) => new Date(`${m}-01T00:00:00${WIB_OFFSET}`).toISOString()
  return { from: start(month), to: start(shiftMonth(month, 1)) }
}

// "2026-12" digeser 1 menjadi "2027-01".
export function shiftMonth(month: string, by: number): string {
  const [year, m] = month.split('-').map(Number)
  const index = year * 12 + (m - 1) + by
  return `${String(Math.floor(index / 12)).padStart(4, '0')}-${String((index % 12) + 1).padStart(2, '0')}`
}

const monthName = new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', month: 'long', year: 'numeric' })

// "2026-12" menjadi "Desember 2026".
export const formatMonth = (month: string) => monthName.format(new Date(`${month}-01T00:00:00Z`))

// Uang selalu integer rupiah. Tidak ada pecahan, jadi tidak ada salah bulat.

export const MAX_AMOUNT = 999_999_999_999

// Membaca jumlah yang diketik orang: "25000", "25.000", "Rp 25.000", "rp25.000".
// Titik hanya diterima sebagai pemisah ribuan. Koma dan pecahan ditolak,
// supaya "25,5" tidak diam-diam terbaca sebagai 255.
export function parseRupiah(input: string): number | null {
  const text = input.trim().replace(/^rp\.?\s*/i, '')
  if (!/^\d{1,3}(\.\d{3})+$/.test(text) && !/^\d+$/.test(text)) return null
  const amount = Number(text.replaceAll('.', ''))
  return Number.isSafeInteger(amount) && amount > 0 && amount <= MAX_AMOUNT ? amount : null
}

// Saldo awal akun: boleh kosong (nol), nol, atau diawali tanda minus untuk kartu yang mulai berutang.
export function parseBalance(input: string): number | null {
  const text = input.trim()
  // Nol dalam bentuk apa pun (0, 00, -0) berarti nol; parseRupiah menolak nol.
  if (/^[-\u2212]?0+$/.test(text) || text === '') return 0
  const negative = /^[-−]/.test(text)
  const amount = parseRupiah(negative ? text.slice(1) : text)
  return amount === null ? null : negative ? -amount : amount
}

const thousands = new Intl.NumberFormat('id-ID')

export const formatRupiah = (amount: number) => `Rp${thousands.format(amount)}`

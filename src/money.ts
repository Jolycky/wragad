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

const thousands = new Intl.NumberFormat('id-ID')

export const formatRupiah = (amount: number) => `Rp${thousands.format(amount)}`

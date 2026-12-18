import { parseRupiah } from './money.js'
import type { Category, Direction, TransactionFields } from './store.js'
import { wibToUtc } from './waktu.js'

// Nama kolom formulir. Sama dengan atribut name di halaman.
export type FormValues = {
  tanggal: string
  jam: string
  jumlah: string
  arah: string
  merchant: string
  akun: string
  kategori: string
  catatan: string
}

export type FormErrors = Partial<Record<keyof FormValues, string>>

export const MAX_MERCHANT = 200
export const MAX_ACCOUNT = 100
export const MAX_NOTE = 500

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

// Memeriksa isi formulir. Fungsi murni: tidak menyentuh database.
// fields hanya terisi kalau tidak ada satu pun kesalahan.
export function readTransactionForm(
  body: Record<string, unknown>,
  categories: Category[],
): { values: FormValues; errors: FormErrors; fields: TransactionFields | null } {
  const values: FormValues = {
    tanggal: text(body.tanggal),
    jam: text(body.jam),
    jumlah: text(body.jumlah),
    arah: text(body.arah),
    merchant: text(body.merchant),
    akun: text(body.akun),
    kategori: text(body.kategori),
    catatan: text(body.catatan),
  }
  const errors: FormErrors = {}

  const occurredAt = wibToUtc(values.tanggal, values.jam)
  if (!wibToUtc(values.tanggal, '00:00')) errors.tanggal = 'The date is not valid. Pick a date that exists on the calendar.'
  else if (!occurredAt) errors.jam = 'The time is not valid. Fill in the hour and minute.'

  const amount = parseRupiah(values.jumlah)
  if (amount === null) {
    errors.jumlah = 'The amount must be a whole number above zero, without commas. You can use dots as thousands separators.'
  }

  if (values.arah !== 'keluar' && values.arah !== 'masuk') errors.arah = 'Choose expense or income.'

  if (!values.merchant) errors.merchant = 'Fill in the merchant or person.'
  else if (values.merchant.length > MAX_MERCHANT) errors.merchant = `Use at most ${MAX_MERCHANT} characters.`

  if (values.akun.length > MAX_ACCOUNT) errors.akun = `Use at most ${MAX_ACCOUNT} characters.`
  if (values.catatan.length > MAX_NOTE) errors.catatan = `Use at most ${MAX_NOTE} characters.`

  const categoryId = values.kategori === '' ? null : Number(values.kategori)
  if (categoryId !== null && !categories.some((c) => c.id === categoryId)) {
    errors.kategori = 'That category does not exist. Choose another one or leave it empty.'
  }

  if (Object.keys(errors).length > 0 || !occurredAt || amount === null) return { values, errors, fields: null }
  return {
    values,
    errors,
    fields: {
      occurredAt,
      amount,
      direction: values.arah as Direction,
      merchant: values.merchant,
      account: values.akun || null,
      categoryId,
      note: values.catatan || null,
    },
  }
}

// Penyedia: bank atau dompet yang emailnya dikenali. Aturannya tinggal di tabel penyedia
// dan bisa diubah dari layar Sumber. Berkas ini memuat bawaannya dan cara mencocokkan email.
import type { Provider, ProviderFields, Store } from './store.js'

// Bawaan dari docs/07-rencana-lokal.md bagian 3. Domainnya diambil dari email yang pernah dilihat pemilik.
// Yang bawaannya mati adalah penyedia yang emailnya tidak memuat nominal.
export const DEFAULT_PROVIDERS: ProviderFields[] = [
  { name: 'SeaBank', domain: 'seabank.co.id', acceptWords: '', rejectWords: '', active: true },
  { name: 'Jago', domain: 'jago.com', acceptWords: '', rejectWords: '', active: true },
  { name: 'BNI (wondr)', domain: 'bni.co.id', acceptWords: '', rejectWords: '', active: true },
  { name: 'Mandiri (Livin)', domain: 'bankmandiri.co.id', acceptWords: '', rejectWords: 'Tidak Berhasil', active: true },
  { name: 'OVO', domain: 'ovo.co.id', acceptWords: '', rejectWords: '', active: true },
  { name: 'ShopeePay', domain: 'shopee.com', acceptWords: '', rejectWords: '', active: false },
  { name: 'GoPay', domain: 'go-pay.co.id', acceptWords: '', rejectWords: '', active: false },
]

const SEEDED = 'penyedia_bawaan_dipasang'

// Daftar penyedia. Saat pertama kali dipanggil di database baru, bawaan disalin ke tabel.
// Sesudah itu tabel milik pemakai: penyedia yang ia ubah tidak ditimpa lagi.
export async function loadProviders(store: Store): Promise<Provider[]> {
  if ((await store.getSetting(SEEDED)) === null) {
    await addMissingDefaults(store)
    await store.setSetting(SEEDED, '1')
  }
  return store.listProviders()
}

// Memasang bawaan yang domainnya belum ada. Yang sudah ada tidak disentuh.
export async function addMissingDefaults(store: Store): Promise<number> {
  let added = 0
  for (const p of DEFAULT_PROVIDERS) if (await store.addProvider(p)) added++
  return added
}

// Daftar kata dari teks yang dipisah koma. Koma saja tanpa kata menghasilkan daftar kosong.
export const ruleWords = (list: string) => list.split(',').map((w) => w.trim().toLowerCase()).filter(Boolean)

// "Nama <a@mail.bank.co.id>" menjadi "mail.bank.co.id".
export function senderDomain(sender: string): string {
  const address = sender.match(/<([^>]*)>/)?.[1] ?? sender
  return address.slice(address.lastIndexOf('@') + 1).trim().toLowerCase()
}

// Menentukan status email saat masuk. Fungsi murni.
// 'baru' kalau pengirimnya penyedia yang aktif dan subjeknya lolos. Selain itu 'diabaikan'.
// Email yang diabaikan tetap disimpan utuh, jadi salah aturan tidak menghilangkan data.
export function classify(sender: string, subject: string | null, providers: Provider[]): 'baru' | 'diabaikan' {
  const domain = senderDomain(sender)
  // Kalau lebih dari satu penyedia cocok, yang domainnya paling panjang (paling khusus) yang berlaku.
  const provider = providers
    .filter((p) => domain === p.domain || domain.endsWith(`.${p.domain}`))
    .sort((a, b) => b.domain.length - a.domain.length)[0]
  if (!provider?.active) return 'diabaikan'
  const text = (subject ?? '').toLowerCase()
  if (ruleWords(provider.rejectWords).some((w) => text.includes(w))) return 'diabaikan'
  const accept = ruleWords(provider.acceptWords)
  if (accept.length > 0 && !accept.some((w) => text.includes(w))) return 'diabaikan'
  return 'baru'
}

export type ProviderFormValues = { nama: string; domain: string; kata_terima: string; kata_tolak: string; aktif: string }
export type ProviderFormErrors = Partial<Record<keyof ProviderFormValues, string>>

const MAX_NAME = 100
const MAX_WORDS = 300
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

// Memeriksa formulir penyedia. Fungsi murni.
export function readProviderForm(body: Record<string, unknown>): {
  values: ProviderFormValues
  errors: ProviderFormErrors
  fields: ProviderFields | null
} {
  const values: ProviderFormValues = {
    nama: text(body.nama),
    // Orang sering menempel alamat lengkap. Yang diambil bagian setelah @.
    domain: senderDomain(text(body.domain)),
    kata_terima: text(body.kata_terima),
    kata_tolak: text(body.kata_tolak),
    aktif: body.aktif === 'ya' ? 'ya' : '',
  }
  const errors: ProviderFormErrors = {}
  if (!values.nama) errors.nama = 'Fill in the provider name.'
  else if (values.nama.length > MAX_NAME) errors.nama = `Use at most ${MAX_NAME} characters.`
  // Tiap bagian domain diawali dan diakhiri huruf atau angka. Tanda hubung hanya boleh di tengah.
  const label = '[a-z0-9]([a-z0-9-]*[a-z0-9])?'
  if (!new RegExp(`^${label}(\\.${label})+$`).test(values.domain) || values.domain.length > 253) {
    errors.domain = 'A domain looks like bank-name.co.id: letters, numbers, hyphens, and dots.'
  }
  if (values.kata_terima.length > MAX_WORDS) errors.kata_terima = `Use at most ${MAX_WORDS} characters.`
  if (values.kata_tolak.length > MAX_WORDS) errors.kata_tolak = `Use at most ${MAX_WORDS} characters.`

  if (Object.keys(errors).length > 0) return { values, errors, fields: null }
  return {
    values,
    errors,
    fields: {
      name: values.nama,
      domain: values.domain,
      acceptWords: values.kata_terima,
      rejectWords: values.kata_tolak,
      active: values.aktif === 'ya',
    },
  }
}

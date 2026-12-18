// Sesi surat lewat IMAP, dalam mode baca saja. Satu-satunya berkas yang memuat imapflow.
import { ImapFlow, type ImapFlowOptions } from 'imapflow'
import { type Envelope, type MailSession, SyncError } from './sync.js'

// accessToken dari login Google (src/gmail.ts). imapflow tidak memperbarui token sendiri, jadi penarik meminta yang baru tiap kali.
export type ImapConfig = { host: string; port: number; user: string; accessToken: string }

// Bagian ImapFlow yang dipakai di sini. Uji memberi tiruan dengan bentuk ini.
export type ImapClient = Pick<
  ImapFlow,
  'connect' | 'list' | 'getMailboxLock' | 'search' | 'fetch' | 'fetchOne' | 'logout' | 'close' | 'on' | 'usable'
>

const isLoginFailure = (err: unknown) =>
  typeof err === 'object' && err !== null && (err as { authenticationFailed?: unknown }).authenticationFailed === true
const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err))

export async function openImap(
  config: ImapConfig,
  create: (options: ImapFlowOptions) => ImapClient = (options) => new ImapFlow(options),
): Promise<MailSession> {
  const client = create({
    host: config.host,
    port: config.port,
    secure: true,
    auth: { user: config.user, accessToken: config.accessToken },
    logger: false,
    // Bawaan pustaka menunggu sampai 90 detik untuk tersambung dan 5 menit saat server diam.
    // Tombol tarik membuat halaman menunggu, jadi batasnya dipendekkan.
    connectionTimeout: 15_000,
    socketTimeout: 60_000,
  })
  // imapflow memancarkan 'error' saat sambungan putus. Tanpa pendengar, Node menghentikan seluruh aplikasi.
  client.on('error', (err: Error) => console.error('IMAP connection dropped:', err.message))

  try {
    await client.connect()
  } catch (err) {
    throw new SyncError(isLoginFailure(err) ? 'login' : 'koneksi', messageOf(err))
  }

  // Sambungan yang putus di tengah jalan dilaporkan sebagai kegagalan koneksi, bukan kegagalan tak dikenal.
  async function guarded<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work()
    } catch (err) {
      if (!client.usable) throw new SyncError('koneksi', messageOf(err))
      throw err
    }
  }

  try {
    // Gmail punya folder "Semua Email" yang juga memuat email yang sudah diarsipkan atau diberi label.
    // Namanya berbeda per bahasa, jadi dicari lewat tandanya. Server tanpa folder itu memakai INBOX.
    const boxes = await guarded(() => client.list())
    const mailbox = boxes.find((b) => b.specialUse === '\\All')?.path ?? 'INBOX'
    // readOnly membuka kotak surat dengan perintah EXAMINE. Server menolak perubahan apa pun,
    // termasuk tanda sudah dibaca.
    const lock = await guarded(() => client.getMailboxLock(mailbox, { readOnly: true }))

    return {
      list: (domains, since) =>
        guarded(async () => {
          const uids = await client.search({ since, or: domains.map((d) => ({ from: d })) }, { uid: true })
          // Bukan array berarti server menolak pencarian. Itu kegagalan, bukan kotak surat yang kosong.
          if (!Array.isArray(uids)) throw new Error('The mail server rejected the email search')
          if (uids.length === 0) return []
          const envelopes: Envelope[] = []
          const query = { uid: true, envelope: true, internalDate: true, size: true }
          for await (const m of client.fetch(uids, query, { uid: true })) {
            envelopes.push({
              uid: m.uid,
              messageId: m.envelope?.messageId || null,
              from: m.envelope?.from?.[0]?.address || null,
              subject: m.envelope?.subject || null,
              receivedAt: new Date(m.internalDate ?? Date.now()).toISOString(),
              size: m.size ?? 0,
            })
          }
          return envelopes
        }),
      fetchRaw: (uid) =>
        guarded(async () => {
          // source diambil pustaka dengan BODY.PEEK[], yang tidak menandai email sudah dibaca.
          const m = await client.fetchOne(uid, { source: true }, { uid: true })
          const source = m ? m.source : undefined
          if (!source) throw new Error(`Email with UID ${uid} could not be fetched from the server`)
          return source
        }),
      async close() {
        lock.release()
        await client.logout()
      },
    }
  } catch (err) {
    client.close()
    throw err
  }
}

// Pintu masuk untuk Cloudflare Workers. Untuk Docker lihat node.ts.
import PostalMime from 'postal-mime'
import { createApp } from './app.js'
import { ingest } from './ingest.js'
import { loadProviders } from './providers.js'
import { d1Store } from './store-d1.js'

type Bindings = { DB: D1Database; WEBHOOK_SECRET?: string; NODE_ENV?: string }

// Di atas ukuran ini email tidak diurai, hanya headernya yang dicatat.
const MAX_RAW_BYTES = 5_000_000

const app = createApp<Bindings>((env) => ({
  store: d1Store(env.DB),
  webhookSecret: env.WEBHOOK_SECRET,
  // Diisi 'development' lewat .dev.vars. Di Cloudflare tidak diisi, jadi production.
  showErrorDetail: env.NODE_ENV === 'development',
}))

async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', data)
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export default {
  fetch: app.fetch,

  // Dipanggil Cloudflare tiap ada email masuk ke alamat ingest.
  // Kalau gagal, error dibiarkan naik supaya terlihat di log dan pengirim tahu.
  async email(message, env) {
    const store = d1Store(env.DB)
    // Aturan penyedia berlaku juga di jalur ini, sama dengan pintu webhook.
    const providers = await loadProviders(store)

    if (message.rawSize > MAX_RAW_BYTES) {
      await ingest(store, {
        messageId: message.headers.get('message-id') ?? `tanpa-id:${message.from}:${Date.now()}`,
        from: message.headers.get('from') ?? message.from,
        envelopeFrom: message.from,
        subject: message.headers.get('subject') ?? undefined,
      }, providers)
      return
    }

    const raw = await new Response(message.raw).arrayBuffer()
    const parsed = await PostalMime.parse(raw)

    await ingest(store, {
      // Email tanpa Message-ID diberi sidik jari dari isinya, supaya tetap idempoten.
      messageId: parsed.messageId || `sha256:${await sha256Hex(raw)}`,
      from: parsed.from?.address || message.from,
      envelopeFrom: message.from,
      subject: parsed.subject,
      text: parsed.text,
      html: parsed.html,
      headers: Object.fromEntries(parsed.headers.map((h) => [h.key, h.value])),
    }, providers)
  },
} satisfies ExportedHandler<Bindings>

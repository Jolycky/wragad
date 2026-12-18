import type { Context, Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { Deps } from './app.js'
import { redirectUriFor } from './gmail.js'
import { MAX_FORM_BYTES } from './routes-transaksi.js'
import type { GmailCardErrors } from './web-pengaturan.js'

const MAX_CLIENT_FIELD = 200

// Isi kabar di kartu Gmail sesudah kembali dari Google atau sesudah memutus. failed: tampil dengan warna aksen.
export const GMAIL_MESSAGES: Record<string, { text: string; failed: boolean }> = {
  connected: { text: 'Gmail is connected.', failed: false },
  denied: { text: 'Google did not give access, so Gmail is not connected. Press Connect Gmail to try again.', failed: true },
  mismatch: { text: 'The Google sign-in did not match or has expired. Press Connect Gmail to start again.', failed: true },
  failed: {
    text: 'Google answered, but without what Wragad needs. Check the client ID and secret, then press Connect Gmail again.',
    failed: true,
  },
  disconnected: { text: 'Gmail is disconnected. The saved sign-in was removed.', failed: false },
  unrevoked: {
    text: 'Gmail is disconnected here, but Google did not confirm the cancellation. Also remove Wragad at myaccount.google.com/permissions.',
    failed: true,
  },
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
const RESULT_CODE = { ok: 'connected', denied: 'denied', mismatch: 'mismatch', failed: 'failed' } as const

// Tiga alamat untuk menyambungkan Gmail (docs/21-spec-gmail-connect.md). Kartunya sendiri digambar di Settings,
// jadi formulir yang salah isi memakai penggambar halaman itu (renderSettings).
export function gmailRoutes<E extends object>(
  app: Hono<{ Bindings: E }>,
  deps: (env: E) => Deps,
  renderSettings: (c: Context, extra: { gmailErrors?: GmailCardErrors; gmailClientId?: string }) => Promise<Response>,
) {
  for (const path of ['/gmail/connect', '/gmail/disconnect']) app.use(path, bodyLimit({ maxSize: MAX_FORM_BYTES }))

  app.post('/gmail/connect', async (c) => {
    const { gmail } = deps(c.env)
    if (!gmail) return c.notFound()
    const body = await c.req.parseBody()
    const clientId = text(body.client_id)
    const clientSecret = text(body.client_secret)
    const saved = await gmail.status()
    const errors: GmailCardErrors = {}
    if (!clientId) errors.client_id = 'Fill in the client ID.'
    else if (clientId.length > MAX_CLIENT_FIELD) errors.client_id = `Use at most ${MAX_CLIENT_FIELD} characters.`
    if (!clientSecret && !saved.hasSecret) errors.client_secret = 'Fill in the client secret.'
    else if (clientSecret.length > MAX_CLIENT_FIELD) errors.client_secret = `Use at most ${MAX_CLIENT_FIELD} characters.`
    if (errors.client_id || errors.client_secret) return renderSettings(c, { gmailErrors: errors, gmailClientId: clientId })
    return c.redirect(await gmail.begin(redirectUriFor(c.req.url), { clientId, clientSecret }), 303)
  })

  // Google sendiri yang membuka alamat ini. Yang memutuskan semuanya adalah state (GC-12), bukan siapa pengirimnya.
  app.get('/gmail/callback', async (c) => {
    const { gmail } = deps(c.env)
    if (!gmail) return c.notFound()
    const result = await gmail.finish({ code: c.req.query('code'), state: c.req.query('state'), error: c.req.query('error') })
    return c.redirect(`/settings?gmail=${RESULT_CODE[result]}#gmail`, 303)
  })

  app.post('/gmail/disconnect', async (c) => {
    const { gmail } = deps(c.env)
    if (!gmail) return c.notFound()
    const { revoked } = await gmail.disconnect()
    return c.redirect(`/settings?gmail=${revoked ? 'disconnected' : 'unrevoked'}#gmail`, 303)
  })
}

// WhatsApp Cloud API helpers: signature check, phone hashing, parsing, sending.
import { requireEnv } from './env.ts'
import { serviceClient } from './auth.ts'

const encoder = new TextEncoder()

async function hmacHex(key: string, data: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', encoder.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', k, encoder.encode(data))
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Compare two strings in constant time, so timing cannot reveal how much matched. */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/**
 * True only if Meta signed this exact body with our app secret.
 * Header format: "X-Hub-Signature-256: sha256=<hex>". Must be checked on the RAW body text.
 */
export async function verifySignature(rawBody: string, header: string | null, appSecret: string): Promise<boolean> {
  if (!header?.startsWith('sha256=')) return false
  const expected = await hmacHex(appSecret, rawBody)
  return safeEqual(header.slice('sha256='.length).toLowerCase(), expected)
}

/** Keyed hash of a phone number. Stored instead of the number; cannot be reversed by guessing numbers. */
export function phoneHash(phone: string): Promise<string> {
  const digits = phone.replace(/\D/g, '')
  return hmacHex(requireEnv('PHONE_HASH_KEY'), digits)
}

export interface IncomingMessage {
  id: string // WhatsApp message id ("wamid..."), used for de-duplication
  from: string // sender's number, digits only, e.g. "94701234567"
  type: string // "text", "image", "audio", ...
  text: string // empty for non-text messages
}

/** Pull the user messages out of a webhook payload. Status updates (sent/delivered/read) are ignored. */
export function extractMessages(payload: unknown): IncomingMessage[] {
  const out: IncomingMessage[] = []
  const entries = (payload as { entry?: unknown[] })?.entry ?? []
  for (const entry of entries) {
    const changes = (entry as { changes?: unknown[] }).changes ?? []
    for (const change of changes) {
      const value = (change as { value?: { messages?: unknown[] } }).value
      for (const m of value?.messages ?? []) {
        const msg = m as { id?: string; from?: string; type?: string; text?: { body?: string } }
        if (!msg.id || !msg.from) continue
        out.push({ id: msg.id, from: msg.from, type: msg.type ?? 'unknown', text: msg.text?.body?.trim() ?? '' })
      }
    }
  }
  return out
}

/** True when WA_DRY_RUN=1: replies are stored in wa_outbox instead of being sent through Meta. */
export function isDryRun(): boolean {
  return Deno.env.get('WA_DRY_RUN') === '1'
}

/** Send a plain-text WhatsApp reply. Allowed because the user messaged us first (24-hour window). */
export async function sendText(to: string, body: string): Promise<void> {
  if (isDryRun()) {
    // Everything else ran for real; only Meta's delivery is replaced.
    const { error } = await serviceClient()
      .from('wa_outbox')
      .insert({ phone_hash: await phoneHash(to), body: body.slice(0, 4096) })
    if (error) throw new Error(`wa_outbox insert failed: ${error.message}`)
    console.log(`[dry run] reply stored (${body.length} chars)`)
    return
  }
  const url = `https://graph.facebook.com/${requireEnv('WA_API_VERSION')}/${requireEnv('WA_PHONE_NUMBER_ID')}/messages`
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${requireEnv('WA_TOKEN')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      type: 'text',
      text: { body: body.slice(0, 4096) }, // WhatsApp's text limit
    }),
  })
  if (!res.ok) throw new Error(`WhatsApp send failed ${res.status}: ${(await res.text()).slice(0, 300)}`)
}
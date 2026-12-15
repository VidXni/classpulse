  // Unit tests for the WhatsApp helpers: no network, no keys.
  // Run from the repo root: deno test -A supabase/functions/_shared/whatsapp.test.ts
import { extractMessages, phoneHash, verifySignature } from './whatsapp.ts'

function assertEquals(a: unknown, b: unknown) {
  const x = JSON.stringify(a), y = JSON.stringify(b)
  if (x !== y) throw new Error('got ' + x + ' want ' + y)
}

async function sign(secret: string, body: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const s = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(body))
  return 'sha256=' + [...new Uint8Array(s)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

const body = JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ id: 'wamid.1', from: '94701234567', type: 'text', text: { body: ' How is 4B? ' } }] } }] }] })

Deno.test('signature: correct secret passes', async () => {
  assertEquals(await verifySignature(body, await sign('app-secret', body), 'app-secret'), true)
})
Deno.test('signature: wrong secret, edited body, or missing header fail', async () => {
  const good = await sign('app-secret', body)
  assertEquals(await verifySignature(body, await sign('other', body), 'app-secret'), false)
  assertEquals(await verifySignature(body + ' ', good, 'app-secret'), false)
  assertEquals(await verifySignature(body, null, 'app-secret'), false)
})
Deno.test('extract: text message parsed and trimmed', () => {
  assertEquals(extractMessages(JSON.parse(body)), [{ id: 'wamid.1', from: '94701234567', type: 'text', text: 'How is 4B?' }])
})
Deno.test('extract: status updates produce no messages', () => {
  assertEquals(extractMessages({ entry: [{ changes: [{ value: { statuses: [{ id: 'wamid.1', status: 'delivered' }] } }] }] }), [])
})
Deno.test('phone hash: stable, keyed, ignores formatting', async () => {
  Deno.env.set('PHONE_HASH_KEY', 'k1')
  const a = await phoneHash('+94 70 123 4567'), b = await phoneHash('94701234567')
  assertEquals(a === b && a.length === 64 && !a.includes('9470'), true)
  Deno.env.set('PHONE_HASH_KEY', 'k2')
  assertEquals((await phoneHash('94701234567')) !== a, true)
})
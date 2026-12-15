  // Send a WhatsApp-style message to the DEPLOYED webhook exactly as Meta would
  // (same JSON shape, same X-Hub-Signature-256 signature), then print the reply.
  //
  // Use with WA_DRY_RUN=1 set on the function: replies land in wa_outbox and
  // this script reads them back. Everything else is the real production path:
  // signature check, de-duplication, linking, signing in as the teacher, RLS,
  // Gemini, the answer check and ai_logs.
  //
  // Run from the repo root:
  //   deno run -A --env-file=.env scripts/wa-simulate.ts 94701234567 "How is 4B doing in self-control?"
  //
  // Needs in .env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, WA_APP_SECRET, PHONE_HASH_KEY,
  // WA_PHONE_NUMBER_ID -- the SAME values as the function's secrets.
import { serviceClient } from '../supabase/functions/_shared/auth.ts'
import { phoneHash } from '../supabase/functions/_shared/whatsapp.ts'
import { requireEnv } from '../supabase/functions/_shared/env.ts'

const [phone, ...words] = Deno.args
const text = words.join(' ')
if (!phone || !text) {
  console.error('Usage: deno run -A --env-file=.env scripts/wa-simulate.ts <phone digits, e.g. 94701234567> "<message>"')
  Deno.exit(1)
}
const from = phone.replace(/\D/g, '')

// 1. Build the same payload Meta sends for an incoming text message.
const payload = {
  object: 'whatsapp_business_account',
  entry: [{
    id: 'simulated',
    changes: [{
      field: 'messages',
      value: {
        messaging_product: 'whatsapp',
        metadata: { display_phone_number: 'simulated', phone_number_id: requireEnv('WA_PHONE_NUMBER_ID') },
        contacts: [{ wa_id: from, profile: { name: 'Simulated teacher' } }],
        messages: [{
          from,
          id: `wamid.sim.${crypto.randomUUID()}`,
          timestamp: String(Math.floor(Date.now() / 1000)),
          type: 'text',
          text: { body: text },
        }],
      },
    }],
  }],
}
const raw = JSON.stringify(payload)

// 2. Sign it with the app secret, exactly like Meta.
const key = await crypto.subtle.importKey(
  'raw', new TextEncoder().encode(requireEnv('WA_APP_SECRET')), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
)
const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(raw)))
const signature = 'sha256=' + [...sig].map((b) => b.toString(16).padStart(2, '0')).join('')

// 3. POST it to the deployed function.
const url = `${requireEnv('SUPABASE_URL')}/functions/v1/whatsapp-webhook`
const sentAt = new Date()
const res = await fetch(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': signature },
  body: raw,
})
console.log(`\nYou (${from.slice(0, 4)}...${from.slice(-2)}): ${text}`)
console.log(`Webhook answered Meta with: ${res.status} ${await res.text()}`)
if (!res.ok) Deno.exit(1)

// 4. Wait for the reply the function stored in wa_outbox (dry-run mode).
const db = serviceClient()
const hash = await phoneHash(from)
for (let i = 0; i < 45; i++) {
  await new Promise((r) => setTimeout(r, 1000))
  const { data, error } = await db
    .from('wa_outbox')
    .select('body, created_at')
    .eq('phone_hash', hash)
    .gt('created_at', sentAt.toISOString())
    .order('created_at')
  if (error) throw new Error(error.message)
  if (data?.length) {
    const ms = new Date(data[0].created_at).getTime() - sentAt.getTime()
    for (const row of data) console.log(`\nClassPulse: ${row.body}`)
    console.log(`\n(reply after ${(ms / 1000).toFixed(1)} s)`)
    Deno.exit(0)
  }
}
console.log('\nNo reply within 45 s. Check: WA_DRY_RUN=1 is set on the function, and the function logs.')
Deno.exit(1)
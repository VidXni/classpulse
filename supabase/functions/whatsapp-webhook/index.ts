// WhatsApp webhook: Meta calls this for every message sent to the ClassPulse number.
//
// GET  = one-time verification when you register the webhook in Meta.
// POST = a message (or a delivery status). Flow:
//   1. check Meta's signature on the raw body   -> 401 if wrong
//   2. ignore status updates; de-duplicate by message id
//   3. reply 200 to Meta immediately, do the work in the background
//   4. unknown phone -> send a one-time link code
//      linked phone  -> answer AS THE LINKED TEACHER (RLS) -> send reply -> log
//
// Deploy WITHOUT Supabase's JWT check (Meta sends no Supabase token):
//   npx supabase functions deploy whatsapp-webhook --no-verify-jwt
import { requireEnv } from '../_shared/env.ts'
import { serviceClient, userClient, type Db } from '../_shared/auth.ts'
import { extractMessages, phoneHash, sendText, verifySignature, type IncomingMessage } from '../_shared/whatsapp.ts'
import { tokenForUser } from '../_shared/session.ts'
import { detectLanguage, type Lang } from '../_shared/lang.ts'
import { askClassPulse } from '../_shared/gemini.ts'
import { writeLog } from '../_shared/log.ts'

// Supabase's runtime keeps a function alive for promises passed to waitUntil.
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined

const LINK_CODE_MINUTES = 15

const TEXT: Record<string, Record<Lang, string>> = {
  link: {
    en: 'Welcome to ClassPulse! To connect this WhatsApp number, sign in to the ClassPulse dashboard, open "Link WhatsApp" and enter this code: {code} (valid 15 minutes).',
    si: 'ClassPulse වෙත සාදරයෙන් පිළිගනිමු! මෙම WhatsApp අංකය සම්බන්ධ කිරීමට, ClassPulse dashboard එකට පිවිස "Link WhatsApp" විවෘත කර මෙම කේතය ඇතුළත් කරන්න: {code} (විනාඩි 15ක් වලංගුයි).',
    ta: 'ClassPulse-க்கு வரவேற்கிறோம்! இந்த WhatsApp எண்ணை இணைக்க, ClassPulse dashboard-இல் உள்நுழைந்து "Link WhatsApp" திறந்து இந்த குறியீட்டை உள்ளிடவும்: {code} (15 நிமிடங்கள் செல்லுபடியாகும்).',
  },
  textOnly: {
    en: 'Sorry, I can only read text messages. Please type your question.',
    si: 'කණගාටුයි, මට කියවිය හැක්කේ පෙළ පණිවිඩ පමණි. කරුණාකර ඔබේ ප්‍රශ්නය ටයිප් කරන්න.',
    ta: 'மன்னிக்கவும், என்னால் உரை செய்திகளை மட்டுமே படிக்க முடியும். உங்கள் கேள்வியை தட்டச்சு செய்யவும்.',
  },
  langSet: {
    en: 'OK, I will reply in English.',
    si: 'හරි, මම සිංහලෙන් පිළිතුරු දෙන්නම්.',
    ta: 'சரி, நான் தமிழில் பதிலளிப்பேன்.',
  },
  error: {
    en: 'Sorry, something went wrong. Please try again in a moment.',
    si: 'කණගාටුයි, යම් දෝෂයක් ඇති විය. කරුණාකර මොහොතකින් නැවත උත්සාහ කරන්න.',
    ta: 'மன்னிக்கவும், ஏதோ தவறு நடந்தது. சிறிது நேரத்தில் மீண்டும் முயற்சிக்கவும்.',
  },
}

function sixDigitCode(): string {
  const n = new Uint32Array(1)
  crypto.getRandomValues(n)
  return String(100000 + (n[0] % 900000))
}

async function handleMessage(service: Db, msg: IncomingMessage): Promise<void> {
  const started = performance.now()
  const hash = await phoneHash(msg.from)
  let lang: Lang = detectLanguage(msg.text, 'en')

  try {
    // Which teacher (if any) is this phone linked to?
    const { data: link, error: linkErr } = await service
      .from('whatsapp_links')
      .select('profile_id, language')
      .eq('phone_hash', hash)
      .maybeSingle()
    if (linkErr) throw new Error(`whatsapp_links: ${linkErr.message}`)

    // Unknown phone: issue a one-time code to link it from the dashboard.
    if (!link) {
      const code = sixDigitCode()
      await service.from('link_codes').delete().eq('phone_hash', hash) // one active code per phone
      const ins = await service.from('link_codes').insert({
        code,
        phone_hash: hash,
        expires_at: new Date(Date.now() + LINK_CODE_MINUTES * 60_000).toISOString(),
      })
      if (ins.error) throw new Error(`link_codes: ${ins.error.message}`)
      await sendText(msg.from, TEXT.link[lang].replace('{code}', code))
      return
    }

    lang = detectLanguage(msg.text, link.language)

    if (msg.type !== 'text' || !msg.text) {
      await sendText(msg.from, TEXT.textOnly[lang])
      return
    }

    // "/si", "/ta" or "/en" on its own: change the saved reply language.
    const switchTo = msg.text.match(/^\/(en|si|ta)$/i)?.[1].toLowerCase() as Lang | undefined
    if (switchTo) {
      await service.from('whatsapp_links').update({ language: switchTo }).eq('phone_hash', hash)
      await sendText(msg.from, TEXT.langSet[switchTo])
      return
    }

    // Answer AS THE LINKED TEACHER: RLS applies to every tool call.
    const db = userClient(await tokenForUser(service, link.profile_id))
    const question = msg.text.replace(/^\/(en|si|ta)\s+/i, '')
    const result = await askClassPulse({ question, lang, channel: 'whatsapp', db })

    await sendText(msg.from, result.answer)
    await writeLog(service, {
      channel: 'whatsapp',
      userId: link.profile_id,
      question,
      language: lang,
      toolCalls: result.toolCalls,
      latencyMs: Math.round(performance.now() - started), // message received -> reply sent
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
      outcome: result.outcome,
    })
  } catch (e) {
    console.error('whatsapp handleMessage failed:', e instanceof Error ? e.message : e) // never logs the phone number
    try {
      await sendText(msg.from, TEXT.error[lang])
    } catch {
      /* nothing more we can do */
    }
  }
}

Deno.serve(async (req) => {
  const url = new URL(req.url)

  // 1. One-time verification from Meta when registering the webhook.
  if (req.method === 'GET') {
    const ok =
      url.searchParams.get('hub.mode') === 'subscribe' &&
      url.searchParams.get('hub.verify_token') === requireEnv('WA_VERIFY_TOKEN')
    return ok
      ? new Response(url.searchParams.get('hub.challenge') ?? '', { status: 200 })
      : new Response('Forbidden', { status: 403 })
  }
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })

  // 2. Only Meta can call us: check the signature on the RAW body, before parsing.
  const raw = await req.text()
  const signed = await verifySignature(raw, req.headers.get('X-Hub-Signature-256'), requireEnv('WA_APP_SECRET'))
  if (!signed) return new Response('Invalid signature', { status: 401 })

  let payload: unknown
  try {
    payload = JSON.parse(raw)
  } catch {
    return new Response('Bad JSON', { status: 400 })
  }

  const messages = extractMessages(payload) // status updates produce none
  const service = serviceClient()
  const work: Promise<void>[] = []

  for (const msg of messages) {
    // 3. De-duplicate: Meta retries deliveries; the primary key makes a repeat insert fail.
    const { error } = await service.from('wa_processed').insert({ message_id: msg.id })
    if (error) {
      if (error.code !== '23505') console.error('wa_processed insert failed:', error.message)
      continue // 23505 = already handled this message id
    }
    work.push(handleMessage(service, msg))
  }

  // 4. Answer Meta now (it retries if we are slow); keep working in the background.
  const all = Promise.all(work)
  if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(all)
  else await all // local runs without the Supabase runtime

  return new Response('ok', { status: 200 })
})
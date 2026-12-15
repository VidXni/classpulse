  // "Link WhatsApp": a teacher enters the 6-digit code ClassPulse sent to their
  // phone. Because they are signed in here, the code proves the phone belongs
  // to THIS account -- nobody can link a phone to someone else.
import { useState, type FormEvent } from 'react'
import { getWhatsAppStatus, redeemLinkCode, unlinkWhatsApp } from '../lib/queries'
import { useQuery } from '../lib/useQuery'

const LANGUAGE: Record<string, string> = { en: 'English', si: 'Sinhala', ta: 'Tamil' }

export default function LinkWhatsApp() {
  const [version, setVersion] = useState(0) // bump to reload the status
  const status = useQuery(`wa-status-${version}`, getWhatsAppStatus)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMessage(null)
    try {
      await redeemLinkCode(code.trim())
      setMessage({ ok: true, text: 'Linked! Ask ClassPulse a question on WhatsApp.' })
      setCode('')
      setVersion((v) => v + 1)
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : String(err) })
    } finally {
      setBusy(false)
    }
  }

  async function unlink() {
    setBusy(true)
    try {
      await unlinkWhatsApp()
      setMessage({ ok: true, text: 'WhatsApp unlinked.' })
      setVersion((v) => v + 1)
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : String(err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="max-w-lg space-y-6">
      <h1 className="text-2xl font-semibold text-slate-900">Link WhatsApp</h1>

      <div className="rounded-xl border border-slate-200 bg-white p-5">
        {status.loading && <p className="text-slate-500">Checking...</p>}
        {status.error && <p className="text-red-600">Could not check: {status.error}</p>}
        {status.data?.linked ? (
          <div className="space-y-2">
            <p className="font-medium text-emerald-700">Your WhatsApp is linked.</p>
            <p className="text-sm text-slate-600">
              Replies in {LANGUAGE[status.data.language ?? 'en'] ?? status.data.language}. Send /en, /si or /ta on
              WhatsApp to change.
            </p>
            <button onClick={unlink} disabled={busy} className="text-sm text-red-600 underline disabled:opacity-50">
              Unlink this WhatsApp number
            </button>
          </div>
        ) : (
          status.data && <p className="text-slate-600">No WhatsApp number is linked to your account yet.</p>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-700">
          <li>Send any message to the ClassPulse WhatsApp number.</li>
          <li>It replies with a 6-digit code (valid for 15 minutes).</li>
          <li>Enter the code here.</li>
        </ol>
        <form onSubmit={submit} className="flex gap-2">
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            inputMode="numeric"
            placeholder="6-digit code"
            className="w-40 rounded-md border border-slate-300 px-3 py-2 font-mono tracking-widest"
          />
          <button
            type="submit"
            disabled={busy || code.length !== 6}
            className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            Link
          </button>
        </form>
        {message && <p className={`text-sm ${message.ok ? 'text-emerald-700' : 'text-red-600'}`}>{message.text}</p>}
      </div>
    </section>
  )
}
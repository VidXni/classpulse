  // The dashboard chat. Same AI, same tools, same rules as WhatsApp:
  // the question goes to the `ask` Edge Function with the user's token,
  // so the answer can only use data this user is allowed to see.
import { useState, type FormEvent } from 'react'
import { askQuestion, type AskResponse, type ChatTurn } from '../lib/queries'

interface Message extends ChatTurn {
  meta?: Pick<AskResponse, 'outcome' | 'toolCalls' | 'latencyMs'>
  failed?: boolean
}

const TOOL_LABEL: Record<string, string> = {
  list_my_classes: 'your classes',
  get_class_summary: 'class summary',
  get_student_progress: 'student progress',
  flag_students: 'students needing support',
  search_strategies: 'strategy notes',
}

export function AskBox({ suggestions = [] }: { suggestions?: string[] }) {
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)

  async function send(question: string) {
    const q = question.trim()
    if (!q || busy) return
    const history: ChatTurn[] = messages.filter((m) => !m.failed).map(({ role, text }) => ({ role, text }))
    setMessages((m) => [...m, { role: 'user', text: q }])
    setInput('')
    setBusy(true)
    try {
      const res = await askQuestion(q, history)
      setMessages((m) => [
        ...m,
        { role: 'model', text: res.answer, meta: { outcome: res.outcome, toolCalls: res.toolCalls, latencyMs: res.latencyMs } },
      ])
    } catch (e) {
      setMessages((m) => [
        ...m,
        { role: 'model', text: `Something went wrong: ${e instanceof Error ? e.message : String(e)}`, failed: true },
      ])
    } finally {
      setBusy(false)
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    void send(input)
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <div className="border-b border-slate-100 px-4 py-3">
        <h2 className="font-semibold text-slate-900">Ask ClassPulse</h2>
        <p className="text-xs text-slate-500">
          Answers use only your classes' data. English, Sinhala or Tamil.
        </p>
      </div>

      <div className="max-h-96 space-y-3 overflow-y-auto px-4 py-3" aria-live="polite">
        {messages.length === 0 && suggestions.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <button
                key={s}
                onClick={() => void send(s)}
                className="rounded-full border border-slate-200 px-3 py-1 text-sm text-slate-700 hover:border-indigo-300"
              >
                {s}
              </button>
            ))}
          </div>
        )}

        {messages.map((m, i) => (
          <div key={i} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
            <div
              className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${
                m.role === 'user'
                  ? 'bg-indigo-600 text-white'
                  : m.failed
                    ? 'bg-red-50 text-red-700'
                    : 'bg-slate-100 text-slate-800'
              }`}
            >
              <p className="whitespace-pre-wrap">{m.text}</p>
              {m.meta && (
                <p className="mt-1 text-xs text-slate-500">
                  {m.meta.toolCalls.length
                    ? `Checked: ${[...new Set(m.meta.toolCalls.map((t) => TOOL_LABEL[t.name] ?? t.name))].join(', ')}`
                    : 'No data needed'}
                  {' · '}
                  {(m.meta.latencyMs / 1000).toFixed(1)} s
                </p>
              )}
            </div>
          </div>
        ))}

        {busy && <p className="text-sm text-slate-500">Thinking...</p>}
      </div>

      <form onSubmit={onSubmit} className="flex gap-2 border-t border-slate-100 p-3">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="e.g. Which students need help with self-control?"
          maxLength={1000}
          className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          Ask
        </button>
      </form>
    </section>
  )
}
  // Temporary dashboard to prove sign-in + RLS work. Step 2.4 replaces it.
import { useEffect, useState } from 'react'
import { useAuth } from '../lib/auth'
import { listMyClasses, type MyClass } from '../lib/queries'

export default function Dashboard() {
  const { profile, session, signOut } = useAuth()
  const [classes, setClasses] = useState<MyClass[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    listMyClasses().then(setClasses).catch((e: Error) => setError(e.message))
  }, [])

  return (
    <main className="mx-auto max-w-2xl p-8 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">ClassPulse</h1>
        <button onClick={signOut} className="text-sm text-indigo-600 underline">
          Sign out
        </button>
      </div>
      <p className="text-slate-600">
        Signed in as <b>{profile?.full_name ?? session?.user.email}</b> ({profile?.role})
      </p>
      {error && <p className="text-red-600">{error}</p>}
      <ul className="list-disc pl-6">
        {classes?.map((c) => (
          <li key={c.class_id}>
            {c.class_name} - {c.school_name} - {c.students} students
          </li>
        ))}
      </ul>
    </main>
  )
}
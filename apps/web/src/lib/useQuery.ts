  // Small helper for "load data when the page opens or its key changes".
  // Returns { data, error, loading } and ignores stale answers: if you move
  // from class 4B to 5C quickly, 4B's late reply can never overwrite 5C.
import { useEffect, useState } from 'react'

interface Loaded<T> {
  key: string
  data?: T
  error?: string
}

export function useQuery<T>(key: string, load: () => Promise<T>) {
  const [state, setState] = useState<Loaded<T> | null>(null)

  useEffect(() => {
    let cancelled = false
    load().then(
      (data) => {
        if (!cancelled) setState({ key, data })
      },
      (e: unknown) => {
        if (!cancelled) setState({ key, error: e instanceof Error ? e.message : String(e) })
      },
    )
    return () => {
      cancelled = true
    }
    // Reload only when the key changes (the key encodes everything `load` depends on).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  // An answer counts only if it is for the current key.
  const current = state?.key === key ? state : null
  return { data: current?.data, error: current?.error, loading: current === null }
}
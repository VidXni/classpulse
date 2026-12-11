  // The ONE Supabase client for the whole web app.
  // Every page and component imports `supabase` from here (through queries.ts).
import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

const url = import.meta.env.VITE_SUPABASE_URL
const publishableKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!url || !publishableKey) {
  throw new Error(
    'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY. Add them to apps/web/.env.local and restart npm run dev.',
  )
}

// <Database> makes every table, column and function call type-checked.
// The browser key is public by design: RLS decides what each user can see.
export const supabase = createClient<Database>(url, publishableKey)

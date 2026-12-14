  // Read a required setting, failing loudly if it is missing.
  // No silent fallbacks: the model you measured must be the model you set.
export function requireEnv(name: string): string {
  const value = Deno.env.get(name)
  if (!value) throw new Error(`Missing environment variable ${name}. Set it with: npx supabase secrets set ${name}=...`)
  return value
}
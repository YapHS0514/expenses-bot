import { createClient } from '@supabase/supabase-js'

// Server-only. Cheap probe: signInWithPassword on a throwaway client
// with `persistSession: false`. If the sign-in succeeds, the password
// IS the user's current one. If it fails, either the password is wrong
// OR the account has some other issue — for our reuse check we only
// care about the success case.
//
// Used to reject "change/reset password" attempts where the new value
// equals the current one. Supabase doesn't expose password hashes so
// this is the only way to compare.
export async function passwordMatchesCurrent(email: string, password: string): Promise<boolean> {
  const probe = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  )
  const { error } = await probe.auth.signInWithPassword({ email, password })
  return !error
}

import { createClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { ACCESS_COOKIE, CSRF_COOKIE, setCsrfCookie } from '@/lib/auth/cookies'
import { generateCsrfToken } from '@/lib/auth/csrf'

export async function GET() {
  const cookieStore = await cookies()
  const accessToken = cookieStore.get(ACCESS_COOKIE)?.value

  if (!accessToken) {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  )

  const { data, error } = await supabase.auth.getUser(accessToken)
  if (error || !data.user) {
    return NextResponse.json({ error: 'Invalid session' }, { status: 401 })
  }

  const authProviders = (data.user.identities ?? [])
    .map((identity) => identity.provider)
    .filter((p): p is string => typeof p === 'string')

  const response = NextResponse.json({ id: data.user.id, email: data.user.email, authProviders })

  // Ensure CSRF token exists for client to echo on mutations.
  if (!cookieStore.get(CSRF_COOKIE)) {
    setCsrfCookie(response, generateCsrfToken())
  }

  return response
}

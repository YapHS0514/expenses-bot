/**
 * Test-only endpoint: accepts a Supabase refresh token, redeems it for a full
 * session, and sets the httpOnly auth cookies so Playwright can pre-authenticate.
 * Disabled in production.
 */
import { createClient } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'
import { setAuthCookies } from '@/lib/auth/cookies'
import { generateCsrfToken } from '@/lib/auth/csrf'

export async function POST(request: NextRequest) {
  // Hard prod gate: this route pre-authenticates a session from a raw
  // refresh_token in the request body, bypassing normal login. Must never
  // be reachable in production.
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json({ error: 'not found' }, { status: 404 })
  }

  const { refresh_token } = await request.json()

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  )

  const { data, error } = await supabase.auth.refreshSession({ refresh_token })
  if (error || !data.session) {
    return NextResponse.json({ error: error?.message ?? 'refresh failed' }, { status: 400 })
  }

  const response = NextResponse.json({ ok: true, email: data.session.user.email })
  setAuthCookies(response, data.session, generateCsrfToken())
  return response
}

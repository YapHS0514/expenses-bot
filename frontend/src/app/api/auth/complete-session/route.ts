import { createClient } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'
import { setAuthCookies } from '@/lib/auth/cookies'
import { assertSameOrigin, generateCsrfToken } from '@/lib/auth/csrf'

// Called from /auth/callback (client page) after it extracts implicit-flow
// tokens from the URL fragment. Google OAuth and signup email confirmation
// both hit this path — Supabase's default flow for those is implicit
// (tokens in URL hash), not code-exchange, so we can't do this server-side
// in the callback route.
//
// CSRF check: no session yet, no CSRF cookie yet — origin check alone
// is sufficient. The tokens are bearer credentials issued by Supabase.
export async function POST(request: NextRequest) {
  const originErr = assertSameOrigin(request)
  if (originErr) return originErr

  const { accessToken, refreshToken, expiresAt } = await request.json().catch(() => ({}))
  if (typeof accessToken !== 'string' || typeof refreshToken !== 'string') {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 })
  }

  // Validate the tokens by asking Supabase who the user is.
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  )
  const { data, error } = await supabase.auth.getUser(accessToken)
  if (error || !data.user?.email) {
    return NextResponse.json({ error: 'Invalid or expired tokens' }, { status: 401 })
  }

  const response = NextResponse.json({ email: data.user.email })
  setAuthCookies(
    response,
    {
      access_token: accessToken,
      refresh_token: refreshToken,
      expires_at: typeof expiresAt === 'number' ? expiresAt : undefined,
    },
    generateCsrfToken(),
  )
  return response
}

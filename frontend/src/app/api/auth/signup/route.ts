import { createClient } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'
import { setAuthCookies } from '@/lib/auth/cookies'
import { generateCsrfToken, assertSameOrigin } from '@/lib/auth/csrf'
import { validatePassword } from '@/lib/auth/password'
import { signupLimiter, getClientIp } from '@/lib/rate-limit'

export async function POST(request: NextRequest) {
  const originErr = assertSameOrigin(request)
  if (originErr) return originErr

  const { email, password } = await request.json()
  if (typeof email !== 'string' || typeof password !== 'string') {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 })
  }
  const pwError = validatePassword(password)
  if (pwError) {
    return NextResponse.json({ error: pwError }, { status: 400 })
  }

  const ip = getClientIp(request)
  const { success, reset } = await signupLimiter.limit(ip)
  if (!success) {
    const retryAfterSeconds = Math.max(1, Math.ceil((reset - Date.now()) / 1000))
    return NextResponse.json(
      {
        error: 'Too many sign-ups from this network.',
        retryAfterSeconds,
      },
      { status: 429, headers: { 'Retry-After': String(retryAfterSeconds) } },
    )
  }

  const { origin } = new URL(request.url)
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  )

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${origin}/auth/callback` },
  })

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 })
  }

  // Supabase returns a fake user with empty identities[] when the email is
  // already registered (enumeration protection). Surface it as an explicit
  // rejection instead of silently pretending to send a confirmation email.
  if (data.user && (data.user.identities?.length ?? 0) === 0) {
    return NextResponse.json(
      { error: 'This email already has an account.', reason: 'email_exists' },
      { status: 409 },
    )
  }

  if (!data.session) {
    return NextResponse.json({ status: 'confirm_email', email })
  }

  const response = NextResponse.json({ status: 'signed_in', email: data.session.user.email })
  setAuthCookies(response, data.session, generateCsrfToken())
  return response
}

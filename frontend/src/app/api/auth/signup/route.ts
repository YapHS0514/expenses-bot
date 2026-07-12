import { createClient } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'
import { setAuthCookies } from '@/lib/auth/cookies'
import { generateCsrfToken, assertSameOrigin } from '@/lib/auth/csrf'
import { validatePassword } from '@/lib/auth/password'
import { signupLimiter, getClientIp } from '@/lib/rate-limit'

export async function POST(request: NextRequest) {
  const originErr = assertSameOrigin(request)
  if (originErr) return originErr

  const { email, password, terms_accepted } = await request.json()
  if (typeof email !== 'string' || typeof password !== 'string') {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 })
  }
  if (terms_accepted !== true) {
    return NextResponse.json(
      { error: 'You must accept the Terms and Privacy Policy to sign up.' },
      { status: 400 },
    )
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

  // Stamp terms_accepted_at now that we have the user's session. The
  // seed_user_settings_on_signup trigger has already inserted the row
  // (NULL timestamp); we UPDATE via an authed client so RLS passes.
  // Failure here is non-fatal: the TermsAckModal will catch a NULL on
  // next login. Confirm-email path skips this — those users re-consent
  // via the modal after they verify.
  const authedClient = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { global: { headers: { Authorization: `Bearer ${data.session.access_token}` } } },
  )
  await authedClient
    .from('user_settings')
    .upsert(
      { user_id: data.session.user.id, terms_accepted_at: new Date().toISOString() },
      { onConflict: 'user_id' },
    )

  const response = NextResponse.json({ status: 'signed_in', email: data.session.user.email })
  setAuthCookies(response, data.session, generateCsrfToken())
  return response
}

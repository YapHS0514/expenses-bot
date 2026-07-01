import { createClient } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'
import { setAuthCookies } from '@/lib/auth/cookies'
import { generateCsrfToken, assertSameOrigin } from '@/lib/auth/csrf'
import { signupLimiter, getClientIp } from '@/lib/rate-limit'

// Mirror Supabase dashboard password policy so server rejects weak passwords
// even if the client validator is bypassed.
const PASSWORD_RE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/

export async function POST(request: NextRequest) {
  const originErr = assertSameOrigin(request)
  if (originErr) return originErr

  const { email, password } = await request.json()
  if (typeof email !== 'string' || typeof password !== 'string') {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 })
  }
  if (!PASSWORD_RE.test(password)) {
    return NextResponse.json(
      { error: 'Password must be 8+ chars with uppercase, lowercase, number, and symbol.' },
      { status: 400 },
    )
  }

  const ip = getClientIp(request)
  const { success, reset } = await signupLimiter.limit(ip)
  if (!success) {
    return NextResponse.json(
      { error: 'Too many sign-ups from this network. Try again later.' },
      { status: 429, headers: { 'Retry-After': String(Math.ceil((reset - Date.now()) / 1000)) } },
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

  if (!data.session) {
    return NextResponse.json({ status: 'confirm_email', email })
  }

  const response = NextResponse.json({ status: 'signed_in', email: data.session.user.email })
  setAuthCookies(response, data.session, generateCsrfToken())
  return response
}

import { createClient } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'
import { setAuthCookies } from '@/lib/auth/cookies'
import { generateCsrfToken, assertSameOrigin } from '@/lib/auth/csrf'
import { loginLimiter, getClientIp } from '@/lib/rate-limit'

export async function POST(request: NextRequest) {
  const originErr = assertSameOrigin(request)
  if (originErr) return originErr

  const { email, password } = await request.json()
  if (typeof email !== 'string' || typeof password !== 'string') {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 })
  }

  const ip = getClientIp(request)
  const { success, reset } = await loginLimiter.limit(`${ip}:${email.toLowerCase()}`)
  if (!success) {
    return NextResponse.json(
      { error: 'Too many attempts. Try again later.' },
      { status: 429, headers: { 'Retry-After': String(Math.ceil((reset - Date.now()) / 1000)) } },
    )
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  )

  const { data, error } = await supabase.auth.signInWithPassword({ email, password })

  if (error || !data.session) {
    return NextResponse.json({ error: error?.message ?? 'Sign in failed' }, { status: 401 })
  }

  const response = NextResponse.json({ email: data.session.user.email })
  setAuthCookies(response, data.session, generateCsrfToken())
  return response
}

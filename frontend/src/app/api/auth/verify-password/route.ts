import { createClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { NextResponse, type NextRequest } from 'next/server'
import { ACCESS_COOKIE } from '@/lib/auth/cookies'
import { guardMutation } from '@/lib/auth/csrf'
import { issueReauthToken } from '@/lib/auth/reauth'
import { verifyPasswordLimiter } from '@/lib/rate-limit'

export async function POST(request: NextRequest) {
  const guardErr = await guardMutation(request)
  if (guardErr) return guardErr

  const cookieStore = await cookies()
  const accessToken = cookieStore.get(ACCESS_COOKIE)?.value
  if (!accessToken) {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  )
  const { data: userData, error: userErr } = await supabase.auth.getUser(accessToken)
  if (userErr || !userData.user?.email) {
    return NextResponse.json({ error: 'Invalid session' }, { status: 401 })
  }
  const userId = userData.user.id
  const email = userData.user.email

  const { success, reset } = await verifyPasswordLimiter.limit(`user:${userId}`)
  if (!success) {
    const retryAfterSeconds = Math.max(1, Math.ceil((reset - Date.now()) / 1000))
    return NextResponse.json(
      { error: 'Too many attempts.', retryAfterSeconds },
      { status: 429, headers: { 'Retry-After': String(retryAfterSeconds) } },
    )
  }

  const { password } = await request.json()
  if (typeof password !== 'string' || password.length === 0) {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 })
  }

  // Fresh client with session persistence disabled — signInWithPassword
  // still validates credentials via Supabase, but we never write the
  // returned session to the user's real cookies. Their live session is
  // untouched.
  const validator = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  )
  const { error: signInErr } = await validator.auth.signInWithPassword({ email, password })
  if (signInErr) {
    return NextResponse.json({ error: 'Incorrect password.' }, { status: 401 })
  }

  return NextResponse.json({ ok: true, reauthToken: issueReauthToken(userId) })
}

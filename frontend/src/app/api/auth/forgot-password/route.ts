import { createClient } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'
import { assertSameOrigin } from '@/lib/auth/csrf'
import { forgotPasswordLimiter, getClientIp } from '@/lib/rate-limit'

export async function POST(request: NextRequest) {
  const originErr = assertSameOrigin(request)
  if (originErr) return originErr

  const { email } = await request.json().catch(() => ({}))
  if (typeof email !== 'string' || email.length === 0) {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 })
  }

  const ip = getClientIp(request)
  const { success, reset } = await forgotPasswordLimiter.limit(ip)
  if (!success) {
    const retryAfterSeconds = Math.max(1, Math.ceil((reset - Date.now()) / 1000))
    return NextResponse.json(
      { error: 'Too many reset requests. Try again later.', retryAfterSeconds },
      { status: 429, headers: { 'Retry-After': String(retryAfterSeconds) } },
    )
  }

  const { origin } = new URL(request.url)
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  )

  // Supabase's password-recovery flow returns tokens in the URL
  // fragment, not via a code exchange. Point directly at /reset-password
  // and let the page parse the hash on the client.
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/reset-password`,
  })

  // Always 200 regardless of whether the email exists — avoids the
  // enumeration leak the signup flow already accepts.
  return NextResponse.json({ ok: true })
}

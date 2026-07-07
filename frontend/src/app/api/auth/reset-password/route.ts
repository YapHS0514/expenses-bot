import { createClient } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'
import { assertSameOrigin } from '@/lib/auth/csrf'
import { validatePassword } from '@/lib/auth/password'
import { passwordMatchesCurrent } from '@/lib/auth/passwordProbe'

// Consumed by the /reset-password page after the user follows a
// password-recovery email link. Supabase's default recovery flow drops
// the tokens into the URL hash fragment, so the client-side page reads
// them, POSTs them here alongside the new password. Server never sees
// cookies for this route (the user isn't signed in via cookies — the
// recovery tokens ARE the auth).
//
// CSRF check would fail here (no session cookie means no CSRF cookie
// to compare against). Same-origin check alone is sufficient: an
// attacker page can't POST cross-origin, and the tokens themselves are
// bearer credentials from Supabase.
export async function POST(request: NextRequest) {
  const originErr = assertSameOrigin(request)
  if (originErr) return originErr

  const { accessToken, refreshToken, newPassword } = await request.json().catch(() => ({}))
  if (
    typeof accessToken !== 'string' ||
    typeof refreshToken !== 'string' ||
    typeof newPassword !== 'string'
  ) {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 })
  }

  const pwError = validatePassword(newPassword)
  if (pwError) {
    return NextResponse.json({ error: pwError }, { status: 400 })
  }

  const authed = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  )
  const { data: sessData, error: sessErr } = await authed.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken,
  })
  if (sessErr || !sessData.user?.email) {
    return NextResponse.json({ error: 'Invalid or expired reset link.' }, { status: 401 })
  }

  const hasEmailIdentity = (sessData.user.identities ?? []).some(
    (identity) => identity.provider === 'email',
  )
  if (!hasEmailIdentity) {
    return NextResponse.json(
      { error: "This account uses Google sign-in. Password change isn't supported." },
      { status: 400 },
    )
  }

  if (await passwordMatchesCurrent(sessData.user.email, newPassword)) {
    return NextResponse.json(
      { error: 'New password must be different from your current password.' },
      { status: 400 },
    )
  }

  const { error: updErr } = await authed.auth.updateUser({ password: newPassword })
  if (updErr) {
    return NextResponse.json({ error: updErr.message }, { status: 400 })
  }

  return NextResponse.json({ ok: true })
}

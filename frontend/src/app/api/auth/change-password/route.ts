import { createClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { NextResponse, type NextRequest } from 'next/server'
import { ACCESS_COOKIE, REFRESH_COOKIE } from '@/lib/auth/cookies'
import { guardMutation } from '@/lib/auth/csrf'
import { validatePassword } from '@/lib/auth/password'
import { passwordMatchesCurrent } from '@/lib/auth/passwordProbe'
import { verifyReauthToken } from '@/lib/auth/reauth'

export async function POST(request: NextRequest) {
  const guardErr = await guardMutation(request)
  if (guardErr) return guardErr

  const cookieStore = await cookies()
  const accessToken = cookieStore.get(ACCESS_COOKIE)?.value
  const refreshToken = cookieStore.get(REFRESH_COOKIE)?.value
  if (!accessToken || !refreshToken) {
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
  const userEmail = userData.user.email

  const hasEmailIdentity = (userData.user.identities ?? []).some(
    (identity) => identity.provider === 'email',
  )
  if (!hasEmailIdentity) {
    return NextResponse.json(
      { error: "This account uses Google sign-in. Password change isn't supported." },
      { status: 400 },
    )
  }

  const { reauthToken, newPassword } = await request.json()
  if (typeof reauthToken !== 'string' || typeof newPassword !== 'string') {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 })
  }

  if (!verifyReauthToken(reauthToken, userId)) {
    return NextResponse.json({ error: 'Please re-validate your current password.' }, { status: 401 })
  }

  const pwError = validatePassword(newPassword)
  if (pwError) {
    return NextResponse.json({ error: pwError }, { status: 400 })
  }

  if (await passwordMatchesCurrent(userEmail, newPassword)) {
    return NextResponse.json(
      { error: 'New password must be different from your current password.' },
      { status: 400 },
    )
  }

  // updateUser reads the session from the JS client's internal auth
  // state, not from headers. Load our cookie tokens into a fresh
  // (non-persisting) client via setSession before calling updateUser.
  const authed = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  )
  const { error: sessErr } = await authed.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken,
  })
  if (sessErr) {
    return NextResponse.json({ error: 'Invalid session' }, { status: 401 })
  }
  const { error: updErr } = await authed.auth.updateUser({ password: newPassword })
  if (updErr) {
    return NextResponse.json({ error: updErr.message }, { status: 400 })
  }

  return NextResponse.json({ ok: true })
}

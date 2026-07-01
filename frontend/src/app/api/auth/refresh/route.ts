import { createClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { NextResponse, type NextRequest } from 'next/server'
import { REFRESH_COOKIE, CSRF_COOKIE, setAuthCookies, clearAuthCookies } from '@/lib/auth/cookies'
import { generateCsrfToken, assertSameOrigin } from '@/lib/auth/csrf'
import { refreshLimiter, getClientIp } from '@/lib/rate-limit'

export async function POST(request: NextRequest) {
  const originErr = assertSameOrigin(request)
  if (originErr) return originErr

  const ip = getClientIp(request)
  const { success } = await refreshLimiter.limit(ip)
  if (!success) {
    return NextResponse.json({ error: 'Too many refreshes' }, { status: 429 })
  }

  const cookieStore = await cookies()
  const refreshToken = cookieStore.get(REFRESH_COOKIE)?.value

  if (!refreshToken) {
    return NextResponse.json({ error: 'No refresh token' }, { status: 401 })
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  )

  const { data, error } = await supabase.auth.refreshSession({ refresh_token: refreshToken })

  if (error || !data.session) {
    const response = NextResponse.json({ error: error?.message ?? 'Refresh failed' }, { status: 401 })
    clearAuthCookies(response)
    return response
  }

  const response = NextResponse.json({ email: data.session.user.email })
  const csrf = cookieStore.get(CSRF_COOKIE)?.value ?? generateCsrfToken()
  setAuthCookies(response, data.session, csrf)
  return response
}

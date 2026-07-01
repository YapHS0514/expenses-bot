import { cookies } from 'next/headers'
import { NextResponse, type NextRequest } from 'next/server'
import { ACCESS_COOKIE, clearAuthCookies } from '@/lib/auth/cookies'
import { guardMutation } from '@/lib/auth/csrf'

export async function POST(request: NextRequest) {
  const guardErr = await guardMutation(request)
  if (guardErr) {
    // Even if CSRF fails, do not leak whether user is logged in.
    // But do NOT clear cookies — that would be a CSRF logout attack.
    return guardErr
  }

  const cookieStore = await cookies()
  const accessToken = cookieStore.get(ACCESS_COOKIE)?.value

  if (accessToken) {
    // scope=global revokes ALL sessions for this user across all devices.
    // Aggressive but safer if the user is logging out because they suspect compromise.
    await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/logout?scope=global`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      },
    }).catch(() => {})
  }

  const response = new NextResponse(null, { status: 204 })
  clearAuthCookies(response)
  return response
}

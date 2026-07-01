import type { NextResponse } from 'next/server'

// httpOnly cookies — never touched by JS. Read only server-side.
export const ACCESS_COOKIE = 'access_token'
export const REFRESH_COOKIE = 'refresh_token'
// Non-httpOnly presence marker so the dashboard layout can gate render without a token check.
export const SESSION_MARKER_COOKIE = 'has_session'
// Non-httpOnly random string. Client reads it and echoes as X-CSRF-Token header
// on mutating requests; server compares cookie vs header (double-submit pattern).
export const CSRF_COOKIE = 'csrf_token'

const isProd = process.env.NODE_ENV === 'production'

const strictBase = {
  httpOnly: true,
  sameSite: 'strict' as const,
  secure: isProd,
}

export function setAccessCookie(response: NextResponse, accessToken: string, expiresAt?: number): void {
  const maxAge = expiresAt ? Math.max(expiresAt - Math.floor(Date.now() / 1000), 0) : 3600
  response.cookies.set(ACCESS_COOKIE, accessToken, {
    ...strictBase,
    path: '/api',
    maxAge,
  })
}

export function setRefreshCookie(response: NextResponse, refreshToken: string): void {
  response.cookies.set(REFRESH_COOKIE, refreshToken, {
    ...strictBase,
    path: '/api/auth',
    maxAge: 60 * 60 * 24 * 30,
  })
}

export function setSessionMarkerCookie(response: NextResponse): void {
  response.cookies.set(SESSION_MARKER_COOKIE, '1', {
    httpOnly: true,
    sameSite: 'strict',
    secure: isProd,
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  })
}

export function setCsrfCookie(response: NextResponse, token: string): void {
  response.cookies.set(CSRF_COOKIE, token, {
    httpOnly: false,
    sameSite: 'strict',
    secure: isProd,
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  })
}

export function setAuthCookies(
  response: NextResponse,
  session: { access_token: string; refresh_token: string; expires_at?: number },
  csrfToken: string,
): void {
  setAccessCookie(response, session.access_token, session.expires_at)
  setRefreshCookie(response, session.refresh_token)
  setSessionMarkerCookie(response)
  setCsrfCookie(response, csrfToken)
}

export function clearAuthCookies(response: NextResponse): void {
  response.cookies.delete({ name: ACCESS_COOKIE, path: '/api' })
  response.cookies.delete({ name: REFRESH_COOKIE, path: '/api/auth' })
  response.cookies.delete({ name: SESSION_MARKER_COOKIE, path: '/' })
  response.cookies.delete({ name: CSRF_COOKIE, path: '/' })
}

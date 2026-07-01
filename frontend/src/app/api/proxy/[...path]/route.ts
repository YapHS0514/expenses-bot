import { createClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { NextResponse, type NextRequest } from 'next/server'
import {
  ACCESS_COOKIE,
  CSRF_COOKIE,
  REFRESH_COOKIE,
  clearAuthCookies,
  setAuthCookies,
} from '@/lib/auth/cookies'
import { generateCsrfToken, assertSameOrigin, assertCsrf } from '@/lib/auth/csrf'

const BACKEND_URL = process.env.BACKEND_URL || process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:8080'

// Headers we strip when forwarding — hop-by-hop or dangerous to pass through.
const STRIPPED_REQUEST_HEADERS = new Set([
  'host',
  'connection',
  'content-length',
  'cookie',
  'x-csrf-token',
])

const STRIPPED_RESPONSE_HEADERS = new Set([
  'transfer-encoding',
  'connection',
  'keep-alive',
  'content-encoding',
  'content-length',
])

async function refreshTokens(refreshToken: string): Promise<{
  accessToken: string
  refreshToken: string
  expiresAt?: number
  email?: string
} | null> {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  )
  const { data, error } = await supabase.auth.refreshSession({ refresh_token: refreshToken })
  if (error || !data.session) return null
  return {
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
    expiresAt: data.session.expires_at,
    email: data.session.user.email,
  }
}

async function forward(request: NextRequest, path: string, accessToken: string, body: BodyInit | null): Promise<Response> {
  const url = new URL(request.url)
  const target = `${BACKEND_URL}/api/${path}${url.search}`

  const headers = new Headers()
  request.headers.forEach((value, key) => {
    if (!STRIPPED_REQUEST_HEADERS.has(key.toLowerCase())) {
      headers.set(key, value)
    }
  })
  headers.set('Authorization', `Bearer ${accessToken}`)

  return fetch(target, {
    method: request.method,
    headers,
    body,
    redirect: 'manual',
  })
}

async function handle(request: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path: parts } = await ctx.params
  const path = parts.join('/')
  const method = request.method.toUpperCase()
  const isMutation = method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS'

  // Origin + CSRF only apply to mutations. Same-origin GET requests don't include
  // an Origin header (browser omits it), so we can't enforce it there — but since
  // our auth cookies are SameSite=Strict, cross-site GET can't attach them at all,
  // so reads have no CSRF surface to protect.
  if (isMutation) {
    const originErr = assertSameOrigin(request)
    if (originErr) return originErr
    const csrfErr = await assertCsrf(request)
    if (csrfErr) return csrfErr
  }

  const cookieStore = await cookies()
  const accessToken = cookieStore.get(ACCESS_COOKIE)?.value
  const refreshToken = cookieStore.get(REFRESH_COOKIE)?.value

  if (!accessToken && !refreshToken) {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }

  // Buffer the body once so we can retry after refresh without re-reading a consumed stream.
  const body = isMutation ? await request.arrayBuffer() : null

  let currentAccessToken = accessToken ?? ''
  let refreshedSession: Awaited<ReturnType<typeof refreshTokens>> = null

  if (!currentAccessToken && refreshToken) {
    refreshedSession = await refreshTokens(refreshToken)
    if (!refreshedSession) {
      const resp = NextResponse.json({ error: 'Session expired' }, { status: 401 })
      clearAuthCookies(resp)
      return resp
    }
    currentAccessToken = refreshedSession.accessToken
  }

  let upstream = await forward(request, path, currentAccessToken, body)

  if (upstream.status === 401 && refreshToken) {
    refreshedSession = await refreshTokens(refreshToken)
    if (!refreshedSession) {
      const resp = NextResponse.json({ error: 'Session expired' }, { status: 401 })
      clearAuthCookies(resp)
      return resp
    }
    currentAccessToken = refreshedSession.accessToken
    upstream = await forward(request, path, currentAccessToken, body)
  }

  const respHeaders = new Headers()
  upstream.headers.forEach((value, key) => {
    if (!STRIPPED_RESPONSE_HEADERS.has(key.toLowerCase())) {
      respHeaders.set(key, value)
    }
  })

  const response = new NextResponse(upstream.body, {
    status: upstream.status,
    headers: respHeaders,
  })

  if (refreshedSession) {
    const csrf = cookieStore.get(CSRF_COOKIE)?.value ?? generateCsrfToken()
    setAuthCookies(
      response,
      {
        access_token: refreshedSession.accessToken,
        refresh_token: refreshedSession.refreshToken,
        expires_at: refreshedSession.expiresAt,
      },
      csrf,
    )
  }

  return response
}

export const GET = handle
export const POST = handle
export const PUT = handle
export const PATCH = handle
export const DELETE = handle

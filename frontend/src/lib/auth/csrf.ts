import { cookies } from 'next/headers'
import { NextResponse, type NextRequest } from 'next/server'
import { CSRF_COOKIE } from './cookies'

export function generateCsrfToken(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

function normalizeOrigin(o: string): string {
  // Strip trailing slashes — browser Origin header never has one, but
  // pasted env values often do.
  return o.trim().replace(/\/+$/, '')
}

function allowedOrigins(): Set<string> {
  const raw = process.env.APP_ORIGIN ?? ''
  const set = new Set<string>()
  raw.split(',').map(normalizeOrigin).filter(Boolean).forEach((o) => set.add(o))
  if (process.env.NODE_ENV !== 'production') {
    set.add('http://localhost:3000')
  }
  return set
}

// Cross-origin request rejection. Modern browsers always send Origin on POST/PUT/PATCH/DELETE
// and cannot be spoofed by attacker page. This alone kills CSRF for 99% of cases.
export function assertSameOrigin(request: NextRequest): NextResponse | null {
  const origin = request.headers.get('origin')
  if (!origin) {
    return NextResponse.json({ error: 'Missing origin' }, { status: 403 })
  }
  const allowed = allowedOrigins()
  if (!allowed.has(origin)) {
    return NextResponse.json({ error: 'Bad origin' }, { status: 403 })
  }
  return null
}

// Double-submit cookie: header must match cookie value. Belt-and-suspenders on top of origin check.
export async function assertCsrf(request: NextRequest): Promise<NextResponse | null> {
  const header = request.headers.get('x-csrf-token')
  const cookieStore = await cookies()
  const cookieVal = cookieStore.get(CSRF_COOKIE)?.value
  if (!header || !cookieVal || header !== cookieVal) {
    return NextResponse.json({ error: 'CSRF check failed' }, { status: 403 })
  }
  return null
}

// Convenience: origin + csrf. Returns error response or null if ok.
export async function guardMutation(request: NextRequest): Promise<NextResponse | null> {
  return assertSameOrigin(request) ?? (await assertCsrf(request))
}

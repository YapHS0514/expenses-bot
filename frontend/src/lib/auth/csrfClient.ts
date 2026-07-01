import { CSRF_COOKIE } from './cookies'

// Non-httpOnly cookie — safe to read from client and echo as X-CSRF-Token header.
function readCsrfCookie(): string | null {
  if (typeof document === 'undefined') return null
  const match = document.cookie.match(new RegExp(`(?:^|; )${CSRF_COOKIE}=([^;]*)`))
  return match ? decodeURIComponent(match[1]) : null
}

export function csrfHeader(): Record<string, string> {
  const token = readCsrfCookie()
  return token ? { 'X-CSRF-Token': token } : {}
}

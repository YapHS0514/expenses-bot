import { createHmac, timingSafeEqual } from 'crypto'

// Short-lived HMAC-signed token proving the user re-entered their current
// password. Issued by /api/auth/verify-password, consumed by
// /api/auth/change-password. Without it, an attacker who XSS'd the
// change-password page could flip the "verified" client state and skip
// the password check — the server refuses to touch the password unless
// it can cryptographically verify the reauth step happened recently.
const REAUTH_TTL_SECONDS = 300
const HMAC_ALGO = 'sha256'

function getSecret(): Buffer {
  const raw = process.env.REAUTH_SECRET
  if (!raw || raw.length < 32) {
    throw new Error('REAUTH_SECRET missing or too short (need 32+ chars)')
  }
  return Buffer.from(raw, 'utf8')
}

function b64url(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function b64urlDecode(s: string): Buffer {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4))
  return Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64')
}

function sign(payload: string): string {
  return b64url(createHmac(HMAC_ALGO, getSecret()).update(payload).digest())
}

export function issueReauthToken(userId: string): string {
  const payload = JSON.stringify({ sub: userId, exp: Math.floor(Date.now() / 1000) + REAUTH_TTL_SECONDS })
  const encoded = b64url(payload)
  return `${encoded}.${sign(encoded)}`
}

export function verifyReauthToken(token: string, expectedUserId: string): boolean {
  const parts = token.split('.')
  if (parts.length !== 2) return false
  const [encoded, mac] = parts

  const expectedMac = sign(encoded)
  const macBuf = Buffer.from(mac, 'utf8')
  const expectedBuf = Buffer.from(expectedMac, 'utf8')
  if (macBuf.length !== expectedBuf.length) return false
  if (!timingSafeEqual(macBuf, expectedBuf)) return false

  try {
    const { sub, exp } = JSON.parse(b64urlDecode(encoded).toString('utf8'))
    if (typeof sub !== 'string' || typeof exp !== 'number') return false
    if (sub !== expectedUserId) return false
    if (Math.floor(Date.now() / 1000) >= exp) return false
    return true
  } catch {
    return false
  }
}

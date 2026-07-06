import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'
import type { NextRequest } from 'next/server'

const redis = Redis.fromEnv()

// Sliding window counter — weighted approx of prev + current window.
// Cheap, no boundary gaming, correct choice for brute force protection.
export const loginLimiter = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(5, '15 m'),
  prefix: 'rl:login',
  analytics: false,
})

export const signupLimiter = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(3, '1 h'),
  prefix: 'rl:signup',
  analytics: false,
})

export const refreshLimiter = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(30, '1 m'),
  prefix: 'rl:refresh',
  analytics: false,
})

// Keyed on userId (not IP): stops brute-force of a single account's
// current-password field even when the attacker rotates IPs.
export const verifyPasswordLimiter = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(5, '15 m'),
  prefix: 'rl:verify-pw',
  analytics: false,
})

// IP-keyed: guards Supabase's outbound email quota from someone spamming
// the reset endpoint. Enumeration isn't the risk here (we always return
// 200) — cost is. 3/hour matches signup.
export const forgotPasswordLimiter = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(3, '1 h'),
  prefix: 'rl:forgot-pw',
  analytics: false,
})

export function getClientIp(request: NextRequest): string {
  const fwd = request.headers.get('x-forwarded-for')
  if (fwd) return fwd.split(',')[0].trim()
  const real = request.headers.get('x-real-ip')
  if (real) return real.trim()
  return 'unknown'
}

/**
 * E2E security tests — verifies the XSS + CSRF mitigations shipped in a004224.
 * These test the security PROPERTIES the auth overhaul was built to provide, not
 * just happy-path CRUD (which expenses.spec.ts already covers).
 *
 * All CSRF/origin failures return 403 before any cookie mutation or Supabase call,
 * so they can safely run against the worker-shared authenticated context without
 * risking refresh-token rotation.
 */
import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'

const BASE_URL = 'http://localhost:3000'

async function readCsrfCookie(page: Page): Promise<string> {
  const cookies = await page.context().cookies()
  return cookies.find((c) => c.name === 'csrf_token')?.value ?? ''
}

// ── XSS mitigation ───────────────────────────────────────────────────────────
test.describe('XSS mitigation — httpOnly cookies', () => {
  test('access_token, refresh_token, has_session are not readable from document.cookie', async ({ page }) => {
    await page.goto('/dashboard')
    const jsCookies = await page.evaluate(() => document.cookie)
    expect(jsCookies).not.toContain('access_token=')
    expect(jsCookies).not.toContain('refresh_token=')
    expect(jsCookies).not.toContain('has_session=')
  })

  test('csrf_token IS readable from document.cookie (double-submit requires it)', async ({ page }) => {
    await page.goto('/dashboard')
    const jsCookies = await page.evaluate(() => document.cookie)
    expect(jsCookies).toContain('csrf_token=')
  })

  test('httpOnly flags on all auth cookies match the security model', async ({ page }) => {
    await page.goto('/dashboard')
    const all = await page.context().cookies()
    const byName = Object.fromEntries(all.map((c) => [c.name, c]))

    expect(byName.access_token?.httpOnly).toBe(true)
    expect(byName.refresh_token?.httpOnly).toBe(true)
    expect(byName.has_session?.httpOnly).toBe(true)
    // csrf_token is intentionally readable so the client can echo it as a header.
    expect(byName.csrf_token?.httpOnly).toBe(false)
  })

  test('all auth cookies use SameSite=Strict', async ({ page }) => {
    await page.goto('/dashboard')
    const all = await page.context().cookies()
    for (const name of ['access_token', 'refresh_token', 'has_session', 'csrf_token']) {
      const c = all.find((x) => x.name === name)
      expect(c, `${name} cookie should exist`).toBeDefined()
      expect(c!.sameSite).toBe('Strict')
    }
  })

  test('access_token cookie is path-scoped to /api, refresh_token to /api/auth', async ({ page }) => {
    await page.goto('/dashboard')
    const all = await page.context().cookies()
    expect(all.find((c) => c.name === 'access_token')?.path).toBe('/api')
    expect(all.find((c) => c.name === 'refresh_token')?.path).toBe('/api/auth')
  })
})

// ── CSRF: proxy mutations ────────────────────────────────────────────────────
test.describe('CSRF mitigation — proxy mutations', () => {
  test('POST /api/proxy/expenses without X-CSRF-Token → 403', async ({ page }) => {
    await page.goto('/dashboard')
    const resp = await page.request.post(`${BASE_URL}/api/proxy/expenses`, {
      headers: { origin: BASE_URL, 'content-type': 'application/json' },
      data: { category: 'food', amount: 1, currency: 'SGD' },
    })
    expect(resp.status()).toBe(403)
    expect((await resp.json()).error).toBe('CSRF check failed')
  })

  test('POST /api/proxy/expenses with mismatched CSRF token → 403', async ({ page }) => {
    await page.goto('/dashboard')
    const resp = await page.request.post(`${BASE_URL}/api/proxy/expenses`, {
      headers: {
        origin: BASE_URL,
        'content-type': 'application/json',
        'x-csrf-token': 'not-the-real-token',
      },
      data: { category: 'food', amount: 1, currency: 'SGD' },
    })
    expect(resp.status()).toBe(403)
    expect((await resp.json()).error).toBe('CSRF check failed')
  })

  test('POST /api/proxy/expenses with cross-origin Origin → 403', async ({ page }) => {
    await page.goto('/dashboard')
    const csrf = await readCsrfCookie(page)
    const resp = await page.request.post(`${BASE_URL}/api/proxy/expenses`, {
      headers: {
        origin: 'https://evil.example.com',
        'content-type': 'application/json',
        'x-csrf-token': csrf,
      },
      data: { category: 'food', amount: 1, currency: 'SGD' },
    })
    expect(resp.status()).toBe(403)
    expect((await resp.json()).error).toBe('Bad origin')
  })

  test('POST /api/proxy/expenses with empty Origin → 403', async ({ page }) => {
    await page.goto('/dashboard')
    const csrf = await readCsrfCookie(page)
    const resp = await page.request.post(`${BASE_URL}/api/proxy/expenses`, {
      headers: {
        origin: '',
        'content-type': 'application/json',
        'x-csrf-token': csrf,
      },
      data: { category: 'food', amount: 1, currency: 'SGD' },
    })
    expect(resp.status()).toBe(403)
    // "Missing origin" if the empty header reached the server; "Bad origin" if the
    // transport substituted a default. Either is a correct rejection.
    expect(['Missing origin', 'Bad origin']).toContain((await resp.json()).error)
  })

  test('GET /api/proxy/expenses does NOT require CSRF (reads are safe under SameSite=Strict)', async ({ page }) => {
    await page.goto('/dashboard')
    const resp = await page.request.get(`${BASE_URL}/api/proxy/expenses`)
    // Any status other than 403 is fine — we're proving CSRF isn't enforced on reads.
    expect(resp.status()).not.toBe(403)
  })
})

// ── CSRF: auth routes ────────────────────────────────────────────────────────
test.describe('CSRF mitigation — auth routes', () => {
  test('/api/auth/login rejects cross-origin request → 403', async ({ page }) => {
    const resp = await page.request.post(`${BASE_URL}/api/auth/login`, {
      headers: { origin: 'https://evil.example.com', 'content-type': 'application/json' },
      data: { email: 'x@example.com', password: 'irrelevant' },
    })
    expect(resp.status()).toBe(403)
    expect((await resp.json()).error).toBe('Bad origin')
  })

  test('/api/auth/refresh rejects cross-origin request → 403', async ({ page }) => {
    const resp = await page.request.post(`${BASE_URL}/api/auth/refresh`, {
      headers: { origin: 'https://evil.example.com', 'content-type': 'application/json' },
    })
    expect(resp.status()).toBe(403)
    expect((await resp.json()).error).toBe('Bad origin')
  })

  test('/api/auth/signup rejects cross-origin request → 403', async ({ page }) => {
    const resp = await page.request.post(`${BASE_URL}/api/auth/signup`, {
      headers: { origin: 'https://evil.example.com', 'content-type': 'application/json' },
      data: { email: 'x@example.com', password: 'Whatever1!' },
    })
    expect(resp.status()).toBe(403)
    expect((await resp.json()).error).toBe('Bad origin')
  })

  test('/api/auth/logout rejects request without CSRF token → 403 (blocks CSRF-logout attack)', async ({ page }) => {
    await page.goto('/dashboard')
    const resp = await page.request.post(`${BASE_URL}/api/auth/logout`, {
      headers: { origin: BASE_URL },
    })
    expect(resp.status()).toBe(403)
  })
})

// ── Password policy ──────────────────────────────────────────────────────────
test.describe('Password policy — signup', () => {
  test('signup rejects weak password → 400 (client-side check cannot be bypassed)', async ({ browser }) => {
    // Isolated unauthenticated context so we don't disturb the worker's shared session.
    const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } })
    try {
      const resp = await ctx.request.post(`${BASE_URL}/api/auth/signup`, {
        headers: { origin: BASE_URL, 'content-type': 'application/json' },
        // PR6 added a terms gate that runs before password strength — send
        // terms_accepted so we still exercise the password regex, which is
        // what this test is really about. Regex check runs before rate
        // limiter, so this returns 400 without hitting Supabase or burning
        // signup quota.
        data: {
          email: `pw-policy-${Date.now()}@example.com`,
          password: 'weakpass',
          terms_accepted: true,
        },
      })
      expect(resp.status()).toBe(400)
      expect((await resp.json()).error).toMatch(/password/i)
    } finally {
      await ctx.close()
    }
  })
})

// ── Rate limits ──────────────────────────────────────────────────────────────
// Skipped by default: running these repeatedly burns Upstash quota and would lock
// out the test user's IP+email for 15 minutes. Un-fixme locally and switch to a
// throwaway email if you need to verify the limiter is wired.
test.describe('Rate limits', () => {
  test.fixme('login limiter blocks the 6th attempt within 15m', async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } })
    try {
      const email = `rate-limit-${Date.now()}@example.com`
      const attempt = () =>
        ctx.request.post(`${BASE_URL}/api/auth/login`, {
          headers: { origin: BASE_URL, 'content-type': 'application/json' },
          data: { email, password: 'wrong-password' },
        })
      for (let i = 0; i < 5; i++) await attempt()
      const sixth = await attempt()
      expect(sixth.status()).toBe(429)
    } finally {
      await ctx.close()
    }
  })
})

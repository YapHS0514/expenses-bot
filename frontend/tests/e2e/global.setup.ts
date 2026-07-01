/**
 * Auth setup project — runs once before all chromium tests.
 * Saves authenticated session to .auth/session.json.
 *
 * PREREQUISITES:
 * 1. Supabase → Authentication → Users → Add user (email + password)
 * 2. Add to frontend/.env:
 *    TEST_USER_EMAIL=test@example.com
 *    TEST_USER_PASSWORD=yourpassword
 */
import { test as setup, expect } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import ws from 'ws'
import * as path from 'path'

const SESSION_PATH = path.join(__dirname, '.auth', 'session.json')

setup('authenticate', async ({ page }) => {
  const email = process.env.TEST_USER_EMAIL
  const password = process.env.TEST_USER_PASSWORD
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!email || !password) {
    throw new Error(
      'Missing TEST_USER_EMAIL or TEST_USER_PASSWORD in .env\n' +
      'Add a test user in Supabase → Authentication → Users first.'
    )
  }

  // 1. Get tokens from Supabase (Node.js side — no browser needed)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createClient(supabaseUrl!, supabaseKey!, {
    realtime: { transport: ws as any },
  })
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error || !data.session) {
    throw new Error(`Supabase sign-in failed: ${error?.message ?? 'no session returned'}`)
  }

  // 2. Hit the test-only API route so Next.js redeems the refresh token and sets
  // all httpOnly auth cookies (access, refresh, session marker, csrf).
  await page.goto('/')
  const res = await page.request.post('/api/test-auth', {
    data: { refresh_token: data.session.refresh_token },
  })
  if (!res.ok()) {
    throw new Error(`/api/test-auth failed: ${await res.text()}`)
  }

  // 3. Navigate to dashboard — layout sees session marker cookie and allows through
  await page.goto('/dashboard')
  await page.waitForURL('**/dashboard', { timeout: 10_000 })
  await expect(page.locator('.nav-brand')).toBeVisible()

  // 4. Persist session for all subsequent tests
  await page.context().storageState({ path: SESSION_PATH })
  console.log('✓ Session saved')
})

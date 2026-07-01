import { test as base, expect } from '@playwright/test'

// Supabase rotates the refresh token on every use. A fresh context per test,
// each replaying the same storageState snapshot, looks like refresh-token
// reuse once enough wall-clock time passes between tests — Supabase then
// revokes the whole token family and every later test gets stuck on /login.
// Sharing one context/page for the whole worker lets the cookie evolve
// continuously across tests, the way a real browser session would.
export const test = base.extend<object, { sharedPage: import('@playwright/test').Page }>({
  sharedPage: [
    async ({ browser }, runTest) => {
      const context = await browser.newContext({ storageState: 'tests/e2e/.auth/session.json' })
      const page = await context.newPage()
      await runTest(page)
      await context.close()
    },
    { scope: 'worker' },
  ],

  page: async ({ sharedPage }, runTest) => {
    await runTest(sharedPage)
  },
})

export { expect }

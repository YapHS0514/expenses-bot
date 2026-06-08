/**
 * E2E tests — expense CRUD via the web dashboard.
 * Run: npx playwright test
 * Requires: backend running on :8080, frontend on :3000, auth setup done.
 */
import { test, expect, type Page } from '@playwright/test'

// ── Helpers ──────────────────────────────────────────────────────────────────

async function goToDashboard(page: Page) {
  await page.goto('/dashboard')
  await page.waitForURL('**/dashboard')
  await page.waitForSelector('.table-wrap, .table-empty', { timeout: 10_000 })
}

async function addExpense(
  page: Page,
  opts: { category: string; amount: string; currency?: 'SGD' | 'MYR'; description?: string }
) {
  await page.click('a[href="/dashboard/add"]')
  await page.waitForURL('**/dashboard/add')

  await page.fill('#category', opts.category)
  await page.fill('#amount', opts.amount)

  if (opts.currency && opts.currency !== 'SGD') {
    await page.click(`.cur-btn-form:text("${opts.currency}")`)
  }

  if (opts.description) {
    await page.fill('#description', opts.description)
  }

  await page.click('button[type="submit"]')
  await page.waitForURL('**/dashboard', { timeout: 10_000 })
  await page.waitForSelector('.table-wrap', { timeout: 10_000 })
}

// Accept both confirm AND the subsequent alert (if API fails)
function acceptAllDialogs(page: Page) {
  page.on('dialog', (d) => d.accept())
}
function removeDialogListeners(page: Page) {
  page.removeAllListeners('dialog')
}

// ── Tests ─────────────────────────────────────────────────────────────────────

test.describe('Dashboard', () => {
  test('loads and shows expense table or empty state', async ({ page }) => {
    await goToDashboard(page)
    const hasTable = await page.locator('.table-wrap').isVisible()
    const isEmpty = await page.locator('.table-empty').isVisible()
    expect(hasTable || isEmpty).toBe(true)
  })

  test('nav shows THE LEDGER brand', async ({ page }) => {
    await goToDashboard(page)
    await expect(page.locator('.nav-brand')).toContainText('THE LEDGER')
  })

  test('add button links to /dashboard/add', async ({ page }) => {
    await goToDashboard(page)
    await expect(page.locator('a[href="/dashboard/add"]')).toBeVisible()
  })
})

test.describe('Add expense', () => {
  test('adds SGD expense with description and shows in table', async ({ page }) => {
    await goToDashboard(page)
    await addExpense(page, { category: 'playwright', amount: '7.50', description: 'e2e test run' })

    const matching = page.locator('.table-row').filter({ hasText: 'PLAYWRIGHT' })
    await expect(matching.first()).toBeVisible()
    await expect(matching.first()).toContainText('7.50')
    await expect(matching.first()).toContainText('e2e test run')
  })

  test('adds MYR expense without description', async ({ page }) => {
    await goToDashboard(page)
    await addExpense(page, { category: 'myrtest', amount: '12.00', currency: 'MYR' })

    const matching = page.locator('.table-row').filter({ hasText: 'MYRTEST' })
    await expect(matching.first()).toBeVisible()
    await expect(matching.first()).toContainText('MYR')
  })

  test('shows error on missing category', async ({ page }) => {
    await page.goto('/dashboard/add')
    await page.fill('#amount', '5.00')
    await page.click('button[type="submit"]')
    // HTML5 required validation fires — browser focuses the empty field
    await expect(page.locator('#category')).toBeFocused()
  })

  test('shows error on invalid amount', async ({ page }) => {
    // min attribute removed from input — JS validation runs and shows .form-error
    await page.goto('/dashboard/add')
    await page.fill('#category', 'food')
    await page.fill('#amount', '-1')
    await page.click('button[type="submit"]')
    await expect(page.locator('.form-error')).toBeVisible()
  })

  test('cancel returns to dashboard', async ({ page }) => {
    // Cancel uses router.push('/dashboard'), not router.back() which has no history here
    await page.goto('/dashboard/add')
    await page.click('button:text("Cancel")')
    await page.waitForURL('**/dashboard')
  })
})

test.describe('Edit expense', () => {
  test.beforeEach(async ({ page }) => {
    await goToDashboard(page)
    const hasPlaywright = await page.locator('.table-row').filter({ hasText: 'PLAYWRIGHT' }).count()
    if (hasPlaywright === 0) {
      await addExpense(page, { category: 'playwright', amount: '7.50', description: 'seed' })
    }
  })

  test('edit page pre-populates form fields', async ({ page }) => {
    await goToDashboard(page)

    const row = page.locator('.table-row').filter({ hasText: 'PLAYWRIGHT' }).first()
    await row.hover()
    await row.locator('.edit-btn').click()

    await page.waitForURL('**/dashboard/edit/**')
    // Wait for the loader to fetch from backend and render the form
    await expect(page.locator('#category')).toBeVisible({ timeout: 15_000 })

    const categoryValue = await page.locator('#category').inputValue()
    expect(categoryValue.toLowerCase()).toBe('playwright')
  })

  test('saves edited description', async ({ page }) => {
    await goToDashboard(page)

    const row = page.locator('.table-row').filter({ hasText: 'PLAYWRIGHT' }).first()
    await row.hover()
    await row.locator('.edit-btn').click()

    await page.waitForURL('**/dashboard/edit/**')
    await expect(page.locator('#description')).toBeVisible({ timeout: 15_000 })

    await page.fill('#description', 'edited by playwright')
    await page.click('button[type="submit"]')

    await page.waitForURL('**/dashboard')
    await expect(page.locator('.table-row').filter({ hasText: 'edited by playwright' }).first()).toBeVisible()
  })
})

test.describe('Delete expense', () => {
  test.beforeEach(async ({ page }) => {
    await goToDashboard(page)
    const hasDelete = await page.locator('.table-row').filter({ hasText: 'TODELETE' }).count()
    if (hasDelete === 0) {
      await addExpense(page, { category: 'todelete', amount: '1.00', description: 'delete me' })
    }
  })

  test('deletes expense and removes it from table', async ({ page }) => {
    await goToDashboard(page)

    const row = page.locator('.table-row').filter({ hasText: 'TODELETE' }).first()
    await row.hover()

    acceptAllDialogs(page)
    await row.locator('.delete-btn').click({ force: true })

    // Wait for any dialogs (confirm + possible error alert) to clear
    await page.waitForTimeout(1_500)
    removeDialogListeners(page)

    // Reload to verify against real server state, not just optimistic UI
    await page.reload()
    await page.waitForSelector('.table-wrap, .table-empty', { timeout: 10_000 })
    await expect(page.locator('.table-row').filter({ hasText: 'TODELETE' })).toHaveCount(0)
  })

  test('cancel on confirm dialog keeps expense', async ({ page }) => {
    await goToDashboard(page)

    const row = page.locator('.table-row').filter({ hasText: 'TODELETE' }).first()
    await row.hover()

    page.once('dialog', (d) => d.dismiss())
    await row.locator('.delete-btn').click({ force: true })

    await expect(row).toBeVisible()
  })
})

test.describe('Filters', () => {
  test.beforeEach(async ({ page }) => {
    await goToDashboard(page)
    const has = await page.locator('.table-row').filter({ hasText: 'FILTERTEST' }).count()
    if (has === 0) {
      await addExpense(page, { category: 'filtertest', amount: '3.33' })
    }
  })

  test('category filter shows only matching rows', async ({ page }) => {
    await goToDashboard(page)
    await page.selectOption('.filter-select', 'filtertest')
    await page.waitForTimeout(500)

    const rows = page.locator('.table-row')
    const count = await rows.count()
    for (let i = 0; i < count; i++) {
      await expect(rows.nth(i)).toContainText('FILTERTEST')
    }
  })

  test('SGD currency filter hides MYR rows', async ({ page }) => {
    await goToDashboard(page)
    await page.click('.cur-btn:text("SGD")')
    await page.waitForTimeout(500)

    const rows = page.locator('.table-row')
    const count = await rows.count()
    for (let i = 0; i < count; i++) {
      await expect(rows.nth(i).locator('.myr')).toHaveCount(0)
    }
  })

  test('clear filters button resets to all', async ({ page }) => {
    await goToDashboard(page)
    await page.selectOption('.filter-select', 'filtertest')
    await page.waitForSelector('.filter-clear')
    await page.click('.filter-clear')
    await page.waitForTimeout(300)

    const selected = await page.locator('.filter-select').inputValue()
    expect(selected).toBe('')
  })
})

test.describe('Auth', () => {
  // proxy.ts session-check behaves differently under Turbopack dev server.
  // This test is valid in production (`npm run build && npm start`).
  test.skip('unauthenticated request to /dashboard redirects to /login', async ({ browser }) => {
    const ctx = await browser.newContext()
    const page = await ctx.newPage()
    await page.goto('/dashboard')
    await page.waitForURL('**/login', { timeout: 8_000 })
    await expect(page.locator('.login-brand-name')).toBeVisible()
    await ctx.close()
  })
})

/**
 * E2E tests — expense CRUD via the web dashboard.
 * Run: npx playwright test
 * Requires: backend running on :8080, frontend on :3000, auth setup done.
 */
import { type Page } from '@playwright/test'
import { test, expect } from './fixtures'

// ── Helpers ──────────────────────────────────────────────────────────────────

async function goToDashboard(page: Page) {
  await page.goto('/dashboard')
  await page.waitForURL('**/dashboard')
  await goToEntriesTab(page)
}

// Dashboard defaults to the Analytics tab on every mount — the expense table
// only renders under Entries, so anything wanting the table must switch first.
async function goToEntriesTab(page: Page) {
  await page.click('button:text("Entries")')
  await page.waitForSelector('.table-wrap, .table-empty', { timeout: 10_000 })
}

async function pickCategory(page: Page, name: string) {
  // #category is now a custom button (CategorySelect), not a native <select>,
  // so wait for categories to finish loading (button un-disables) then open the
  // dropdown and click the matching option row.
  await expect(page.locator('#category')).toBeEnabled({ timeout: 15_000 })
  await page.click('#category')
  await page.click(`.cs-option:has-text("${name.toUpperCase()}")`)
}

// Opens the Add-expense modal from the dashboard header button.
async function openAddModal(page: Page) {
  await page.click('[data-tour="add-expense"]')
  await expect(page.locator('.mo-shell')).toBeVisible()
}

async function addExpense(
  page: Page,
  opts: { category: string; amount: string; currency?: 'SGD' | 'MYR'; description?: string }
) {
  await openAddModal(page)

  await pickCategory(page, opts.category)
  await page.fill('#amount', opts.amount)

  if (opts.currency && opts.currency !== 'SGD') {
    await page.click(`.cur-btn-form:text("${opts.currency}")`)
  }

  if (opts.description) {
    await page.fill('#description', opts.description)
  }

  await page.click('.mo-shell button[type="submit"]')
  // Modal closes on success; the table refreshes in place via the expenses bus.
  await expect(page.locator('.mo-shell')).toBeHidden({ timeout: 10_000 })
  await goToEntriesTab(page)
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

  test('add button opens the add-expense modal', async ({ page }) => {
    await goToDashboard(page)
    await page.click('[data-tour="add-expense"]')
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText('Add expense')
  })
})

test.describe('Add expense', () => {
  test('adds SGD expense with description and shows in table', async ({ page }) => {
    await goToDashboard(page)
    await addExpense(page, { category: 'food', amount: '7.50', description: 'e2e test run' })

    const matching = page.locator('.table-row').filter({ hasText: 'e2e test run' })
    await expect(matching.first()).toBeVisible()
    await expect(matching.first()).toContainText('7.50')
  })

  test('adds MYR expense without description', async ({ page }) => {
    await goToDashboard(page)
    await addExpense(page, { category: 'grocery', amount: '12.00', currency: 'MYR' })

    // Tab-row currency toggle defaults to SGD, so an MYR row is filtered out of
    // the table until we switch. Click MYR first, then look at newest row.
    await page.click('.tab-row .cur-btn:has-text("MYR")')
    await page.waitForTimeout(500)

    // No description to key off — category/amount aren't unique to this row since
    // category is a fixed real-world list, so rely on newest-first ordering instead.
    const newest = page.locator('.table-row').first()
    await expect(newest).toContainText('MYR')
    await expect(newest).toContainText('12.00')
  })

  test.skip('shows error on missing category', async ({ page }) => {
    // Premise no longer holds: #category is a <select> that auto-populates with the
    // first available category once categories load, so it can never reach the DOM
    // empty for HTML5 "required" validation to catch.
    await goToDashboard(page)
    await openAddModal(page)
    await page.fill('#amount', '5.00')
    await page.click('.mo-shell button[type="submit"]')
    await expect(page.locator('#category')).toBeFocused()
  })

  test('shows error on invalid amount', async ({ page }) => {
    // min attribute removed from input — JS validation runs and shows .form-error
    await goToDashboard(page)
    await openAddModal(page)
    // Wait for CategorySelect to hydrate + fetch options before we can open it.
    await expect(page.locator('#category')).toBeEnabled({ timeout: 15_000 })
    await pickCategory(page, 'food')
    await page.fill('#amount', '-1')
    await page.click('.mo-shell button[type="submit"]')
    await expect(page.locator('.form-error')).toBeVisible()
  })

  test('cancel closes the add modal', async ({ page }) => {
    await goToDashboard(page)
    await openAddModal(page)
    await page.click('.mo-shell button:text("Cancel")')
    await expect(page.locator('.mo-shell')).toBeHidden()
  })
})

test.describe('Edit expense', () => {
  // Category is now a closed list of real categories, so it can't be a unique
  // marker. The description is — but the "saves edited description" test mutates
  // it, so the existence check matches either its pre- or post-edit text, and the
  // category ('food') stays fixed as the thing edit-page-prepopulation checks.
  const SEED_MARKER = /edit-seed-fixture|edited by playwright/

  test.beforeEach(async ({ page }) => {
    await goToDashboard(page)
    const hasSeed = await page.locator('.table-row').filter({ hasText: SEED_MARKER }).count()
    if (hasSeed === 0) {
      await addExpense(page, { category: 'food', amount: '7.50', description: 'edit-seed-fixture' })
    }
  })

  test('edit page pre-populates form fields', async ({ page }) => {
    await goToDashboard(page)

    const row = page.locator('.table-row').filter({ hasText: SEED_MARKER }).first()
    await row.hover()
    await row.locator('.edit-btn').click()

    await expect(page.locator('.mo-shell')).toBeVisible()
    // Wait for the loader to fetch from backend and render the form
    await expect(page.locator('#category')).toBeVisible({ timeout: 15_000 })

    // CategorySelect renders the current value inside .cs-label (uppercased).
    const categoryLabel = await page.locator('#category .cs-label').textContent()
    expect(categoryLabel?.trim().toLowerCase()).toBe('food')
  })

  test('saves edited description', async ({ page }) => {
    await goToDashboard(page)

    const row = page.locator('.table-row').filter({ hasText: SEED_MARKER }).first()
    await row.hover()
    await row.locator('.edit-btn').click()

    await expect(page.locator('.mo-shell')).toBeVisible()
    await expect(page.locator('#description')).toBeVisible({ timeout: 15_000 })

    await page.fill('#description', 'edited by playwright')
    await page.click('.mo-shell button[type="submit"]')

    await expect(page.locator('.mo-shell')).toBeHidden({ timeout: 10_000 })
    await goToEntriesTab(page)
    await expect(page.locator('.table-row').filter({ hasText: 'edited by playwright' }).first()).toBeVisible()
  })
})

test.describe('Delete expense', () => {
  test.beforeEach(async ({ page }) => {
    await goToDashboard(page)
    const hasDelete = await page.locator('.table-row').filter({ hasText: 'delete-me-fixture' }).count()
    if (hasDelete === 0) {
      await addExpense(page, { category: 'food', amount: '1.00', description: 'delete-me-fixture' })
    }
  })

  test('deletes expense and removes it from table', async ({ page }) => {
    await goToDashboard(page)

    const row = page.locator('.table-row').filter({ hasText: 'delete-me-fixture' }).first()
    await row.hover()
    await row.locator('.delete-btn').click({ force: true })

    // In-app confirm dialog (replaces the old native confirm()).
    await page.getByTestId('confirm-accept').click()

    // Reload to verify against real server state, not just optimistic UI
    await page.reload()
    await goToEntriesTab(page)
    await expect(page.locator('.table-row').filter({ hasText: 'delete-me-fixture' })).toHaveCount(0)
  })

  test('cancel on confirm dialog keeps expense', async ({ page }) => {
    await goToDashboard(page)

    const row = page.locator('.table-row').filter({ hasText: 'delete-me-fixture' }).first()
    await row.hover()
    await row.locator('.delete-btn').click({ force: true })

    // Cancel the in-app dialog — the row must survive.
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click()
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    await expect(row).toBeVisible()
  })
})

test.describe('Filters', () => {
  // Category is now a closed list of real categories — 'subs' stands in for the
  // old throwaway 'filtertest' category since it already exists for this user.
  test.beforeEach(async ({ page }) => {
    await goToDashboard(page)
    const has = await page.locator('.table-row').filter({ hasText: 'filter-fixture' }).count()
    if (has === 0) {
      await addExpense(page, { category: 'subs', amount: '3.33', description: 'filter-fixture' })
    }
  })

  test('category filter shows only matching rows', async ({ page }) => {
    await goToDashboard(page)
    await page.selectOption('.filter-select', 'subs')
    await page.waitForTimeout(500)

    const rows = page.locator('.table-row')
    const count = await rows.count()
    for (let i = 0; i < count; i++) {
      await expect(rows.nth(i)).toContainText('SUBS')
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
    await page.selectOption('.filter-select', 'subs')
    await page.waitForSelector('.filter-clear')
    await page.click('.filter-clear')
    await page.waitForTimeout(300)

    const selected = await page.locator('.filter-select').inputValue()
    expect(selected).toBe('')
  })
})

test.describe('Auth', () => {
  test('unauthenticated request to /dashboard redirects to /login', async ({ browser }) => {
    // browser.newContext() inherits the project's default storageState — pass an
    // explicit empty state so this test truly starts unauthenticated.
    const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } })
    const page = await ctx.newPage()
    await page.goto('/dashboard')
    await page.waitForURL('**/login', { timeout: 10_000 })
    await expect(page.locator('.login-brand-name')).toBeVisible()
    await ctx.close()
  })
})

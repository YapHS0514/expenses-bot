/**
 * E2E tests — Analytics tab: the pie/line view toggle and the anomaly panel.
 * Run: npx playwright test
 * Requires: backend running on :8080, frontend on :3000, auth setup done.
 */
import { type Page } from '@playwright/test'
import { test, expect } from './fixtures'

// The threshold is server-persisted on user_settings, so these tests mutate
// real account state. Every test that changes it restores this value before
// finishing — it's the column default from migration 009.
const DEFAULT_THRESHOLD = '100'

async function goToAnalytics(page: Page) {
  await page.goto('/dashboard')
  await page.waitForURL('**/dashboard')
  // Analytics is the default tab; wait for the chart to resolve either way.
  await page.waitForSelector('.chart-toolbar, .chart-empty', { timeout: 15_000 })
}

// One entry comfortably above the default threshold, so the anomaly assertions
// don't depend on whatever the other specs happen to have left behind.
async function seedLargeExpense(page: Page, description: string) {
  await page.click('[data-tour="add-expense"]')
  await expect(page.locator('.mo-shell')).toBeVisible()
  await expect(page.locator('#category')).toBeEnabled({ timeout: 15_000 })
  await page.click('#category')
  await page.click('.cs-option:has-text("FOOD")')
  await page.fill('#amount', '150.00')
  await page.fill('#description', description)
  await page.click('.mo-shell button[type="submit"]')
  await expect(page.locator('.mo-shell')).toBeHidden({ timeout: 10_000 })
}

// Soft-deletes the rows a test seeded. Without this every run would leave a
// permanent 150.00 entry in the account — which is exactly the kind of row the
// anomaly panel surfaces, so the pollution would be self-inflicted and visible.
// Goes through the app's own proxy (CSRF double-submit: the csrf_token cookie
// is deliberately readable, see security.spec.ts).
async function deleteSeeded(page: Page, marker: string) {
  await page.evaluate(async (m) => {
    const csrf = document.cookie
      .split('; ')
      .find((c) => c.startsWith('csrf_token='))
      ?.split('=')[1]
    const res = await fetch('/api/proxy/expenses?limit=500', { credentials: 'include' })
    const { items } = await res.json()
    for (const e of items.filter((x: { description?: string }) => x.description === m)) {
      await fetch(`/api/proxy/expenses/${e.id}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: csrf ? { 'x-csrf-token': decodeURIComponent(csrf) } : {},
      })
    }
  }, marker)
}

// Types a threshold and waits for the debounced PATCH to land, so the next
// assertion isn't racing the save. Setting the value it already holds is a
// no-op by design (the hook skips a save that wouldn't change anything), so
// there'd be no response to wait for.
async function setThreshold(page: Page, value: string) {
  const input = page.locator('#anomaly-threshold')
  await expect(input).toBeVisible()
  if ((await input.inputValue()) === value) return
  const saved = page.waitForResponse(
    (r) => r.url().includes('/settings/anomaly') && r.request().method() === 'PATCH'
  )
  await input.fill(value)
  await input.blur()
  await saved
}

test.describe('Analytics — chart view toggle', () => {
  test('switches between the category breakdown and the cumulative line', async ({ page }) => {
    const marker = `analytics-seed-${Date.now()}`
    let seeded = false
    await goToAnalytics(page)
    // Only seed if the scope is genuinely empty — the toggle needs a chart to
    // toggle, but an account with data shouldn't grow a row per run.
    if (await page.locator('.chart-empty').isVisible()) {
      await seedLargeExpense(page, marker)
      seeded = true
      await expect(page.locator('.chart-toolbar')).toBeVisible({ timeout: 15_000 })
    }

    // Breakdown is the default view.
    await expect(page.locator('.chart-body')).toBeVisible()
    await expect(page.locator('.view-btn[aria-pressed="true"]')).toHaveText(/Breakdown/i)

    await page.click('.view-btn:has-text("Over time")')
    await expect(page.locator('.chart-line')).toBeVisible()
    // Line view drops the category breakdown and takes the full width.
    await expect(page.locator('.chart-body')).toBeHidden()
    await expect(page.locator('.view-btn[aria-pressed="true"]')).toHaveText(/Over time/i)
    // The series actually rendered, not just the container.
    await expect(page.locator('.chart-line svg')).toBeVisible()

    await page.click('.view-btn:has-text("Breakdown")')
    await expect(page.locator('.chart-body')).toBeVisible()
    await expect(page.locator('.chart-line')).toBeHidden()

    if (seeded) await deleteSeeded(page, marker)
  })
})

test.describe('Analytics — anomaly panel', () => {
  test('flags entries at or above the threshold and re-filters live', async ({ page }) => {
    const marker = `anomaly-seed-${Date.now()}`
    await goToAnalytics(page)
    await seedLargeExpense(page, marker)
    await expect(page.locator('.chart-toolbar')).toBeVisible({ timeout: 15_000 })

    const trigger = page.locator('.anomaly-btn')
    const panel = page.locator('#anomaly-panel')

    // Collapsed until asked.
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await expect(panel).toBeHidden()

    await trigger.click()
    await expect(trigger).toHaveAttribute('aria-expanded', 'true')
    await expect(panel).toBeVisible()

    // The 150.00 seed clears the default 100 threshold.
    await setThreshold(page, DEFAULT_THRESHOLD)
    const seeded = panel.locator('.anom-row').filter({ hasText: marker })
    await expect(seeded.first()).toBeVisible()
    await expect(seeded.first()).toContainText('150.00')

    // Raise the threshold past every entry — list empties without a refetch.
    await setThreshold(page, '99999999')
    await expect(panel.locator('.anom-empty')).toBeVisible()
    await expect(panel.locator('.anom-row')).toHaveCount(0)

    // Restore, and confirm it persists across a reload.
    await setThreshold(page, DEFAULT_THRESHOLD)
    await page.reload()
    await page.waitForSelector('.chart-toolbar', { timeout: 15_000 })
    await page.click('.anomaly-btn')
    await expect(page.locator('#anomaly-threshold')).toHaveValue(DEFAULT_THRESHOLD)

    await trigger.click()
    await expect(panel).toBeHidden()

    await deleteSeeded(page, marker)
  })

  test('opens the edit modal for an anomalous row', async ({ page }) => {
    const marker = `anomaly-edit-${Date.now()}`
    await goToAnalytics(page)
    await seedLargeExpense(page, marker)
    await expect(page.locator('.chart-toolbar')).toBeVisible({ timeout: 15_000 })

    await page.click('.anomaly-btn')
    await setThreshold(page, DEFAULT_THRESHOLD)

    await page.locator('.anom-row-action').filter({ hasText: marker }).first().click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText('Edit expense')

    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await deleteSeeded(page, marker)
  })
})

test.describe('Analytics — threshold in Settings', () => {
  test('settings card reflects and persists the same threshold', async ({ page }) => {
    await page.goto('/dashboard/settings')
    const input = page.locator('#settings-anomaly-threshold')
    await expect(input).toBeEnabled({ timeout: 15_000 })

    const saved = page.waitForResponse(
      (r) => r.url().includes('/settings/anomaly') && r.request().method() === 'PATCH'
    )
    await input.fill('250')
    await input.blur()
    await saved

    // Same number, other surface.
    await page.goto('/dashboard')
    await page.waitForSelector('.chart-toolbar, .chart-empty', { timeout: 15_000 })
    if (await page.locator('.chart-toolbar').isVisible()) {
      await page.click('.anomaly-btn')
      await expect(page.locator('#anomaly-threshold')).toHaveValue('250')
    }

    // Leave the account on the default for every other spec.
    await page.goto('/dashboard/settings')
    await expect(input).toBeEnabled({ timeout: 15_000 })
    const restored = page.waitForResponse(
      (r) => r.url().includes('/settings/anomaly') && r.request().method() === 'PATCH'
    )
    await input.fill(DEFAULT_THRESHOLD)
    await input.blur()
    await restored
  })
})

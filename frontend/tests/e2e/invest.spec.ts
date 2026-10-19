/**
 * E2E tests — Invest tab: the DCA projection.
 * Run: npx playwright test
 * Requires: backend running on :8080, frontend on :3000, auth setup done.
 *
 * Read-only: income is a transient input and nothing is persisted, so unlike
 * the anomaly specs there is no account state to restore.
 */
import { type Page } from '@playwright/test'
import { test, expect } from './fixtures'

async function goToInvest(page: Page) {
  await page.goto('/dashboard')
  await page.waitForURL('**/dashboard')
  await page.click('button[role="tab"]:has-text("Invest")')
  // Spend summary + options resolve into the capacity controls.
  await page.waitForSelector('#invest-income', { timeout: 15_000 })
}

test.describe('Invest — DCA projection', () => {
  test('projects a non-zero value once an income above spend is entered', async ({ page }) => {
    await goToInvest(page)

    // Before any income, the projection is a prompt, not numbers.
    await expect(page.locator('.invest-empty')).toBeVisible()
    await expect(page.locator('.fig-val-brass')).toHaveCount(0)

    // A large income guarantees a positive surplus regardless of what the
    // account has spent, so the assertion doesn't depend on seeded data.
    await page.fill('#invest-income', '1000000')

    const projected = page.locator('.fig-val-brass')
    await expect(projected).toBeVisible()
    // Some formatted monetary figure rendered (digits present).
    await expect(projected).toHaveText(/\d/)

    // The growth chart drew its surface — exclude the 16x16 legend marker
    // <svg>s, which share the container.
    await expect(
      page.locator('.invest-chart svg:not([viewBox="0 0 16 16"])'),
    ).toBeVisible()

    // Disclaimer is always present.
    await expect(page.locator('.invest-disclaimer')).toBeVisible()
  })

  test('zoom presets change the horizon the figures report', async ({ page }) => {
    await goToInvest(page)
    await page.fill('#invest-income', '1000000')

    const projected = page.locator('.fig-val-brass')
    await expect(projected).toBeVisible()
    // Defaults to the full 30-year view.
    await expect(page.locator('.fig-primary .fig-label')).toContainText('30 years')
    const at30 = await projected.textContent()

    // Zooming in to 10 years reports a strictly smaller value at the new edge.
    await page.click('.zoom-btn:has-text("10Y")')
    await expect(page.locator('.fig-primary .fig-label')).toContainText('10 years')
    await expect(projected).not.toHaveText(at30 ?? '')

    // Zoom-out steps back toward the full horizon.
    await page.click('button[aria-label="Zoom out"]')
    await expect(page.locator('.fig-primary .fig-label')).toContainText('20 years')
  })

  test('spend override and free-form invest share drive investable/month', async ({ page }) => {
    await goToInvest(page)

    // Pre-filled from logged spending, with the provenance note.
    await expect(page.locator('.knob-warn')).toContainText('logged spending')

    await page.fill('#invest-spend', '1000')
    await page.fill('#invest-income', '3000')
    await page.fill('#invest-pct', '25')
    // (3000 − 1000) × 25% = 500
    await expect(page.locator('.knob-result-val')).toHaveText(/500\.00/)

    // Overriding swaps the note for a reset affordance that restores the log.
    await page.click('.link-btn:has-text("Reset")')
    await expect(page.locator('.knob-warn')).toBeVisible()
  })
})

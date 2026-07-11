/**
 * E2E — Manage Categories modal (PR4).
 * Golden path: add → rename → delete a throwaway category, verify no
 * resurrection after the modal closes and reopens.
 */
import { test, expect } from './fixtures'

// Timestamp-suffixed names so successive runs don't collide with each other or
// with the seeded default categories (food/subs/etc).
const RUN_ID = Date.now().toString().slice(-8)
const NAME_A = `e2ecat${RUN_ID}`
const NAME_B = `renamed${RUN_ID}`

test.describe('Manage Categories modal', () => {
  test('add, rename, delete flow', async ({ page }) => {
    await page.goto('/dashboard')
    await page.waitForURL('**/dashboard')

    // Open modal
    await page.getByTestId('manage-categories-btn').click()
    await expect(page.getByRole('dialog', { name: 'Your Categories' })).toBeVisible()

    // Add
    await page.getByTestId('add-category-input').fill(NAME_A)
    await page.getByTestId('add-category-btn').click()
    await expect(page.getByTestId(`cat-name-${NAME_A}`)).toBeVisible({ timeout: 10_000 })

    // Rename
    await page.getByTestId(`rename-btn-${NAME_A}`).click()
    await page.getByTestId(`rename-input-${NAME_A}`).fill(NAME_B)
    await page.getByTestId(`rename-save-${NAME_A}`).click()
    await expect(page.getByTestId(`cat-name-${NAME_B}`)).toBeVisible({ timeout: 10_000 })
    await expect(page.getByTestId(`cat-name-${NAME_A}`)).toHaveCount(0)

    // Delete (with inline confirm)
    await page.getByTestId(`delete-btn-${NAME_B}`).click()
    await page.getByTestId(`delete-confirm-${NAME_B}`).click()
    await expect(page.getByTestId(`cat-name-${NAME_B}`)).toHaveCount(0, { timeout: 10_000 })

    // Close modal (Escape) — reopen and confirm no ghost row
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: 'Your Categories' })).toHaveCount(0)

    await page.getByTestId('manage-categories-btn').click()
    await expect(page.getByRole('dialog', { name: 'Your Categories' })).toBeVisible()
    await expect(page.getByTestId(`cat-name-${NAME_A}`)).toHaveCount(0)
    await expect(page.getByTestId(`cat-name-${NAME_B}`)).toHaveCount(0)
  })
})

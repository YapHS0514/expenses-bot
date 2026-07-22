/**
 * Stable per-category accent for the entries-table category dot.
 *
 * Deliberately a SEPARATE palette from `lib/chartColors`: the analytics pie
 * assigns colors by a category's *position* within the current view, whereas a
 * table dot needs a color tied to the category's *identity* so the same
 * category shows the same dot on every row, every render, every session.
 *
 * The currency-locked hues — SGD green (#22c55e) and MYR blue (#3b82f6) — are
 * intentionally excluded so a category dot can never be misread as a currency
 * signal. These are warm/jewel art-deco tones only: brass fittings, amber,
 * terracotta, dusty rose, violet, verdigris teal, bronze.
 */
export const CATEGORY_DOT_PALETTE = [
  '#c9942b', // brass
  '#e0b65c', // amber
  '#c0703f', // terracotta
  '#cf7d8a', // dusty rose
  '#a855f7', // violet
  '#5eead4', // verdigris teal
  '#b08d57', // bronze
] as const

/**
 * Deterministic category → dot color. Case-insensitive so "food" and "Food"
 * resolve to the same hue. Pure function of the name (no view state), which is
 * what keeps a category's dot stable wherever it appears.
 */
export function categoryColor(category: string): string {
  const key = category.trim().toLowerCase()
  let hash = 0
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) | 0
  }
  return CATEGORY_DOT_PALETTE[Math.abs(hash) % CATEGORY_DOT_PALETTE.length]
}

// Single source of truth for chart series colors.
//
// These mirror the design tokens in globals.css / DESIGN.md, but are declared
// as concrete hex values here rather than `var(--token)` because MUI X Charts
// renders series, legend, and tooltip in a portal *outside* the component's CSS
// cascade — CSS custom properties don't resolve there. Keep these in sync with
// the matching `:root` tokens (`--accent`, `--sgd`, `--myr`, `--chart-*`).
export const CHART_PALETTE = [
  '#c9942b', // --accent          brass — first/most-significant slice
  '#22c55e', // --sgd             currency green
  '#3b82f6', // --myr             currency blue
  '#a855f7', // --chart-violet    complementary violet
  '#e0b65c', // --chart-brass-light  lightened accent
  '#5eead4', // --chart-teal      complementary teal
] as const

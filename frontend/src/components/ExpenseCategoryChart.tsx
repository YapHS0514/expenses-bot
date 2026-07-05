'use client'

import { useState, useEffect, useMemo } from 'react'
import { PieChart } from '@mui/x-charts/PieChart'
import { ThemeProvider, createTheme } from '@mui/material/styles'
import { api } from '@/lib/api'
import { formatAmount } from '@/lib/utils'
import type { Currency, Expense } from '@/types/expense'

// Base palette pulled from the design system's CSS custom properties, plus a
// few generated complementary tones (desaturated/lightened variants of the
// accent) so charts with more categories than base colors still read clearly.
// Resolved to concrete hex values (not `var(...)`) since MUI X Charts reads
// series colors outside the component's own CSS cascade (e.g. in the legend/tooltip portal).
const BASE_COLORS = [
  '#c9942b', // --accent
  '#22c55e', // --sgd
  '#3b82f6', // --myr
  '#a855f7', // complementary violet
  '#e0b65c', // lightened accent
  '#5eead4', // complementary teal
]

// Scoped dark theme so MUI's tooltip/legend match "THE LEDGER" design system
// instead of Material's default light palette.
const chartTheme = createTheme({
  palette: {
    mode: 'dark',
    background: { paper: '#161616' },
    text: { primary: '#e5e1d8', secondary: '#888888' },
    divider: '#1e1e1e',
  },
  typography: {
    fontFamily: 'inherit',
  },
})

interface CategorySlice {
  category: string
  amount: number
  percentage: number
}

// Fetches up to 500 of the most recent entries for the selected currency and
// aggregates client-side. Sufficient at personal scale; if entry counts grow
// into the thousands a dedicated aggregation endpoint would be more efficient.
const FETCH_LIMIT = 500

const PIE_SERIES_ID = 'category-breakdown'

function getMonthStart(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`
}

function getToday(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export default function ExpenseCategoryChart() {
  const [currency, setCurrency] = useState<Currency>('SGD')
  const [dateFrom, setDateFrom] = useState(getMonthStart)
  const [dateTo, setDateTo] = useState(getToday)
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [activeIndex, setActiveIndex] = useState<number | null>(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setError('')
      try {
        const data = await api.expenses.list({
          currency,
          limit: FETCH_LIMIT,
          from_date: dateFrom || undefined,
          to_date: dateTo || undefined,
        })
        if (!cancelled) setExpenses(data.items)
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load analytics')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [currency, dateFrom, dateTo])

  const slices = useMemo<CategorySlice[]>(() => {
    if (expenses.length === 0) return []
    const totals = new Map<string, number>()
    let grandTotal = 0
    for (const e of expenses) {
      totals.set(e.category, (totals.get(e.category) ?? 0) + e.amount)
      grandTotal += e.amount
    }
    return [...totals.entries()]
      .map(([category, amount]) => ({
        category,
        amount,
        percentage: grandTotal > 0 ? (amount / grandTotal) * 100 : 0,
      }))
      .sort((a, b) => b.amount - a.amount)
  }, [expenses])

  const pieData = useMemo(
    () =>
      slices.map((slice, i) => ({
        id: slice.category,
        value: slice.amount,
        label: slice.category.toUpperCase(),
        color: BASE_COLORS[i % BASE_COLORS.length],
      })),
    [slices]
  )

  const stats = useMemo(() => {
    const totalSpent = expenses.reduce((sum, e) => sum + e.amount, 0)
    const entryCount = expenses.length
    const topCategory = slices[0]?.category ?? '—'
    // created_at is UTC ISO; compare as local calendar day so a 11pm-local
    // entry doesn't get counted as "yesterday" (or next day) under UTC.
    const today = getToday()
    const spentToday = expenses.reduce((sum, e) => {
      const d = new Date(e.created_at)
      const local = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      return local === today ? sum + e.amount : sum
    }, 0)
    return { totalSpent, entryCount, topCategory, spentToday }
  }, [expenses, slices])

  // Reset hover state whenever the underlying data changes so a stale slice
  // index can't point at a category that no longer exists.
  useEffect(() => {
    setActiveIndex(null)
  }, [slices])

  const activeSlice = activeIndex !== null ? slices[activeIndex] : null

  const isDefaultRange = dateFrom === getMonthStart() && dateTo === getToday()

  return (
    <div className="chart-panel">
      <div className="chart-toolbar">
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          className="filter-date"
          aria-label="Analytics from date"
        />
        <span className="filter-date-sep">–</span>
        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          className="filter-date"
          aria-label="Analytics to date"
        />
        {!isDefaultRange && (
          <button
            onClick={() => { setDateFrom(getMonthStart()); setDateTo(getToday()) }}
            className="chart-reset-btn"
          >
            This month
          </button>
        )}

        <div className="currency-toggle-chart">
          {(['SGD', 'MYR'] as Currency[]).map((cur) => (
            <button
              key={cur}
              onClick={() => setCurrency(cur)}
              className={`cur-btn-chart${currency === cur ? ' cur-active-chart' : ''}`}
            >
              {cur}
            </button>
          ))}
        </div>
      </div>

      {!loading && expenses.length > 0 && (
        <div className="chart-summary">
          <span className="summary-item">
            <span className="summary-n">{formatAmount(stats.totalSpent, currency)}</span> total spent
          </span>
          <span className="summary-item">
            <span className="summary-n">{stats.entryCount}</span> entries
          </span>
          <span className="summary-item">
            <span className="summary-n">{stats.topCategory.toUpperCase()}</span> top category
          </span>
          <span className="summary-item">
            <span className="summary-n">{formatAmount(stats.spentToday, currency)}</span> spent today
          </span>
        </div>
      )}

      {error && <div className="chart-error">{error}</div>}

      {loading ? (
        <div className="chart-loading">
          <span className="loading-pulse">Loading…</span>
        </div>
      ) : slices.length === 0 ? (
        <div className="chart-empty">No {currency} expenses to analyze yet.</div>
      ) : (
        <div className="chart-body">
          <div className="chart-stage">
            <ThemeProvider theme={chartTheme}>
              <PieChart
                series={[
                  {
                    id: PIE_SERIES_ID,
                    data: pieData,
                    innerRadius: 70,
                    outerRadius: 120,
                    paddingAngle: 2,
                    cornerRadius: 3,
                    highlightScope: { fade: 'global', highlight: 'item' },
                    faded: { innerRadius: 70, additionalRadius: -24, color: '#2a2a2a' },
                    valueFormatter: (item) => formatAmount(item.value, currency),
                  },
                ]}
                height={360}
                hideLegend
                highlightedItem={
                  activeIndex !== null ? { type: 'pie', seriesId: PIE_SERIES_ID, dataIndex: activeIndex } : null
                }
                onHighlightChange={(item) =>
                  setActiveIndex(item && item.seriesId === PIE_SERIES_ID ? item.dataIndex ?? null : null)
                }
              />
            </ThemeProvider>

            <div className="chart-center">
              {activeSlice ? (
                <>
                  <span className="center-cat">{activeSlice.category.toUpperCase()}</span>
                  <span className="center-amt">{formatAmount(activeSlice.amount, currency)}</span>
                  <span className="center-pct">{activeSlice.percentage.toFixed(1)}% of total</span>
                </>
              ) : (
                <>
                  <span className="center-cat">Total</span>
                  <span className="center-amt">{formatAmount(stats.totalSpent, currency)}</span>
                  <span className="center-pct">{slices.length} categories</span>
                </>
              )}
            </div>
          </div>

          <ul className="chart-breakdown">
            {slices.map((slice, i) => (
              <li
                key={slice.category}
                className={`breakdown-row${activeIndex === i ? ' breakdown-active' : ''}`}
                onMouseEnter={() => setActiveIndex(i)}
                onMouseLeave={() => setActiveIndex(null)}
              >
                <span className="breakdown-dot" style={{ background: BASE_COLORS[i % BASE_COLORS.length] }} />
                <span className="breakdown-cat">{slice.category.toUpperCase()}</span>
                <span className="breakdown-amount">{formatAmount(slice.amount, currency)}</span>
                <span className="breakdown-pct">{slice.percentage.toFixed(1)}%</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <style>{`
        .chart-panel {
          padding-bottom: 1rem;
        }

        .chart-toolbar {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 0.75rem;
          margin-bottom: 1.25rem;
        }

        .filter-date {
          width: auto;
          padding: 0.4375rem 0.75rem;
          font-size: 0.8125rem;
          background: var(--surface);
          color: var(--text-2);
          border: 1px solid var(--border);
          border-radius: 4px;
          color-scheme: dark;
        }

        .filter-date-sep {
          color: var(--text-3);
          font-size: 0.875rem;
        }

        .chart-reset-btn {
          padding: 0.4375rem 0.75rem;
          font-size: 0.75rem;
          font-weight: 500;
          color: var(--text-3);
          background: transparent;
          border: 1px solid var(--border);
          border-radius: 4px;
          cursor: pointer;
          transition: background 0.12s ease, color 0.12s ease;
        }

        .chart-reset-btn:hover {
          color: var(--text-1);
          background: var(--surface-2);
        }

        .currency-toggle-chart {
          display: flex;
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: 4px;
          overflow: hidden;
          margin-left: auto;
        }

        .cur-btn-chart {
          padding: 0.4375rem 0.875rem;
          font-size: 0.75rem;
          font-weight: 500;
          letter-spacing: 0.04em;
          color: var(--text-2);
          background: transparent;
          border: none;
          cursor: pointer;
          transition: background 0.12s ease, color 0.12s ease;
        }

        .cur-btn-chart:hover {
          background: var(--surface-2);
          color: var(--text-1);
        }

        .cur-active-chart {
          background: var(--accent-dim) !important;
          color: var(--accent) !important;
        }

        .chart-summary {
          display: flex;
          flex-wrap: wrap;
          gap: 1.5rem;
          align-items: center;
          margin-bottom: 1.5rem;
          padding: 0.875rem 1.125rem;
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: 6px;
        }

        .chart-summary .summary-item {
          font-size: 0.75rem;
          color: var(--text-3);
          letter-spacing: 0.03em;
        }

        .chart-summary .summary-n {
          font-family: var(--font-jetbrains), monospace;
          font-size: 0.9375rem;
          font-weight: 600;
          color: var(--accent);
          margin-right: 0.25rem;
        }

        .chart-error {
          color: var(--red);
          font-size: 0.875rem;
          padding: 0.75rem 1rem;
          background: var(--red-dim);
          border-radius: 4px;
          margin-bottom: 1rem;
        }

        .chart-loading,
        .chart-empty {
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 4rem;
          color: var(--text-3);
          font-size: 0.875rem;
        }

        .loading-pulse {
          animation: pulse 1.4s ease-in-out infinite;
        }

        @keyframes pulse {
          0%, 100% { opacity: 0.4; }
          50% { opacity: 1; }
        }

        .chart-body {
          display: grid;
          grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
          gap: 1.5rem;
          align-items: center;
        }

        @media (max-width: 800px) {
          .chart-body {
            grid-template-columns: 1fr;
          }
        }

        .chart-stage {
          position: relative;
          display: flex;
          justify-content: center;
        }

        .chart-center {
          position: absolute;
          top: 50%;
          left: 50%;
          transform: translate(-50%, -50%) rotateX(-28deg);
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 0.1875rem;
          text-align: center;
          pointer-events: none;
        }

        .center-cat {
          font-size: 0.6875rem;
          letter-spacing: 0.08em;
          color: var(--text-3);
        }

        .center-amt {
          font-family: var(--font-jetbrains), monospace;
          font-size: 1.25rem;
          font-weight: 600;
          color: var(--text-1);
        }

        .center-pct {
          font-size: 0.6875rem;
          color: var(--text-3);
        }

        .chart-breakdown {
          list-style: none;
          margin: 0;
          padding: 0;
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
        }

        .breakdown-row {
          display: flex;
          align-items: center;
          gap: 0.625rem;
          padding: 0.5rem 0.75rem;
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: 4px;
          font-size: 0.8125rem;
          cursor: pointer;
          transition: background 0.12s ease, border-color 0.12s ease;
        }

        .breakdown-active {
          background: var(--surface-2);
          border-color: var(--accent);
        }

        .breakdown-dot {
          width: 0.625rem;
          height: 0.625rem;
          border-radius: 50%;
          flex-shrink: 0;
        }

        .breakdown-cat {
          color: var(--text-2);
          letter-spacing: 0.03em;
          flex: 1;
        }

        .breakdown-amount {
          font-family: var(--font-jetbrains), monospace;
          color: var(--text-1);
        }

        .breakdown-pct {
          font-family: var(--font-jetbrains), monospace;
          color: var(--text-3);
          min-width: 3.25rem;
          text-align: right;
        }
      `}</style>
    </div>
  )
}

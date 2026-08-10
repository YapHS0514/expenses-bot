'use client'

import { useState, useEffect, useMemo } from 'react'
import { PieChart } from '@mui/x-charts/PieChart'
import { LineChart } from '@mui/x-charts/LineChart'
import { ThemeProvider, createTheme } from '@mui/material/styles'
import { api } from '@/lib/api'
import { formatAmount, formatDate } from '@/lib/utils'
import { CHART_PALETTE } from '@/lib/chartColors'
import { subscribeExpensesChanged } from '@/lib/expensesBus'
import { useAnomalyThreshold } from '@/lib/useAnomalyThreshold'
import type { Currency, Expense } from '@/types/expense'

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

// Past this many points the per-day dots crowd into a solid band, so the line
// is drawn bare.
const MARK_LIMIT = 31

/** Local calendar day as YYYY-MM-DD. `created_at` is UTC, so every bucketing
 *  decision has to go through this — an 11pm-local entry is "yesterday" in UTC
 *  and would land on the wrong day (or outside the range entirely). */
function toLocalDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function getToday(): string {
  return toLocalDay(new Date())
}

/** Parse YYYY-MM-DD as a *local* midnight. `new Date('2026-08-01')` parses as
 *  UTC and shifts the day backwards in negative-offset zones. */
function parseLocalDay(day: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  if (!m) return null
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
}

interface Props {
  fromDate: string
  toDate: string
  currency: Currency
  /** Opens the dashboard's edit modal for an anomalous row. Optional so the
   *  chart still renders standalone. */
  onEditExpense?: (id: string) => void
}

export default function ExpenseCategoryChart({ fromDate, toDate, currency, onEditExpense }: Props) {
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const [chartView, setChartView] = useState<'pie' | 'line'>('pie')
  const [anomalyOpen, setAnomalyOpen] = useState(false)
  const anomalyThreshold = useAnomalyThreshold()

  useEffect(() => {
    let cancelled = false
    async function load({ silent }: { silent?: boolean } = {}) {
      // A bus-triggered refetch keeps the current chart on screen instead of
      // blanking it to the loading pulse — the data is already close to right.
      if (!silent) setLoading(true)
      setError('')
      try {
        const data = await api.expenses.list({
          currency,
          limit: FETCH_LIMIT,
          from_date: fromDate || undefined,
          to_date: toDate || undefined,
        })
        if (!cancelled) setExpenses(data.items)
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load analytics')
      } finally {
        if (!cancelled && !silent) setLoading(false)
      }
    }
    load()
    // Add/edit/delete happen in modals over this same page, so without this the
    // chart — and the anomaly scan reading the same rows — would keep showing
    // pre-mutation totals until the scope changed.
    const unsubscribe = subscribeExpensesChanged(() => load({ silent: true }))
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [currency, fromDate, toDate])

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
        color: CHART_PALETTE[i % CHART_PALETTE.length],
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
    const spentToday = expenses.reduce(
      (sum, e) => (toLocalDay(new Date(e.created_at)) === today ? sum + e.amount : sum),
      0
    )
    return { totalSpent, entryCount, topCategory, spentToday }
  }, [expenses, slices])

  // Cumulative running total, one point per calendar day across the filtered
  // range. Days with no spending carry the previous total forward (flat), so
  // the line only ever climbs — the shape reads as pace, not as daily volume.
  const lineSeries = useMemo(() => {
    if (expenses.length === 0) return { days: [] as Date[], totals: [] as number[] }

    const perDay = new Map<string, number>()
    for (const e of expenses) {
      const day = toLocalDay(new Date(e.created_at))
      perDay.set(day, (perDay.get(day) ?? 0) + e.amount)
    }

    // Prefer the picker's range so the axis matches the scope the user chose;
    // fall back to the data's own span when either end is unset.
    const dayKeys = [...perDay.keys()].sort()
    const start = parseLocalDay(fromDate) ?? parseLocalDay(dayKeys[0])
    const end = parseLocalDay(toDate) ?? parseLocalDay(dayKeys[dayKeys.length - 1])
    if (!start || !end || start > end) return { days: [], totals: [] }

    // The backend filters on raw UTC timestamps against a bare date, so a row
    // near midnight can land one local day outside the picked range. Clamp
    // those into the edge bucket rather than dropping them — that keeps the
    // line's final value equal to the "total spent" figure in the summary.
    const startKey = toLocalDay(start)
    const endKey = toLocalDay(end)
    const clamped = new Map<string, number>()
    for (const [day, amount] of perDay) {
      const key = day < startKey ? startKey : day > endKey ? endKey : day
      clamped.set(key, (clamped.get(key) ?? 0) + amount)
    }

    const days: Date[] = []
    const totals: number[] = []
    let running = 0
    for (const cursor = new Date(start); cursor <= end; cursor.setDate(cursor.getDate() + 1)) {
      running += clamped.get(toLocalDay(cursor)) ?? 0
      days.push(new Date(cursor))
      // Re-round each step: summing floats across ~30 days otherwise surfaces
      // as 1234.5600000000002 in the tooltip.
      totals.push(Math.round(running * 100) / 100)
    }
    return { days, totals }
  }, [expenses, fromDate, toDate])

  // The whole "anomaly detection" — a filter over rows already in memory. No
  // request, no artificial delay; the panel's reveal is the only transition.
  const anomalies = useMemo(
    () =>
      expenses
        .filter((e) => e.amount >= anomalyThreshold.threshold)
        .sort((a, b) => b.amount - a.amount),
    [expenses, anomalyThreshold.threshold]
  )

  // Reset hover state whenever the underlying data changes so a stale slice
  // index can't point at a category that no longer exists.
  useEffect(() => {
    setActiveIndex(null)
  }, [slices])

  const activeSlice = activeIndex !== null ? slices[activeIndex] : null

  return (
    <div className="chart-panel">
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

      {!loading && expenses.length > 0 && (
        <div className="chart-toolbar">
          <div className="view-toggle" role="group" aria-label="Chart type">
            {([
              ['pie', 'Breakdown'],
              ['line', 'Over time'],
            ] as const).map(([view, label]) => (
              <button
                key={view}
                type="button"
                onClick={() => setChartView(view)}
                aria-pressed={chartView === view}
                className={`view-btn${chartView === view ? ' view-active' : ''}`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className={`anomaly-btn${anomalyOpen ? ' anomaly-open' : ''}`}
            onClick={() => setAnomalyOpen((v) => !v)}
            aria-expanded={anomalyOpen}
            aria-controls="anomaly-panel"
            aria-label="Find anomalies"
            title="Find anomalies"
          >
            <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true" focusable="false">
              <circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" strokeWidth="1.25" />
              <path d="M8 4.5v4" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
              <circle cx="8" cy="11.25" r="0.8" fill="currentColor" />
            </svg>
          </button>
        </div>
      )}

      {loading ? (
        <div className="chart-loading">
          <span className="loading-pulse">Loading…</span>
        </div>
      ) : slices.length === 0 ? (
        <div className="chart-empty">No {currency} expenses to analyze yet.</div>
      ) : chartView === 'line' ? (
        <div className="chart-line">
          <ThemeProvider theme={chartTheme}>
            <LineChart
              height={360}
              xAxis={[
                {
                  data: lineSeries.days,
                  scaleType: 'time',
                  valueFormatter: (d: Date) =>
                    d.toLocaleDateString('en-SG', { day: '2-digit', month: 'short' }),
                },
              ]}
              yAxis={[{ width: 72, valueFormatter: (v: number) => formatAmount(v, currency) }]}
              series={[
                {
                  data: lineSeries.totals,
                  color: CHART_PALETTE[0],
                  curve: 'linear',
                  // Per-day dots turn into a solid band over a long range.
                  showMark: lineSeries.days.length <= MARK_LIMIT,
                  valueFormatter: (v: number | null) =>
                    v === null ? '' : `${formatAmount(v, currency)} cumulative`,
                },
              ]}
              grid={{ horizontal: true }}
              hideLegend
            />
          </ThemeProvider>
        </div>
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
                <span className="breakdown-dot" style={{ background: CHART_PALETTE[i % CHART_PALETTE.length] }} />
                <span className="breakdown-cat">{slice.category.toUpperCase()}</span>
                <span className="breakdown-amount">{formatAmount(slice.amount, currency)}</span>
                <span className="breakdown-pct">{slice.percentage.toFixed(1)}%</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Rendered in both views and kept in the DOM while collapsed so the
          trigger's aria-controls always resolves to a real element. */}
      <section
        id="anomaly-panel"
        className="anom-panel"
        hidden={!anomalyOpen || loading || expenses.length === 0}
        aria-label="Unusually large expenses"
      >
        <div className="anom-head">
          <label htmlFor="anomaly-threshold" className="anom-label">
            Above
          </label>
          <input
            id="anomaly-threshold"
            className="anom-input"
            type="number"
            inputMode="decimal"
            min="0.01"
            step="0.01"
            value={anomalyThreshold.draft}
            onChange={(e) => anomalyThreshold.setDraft(e.target.value)}
            onBlur={anomalyThreshold.commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                anomalyThreshold.commit()
              }
            }}
          />
          <span className="anom-cur">{currency}</span>
          <span className="anom-count" role="status">
            {anomalies.length} {anomalies.length === 1 ? 'entry' : 'entries'}
          </span>
        </div>

        {anomalyThreshold.error && (
          <p className="anom-error" role="alert">
            {anomalyThreshold.error}
          </p>
        )}

        {anomalies.length === 0 ? (
          <p className="anom-empty">
            Nothing at or above {formatAmount(anomalyThreshold.threshold, currency)} in this range.
          </p>
        ) : (
          <ul className="anom-list">
            {anomalies.map((e) => {
              const row = (
                <>
                  <span className="anom-date">{formatDate(e.created_at)}</span>
                  <span className="anom-cat">{e.category.toUpperCase()}</span>
                  <span className="anom-desc">{e.description || '—'}</span>
                  <span className="anom-amount">{formatAmount(e.amount, e.currency)}</span>
                </>
              )
              return (
                <li key={e.id}>
                  {onEditExpense ? (
                    <button
                      type="button"
                      className="anom-row anom-row-action"
                      onClick={() => onEditExpense(e.id)}
                      aria-label={`Edit ${e.category} expense of ${formatAmount(e.amount, e.currency)}`}
                    >
                      {row}
                    </button>
                  ) : (
                    <div className="anom-row">{row}</div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <style>{`
        .chart-panel {
          padding-bottom: 1rem;
        }

        /* Mobile: a tidy 2×2 grid so all four stats share consistent left edges
           and vertical alignment instead of a ragged flex-wrap. Reverts to a
           single inline row at a wider breakpoint (see below). */
        .chart-summary {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 0.75rem 1.5rem;
          margin-bottom: 1.5rem;
          padding: 0.875rem 1.125rem;
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: 6px;
        }

        @media (min-width: 560px) {
          .chart-summary {
            display: flex;
            flex-wrap: wrap;
            gap: 1.5rem;
            align-items: center;
          }
        }

        .chart-summary .summary-item {
          font-size: 0.75rem;
          color: var(--text-2);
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
          color: var(--text-2);
          font-size: 0.875rem;
        }

        .loading-pulse {
          animation: pulse 1.4s ease-in-out infinite;
        }

        @keyframes pulse {
          0%, 100% { opacity: 0.4; }
          50% { opacity: 1; }
        }

        /* Reduced motion: no perpetual pulse — hold the label fully legible. */
        @media (prefers-reduced-motion: reduce) {
          .loading-pulse { animation: none; opacity: 1; }
        }

        /* Toolbar: view switch left, anomaly mark right. Sits between the
           summary strip and the chart so both views share one control row. */
        .chart-toolbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 0.75rem;
          margin-bottom: 1rem;
        }

        .view-toggle {
          display: flex;
          border: 1px solid var(--border);
          border-radius: 4px;
          overflow: hidden;
        }

        /* Deliberately quieter than the tab switcher and currency toggle above
           it: the active state is a tonal lift plus weight, not brass fill, so
           this third selection control doesn't compete for the brass budget. */
        .view-btn {
          padding: 0.375rem 0.75rem;
          background: transparent;
          border: none;
          color: var(--text-2);
          font-family: inherit;
          font-size: 0.6875rem;
          letter-spacing: 0.04em;
          text-transform: uppercase;
          cursor: pointer;
          transition: background 0.12s ease, color 0.12s ease;
        }

        .view-btn + .view-btn {
          border-left: 1px solid var(--border);
        }

        .view-btn:hover {
          color: var(--text-1);
        }

        .view-active,
        .view-active:hover {
          background: var(--surface-2);
          color: var(--text-1);
          font-weight: 600;
        }

        .anomaly-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 1.75rem;
          height: 1.75rem;
          padding: 0;
          background: transparent;
          border: 1px solid var(--border);
          border-radius: 4px;
          color: var(--red);
          cursor: pointer;
          transition: background 0.12s ease, border-color 0.12s ease;
        }

        .anomaly-btn:hover,
        .anomaly-open {
          background: var(--red-dim);
          border-color: var(--red);
        }

        .chart-body {
          display: grid;
          grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
          gap: 1.5rem;
          align-items: center;
        }

        /* Line view drops the category breakdown and takes the full width —
           it answers "when", not "by what". */
        .chart-line {
          width: 100%;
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
          transform: translate(-50%, -50%);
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
          color: var(--text-2);
        }

        .center-amt {
          font-family: var(--font-jetbrains), monospace;
          font-size: 1.25rem;
          font-weight: 600;
          color: var(--text-1);
        }

        .center-pct {
          font-size: 0.6875rem;
          color: var(--text-2);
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
          color: var(--text-2);
          min-width: 3.25rem;
          text-align: right;
        }

        /* Anomaly panel. Neutral surface with a hairline border — red stays on
           the trigger mark alone, so a large purchase reads as noteworthy, not
           as an error. No side-stripe, no shadow. */
        .anom-panel {
          margin-top: 1.5rem;
          padding: 0.875rem 1.125rem 1rem;
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: 6px;
          animation: anom-in 0.18s ease-out;
        }

        @keyframes anom-in {
          from { opacity: 0; transform: translateY(-4px); }
          to   { opacity: 1; transform: none; }
        }

        @media (prefers-reduced-motion: reduce) {
          .anom-panel { animation: none; }
        }

        .anom-head {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 0.5rem;
          padding-bottom: 0.75rem;
          border-bottom: 1px solid var(--border);
        }

        .anom-label {
          font-size: 0.75rem;
          letter-spacing: 0.04em;
          color: var(--text-2);
        }

        .anom-input {
          width: 6rem;
          padding: 0.3125rem 0.5rem;
          background: var(--surface-2);
          border: 1px solid var(--border-light);
          border-radius: 4px;
          color: var(--text-1);
          font-family: var(--font-jetbrains), monospace;
          font-size: 0.8125rem;
          letter-spacing: 0.02em;
        }

        .anom-input:focus-visible {
          outline: 2px solid var(--accent);
          outline-offset: 1px;
        }

        .anom-cur {
          font-family: var(--font-jetbrains), monospace;
          font-size: 0.625rem;
          letter-spacing: 0.06em;
          color: var(--text-2);
        }

        .anom-count {
          margin-left: auto;
          font-family: var(--font-jetbrains), monospace;
          font-size: 0.6875rem;
          color: var(--text-2);
        }

        .anom-error {
          margin: 0.75rem 0 0;
          font-size: 0.75rem;
          color: var(--red);
        }

        .anom-empty {
          margin: 0.875rem 0 0;
          font-size: 0.8125rem;
          color: var(--text-2);
        }

        .anom-list {
          list-style: none;
          margin: 0.5rem 0 0;
          padding: 0;
        }

        .anom-row {
          display: grid;
          grid-template-columns: 5.5rem minmax(0, auto) minmax(0, 1fr) auto;
          align-items: baseline;
          gap: 0.75rem;
          width: 100%;
          padding: 0.5rem 0.25rem;
          background: transparent;
          border: none;
          border-bottom: 1px solid var(--border);
          font-family: inherit;
          font-size: 0.8125rem;
          text-align: left;
        }

        .anom-list li:last-child .anom-row {
          border-bottom: none;
        }

        .anom-row-action {
          cursor: pointer;
          transition: background 0.12s ease;
        }

        .anom-row-action:hover {
          background: var(--surface-2);
        }

        .anom-row-action:focus-visible {
          outline: 2px solid var(--accent);
          outline-offset: -2px;
        }

        .anom-date {
          font-family: var(--font-jetbrains), monospace;
          font-size: 0.6875rem;
          color: var(--text-2);
        }

        .anom-cat {
          font-size: 0.6875rem;
          letter-spacing: 0.04em;
          color: var(--text-2);
        }

        .anom-desc {
          color: var(--text-2);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .anom-amount {
          font-family: var(--font-jetbrains), monospace;
          font-size: 0.9375rem;
          font-weight: 600;
          color: var(--text-1);
          text-align: right;
        }

        /* 375px: the description is the first thing to go — date, category and
           amount are what identify the entry. */
        @media (max-width: 520px) {
          .anom-row {
            grid-template-columns: 5.5rem minmax(0, 1fr) auto;
          }

          .anom-desc {
            display: none;
          }
        }
      `}</style>
    </div>
  )
}

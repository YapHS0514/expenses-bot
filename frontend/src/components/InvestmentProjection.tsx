'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { LineChart } from '@mui/x-charts/LineChart'
import { ThemeProvider, createTheme } from '@mui/material/styles'
import { api } from '@/lib/api'
import { formatAmount } from '@/lib/utils'
import { CHART_PALETTE } from '@/lib/chartColors'
import { computeInvestable, projectDCA } from '@/lib/investmentProjection'
import type { InvestmentOption, SpendSummary } from '@/types/analytics'
import type { Currency } from '@/types/expense'

const chartTheme = createTheme({
  palette: {
    mode: 'dark',
    background: { paper: '#161616' },
    text: { primary: '#e5e1d8', secondary: '#888888' },
    divider: '#1e1e1e',
  },
  typography: { fontFamily: 'inherit' },
})

// The projection is always generated for the full horizon; zooming only
// changes which window of it the chart shows.
const HORIZON_YEARS = 30
const TOTAL_MONTHS = HORIZON_YEARS * 12
const MIN_SPAN_MONTHS = 12
const ZOOM_PRESETS = [1, 5, 10, 20, 30] as const
const WHEEL_ZOOM_FACTOR = 1.15
const BUTTON_ZOOM_FACTOR = 2
// Mirrors the y-axis width below — used to map pointer x onto the plot area.
const Y_AXIS_WIDTH = 64
const TICK_STEPS = [1, 2, 3, 6, 12, 24, 36, 60] as const
const MAX_TICKS = 8

const DEFAULT_INVEST_PCT = '70'
const THIN_DATA_MONTHS = 3

interface View {
  start: number
  end: number
}

const FULL_VIEW: View = { start: 0, end: TOTAL_MONTHS }

/** Clamp a window to whole months inside [0, TOTAL_MONTHS] with a minimum span. */
function clampView(start: number, span: number): View {
  const s = Math.round(Math.min(TOTAL_MONTHS, Math.max(MIN_SPAN_MONTHS, span)))
  const st = Math.round(Math.min(TOTAL_MONTHS - s, Math.max(0, start)))
  return { start: st, end: st + s }
}

/** Zoom by `factor` (>1 = out) keeping the point at `anchor` (0–1) fixed. */
function zoomView(v: View, factor: number, anchor = 0.5): View {
  const span = v.end - v.start
  let next = span * factor
  // Guarantee progress at small spans where rounding would swallow the step.
  if (factor > 1) next = Math.max(next, span + 1)
  else next = Math.min(next, span - 1)
  return clampView(v.start + (span - next) * anchor, next)
}

/** "Yr 5" on whole years, "2y 6m" / "6m" in between. */
function monthLabel(m: number): string {
  if (m % 12 === 0) return `Yr ${m / 12}`
  const y = Math.floor(m / 12)
  return y === 0 ? `${m % 12}m` : `${y}y ${m % 12}m`
}

/** "10 years", "1 year", "2 years 6 months". */
function horizonLabel(m: number): string {
  const y = Math.floor(m / 12)
  const mo = m % 12
  const parts: string[] = []
  if (y) parts.push(`${y} year${y === 1 ? '' : 's'}`)
  if (mo) parts.push(`${mo} month${mo === 1 ? '' : 's'}`)
  return parts.join(' ') || '0 months'
}

/** Axis-only compact money: $12k, $1.2M. Full figures stay in formatAmount. */
function compactAmount(v: number, currency: string): string {
  const sym = currency === 'SGD' ? '$' : 'RM '
  const abs = Math.abs(v)
  const trim = (s: string) => s.replace(/\.0$/, '')
  if (abs >= 1e6) return `${sym}${trim((v / 1e6).toFixed(1))}M`
  if (abs >= 1e4) return `${sym}${(v / 1e3).toFixed(0)}k`
  if (abs >= 1e3) return `${sym}${trim((v / 1e3).toFixed(1))}k`
  return `${sym}${v.toFixed(0)}`
}

function ticksFor(v: View): number[] {
  const span = v.end - v.start
  const step = TICK_STEPS.find((s) => span / s <= MAX_TICKS) ?? 60
  const ticks: number[] = []
  for (let m = Math.ceil(v.start / step) * step; m <= v.end; m += step) ticks.push(m)
  return ticks
}

interface Props {
  currency: Currency
}

export default function InvestmentProjection({ currency }: Props) {
  const [summary, setSummary] = useState<SpendSummary | null>(null)
  const [options, setOptions] = useState<InvestmentOption[]>([])
  const [disclaimer, setDisclaimer] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // Transient scenario inputs — never persisted.
  const [income, setIncome] = useState('')
  // null = use the logged average; a string = the user's override.
  const [spendOverride, setSpendOverride] = useState<string | null>(null)
  const [investPct, setInvestPct] = useState(DEFAULT_INVEST_PCT)
  const [symbol, setSymbol] = useState('')
  const [view, setView] = useState<View>(FULL_VIEW)

  // Options don't depend on currency — fetch once.
  useEffect(() => {
    let cancelled = false
    api.analytics
      .investmentOptions()
      .then((res) => {
        if (cancelled) return
        setOptions(res.options)
        setDisclaimer(res.disclaimer)
        setSymbol((prev) => prev || res.options[0]?.symbol || '')
      })
      .catch(() => {
        if (!cancelled) setError('Could not load investment options.')
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Average monthly spend is scoped to the active currency, like every other
  // analytic — refetch when the toggle changes. An override was typed in the
  // old currency, so it no longer applies. Reset during render (not in the
  // effect) so the stale figures never paint.
  const [prevCurrency, setPrevCurrency] = useState(currency)
  if (prevCurrency !== currency) {
    setPrevCurrency(currency)
    setLoading(true)
    setError('')
    setSpendOverride(null)
  }

  useEffect(() => {
    let cancelled = false
    api.analytics
      .spendSummary(currency)
      .then((res) => {
        if (!cancelled) setSummary(res)
      })
      .catch(() => {
        if (!cancelled) setError('Could not load your spending summary.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [currency])

  const selected = useMemo(
    () => options.find((o) => o.symbol === symbol) ?? options[0],
    [options, symbol],
  )

  const loggedSpend = summary?.avg_monthly_spend ?? 0
  const spendValue = spendOverride ?? (loggedSpend ? loggedSpend.toFixed(2) : '')
  const spendNum = Math.max(0, Number.parseFloat(spendValue) || 0)
  const overridden =
    spendOverride !== null && Math.abs(spendNum - loggedSpend) >= 0.005

  const incomeNum = Math.max(0, Number.parseFloat(income) || 0)

  const pctParsed = Number.parseFloat(investPct)
  const pctValid = investPct === '' || (pctParsed >= 0 && pctParsed <= 100)
  const pctNum = Number.isFinite(pctParsed) ? Math.min(100, Math.max(0, pctParsed)) : 0

  const surplus = Math.max(0, incomeNum - spendNum)
  const investable = useMemo(
    () => computeInvestable({ income: incomeNum, avgSpend: spendNum, investPct: pctNum / 100 }),
    [incomeNum, spendNum, pctNum],
  )

  const projection = useMemo(() => {
    if (!selected || investable <= 0) return null
    return projectDCA({
      monthlyContribution: investable,
      annualReturn: selected.assumed_annual_return,
      years: HORIZON_YEARS,
    })
  }, [selected, investable])

  const visible = useMemo(
    () => projection?.series.slice(view.start, view.end + 1) ?? [],
    [projection, view],
  )
  const atEnd = projection?.series[view.end]

  const thinData =
    summary !== null &&
    summary.months_observed > 0 &&
    summary.months_observed < THIN_DATA_MONTHS
  const noHistory = summary !== null && summary.months_observed === 0
  const incomeEntered = incomeNum > 0
  const noSurplus = incomeEntered && investable <= 0

  // ── Zoom / pan ──
  const viewRef = useRef(view)
  useEffect(() => {
    viewRef.current = view
  }, [view])
  const chartRef = useRef<HTMLDivElement | null>(null)
  const drag = useRef<{ x: number; start: number; width: number } | null>(null)
  const [dragging, setDragging] = useState(false)

  const plotGeometry = useCallback(() => {
    const el = chartRef.current
    if (!el) return null
    const rect = el.getBoundingClientRect()
    return { left: rect.left + Y_AXIS_WIDTH, width: Math.max(1, rect.width - Y_AXIS_WIDTH) }
  }, [])

  // Native, non-passive listener so the wheel zooms instead of scrolling —
  // but only while there is room to zoom; at a limit the page scrolls as usual.
  const hasChart = projection !== null
  useEffect(() => {
    const el = chartRef.current
    if (!el || !hasChart) return
    const onWheel = (e: WheelEvent) => {
      const v = viewRef.current
      const span = v.end - v.start
      const zoomingOut = e.deltaY > 0
      if (zoomingOut ? span >= TOTAL_MONTHS : span <= MIN_SPAN_MONTHS) return
      e.preventDefault()
      const geo = plotGeometry()
      const anchor = geo ? Math.min(1, Math.max(0, (e.clientX - geo.left) / geo.width)) : 0.5
      setView(zoomView(v, zoomingOut ? WHEEL_ZOOM_FACTOR : 1 / WHEEL_ZOOM_FACTOR, anchor))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [hasChart, plotGeometry])

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || view.end - view.start >= TOTAL_MONTHS) return
    const geo = plotGeometry()
    if (!geo) return
    drag.current = { x: e.clientX, start: view.start, width: geo.width }
    e.currentTarget.setPointerCapture(e.pointerId)
    setDragging(true)
  }
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    const span = viewRef.current.end - viewRef.current.start
    setView(clampView(d.start - ((e.clientX - d.x) / d.width) * span, span))
  }
  const endDrag = () => {
    drag.current = null
    setDragging(false)
  }

  const span = view.end - view.start
  const ticks = useMemo(() => ticksFor(view), [view])

  return (
    <section className="invest" aria-label="Investment projection">
      <header className="invest-head">
        <h2 className="invest-title">How much could you invest?</h2>
        <p className="invest-sub">
          Set your numbers on the left — the {HORIZON_YEARS}-year projection updates as you
          type.
        </p>
      </header>

      {loading ? (
        <div className="invest-loading">
          <span className="loading-pulse">Loading…</span>
        </div>
      ) : error ? (
        <div className="invest-error" role="alert">
          {error}
        </div>
      ) : (
        <>
          <div className="invest-body">
            {/* ── Knobs ── */}
            <div className="invest-knobs">
              <div className="knob">
                <label htmlFor="invest-spend">Avg monthly spend ({currency})</label>
                <input
                  id="invest-spend"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  value={spendValue}
                  onChange={(e) => setSpendOverride(e.target.value)}
                  className="knob-input"
                />
                {overridden ? (
                  <p className="knob-note">
                    Using your override. Logged average is{' '}
                    <span className="mono">{formatAmount(loggedSpend, currency)}</span>.{' '}
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => setSpendOverride(null)}
                    >
                      Reset
                    </button>
                  </p>
                ) : (
                  <p className="knob-note knob-warn">
                    <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" focusable="false">
                      <circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" strokeWidth="1.25" />
                      <path d="M8 4.5v4" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
                      <circle cx="8" cy="11.25" r="0.8" fill="currentColor" />
                    </svg>
                    <span>
                      {noHistory
                        ? 'No spending logged on this app yet — enter your own estimate.'
                        : `Amount taken from your logged spending on this app (${summary?.months_observed} month${summary?.months_observed === 1 ? '' : 's'}${thinData ? ', rough estimate' : ''}). Edit to override.`}
                    </span>
                  </p>
                )}
              </div>

              <div className="knob">
                <label htmlFor="invest-income">Monthly income ({currency})</label>
                <input
                  id="invest-income"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="1"
                  placeholder="e.g. 4000"
                  value={income}
                  onChange={(e) => setIncome(e.target.value)}
                  className="knob-input"
                />
              </div>

              <div className="knob">
                <label htmlFor="invest-pct">Invest this share of surplus</label>
                <div className={`affix${pctValid ? '' : ' affix-invalid'}`}>
                  <input
                    id="invest-pct"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    max="100"
                    step="1"
                    value={investPct}
                    onChange={(e) => setInvestPct(e.target.value)}
                    aria-invalid={!pctValid}
                    aria-describedby="invest-pct-note"
                    className="affix-input"
                  />
                  <span className="affix-suffix" aria-hidden="true">
                    %
                  </span>
                </div>
                <p id="invest-pct-note" className={`knob-note${pctValid ? '' : ' knob-error'}`}>
                  {pctValid
                    ? `Keep the other ${Math.round((100 - pctNum) * 100) / 100}% as a buffer.`
                    : 'Enter a percentage between 0 and 100.'}
                </p>

                <div className="knob-result" aria-live="polite">
                  <span className="knob-result-label">Investable / month</span>
                  <span className="knob-result-val">{formatAmount(investable, currency)}</span>
                  <span className="knob-result-sub">
                    of {formatAmount(surplus, currency)} surplus
                  </span>
                </div>
              </div>

              <div className="knob">
                <label htmlFor="invest-symbol">Index</label>
                <select
                  id="invest-symbol"
                  value={symbol}
                  onChange={(e) => setSymbol(e.target.value)}
                  className="knob-input knob-select"
                >
                  {options.map((o) => (
                    <option key={o.symbol} value={o.symbol}>
                      {o.symbol} — {o.name}
                    </option>
                  ))}
                </select>
                {selected && (
                  <p className="knob-note">
                    {selected.blurb}{' '}
                    <span className="mono invest-cagr">
                      Assumed {Math.round(selected.assumed_annual_return * 100)}%/yr
                    </span>
                  </p>
                )}
              </div>
            </div>

            {/* ── Projection stage ── */}
            <div className="invest-stage">
              {!incomeEntered ? (
                <div className="invest-empty">
                  Enter your monthly income to see a {HORIZON_YEARS}-year projection.
                </div>
              ) : noSurplus ? (
                <div className="invest-empty">
                  {surplus <= 0 ? (
                    <>
                      At {formatAmount(incomeNum, currency)}/month income and{' '}
                      {formatAmount(spendNum, currency)} monthly spend, there’s no surplus to
                      invest. Try a higher income or trim spending.
                    </>
                  ) : (
                    <>Set a share above 0% to invest part of your surplus.</>
                  )}
                </div>
              ) : projection && atEnd ? (
                <>
                  <div className="invest-figures">
                    <div className="fig fig-primary">
                      <span className="fig-label">
                        Projected value in {horizonLabel(view.end)}
                      </span>
                      <span className="fig-val fig-val-brass">
                        {formatAmount(atEnd.value, currency)}
                      </span>
                    </div>
                    <div className="fig">
                      <span className="fig-label">You’d contribute</span>
                      <span className="fig-val">{formatAmount(atEnd.contributed, currency)}</span>
                    </div>
                    <div className="fig">
                      <span className="fig-label">Projected gain</span>
                      <span className="fig-val">
                        {formatAmount(atEnd.value - atEnd.contributed, currency)}
                      </span>
                    </div>
                  </div>

                  <div className="zoom-bar">
                    <div className="zoom-presets" role="group" aria-label="Zoom to range">
                      {ZOOM_PRESETS.map((y) => {
                        const active = view.start === 0 && view.end === y * 12
                        return (
                          <button
                            key={y}
                            type="button"
                            aria-pressed={active}
                            className={`zoom-btn${active ? ' zoom-active' : ''}`}
                            onClick={() => setView({ start: 0, end: y * 12 })}
                          >
                            {y}Y
                          </button>
                        )
                      })}
                    </div>
                    <span className="zoom-range mono" aria-live="polite">
                      {monthLabel(view.start)} – {monthLabel(view.end)}
                    </span>
                    <div className="zoom-steps">
                      <button
                        type="button"
                        className="zoom-btn zoom-icon"
                        aria-label="Zoom out"
                        disabled={span >= TOTAL_MONTHS}
                        onClick={() => setView((v) => zoomView(v, BUTTON_ZOOM_FACTOR))}
                      >
                        −
                      </button>
                      <button
                        type="button"
                        className="zoom-btn zoom-icon"
                        aria-label="Zoom in"
                        disabled={span <= MIN_SPAN_MONTHS}
                        onClick={() => setView((v) => zoomView(v, 1 / BUTTON_ZOOM_FACTOR))}
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <div
                    ref={chartRef}
                    className={`invest-chart${span < TOTAL_MONTHS ? ' pannable' : ''}${dragging ? ' dragging' : ''}`}
                    onPointerDown={onPointerDown}
                    onPointerMove={onPointerMove}
                    onPointerUp={endDrag}
                    onPointerCancel={endDrag}
                  >
                    <ThemeProvider theme={chartTheme}>
                      <LineChart
                        height={340}
                        skipAnimation
                        xAxis={[
                          {
                            scaleType: 'linear',
                            data: visible.map((p) => p.month),
                            min: view.start,
                            max: view.end,
                            tickInterval: ticks,
                            valueFormatter: (m: number) => monthLabel(m),
                          },
                        ]}
                        yAxis={[
                          {
                            width: Y_AXIS_WIDTH,
                            valueFormatter: (v: number) => compactAmount(v, currency),
                          },
                        ]}
                        series={[
                          {
                            data: visible.map((p) => p.value),
                            label: 'Projected value',
                            color: CHART_PALETTE[0],
                            curve: 'linear',
                            showMark: false,
                            valueFormatter: (v: number | null) =>
                              v === null ? '' : formatAmount(v, currency),
                          },
                          {
                            data: visible.map((p) => p.contributed),
                            label: 'Contributed',
                            color: '#555555',
                            curve: 'linear',
                            showMark: false,
                            valueFormatter: (v: number | null) =>
                              v === null ? '' : formatAmount(v, currency),
                          },
                        ]}
                        grid={{ horizontal: true }}
                      />
                    </ThemeProvider>
                  </div>
                  <p className="zoom-hint">
                    Scroll over the chart to zoom, drag to pan.
                  </p>
                </>
              ) : null}
            </div>
          </div>

          {disclaimer && <p className="invest-disclaimer">{disclaimer}</p>}
        </>
      )}

      <style jsx>{`
        .invest {
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: 4px;
          padding: 1.5rem;
        }
        .invest-head {
          padding-bottom: 1.25rem;
          margin-bottom: 1.5rem;
          border-bottom: 1px solid var(--border);
        }
        .invest-title {
          font-size: 1.05rem;
          font-weight: 600;
          color: var(--text-1);
          margin: 0;
        }
        .invest-sub {
          font-size: 0.85rem;
          color: var(--text-2);
          margin: 0.25rem 0 0;
        }
        .invest-loading,
        .invest-error {
          padding: 2rem 1rem;
          text-align: center;
          color: var(--text-2);
          font-size: 0.9rem;
        }
        .invest-error {
          color: var(--red);
        }
        .mono {
          font-family: var(--font-jetbrains), monospace;
        }

        /* ── Layout: knobs column + projection stage ── */
        .invest-body {
          display: grid;
          grid-template-columns: minmax(260px, 300px) minmax(0, 1fr);
        }
        .invest-knobs {
          display: flex;
          flex-direction: column;
          padding-right: 1.5rem;
          border-right: 1px solid var(--border);
        }
        .invest-stage {
          display: flex;
          flex-direction: column;
          min-width: 0;
          min-height: 440px;
          padding-left: 1.5rem;
        }

        /* ── Knobs ── */
        .knob {
          display: flex;
          flex-direction: column;
          gap: 0.4rem;
        }
        .knob + .knob {
          margin-top: 1.25rem;
          padding-top: 1.25rem;
          border-top: 1px solid var(--border);
        }
        .knob label {
          font-size: 0.6875rem;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: var(--text-2);
        }
        .knob-input,
        .affix {
          width: 100%;
          background: var(--surface-2);
          border: 1px solid var(--border-light);
          border-radius: 4px;
          color: var(--text-1);
          font-size: 0.9375rem;
          transition: border-color 0.12s ease;
        }
        .knob-input {
          padding: 0.55rem 0.65rem;
          font-family: var(--font-jetbrains), monospace;
        }
        .knob-select {
          font-family: inherit;
          font-size: 0.875rem;
        }
        .knob-input:focus,
        .affix:focus-within {
          outline: none;
          border-color: var(--accent);
        }
        .affix {
          display: flex;
          align-items: center;
        }
        .affix-invalid,
        .affix-invalid:focus-within {
          border-color: var(--red);
        }
        .affix-input {
          flex: 1;
          min-width: 0;
          background: transparent;
          border: none;
          outline: none;
          padding: 0.55rem 0 0.55rem 0.65rem;
          color: inherit;
          font: inherit;
          font-family: var(--font-jetbrains), monospace;
        }
        .affix-suffix {
          padding: 0 0.65rem;
          color: var(--text-2);
          font-family: var(--font-jetbrains), monospace;
        }
        .knob-input[type='number'],
        .affix-input {
          -moz-appearance: textfield;
          appearance: textfield;
        }
        .knob-input::-webkit-inner-spin-button,
        .knob-input::-webkit-outer-spin-button,
        .affix-input::-webkit-inner-spin-button,
        .affix-input::-webkit-outer-spin-button {
          -webkit-appearance: none;
          margin: 0;
        }
        .knob-note {
          margin: 0;
          font-size: 0.75rem;
          line-height: 1.5;
          color: var(--text-2);
        }
        .knob-warn {
          display: flex;
          gap: 0.4rem;
          align-items: flex-start;
        }
        .knob-warn svg {
          flex: none;
          margin-top: 0.15rem;
          color: var(--accent);
        }
        .knob-error {
          color: var(--red);
        }
        .link-btn {
          padding: 0;
          background: none;
          border: none;
          color: var(--accent);
          font: inherit;
          text-decoration: underline;
          text-underline-offset: 2px;
          cursor: pointer;
        }
        .link-btn:hover {
          color: var(--accent-lift);
        }
        .knob-result {
          display: flex;
          flex-direction: column;
          gap: 0.15rem;
          margin-top: 0.5rem;
          padding: 0.75rem 0.85rem;
          background: var(--surface-2);
          border: 1px solid var(--border);
          border-radius: 4px;
        }
        .knob-result-label {
          font-size: 0.6875rem;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: var(--text-2);
        }
        .knob-result-val {
          font-family: var(--font-jetbrains), monospace;
          font-size: 1.375rem;
          font-weight: 600;
          color: var(--text-1);
        }
        .knob-result-sub {
          font-family: var(--font-jetbrains), monospace;
          font-size: 0.75rem;
          color: var(--text-2);
        }
        .invest-cagr {
          white-space: nowrap;
          color: var(--text-1);
        }

        /* ── Stage ── */
        .invest-empty {
          flex: 1;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 2rem 1.5rem;
          text-align: center;
          color: var(--text-2);
          font-size: 0.9rem;
          line-height: 1.6;
          border: 1px dashed var(--border-light);
          border-radius: 4px;
        }
        .invest-figures {
          display: flex;
          flex-wrap: wrap;
          align-items: flex-end;
          gap: 1rem 2rem;
          padding-bottom: 1.25rem;
        }
        .fig {
          display: flex;
          flex-direction: column;
          gap: 0.3rem;
        }
        .fig-label {
          font-size: 0.6875rem;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: var(--text-2);
        }
        .fig-val {
          font-family: var(--font-jetbrains), monospace;
          font-size: 1.2rem;
          font-weight: 500;
          color: var(--text-1);
        }
        .fig-primary .fig-val {
          font-size: 1.8rem;
          font-weight: 700;
        }
        .fig-val-brass {
          color: var(--accent);
        }

        .zoom-bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 0.75rem;
          flex-wrap: wrap;
          padding-top: 1rem;
          border-top: 1px solid var(--border);
        }
        .zoom-presets,
        .zoom-steps {
          display: flex;
          border: 1px solid var(--border);
          border-radius: 4px;
          overflow: hidden;
        }
        .zoom-btn {
          padding: 0.375rem 0.7rem;
          background: transparent;
          border: none;
          color: var(--text-2);
          font-family: var(--font-jetbrains), monospace;
          font-size: 0.6875rem;
          letter-spacing: 0.04em;
          cursor: pointer;
          transition: background 0.12s ease, color 0.12s ease;
        }
        .zoom-btn + .zoom-btn {
          border-left: 1px solid var(--border);
        }
        .zoom-btn:hover:not(:disabled) {
          color: var(--text-1);
        }
        .zoom-btn:disabled {
          cursor: default;
          opacity: 0.4;
        }
        .zoom-active,
        .zoom-active:hover {
          background: var(--surface-2);
          color: var(--text-1);
          font-weight: 600;
        }
        .zoom-icon {
          min-width: 2rem;
          font-size: 0.875rem;
          line-height: 1;
        }
        .zoom-range {
          margin-right: auto;
          font-size: 0.75rem;
          color: var(--text-2);
        }
        .invest-chart {
          padding-top: 0.5rem;
          touch-action: pan-y;
          user-select: none;
        }
        .invest-chart.pannable {
          cursor: grab;
        }
        .invest-chart.dragging {
          cursor: grabbing;
        }
        .zoom-hint {
          margin: 0;
          font-size: 0.6875rem;
          color: var(--text-2);
          text-align: right;
        }

        .invest-disclaimer {
          margin: 1.5rem 0 0;
          padding-top: 1rem;
          border-top: 1px solid var(--border);
          font-size: 0.72rem;
          color: var(--text-2);
          line-height: 1.5;
        }

        @media (max-width: 860px) {
          .invest-body {
            grid-template-columns: minmax(0, 1fr);
          }
          .invest-knobs {
            padding-right: 0;
            padding-bottom: 1.5rem;
            border-right: none;
            border-bottom: 1px solid var(--border);
          }
          .invest-stage {
            min-height: 0;
            padding-left: 0;
            padding-top: 1.5rem;
          }
          .invest-empty {
            min-height: 160px;
          }
        }
        @media (max-width: 375px) {
          .invest {
            padding: 1rem;
          }
        }
      `}</style>
    </section>
  )
}

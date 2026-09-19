'use client'

import { useEffect, useMemo, useState } from 'react'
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

const HORIZONS = [5, 10, 20, 30] as const
const INVEST_PCTS = [0.5, 0.6, 0.7, 0.8, 0.9] as const
const DEFAULT_INVEST_PCT = 0.7
const THIN_DATA_MONTHS = 3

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
  const [investPct, setInvestPct] = useState<number>(DEFAULT_INVEST_PCT)
  const [symbol, setSymbol] = useState('')
  const [years, setYears] = useState<number>(10)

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
  // analytic — refetch when the toggle changes.
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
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

  const avgSpend = summary?.avg_monthly_spend ?? 0
  const incomeNum = Number.parseFloat(income) || 0

  const investable = useMemo(
    () => computeInvestable({ income: incomeNum, avgSpend, investPct }),
    [incomeNum, avgSpend, investPct],
  )

  const projection = useMemo(() => {
    if (!selected || investable <= 0) return null
    return projectDCA({
      monthlyContribution: investable,
      annualReturn: selected.assumed_annual_return,
      years,
    })
  }, [selected, investable, years])

  const thinData =
    summary !== null &&
    summary.months_observed > 0 &&
    summary.months_observed < THIN_DATA_MONTHS
  const noHistory = summary !== null && summary.months_observed === 0
  const incomeEntered = incomeNum > 0
  const noSurplus = incomeEntered && investable <= 0

  return (
    <section className="invest" aria-label="Investment projection">
      <header className="invest-head">
        <h2 className="invest-title">How much could you invest?</h2>
        <p className="invest-sub">
          Based on your average {currency} spending and an income you set below.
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
          {/* ── Capacity row ── */}
          <div className="invest-capacity">
            <div className="cap-field">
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
                className="cap-input"
              />
            </div>

            <div className="cap-stat">
              <span className="cap-stat-label">Avg monthly spend</span>
              <span className="cap-stat-val">{formatAmount(avgSpend, currency)}</span>
              {noHistory ? (
                <span className="cap-note">No spending recorded yet</span>
              ) : thinData ? (
                <span className="cap-note">
                  Only {summary?.months_observed} month
                  {summary?.months_observed === 1 ? '' : 's'} of data — rough estimate
                </span>
              ) : (
                <span className="cap-note">
                  Over {summary?.months_observed} months
                </span>
              )}
            </div>

            <div className="cap-field">
              <label htmlFor="invest-pct">Invest this share of surplus</label>
              <select
                id="invest-pct"
                value={investPct}
                onChange={(e) => setInvestPct(Number(e.target.value))}
                className="cap-select"
              >
                {INVEST_PCTS.map((p) => (
                  <option key={p} value={p}>
                    {Math.round(p * 100)}% invest · {Math.round((1 - p) * 100)}% keep
                  </option>
                ))}
              </select>
            </div>

            <div className="cap-result">
              <span className="cap-result-label">Investable / month</span>
              <span className="cap-result-val">{formatAmount(investable, currency)}</span>
            </div>
          </div>

          {/* ── Projection controls ── */}
          <div className="invest-controls">
            <div className="cap-field">
              <label htmlFor="invest-symbol">Index</label>
              <select
                id="invest-symbol"
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
                className="cap-select"
              >
                {options.map((o) => (
                  <option key={o.symbol} value={o.symbol}>
                    {o.symbol} — {o.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="cap-field">
              <label htmlFor="invest-horizon">Horizon</label>
              <select
                id="invest-horizon"
                value={years}
                onChange={(e) => setYears(Number(e.target.value))}
                className="cap-select"
              >
                {HORIZONS.map((y) => (
                  <option key={y} value={y}>
                    {y} years
                  </option>
                ))}
              </select>
            </div>

            {selected && (
              <p className="invest-assume">
                {selected.blurb}{' '}
                <span className="invest-cagr">
                  Assumed {Math.round(selected.assumed_annual_return * 100)}%/yr
                </span>
              </p>
            )}
          </div>

          {/* ── Result ── */}
          {!incomeEntered ? (
            <div className="invest-empty">
              Enter your monthly income above to see a projection.
            </div>
          ) : noSurplus ? (
            <div className="invest-empty">
              At {formatAmount(incomeNum, currency)}/month income and{' '}
              {formatAmount(avgSpend, currency)} average spend, there’s no surplus to
              invest. Try a higher income or trim spending.
            </div>
          ) : projection ? (
            <>
              <div className="invest-figures">
                <div className="fig fig-primary">
                  <span className="fig-label">Projected value in {years} years</span>
                  <span className="fig-val fig-val-brass">
                    {formatAmount(projection.projectedValue, currency)}
                  </span>
                </div>
                <div className="fig">
                  <span className="fig-label">You’d contribute</span>
                  <span className="fig-val">
                    {formatAmount(projection.totalContributed, currency)}
                  </span>
                </div>
                <div className="fig">
                  <span className="fig-label">Projected gain</span>
                  <span className="fig-val">
                    {formatAmount(projection.projectedGain, currency)}
                  </span>
                </div>
              </div>

              <div className="invest-chart">
                <ThemeProvider theme={chartTheme}>
                  <LineChart
                    height={320}
                    xAxis={[
                      {
                        data: projection.series.map((p) => p.year),
                        valueFormatter: (y: number) => `Yr ${y}`,
                      },
                    ]}
                    yAxis={[
                      { width: 72, valueFormatter: (v: number) => formatAmount(v, currency) },
                    ]}
                    series={[
                      {
                        data: projection.series.map((p) => p.value),
                        label: 'Projected value',
                        color: CHART_PALETTE[0],
                        curve: 'linear',
                        valueFormatter: (v: number | null) =>
                          v === null ? '' : formatAmount(v, currency),
                      },
                      {
                        data: projection.series.map((p) => p.contributed),
                        label: 'Contributed',
                        color: '#555555',
                        curve: 'linear',
                        valueFormatter: (v: number | null) =>
                          v === null ? '' : formatAmount(v, currency),
                      },
                    ]}
                    grid={{ horizontal: true }}
                  />
                </ThemeProvider>
              </div>
            </>
          ) : null}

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
          margin-bottom: 1.25rem;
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
        .invest-error,
        .invest-empty {
          padding: 2rem 1rem;
          text-align: center;
          color: var(--text-2);
          font-size: 0.9rem;
        }
        .invest-error {
          color: var(--red);
        }
        .invest-capacity,
        .invest-controls {
          display: flex;
          flex-wrap: wrap;
          gap: 1rem 1.5rem;
          align-items: flex-end;
          padding: 1rem 0;
          border-top: 1px solid var(--border);
        }
        .invest-controls {
          align-items: flex-start;
        }
        .cap-field {
          display: flex;
          flex-direction: column;
          gap: 0.35rem;
          min-width: 160px;
        }
        .cap-field label {
          font-size: 0.72rem;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: var(--text-2);
        }
        .cap-input,
        .cap-select {
          background: var(--surface-2);
          border: 1px solid var(--border-light);
          border-radius: 3px;
          padding: 0.5rem 0.6rem;
          color: var(--text-1);
          font-size: 0.9rem;
          font-family: inherit;
        }
        .cap-input:focus,
        .cap-select:focus {
          outline: none;
          border-color: var(--accent);
        }
        .cap-input {
          font-family: var(--font-jetbrains), monospace;
        }
        .cap-stat,
        .cap-result {
          display: flex;
          flex-direction: column;
          gap: 0.2rem;
        }
        .cap-stat-label,
        .cap-result-label {
          font-size: 0.72rem;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: var(--text-2);
        }
        .cap-stat-val,
        .cap-result-val {
          font-family: var(--font-jetbrains), monospace;
          font-size: 1.1rem;
          color: var(--text-1);
        }
        .cap-note {
          font-size: 0.7rem;
          color: var(--text-2);
        }
        .invest-assume {
          flex: 1 1 240px;
          font-size: 0.8rem;
          color: var(--text-2);
          margin: 0;
          line-height: 1.5;
        }
        .invest-cagr {
          white-space: nowrap;
          color: var(--text-1);
          font-family: var(--font-jetbrains), monospace;
        }
        .invest-figures {
          display: flex;
          flex-wrap: wrap;
          gap: 1.5rem;
          padding: 1.25rem 0;
          border-top: 1px solid var(--border);
        }
        .fig {
          display: flex;
          flex-direction: column;
          gap: 0.3rem;
        }
        .fig-label {
          font-size: 0.72rem;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: var(--text-2);
        }
        .fig-val {
          font-family: var(--font-jetbrains), monospace;
          font-size: 1.35rem;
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
        .invest-chart {
          padding-top: 0.5rem;
        }
        .invest-disclaimer {
          margin: 1rem 0 0;
          padding-top: 1rem;
          border-top: 1px solid var(--border);
          font-size: 0.72rem;
          color: var(--text-2);
          line-height: 1.5;
        }
        @media (max-width: 375px) {
          .invest {
            padding: 1rem;
          }
          .cap-field {
            min-width: 100%;
          }
        }
      `}</style>
    </section>
  )
}

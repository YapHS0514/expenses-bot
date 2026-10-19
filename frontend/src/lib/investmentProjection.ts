// Pure, framework-free DCA projection math. Kept out of the component so the
// sliders/inputs recompute instantly with no network round-trip, and so the
// finance math is easy to reason about and check in isolation.

export interface ProjectionPoint {
  /** Months since the first contribution (0 = start). */
  month: number
  contributed: number
  value: number
}

export interface DcaProjection {
  series: ProjectionPoint[]
  projectedValue: number
  totalContributed: number
  projectedGain: number
}

/**
 * How much a user could realistically invest each month:
 * surplus (income − average monthly spend) scaled by a keep-buffer factor.
 * Never negative — a thin or negative surplus means "nothing to invest".
 */
export function computeInvestable({
  income,
  avgSpend,
  investPct,
}: {
  income: number
  avgSpend: number
  investPct: number
}): number {
  const surplus = income - avgSpend
  if (surplus <= 0) return 0
  return surplus * investPct
}

/**
 * Future value of investing `monthlyContribution` every month for `years`,
 * compounding at an assumed nominal `annualReturn` (e.g. 0.10 = 10%/yr).
 *
 * Uses the ordinary-annuity future-value formula with a monthly rate derived
 * from the annual one: r = (1+annual)^(1/12) − 1. The series is sampled every
 * month so a zoomed-in chart can drill down below whole years. Guards the
 * r = 0 case (flat contributions).
 */
export function projectDCA({
  monthlyContribution,
  annualReturn,
  years,
}: {
  monthlyContribution: number
  annualReturn: number
  years: number
}): DcaProjection {
  const r = Math.pow(1 + annualReturn, 1 / 12) - 1
  const series: ProjectionPoint[] = [{ month: 0, contributed: 0, value: 0 }]

  for (let n = 1; n <= years * 12; n++) {
    const contributed = monthlyContribution * n
    const value =
      r === 0 ? contributed : monthlyContribution * ((Math.pow(1 + r, n) - 1) / r)
    series.push({ month: n, contributed, value })
  }

  const last = series[series.length - 1]
  return {
    series,
    projectedValue: last.value,
    totalContributed: last.contributed,
    projectedGain: last.value - last.contributed,
  }
}

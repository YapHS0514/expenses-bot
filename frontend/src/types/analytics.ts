export interface SpendSummary {
  currency: string
  avg_monthly_spend: number
  total_spent: number
  months_observed: number
  window_months: number
}

export interface InvestmentOption {
  symbol: string
  name: string
  assumed_annual_return: number
  blurb: string
}

export interface InvestmentOptionsResponse {
  options: InvestmentOption[]
  disclaimer: string
}

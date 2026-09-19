import type { Category, CategoryListResponse, Currency, Expense, ExpenseCreate, ExpenseListResponse, ExpenseUpdate, Filters } from '@/types/expense'
import type { InvestmentOptionsResponse, SpendSummary } from '@/types/analytics'
import { csrfHeader } from './auth/csrfClient'

// All backend calls flow through the Next proxy so the access token stays in an
// httpOnly cookie the browser can never read.
const PROXY_BASE = '/api/proxy'

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase()
  const isMutation = method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS'

  const res = await fetch(`${PROXY_BASE}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(isMutation ? csrfHeader() : {}),
      ...(options.headers as Record<string, string>),
    },
  })

  if (res.status === 401) {
    if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
      window.location.href = '/login'
    }
    throw new Error('API 401: unauthorized')
  }

  if (!res.ok) {
    const text = await res.text()
    throw new Error(`API ${res.status}: ${text}`)
  }
  if (res.status === 204) return null as T
  return res.json() as Promise<T>
}

export const api = {
  expenses: {
    list(filters: Filters & { limit?: number; offset?: number } = {}) {
      const params = new URLSearchParams()
      if (filters.category) params.set('category', filters.category)
      if (filters.currency) params.set('currency', filters.currency)
      if (filters.from_date) params.set('from_date', filters.from_date)
      if (filters.to_date) params.set('to_date', filters.to_date)
      if (filters.limit) params.set('limit', String(filters.limit))
      if (filters.offset) params.set('offset', String(filters.offset))
      const qs = params.toString()
      return apiFetch<ExpenseListResponse>(`/expenses${qs ? `?${qs}` : ''}`)
    },

    get(shortId: string) {
      return apiFetch<Expense>(`/expenses/${shortId}`)
    },

    create(data: ExpenseCreate) {
      return apiFetch<Expense>('/expenses', {
        method: 'POST',
        body: JSON.stringify(data),
      })
    },

    update(shortId: string, data: ExpenseUpdate) {
      return apiFetch<Expense>(`/expenses/${shortId}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      })
    },

    delete(shortId: string) {
      return apiFetch<null>(`/expenses/${shortId}`, { method: 'DELETE' })
    },
  },

  categories: {
    list() {
      return apiFetch<CategoryListResponse>('/categories')
    },

    create(name: string) {
      return apiFetch<Category>('/categories', {
        method: 'POST',
        body: JSON.stringify({ name }),
      })
    },

    rename(oldName: string, newName: string) {
      return apiFetch<Category>(`/categories/${encodeURIComponent(oldName)}`, {
        method: 'PATCH',
        body: JSON.stringify({ new_name: newName }),
      })
    },

    remove(name: string) {
      return apiFetch<null>(`/categories/${encodeURIComponent(name)}`, { method: 'DELETE' })
    },
  },

  settings: {
    telegram: {
      linkStatus() {
        return apiFetch<{ linked: boolean; telegram_user_id: number | null }>(
          '/settings/telegram/link-status',
        )
      },
      generateCode() {
        return apiFetch<{ code: string; expires_at: string }>(
          '/settings/telegram/link-code',
          { method: 'POST' },
        )
      },
      unlink() {
        return apiFetch<null>('/settings/telegram/link', { method: 'DELETE' })
      },
    },
    onboarding: {
      get() {
        return apiFetch<OnboardingPrefs>('/settings/onboarding')
      },
      patch(data: Partial<OnboardingPrefs>) {
        return apiFetch<OnboardingPrefs>('/settings/onboarding', {
          method: 'PATCH',
          body: JSON.stringify(data),
        })
      },
    },
    anomaly: {
      get() {
        return apiFetch<AnomalyPrefs>('/settings/anomaly')
      },
      patch(anomaly_threshold: number) {
        return apiFetch<AnomalyPrefs>('/settings/anomaly', {
          method: 'PATCH',
          body: JSON.stringify({ anomaly_threshold }),
        })
      },
    },
  },

  analytics: {
    spendSummary(currency: Currency) {
      return apiFetch<SpendSummary>(
        `/analytics/spend-summary?currency=${encodeURIComponent(currency)}`,
      )
    },
    investmentOptions() {
      return apiFetch<InvestmentOptionsResponse>('/analytics/investment-options')
    },
  },
}

export interface OnboardingPrefs {
  onboarding_completed_at: string | null
  tour_dismissed_at: string | null
  terms_accepted_at: string | null
}

export interface AnomalyPrefs {
  anomaly_threshold: number
}

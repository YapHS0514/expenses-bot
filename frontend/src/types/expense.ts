export type Currency = 'SGD' | 'MYR'
export type Source = 'telegram' | 'web'

export interface Expense {
  id: string
  category: string
  amount: number
  currency: Currency
  description?: string | null
  source: Source
  telegram_user_id?: number | null
  created_at: string
  updated_at: string
}

export interface ExpenseListResponse {
  items: Expense[]
  total: number
}

export interface ExpenseCreate {
  category: string
  amount: number
  currency: Currency
  description?: string
  source: Source
}

export interface ExpenseUpdate {
  category?: string
  amount?: number
  currency?: Currency
  description?: string
}

export interface Category {
  id: string
  name: string
  created_at: string
}

export interface CategoryListResponse {
  items: Category[]
}

export interface Filters {
  category?: string
  currency?: Currency | ''
  from_date?: string
  to_date?: string
}

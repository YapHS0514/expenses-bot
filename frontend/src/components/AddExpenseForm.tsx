'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { api } from '@/lib/api'
import { notifyExpensesChanged } from '@/lib/expensesBus'
import CategorySelect from '@/components/CategorySelect'
import type { Category, Currency } from '@/types/expense'

interface Props {
  /** Called after a successful create. When set, replaces the default dashboard navigation. */
  onSuccess?: () => void
  /** Called when the user cancels. When set, replaces the default dashboard navigation. */
  onCancel?: () => void
}

export default function AddExpenseForm({ onSuccess, onCancel }: Props = {}) {
  const router = useRouter()
  const [form, setForm] = useState({
    category: '',
    amount: '',
    currency: 'SGD' as Currency,
    description: '',
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [categories, setCategories] = useState<Category[]>([])
  const [categoriesLoading, setCategoriesLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    async function loadCategories() {
      setCategoriesLoading(true)
      try {
        const data = await api.categories.list()
        if (!cancelled) {
          setCategories(data.items)
          setForm((f) => (f.category ? f : { ...f, category: data.items[0]?.name ?? '' }))
        }
      } catch {
        // Non-fatal — leave the select empty/disabled
      } finally {
        if (!cancelled) setCategoriesLoading(false)
      }
    }
    loadCategories()
    return () => {
      cancelled = true
    }
  }, [])

  function set(field: string, value: string) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const amount = parseFloat(form.amount)
    if (isNaN(amount) || amount <= 0) {
      setError('Enter a valid amount greater than 0')
      return
    }
    setLoading(true)
    setError('')
    try {
      await api.expenses.create({
        category: form.category.toLowerCase().trim(),
        amount,
        currency: form.currency,
        description: form.description.trim() || undefined,
        source: 'web',
      })
      notifyExpensesChanged()
      if (onSuccess) {
        onSuccess()
      } else {
        router.push('/dashboard')
        router.refresh()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save expense')
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="expense-form">
      <div className="form-field">
        <label className="form-label" htmlFor="category">
          Category <span className="form-required" aria-hidden="true">*</span>
        </label>
        <CategorySelect
          id="category"
          value={form.category}
          onChange={(name) => set('category', name)}
          options={categories}
          loading={categoriesLoading}
          required
          autoFocus
        />
      </div>

      <div className="form-row">
        <div className="form-field">
          <label className="form-label" htmlFor="amount">
            Amount <span className="form-required" aria-hidden="true">*</span>
          </label>
          <input
            id="amount"
            type="number"
            step="0.01"
            value={form.amount}
            onChange={(e) => set('amount', e.target.value)}
            placeholder="0.00"
            required
            aria-required="true"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'add-expense-error' : undefined}
            className="amount-input"
          />
        </div>
        <div className="form-field">
          <label className="form-label">Currency</label>
          <div className="currency-toggle-form" role="group" aria-label="Currency">
            {(['SGD', 'MYR'] as Currency[]).map((cur) => (
              <button
                key={cur}
                type="button"
                onClick={() => set('currency', cur)}
                aria-pressed={form.currency === cur}
                className={`cur-btn-form${form.currency === cur ? ' cur-active-form' : ''}`}
              >
                {cur}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="form-field">
        <label className="form-label" htmlFor="description">
          Description <span className="form-optional">(optional)</span>
        </label>
        <input
          id="description"
          type="text"
          value={form.description}
          onChange={(e) => set('description', e.target.value)}
          placeholder="caifan, grab to airport…"
        />
      </div>

      {error && <p className="form-error" id="add-expense-error" role="alert">{error}</p>}

      <div className="form-actions">
        <button type="button" className="btn btn-ghost" onClick={() => (onCancel ? onCancel() : router.push('/dashboard'))}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={loading}>
          {loading ? 'Saving…' : 'Add expense'}
        </button>
      </div>
    </form>
  )
}

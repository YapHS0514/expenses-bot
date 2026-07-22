'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { api } from '@/lib/api'
import { notifyExpensesChanged } from '@/lib/expensesBus'
import CategorySelect from '@/components/CategorySelect'
import type { Category, Currency, Expense } from '@/types/expense'

interface Props {
  expense: Expense
  shortId: string
  categories: Category[]
  /** Called after a successful update. When set, replaces the default dashboard navigation. */
  onSuccess?: () => void
  /** Called when the user cancels. When set, replaces the default dashboard navigation. */
  onCancel?: () => void
}

export default function EditExpenseForm({ expense, shortId, categories, onSuccess, onCancel }: Props) {
  const router = useRouter()
  const [form, setForm] = useState({
    category: expense.category,
    amount: String(expense.amount),
    currency: expense.currency as Currency,
    description: expense.description ?? '',
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // Make sure the expense's current category is always selectable, even if it
  // has since been removed from the managed list (historical rows keep their string).
  const categoryOptions = categories.some((c) => c.name === form.category)
    ? categories
    : [{ id: '__current__', name: form.category, created_at: '' }, ...categories]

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
      await api.expenses.update(shortId, {
        category: form.category.toLowerCase().trim(),
        amount,
        currency: form.currency,
        description: form.description.trim() || undefined,
      })
      notifyExpensesChanged()
      if (onSuccess) {
        onSuccess()
      } else {
        router.push('/dashboard')
        router.refresh()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update expense')
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="expense-form">
      <div className="edit-meta">
        <span className="edit-meta-label">Editing</span>
        <code className="edit-id">{shortId}</code>
      </div>

      <div className="form-field">
        <label className="form-label" htmlFor="category">
          Category <span className="form-required" aria-hidden="true">*</span>
        </label>
        <CategorySelect
          id="category"
          value={form.category}
          onChange={(name) => set('category', name)}
          options={categoryOptions}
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
            required
            aria-required="true"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'edit-expense-error' : undefined}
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
        />
      </div>

      {error && <p className="form-error" id="edit-expense-error" role="alert">{error}</p>}

      <div className="form-actions">
        <button type="button" className="btn btn-ghost" onClick={() => (onCancel ? onCancel() : router.push('/dashboard'))}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={loading}>
          {loading ? 'Saving…' : 'Save changes'}
        </button>
      </div>

      <style>{`
        .edit-meta {
          display: flex;
          align-items: center;
          gap: 0.625rem;
          padding-bottom: 0.75rem;
          border-bottom: 1px solid var(--border);
        }
        .edit-meta-label {
          font-size: 0.75rem;
          color: var(--text-2);
          text-transform: uppercase;
          letter-spacing: 0.06em;
        }
        .edit-id {
          font-family: var(--font-jetbrains), monospace;
          font-size: 0.8125rem;
          color: var(--accent);
          background: var(--accent-dim);
          border: 1px solid rgba(201,148,43,0.2);
          border-radius: 3px;
          padding: 0.15rem 0.5rem;
        }
      `}</style>
    </form>
  )
}

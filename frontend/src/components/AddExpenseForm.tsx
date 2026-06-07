'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { api } from '@/lib/api'
import type { Currency } from '@/types/expense'

export default function AddExpenseForm() {
  const router = useRouter()
  const [form, setForm] = useState({
    category: '',
    amount: '',
    currency: 'SGD' as Currency,
    description: '',
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  function set(field: string, value: string) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')

    const amount = parseFloat(form.amount)
    if (isNaN(amount) || amount <= 0) {
      setError('Enter a valid amount greater than 0')
      setLoading(false)
      return
    }

    try {
      await api.expenses.create({
        category: form.category.toLowerCase().trim(),
        amount,
        currency: form.currency,
        description: form.description.trim() || undefined,
        source: 'web',
      })
      router.push('/dashboard')
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save expense')
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="expense-form">
      <div className="form-field">
        <label className="form-label" htmlFor="category">Category</label>
        <input
          id="category"
          type="text"
          value={form.category}
          onChange={(e) => set('category', e.target.value)}
          placeholder="food, transport, grab…"
          required
          autoFocus
          autoComplete="off"
        />
        <span className="form-hint">Lowercase, no spaces</span>
      </div>

      <div className="form-row">
        <div className="form-field">
          <label className="form-label" htmlFor="amount">Amount</label>
          <input
            id="amount"
            type="number"
            step="0.01"
            min="0.01"
            value={form.amount}
            onChange={(e) => set('amount', e.target.value)}
            placeholder="0.00"
            required
            className="amount-input"
          />
        </div>

        <div className="form-field">
          <label className="form-label">Currency</label>
          <div className="currency-toggle-form">
            {(['SGD', 'MYR'] as Currency[]).map((cur) => (
              <button
                key={cur}
                type="button"
                onClick={() => set('currency', cur)}
                className={`cur-btn-form${form.currency === cur ? ' cur-active-form' : ''}`}
              >
                {cur}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="form-field">
        <label className="form-label" htmlFor="description">Description <span className="form-optional">(optional)</span></label>
        <input
          id="description"
          type="text"
          value={form.description}
          onChange={(e) => set('description', e.target.value)}
          placeholder="caifan, grab to airport…"
        />
      </div>

      {error && <p className="form-error">{error}</p>}

      <div className="form-actions">
        <button type="button" className="btn btn-ghost" onClick={() => router.back()}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={loading}>
          {loading ? 'Saving…' : 'Add expense'}
        </button>
      </div>

      <style>{`
        .expense-form {
          display: flex;
          flex-direction: column;
          gap: 1.25rem;
        }

        .form-field {
          display: flex;
          flex-direction: column;
          gap: 0.375rem;
        }

        .form-label {
          font-size: 0.75rem;
          font-weight: 500;
          color: var(--text-2);
          letter-spacing: 0.04em;
          text-transform: uppercase;
        }

        .form-optional {
          color: var(--text-3);
          font-weight: 400;
          text-transform: none;
          letter-spacing: 0;
        }

        .form-hint {
          font-size: 0.6875rem;
          color: var(--text-3);
        }

        .form-row {
          display: grid;
          grid-template-columns: 1fr auto;
          gap: 1rem;
          align-items: end;
        }

        .amount-input {
          font-family: var(--font-jetbrains), monospace;
          font-size: 1.25rem !important;
          font-weight: 500;
          letter-spacing: 0.02em;
        }

        .currency-toggle-form {
          display: flex;
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: 4px;
          overflow: hidden;
          height: 42px;
        }

        .cur-btn-form {
          padding: 0 1.25rem;
          font-size: 0.8125rem;
          font-weight: 500;
          letter-spacing: 0.06em;
          color: var(--text-2);
          background: transparent;
          border: none;
          cursor: pointer;
          transition: background 0.12s ease, color 0.12s ease;
        }

        .cur-btn-form:hover {
          background: var(--surface-2);
          color: var(--text-1);
        }

        .cur-active-form {
          background: var(--accent-dim) !important;
          color: var(--accent) !important;
        }

        .form-error {
          font-size: 0.8125rem;
          color: var(--red);
          background: var(--red-dim);
          border-radius: 4px;
          padding: 0.625rem 0.875rem;
          margin: 0;
        }

        .form-actions {
          display: flex;
          gap: 0.75rem;
          justify-content: flex-end;
          padding-top: 0.5rem;
          border-top: 1px solid var(--border);
        }
      `}</style>
    </form>
  )
}

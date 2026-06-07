'use client'

import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import ExpenseTable from '@/components/ExpenseTable'
import ExpenseFilters from '@/components/ExpenseFilters'
import type { Expense, Filters } from '@/types/expense'

const PAGE_SIZE = 50

export default function DashboardPage() {
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [total, setTotal] = useState(0)
  const [offset, setOffset] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState<string | null>(null)
  const [filters, setFilters] = useState<Filters>({
    category: '',
    currency: '',
    from_date: '',
    to_date: '',
  })
  const [categories, setCategories] = useState<string[]>([])

  const fetchExpenses = useCallback(async (f: Filters, page: number) => {
    setLoading(true)
    setError('')
    try {
      const data = await api.expenses.list({
        category: f.category || undefined,
        currency: f.currency || undefined,
        from_date: f.from_date || undefined,
        to_date: f.to_date || undefined,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      })
      setExpenses(data.items)
      setTotal(data.total)

      // Collect unique categories from all fetched items
      setCategories((prev) => {
        const all = new Set([...prev, ...data.items.map((e) => e.category)])
        return Array.from(all).sort()
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load expenses')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchExpenses(filters, offset)
  }, [filters, offset, fetchExpenses])

  function handleFilterChange(f: Filters) {
    setFilters(f)
    setOffset(0)
  }

  async function handleDelete(shortId: string) {
    if (!confirm('Delete this expense? This cannot be undone.')) return
    setDeleting(shortId)
    try {
      await api.expenses.delete(shortId)
      setExpenses((prev) => prev.filter((e) => !e.id.startsWith(shortId)))
      setTotal((t) => t - 1)
    } catch {
      alert('Failed to delete expense. Try again.')
    } finally {
      setDeleting(null)
    }
  }

  const totalPages = Math.ceil(total / PAGE_SIZE)
  const currentPage = offset / PAGE_SIZE

  // Totals by currency
  const sgdTotal = expenses.filter((e) => e.currency === 'SGD').reduce((s, e) => s + e.amount, 0)
  const myrTotal = expenses.filter((e) => e.currency === 'MYR').reduce((s, e) => s + e.amount, 0)

  return (
    <div className="dash">
      <div className="dash-header">
        <div className="dash-title-row">
          <h1 className="dash-title">Expenses</h1>
          <Link href="/dashboard/add" className="btn btn-primary">
            + Add
          </Link>
        </div>

        {!loading && expenses.length > 0 && (
          <div className="dash-summary">
            <span className="summary-item">
              <span className="summary-n">{total}</span> entries
            </span>
            {sgdTotal > 0 && (
              <span className="summary-item sgd-total">
                <span className="summary-n">${sgdTotal.toFixed(2)}</span> SGD
              </span>
            )}
            {myrTotal > 0 && (
              <span className="summary-item myr-total">
                <span className="summary-n">RM {myrTotal.toFixed(2)}</span> MYR
              </span>
            )}
          </div>
        )}
      </div>

      <ExpenseFilters filters={filters} onChange={handleFilterChange} categories={categories} />

      {error && <div className="dash-error">{error}</div>}

      {loading ? (
        <div className="dash-loading">
          <span className="loading-pulse">Loading…</span>
        </div>
      ) : (
        <ExpenseTable expenses={expenses} onDelete={handleDelete} deleting={deleting} />
      )}

      {!loading && totalPages > 1 && (
        <div className="pagination">
          <button
            className="btn btn-ghost"
            onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
            disabled={currentPage === 0}
          >
            ← Prev
          </button>
          <span className="page-info">
            {currentPage + 1} / {totalPages}
          </span>
          <button
            className="btn btn-ghost"
            onClick={() => setOffset(offset + PAGE_SIZE)}
            disabled={currentPage >= totalPages - 1}
          >
            Next →
          </button>
        </div>
      )}

      <style>{`
        .dash {
          padding-top: 2rem;
        }

        .dash-header {
          margin-bottom: 1.5rem;
          display: flex;
          flex-direction: column;
          gap: 0.625rem;
        }

        .dash-title-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
        }

        .dash-title {
          font-family: var(--font-playfair), serif;
          font-size: 1.75rem;
          font-weight: 600;
          color: var(--text-1);
          margin: 0;
          letter-spacing: 0.02em;
        }

        .dash-summary {
          display: flex;
          gap: 1.5rem;
          align-items: center;
        }

        .summary-item {
          font-size: 0.75rem;
          color: var(--text-3);
          letter-spacing: 0.03em;
        }

        .summary-n {
          font-family: var(--font-jetbrains), monospace;
          font-size: 0.875rem;
          font-weight: 500;
          color: var(--text-2);
          margin-right: 0.25rem;
        }

        .sgd-total .summary-n { color: var(--sgd); }
        .myr-total .summary-n { color: var(--myr); }

        .dash-error {
          color: var(--red);
          font-size: 0.875rem;
          padding: 0.75rem 1rem;
          background: var(--red-dim);
          border-radius: 4px;
          margin-bottom: 1rem;
        }

        .dash-loading {
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 4rem;
          color: var(--text-3);
        }

        .loading-pulse {
          animation: pulse 1.4s ease-in-out infinite;
          font-size: 0.875rem;
        }

        @keyframes pulse {
          0%, 100% { opacity: 0.4; }
          50% { opacity: 1; }
        }

        .pagination {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 1rem;
          margin-top: 1.5rem;
        }

        .page-info {
          font-size: 0.8125rem;
          color: var(--text-3);
          font-family: var(--font-jetbrains), monospace;
        }
      `}</style>
    </div>
  )
}

'use client'

import { useState, useEffect, useCallback, useMemo } from 'react'
import { api } from '@/lib/api'
import { subscribeExpensesChanged } from '@/lib/expensesBus'
import { formatAmount } from '@/lib/utils'
import ExpenseTable from '@/components/ExpenseTable'
import ExpenseFilters from '@/components/ExpenseFilters'
import ExpenseCategoryChart from '@/components/ExpenseCategoryChart'
import InvestmentProjection from '@/components/InvestmentProjection'
import DateRangePicker from '@/components/DateRangePicker'
import ManageCategoriesModal from '@/components/categories/ManageCategoriesModal'
import AddExpenseModal from '@/components/AddExpenseModal'
import EditExpenseModal from '@/components/EditExpenseModal'
import ConfirmDialog from '@/components/ConfirmDialog'
import type { Currency, Expense, Filters } from '@/types/expense'

const PAGE_SIZE = 50

function getMonthStart(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`
}

function getToday(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

const DEFAULT_FILTERS: Filters = {
  category: '',
  currency: 'SGD',
  from_date: getMonthStart(),
  to_date: getToday(),
}

export default function DashboardPage() {
  const [activeTab, setActiveTab] = useState<'analytics' | 'entries' | 'invest'>('analytics')
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [allCategories, setAllCategories] = useState<string[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<Expense | null>(null)
  const [deleteError, setDeleteError] = useState('')
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS)
  const [manageOpen, setManageOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)

  // Fetch available categories from actual entries (ignoring the category filter so
  // the dropdown always shows what's actually in the DB for the current date/currency scope).
  useEffect(() => {
    api.expenses.list({
      currency: filters.currency || undefined,
      from_date: filters.from_date || undefined,
      to_date: filters.to_date || undefined,
      limit: 500,
    })
      .then((data) => {
        const cats = [...new Set(data.items.map((e) => e.category))].sort()
        setAllCategories(cats)
      })
      .catch(() => {})
  }, [filters.currency, filters.from_date, filters.to_date])

  const fetchExpenses = useCallback(async (f: Filters, pg: number) => {
    setLoading(true)
    setError('')
    try {
      const data = await api.expenses.list({
        category: f.category || undefined,
        currency: f.currency || undefined,
        from_date: f.from_date || undefined,
        to_date: f.to_date || undefined,
        limit: PAGE_SIZE,
        offset: pg * PAGE_SIZE,
      })
      setExpenses(data.items)
      setTotal(data.total)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load expenses')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchExpenses(filters, page)
  }, [filters, page, fetchExpenses])

  useEffect(() => {
    return subscribeExpensesChanged(() => fetchExpenses(filters, page))
  }, [filters, page, fetchExpenses])

  function handleFilterChange(f: Filters) {
    setFilters(f)
    setPage(0)
  }

  function requestDelete(id: string) {
    const target = expenses.find((e) => e.id === id) ?? null
    setDeleteError('')
    setConfirmDelete(target)
  }

  async function handleDelete() {
    const target = confirmDelete
    if (!target) return
    setDeleting(target.id)
    setDeleteError('')
    try {
      await api.expenses.delete(target.id)
      setExpenses((prev) => prev.filter((e) => e.id !== target.id))
      setTotal((t) => t - 1)
      setConfirmDelete(null)
    } catch {
      setDeleteError('We couldn’t delete that expense. Check your connection and try again.')
    } finally {
      setDeleting(null)
    }
  }

  const totalPages = Math.ceil(total / PAGE_SIZE)

  // Single pass for both currency totals
  const { sgdTotal, myrTotal } = useMemo(
    () =>
      expenses.reduce(
        (acc, e) => {
          if (e.currency === 'SGD') acc.sgdTotal += e.amount
          else if (e.currency === 'MYR') acc.myrTotal += e.amount
          return acc
        },
        { sgdTotal: 0, myrTotal: 0 }
      ),
    [expenses]
  )

  return (
    <div className="dash">
      <div className="dash-header">
        <div className="dash-title-row">
          <h1 className="dash-title">Expenses</h1>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              type="button"
              onClick={() => setManageOpen(true)}
              className="btn btn-ghost"
              data-testid="manage-categories-btn"
            >
              Manage Categories
            </button>
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="btn btn-primary"
              data-tour="add-expense"
            >
              + Add
            </button>
          </div>
        </div>

        {activeTab === 'entries' && !loading && expenses.length > 0 && (
          <div className="dash-summary" role="status" aria-live="polite" aria-label="Entries summary">
            <span className="summary-item">
              <span className="summary-n">{total}</span> entries
            </span>
            {sgdTotal > 0 && (
              <span className="summary-item sgd-total">
                <span className="summary-n">{formatAmount(sgdTotal, 'SGD')}</span> SGD
              </span>
            )}
            {myrTotal > 0 && (
              <span className="summary-item myr-total">
                <span className="summary-n">{formatAmount(myrTotal, 'MYR')}</span> MYR
              </span>
            )}
          </div>
        )}
      </div>

      <div className="tab-row">
        <div className="tab-switcher" role="tablist" aria-label="Dashboard views">
          {(['analytics', 'entries', 'invest'] as const).map((tab) => (
            <button
              key={tab}
              id={`tab-${tab}`}
              role="tab"
              aria-selected={activeTab === tab}
              aria-controls={`panel-${tab}`}
              tabIndex={activeTab === tab ? 0 : -1}
              onClick={() => setActiveTab(tab)}
              onKeyDown={(e) => {
                const tabs = ['analytics', 'entries', 'invest'] as const
                const i = tabs.indexOf(activeTab)
                let next = i
                if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % tabs.length
                else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (i - 1 + tabs.length) % tabs.length
                else if (e.key === 'Home') next = 0
                else if (e.key === 'End') next = tabs.length - 1
                else return
                e.preventDefault()
                setActiveTab(tabs[next])
                ;(e.currentTarget.parentElement?.children[next] as HTMLElement | undefined)?.focus()
              }}
              className={`tab-btn${activeTab === tab ? ' tab-active' : ''}`}
              data-tour={tab === 'entries' ? 'entries-tab' : tab === 'analytics' ? 'analytics-tab' : undefined}
            >
              {tab === 'analytics' ? 'Analytics' : tab === 'entries' ? 'Entries' : 'Invest'}
            </button>
          ))}
        </div>

        <div className="scope-cluster" role="group" aria-label="Data scope">
          <span className="scope-label">Scope</span>

          <DateRangePicker
            from={filters.from_date ?? ''}
            to={filters.to_date ?? ''}
            onChange={(from_date, to_date) => handleFilterChange({ ...filters, from_date, to_date })}
          />

          <div className="currency-toggle" role="group" aria-label="Currency filter">
            {(['SGD', 'MYR'] as Currency[]).map((cur) => (
              <button
                key={cur}
                onClick={() => handleFilterChange({ ...filters, currency: cur })}
                aria-pressed={filters.currency === cur}
                className={`cur-btn${filters.currency === cur ? ' cur-active' : ''}`}
              >
                {cur}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Stay mounted across tab switches so its data isn't refetched every time the user looks at it */}
      <div
        id="panel-analytics"
        role="tabpanel"
        aria-labelledby="tab-analytics"
        style={{ display: activeTab === 'analytics' ? 'block' : 'none' }}
      >
        <ExpenseCategoryChart
          fromDate={filters.from_date ?? ''}
          toDate={filters.to_date ?? ''}
          currency={(filters.currency || 'SGD') as Currency}
          onEditExpense={setEditId}
        />
      </div>

      {/* Stay mounted so the transient income input survives tab switches. */}
      <div
        id="panel-invest"
        role="tabpanel"
        aria-labelledby="tab-invest"
        style={{ display: activeTab === 'invest' ? 'block' : 'none' }}
      >
        <InvestmentProjection currency={(filters.currency || 'SGD') as Currency} />
      </div>

      <ManageCategoriesModal open={manageOpen} onClose={() => setManageOpen(false)} />

      <AddExpenseModal open={addOpen} onClose={() => setAddOpen(false)} />

      <EditExpenseModal shortId={editId} onClose={() => setEditId(null)} />

      <ConfirmDialog
        open={confirmDelete !== null}
        title="Delete expense?"
        message={
          confirmDelete ? (
            <>
              This permanently removes the{' '}
              <strong>{formatAmount(confirmDelete.amount, confirmDelete.currency)} {confirmDelete.currency}</strong>{' '}
              {confirmDelete.category} entry
              {confirmDelete.description ? ` (“${confirmDelete.description}”)` : ''}. This can’t be undone.
            </>
          ) : ''
        }
        confirmLabel="Delete expense"
        busyLabel="Deleting…"
        danger
        busy={deleting !== null}
        error={deleteError}
        onConfirm={handleDelete}
        onCancel={() => {
          setConfirmDelete(null)
          setDeleteError('')
        }}
      />

      {activeTab === 'entries' && (
        <div id="panel-entries" role="tabpanel" aria-labelledby="tab-entries">
          <ExpenseFilters filters={filters} onChange={handleFilterChange} categories={allCategories} defaultFilters={DEFAULT_FILTERS} />

          {error && (
            <div className="dash-error" role="alert">
              <span className="dash-error-msg">{error}</span>
              <button
                type="button"
                className="btn btn-ghost dash-error-retry"
                onClick={() => fetchExpenses(filters, page)}
              >
                Try again
              </button>
            </div>
          )}

          {loading ? (
            <div className="dash-loading">
              <span className="loading-pulse">Loading…</span>
            </div>
          ) : (
            <ExpenseTable
              expenses={expenses}
              onAdd={() => setAddOpen(true)}
              onEdit={setEditId}
              onDelete={requestDelete}
              deleting={deleting}
            />
          )}

          {!loading && totalPages > 1 && (
            <div className="pagination">
              <button
                className="btn btn-ghost page-btn"
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                disabled={page === 0}
              >
                <svg
                  className="page-chevron"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <path d="M15 5l-7 7 7 7" />
                </svg>
                Prev
              </button>
              <span className="page-info">
                {page + 1} / {totalPages}
              </span>
              <button
                className="btn btn-ghost page-btn"
                onClick={() => setPage((p) => p + 1)}
                disabled={page >= totalPages - 1}
              >
                Next
                <svg
                  className="page-chevron"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <path d="M9 5l7 7-7 7" />
                </svg>
              </button>
            </div>
          )}
        </div>
      )}

      <style>{`
        .dash { padding-top: 2rem; }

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
          color: var(--text-2);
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

        /* Two clear zones: navigation (tab-switcher) on the left, the grouped
           data-scope cluster (date + currency) pushed to the right. */
        .tab-row {
          display: flex;
          align-items: center;
          gap: 1rem;
          margin-bottom: 1.25rem;
        }

        .tab-switcher {
          display: inline-flex;
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: 4px;
          overflow: hidden;
        }

        /* Scope cluster reads as ONE unit: shared label + hairline frame so the
           date range and currency toggle are visibly "the data scope", set apart
           from the navigation tabs. */
        .scope-cluster {
          margin-left: auto;
          display: inline-flex;
          align-items: center;
          gap: 0.625rem;
          padding: 0.3125rem 0.5rem 0.3125rem 0.75rem;
          border: 1px solid var(--border);
          border-radius: 6px;
        }

        .scope-label {
          font-size: 0.625rem;
          font-weight: 600;
          letter-spacing: 0.12em;
          text-transform: uppercase;
          color: var(--text-2);
          user-select: none;
        }

        .currency-toggle {
          display: inline-flex;
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: 4px;
          overflow: hidden;
        }

        .cur-btn {
          padding: 0.4375rem 0.875rem;
          font-size: 0.75rem;
          font-weight: 500;
          letter-spacing: 0.04em;
          color: var(--text-2);
          background: transparent;
          border: none;
          cursor: pointer;
          transition: background 0.12s ease, color 0.12s ease;
        }
        .cur-btn:hover {
          background: var(--surface-2);
          color: var(--text-1);
        }
        .cur-active {
          background: var(--accent-dim) !important;
          color: var(--accent) !important;
        }

        .tab-btn {
          padding: 0.4375rem 1.125rem;
          font-size: 0.75rem;
          font-weight: 500;
          letter-spacing: 0.04em;
          color: var(--text-2);
          background: transparent;
          border: none;
          cursor: pointer;
          transition: background 0.12s ease, color 0.12s ease;
        }

        .tab-btn:hover {
          background: var(--surface-2);
          color: var(--text-1);
        }

        .tab-active {
          background: var(--accent-dim) !important;
          color: var(--accent) !important;
        }

        .dash-error {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 1rem;
          flex-wrap: wrap;
          color: var(--red);
          font-size: 0.875rem;
          padding: 0.75rem 1rem;
          background: var(--red-dim);
          border-radius: 4px;
          margin-bottom: 1rem;
        }

        .dash-error-msg { flex: 1 1 auto; }

        .dash-error-retry { flex: 0 0 auto; }

        .dash-loading {
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 4rem;
          color: var(--text-2);
        }

        .loading-pulse {
          animation: pulse 1.4s ease-in-out infinite;
          font-size: 0.875rem;
        }

        @keyframes pulse {
          0%, 100% { opacity: 0.4; }
          50% { opacity: 1; }
        }

        /* Reduced motion: no perpetual pulse — hold the label fully legible. */
        @media (prefers-reduced-motion: reduce) {
          .loading-pulse { animation: none; opacity: 1; }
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
          color: var(--text-2);
          font-family: var(--font-jetbrains), monospace;
        }

        .page-btn {
          display: inline-flex;
          align-items: center;
          gap: 0.375rem;
        }

        .page-chevron {
          width: 0.875rem;
          height: 0.875rem;
          color: var(--text-2);
          flex-shrink: 0;
        }

        /* Narrow screens: stack navigation above the scope cluster so the two
           zones read top-to-bottom instead of six controls wrapping unpredictably.
           Drop the "SCOPE" word to reclaim width so the date range and currency
           toggle stay inline on one row instead of the currency wrapping alone. */
        @media (max-width: 480px) {
          .tab-row {
            flex-direction: column;
            align-items: stretch;
            gap: 0.75rem;
          }
          .tab-switcher { align-self: flex-start; }
          .scope-label { display: none; }
          .scope-cluster {
            margin-left: 0;
            flex-wrap: nowrap;
            justify-content: space-between;
            padding-left: 0.5rem;
          }
        }
      `}</style>
    </div>
  )
}

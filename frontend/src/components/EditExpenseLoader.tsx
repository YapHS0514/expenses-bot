'use client'

import { useState, useEffect } from 'react'
import { api } from '@/lib/api'
import EditExpenseForm from './EditExpenseForm'
import type { Category, Expense } from '@/types/expense'

interface Props {
  shortId: string
  onSuccess?: () => void
  onCancel?: () => void
}

export default function EditExpenseLoader({ shortId, onSuccess, onCancel }: Props) {
  const [expense, setExpense] = useState<Expense | null>(null)
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      try {
        // Independent requests — fetch in parallel rather than one-after-another
        const [found, categoryList] = await Promise.all([
          api.expenses.get(shortId),
          api.categories.list().catch(() => ({ items: [] as Category[] })),
        ])
        if (!controller.signal.aborted) {
          setExpense(found)
          setCategories(categoryList.items)
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Expense not found')
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    load()
    return () => controller.abort()
  }, [shortId])

  if (loading) {
    return (
      <div className="loader-state">
        <span className="loader-pulse">Loading…</span>
        <style>{`
          .loader-state { display:flex; justify-content:center; padding:2rem; color: var(--text-2); }
          .loader-pulse { animation: pulse 1.4s ease-in-out infinite; font-size:0.875rem; }
          @keyframes pulse { 0%,100%{opacity:.4} 50%{opacity:1} }
          @media (prefers-reduced-motion: reduce) {
            .loader-pulse { animation: none; opacity: 1; }
          }
        `}</style>
      </div>
    )
  }

  if (error || !expense) {
    return (
      <p style={{ color: 'var(--red)', fontSize: '0.875rem', margin: 0 }}>
        {error || 'Expense not found'}
      </p>
    )
  }

  return (
    <EditExpenseForm
      expense={expense}
      shortId={shortId}
      categories={categories}
      onSuccess={onSuccess}
      onCancel={onCancel}
    />
  )
}

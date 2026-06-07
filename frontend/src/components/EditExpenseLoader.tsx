'use client'

import { useState, useEffect } from 'react'
import { api } from '@/lib/api'
import EditExpenseForm from './EditExpenseForm'
import type { Expense } from '@/types/expense'

export default function EditExpenseLoader({ shortId }: { shortId: string }) {
  const [expense, setExpense] = useState<Expense | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    async function load() {
      try {
        const found = await api.expenses.get(shortId)
        setExpense(found)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Expense not found')
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [shortId])

  if (loading) {
    return (
      <div className="loader-state">
        <span className="loader-pulse">Loading…</span>
        <style>{`
          .loader-state { display:flex; justify-content:center; padding:2rem; color:var(--text-3); }
          .loader-pulse { animation: pulse 1.4s ease-in-out infinite; font-size:0.875rem; }
          @keyframes pulse { 0%,100%{opacity:.4} 50%{opacity:1} }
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

  return <EditExpenseForm expense={expense} shortId={shortId} />
}

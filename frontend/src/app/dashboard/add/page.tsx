import Link from 'next/link'
import AddExpenseForm from '@/components/AddExpenseForm'

export default function AddExpensePage() {
  return (
    <div className="form-page">
      <div className="form-page-header">
        <Link href="/dashboard" className="back-link">← Back</Link>
        <h1 className="form-page-title">Add Expense</h1>
      </div>
      <div className="form-card">
        <AddExpenseForm />
      </div>

      <style>{`
        .form-page {
          padding-top: 2rem;
          max-width: 560px;
        }
        .form-page-header {
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
          margin-bottom: 1.5rem;
        }
        .back-link {
          font-size: 0.8125rem;
          color: var(--text-3);
          text-decoration: none;
          transition: color 0.12s ease;
          letter-spacing: 0.02em;
        }
        .back-link:hover { color: var(--text-1); }
        .form-page-title {
          font-family: var(--font-playfair), serif;
          font-size: 1.75rem;
          font-weight: 600;
          color: var(--text-1);
          margin: 0;
        }
        .form-card {
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: 8px;
          padding: 1.75rem;
        }
      `}</style>
    </div>
  )
}

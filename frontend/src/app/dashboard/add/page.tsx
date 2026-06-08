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
    </div>
  )
}

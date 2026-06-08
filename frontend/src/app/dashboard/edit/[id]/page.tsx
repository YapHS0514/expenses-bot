import Link from 'next/link'
import EditExpenseLoader from '@/components/EditExpenseLoader'

export default async function EditExpensePage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params

  return (
    <div className="form-page">
      <div className="form-page-header">
        <Link href="/dashboard" className="back-link">← Back</Link>
        <h1 className="form-page-title">Edit Expense</h1>
      </div>
      <div className="form-card">
        <EditExpenseLoader shortId={id} />
      </div>
    </div>
  )
}

'use client'

import Link from 'next/link'
import type { Expense } from '@/types/expense'
import { formatAmount, formatDate, formatTime } from '@/lib/utils'

interface Props {
  expenses: Expense[]
  onDelete: (id: string) => void
  deleting: string | null
}

export default function ExpenseTable({ expenses, onDelete, deleting }: Props) {
  if (expenses.length === 0) {
    return (
      <div className="table-empty">
        <span className="table-empty-icon">◈</span>
        <p>No expenses found</p>
      </div>
    )
  }

  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th className="col-date">Date</th>
            <th className="col-category">Category</th>
            <th className="col-amount">Amount</th>
            <th className="col-desc">Description</th>
            <th className="col-source">Via</th>
            <th className="col-id">ID</th>
            <th className="col-actions" />
          </tr>
        </thead>
        <tbody>
          {expenses.map((exp) => {
            const shortId = exp.id.slice(0, 8)
            return (
              <tr key={exp.id} className="table-row">
                <td className="col-date cell-date">
                  <span className="cell-date-day">{formatDate(exp.created_at)}</span>
                  <span className="cell-date-time">{formatTime(exp.created_at)}</span>
                </td>
                <td className="col-category">
                  <span className="category-chip">{exp.category.toUpperCase()}</span>
                </td>
                <td className="col-amount">
                  <span className={`amount ${exp.currency === 'SGD' ? 'sgd' : 'myr'}`}>
                    {formatAmount(exp.amount, exp.currency)}
                  </span>
                  <span className="currency-tag">{exp.currency}</span>
                </td>
                <td className="col-desc cell-desc">
                  {exp.description || <span className="no-desc">—</span>}
                </td>
                <td className="col-source">
                  <span className={`source-dot ${exp.source}`} title={exp.source}>
                    {exp.source === 'telegram' ? '✈' : '⌨'}
                  </span>
                </td>
                <td className="col-id">
                  <code className="id-chip">{shortId}</code>
                </td>
                <td className="col-actions">
                  <div className="row-actions">
                    {/* Pass full UUID — backend uses .eq() instead of LIKE filter */}
                    <Link href={`/dashboard/edit/${exp.id}`} className="action-btn edit-btn" title="Edit">
                      ✎
                    </Link>
                    <button
                      onClick={() => onDelete(exp.id)}
                      className="action-btn delete-btn"
                      disabled={deleting === exp.id}
                      title="Delete"
                    >
                      {deleting === exp.id ? '…' : '✕'}
                    </button>
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>

      <style>{`
        .table-wrap {
          overflow-x: auto;
          border: 1px solid var(--border);
          border-radius: 6px;
        }

        .table-empty {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 0.75rem;
          padding: 4rem 2rem;
          color: var(--text-2);
          font-size: 0.875rem;
        }
        .table-empty-icon {
          font-size: 2rem;
          color: var(--border-light);
        }
        .table-empty p { margin: 0; }

        .table {
          width: 100%;
          border-collapse: collapse;
          font-size: 0.8125rem;
        }

        .table thead tr {
          border-bottom: 1px solid var(--border);
        }

        .table th {
          padding: 0.625rem 1rem;
          text-align: left;
          font-size: 0.6875rem;
          font-weight: 500;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          color: var(--text-2);
          white-space: nowrap;
          background: var(--surface);
        }

        .table-row {
          border-bottom: 1px solid var(--border);
          transition: background 0.1s ease;
        }
        .table-row:last-child { border-bottom: none; }
        .table-row:hover { background: var(--surface); }
        .table-row:hover .row-actions { opacity: 1; }

        .table td {
          padding: 0.75rem 1rem;
          vertical-align: middle;
        }

        .col-date { width: 100px; }
        .col-category { width: 130px; }
        .col-amount { width: 140px; }
        .col-desc { max-width: 240px; }
        .col-source { width: 48px; text-align: center; }
        .col-id { width: 100px; }
        .col-actions { width: 72px; }

        .cell-date {
          font-size: 0.75rem;
          color: var(--text-2);
          white-space: nowrap;
        }
        .cell-date-day {
          display: block;
        }
        .cell-date-time {
          display: block;
          font-family: var(--font-jetbrains), monospace;
          font-size: 0.6875rem;
          color: var(--text-2);
          margin-top: 1px;
        }

        .category-chip {
          font-size: 0.6875rem;
          font-weight: 500;
          letter-spacing: 0.06em;
          color: var(--text-2);
          background: var(--surface-2);
          border: 1px solid var(--border);
          border-radius: 3px;
          padding: 0.2rem 0.5rem;
        }

        .amount {
          font-family: var(--font-jetbrains), monospace;
          font-size: 0.875rem;
          font-weight: 500;
          display: block;
        }
        .amount.sgd { color: var(--sgd); }
        .amount.myr { color: var(--myr); }

        .currency-tag {
          font-size: 0.625rem;
          letter-spacing: 0.06em;
          color: var(--text-2);
          margin-top: 1px;
          display: block;
        }

        .cell-desc {
          color: var(--text-2);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .no-desc { color: var(--text-2); }

        .source-dot { font-size: 0.875rem; cursor: default; }
        .source-dot.telegram, .source-dot.web { color: var(--text-2); }

        .id-chip {
          font-family: var(--font-jetbrains), monospace;
          font-size: 0.6875rem;
          color: var(--text-2);
          background: var(--surface-2);
          border: 1px solid var(--border);
          border-radius: 3px;
          padding: 0.15rem 0.375rem;
          letter-spacing: 0.04em;
        }

        .row-actions {
          display: flex;
          gap: 0.25rem;
          opacity: 0;
          transition: opacity 0.15s ease;
        }

        .action-btn {
          width: 28px;
          height: 28px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          border-radius: 4px;
          border: 1px solid var(--border);
          background: var(--surface-2);
          color: var(--text-2);
          font-size: 0.875rem;
          cursor: pointer;
          text-decoration: none;
          transition: background 0.12s ease, color 0.12s ease, border-color 0.12s ease;
        }
        .edit-btn:hover {
          background: var(--accent-dim);
          color: var(--accent);
          border-color: var(--accent);
        }
        .delete-btn:hover {
          background: var(--red-dim);
          color: var(--red);
          border-color: var(--red);
        }
        .delete-btn:disabled { opacity: 0.4; cursor: not-allowed; }
      `}</style>
    </div>
  )
}

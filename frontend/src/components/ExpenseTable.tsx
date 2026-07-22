'use client'

import type { Expense } from '@/types/expense'
import { formatAmount, formatDate, formatTime } from '@/lib/utils'
import { categoryColor } from '@/lib/categoryColors'

interface Props {
  expenses: Expense[]
  onAdd: () => void
  onEdit: (id: string) => void
  onDelete: (id: string) => void
  deleting: string | null
}

// Hairline stroke icons — shared attrs mirror DateRangePicker's SVG pattern
// (viewBox 0 0 24 24, fill none, stroke currentColor, round caps/joins).
function EditIcon() {
  return (
    <svg
      className="action-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  )
}

function DeleteIcon() {
  return (
    <svg
      className="action-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M4 7h16" />
      <path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
      <path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12" />
      <path d="M10 11v6M14 11v6" />
    </svg>
  )
}

function TelegramIcon() {
  // Paper-plane mark for Telegram-sourced entries.
  return (
    <svg
      className="source-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M21 4 3 11l6 2.5L21 4Z" />
      <path d="M21 4 11 21l-2-7.5L21 4Z" />
    </svg>
  )
}

function WebIcon() {
  // Monitor mark for web-sourced entries.
  return (
    <svg
      className="source-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <rect x="3" y="4" width="18" height="12" rx="1.5" />
      <path d="M8 20h8M12 16v4" />
    </svg>
  )
}

function LedgerMark() {
  // Art-deco diamond/ledger motif for the empty state (decoration tier).
  return (
    <svg
      className="empty-mark"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12 2 22 12 12 22 2 12Z" />
      <path d="M12 6 18 12 12 18 6 12Z" />
      <path d="M9.5 12h5" />
    </svg>
  )
}

export default function ExpenseTable({ expenses, onAdd, onEdit, onDelete, deleting }: Props) {
  if (expenses.length === 0) {
    return (
      <div className="table-empty">
        <span className="table-empty-icon">
          <LedgerMark />
        </span>
        <p className="table-empty-title">No expenses in this range yet</p>
        <button type="button" onClick={onAdd} className="btn btn-primary table-empty-cta">
          Add your first expense
        </button>

        <style>{`
          .table-empty {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 0.875rem;
            padding: 4rem 2rem;
            text-align: center;
          }
          .table-empty-icon {
            display: inline-flex;
            color: var(--border-light);
          }
          .empty-mark {
            width: 40px;
            height: 40px;
          }
          .table-empty-title {
            margin: 0;
            font-family: var(--font-playfair), serif;
            font-size: 1rem;
            color: var(--text-1);
            letter-spacing: 0.01em;
          }
          .table-empty-cta {
            margin-top: 0.25rem;
          }
        `}</style>
      </div>
    )
  }

  return (
    <div className="table-wrap">
      <table className="table" aria-label="Expenses">
        <thead>
          <tr>
            <th className="col-date">Date</th>
            <th className="col-category">Category</th>
            <th className="col-amount">Amount</th>
            <th className="col-desc">Description</th>
            <th className="col-source">Via</th>
            <th className="col-id">ID</th>
            <th className="col-actions"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {expenses.map((exp) => {
            const shortId = exp.id.slice(0, 8)
            return (
              <tr key={exp.id} className="table-row">
                <td className="col-date cell-date" data-label="Date">
                  <span className="cell-date-day">{formatDate(exp.created_at)}</span>
                  <span className="cell-date-time">{formatTime(exp.created_at)}</span>
                </td>
                <td className="col-category" data-label="Category">
                  <span className="category-tag">
                    <span
                      className="category-dot"
                      style={{ background: categoryColor(exp.category) }}
                      aria-hidden
                    />
                    <span className="category-label">{exp.category.toUpperCase()}</span>
                  </span>
                </td>
                <td className="col-amount" data-label="Amount">
                  <span className={`amount ${exp.currency === 'SGD' ? 'sgd' : 'myr'}`}>
                    {formatAmount(exp.amount, exp.currency)}
                  </span>
                  <span className="currency-tag">{exp.currency}</span>
                </td>
                <td className="col-desc cell-desc" data-label="Description">
                  {exp.description || <span className="no-desc">—</span>}
                </td>
                <td className="col-source" data-label="Via">
                  <span
                    className={`source-dot ${exp.source}`}
                    role="img"
                    aria-label={`Added via ${exp.source}`}
                    title={exp.source}
                  >
                    {exp.source === 'telegram' ? <TelegramIcon /> : <WebIcon />}
                  </span>
                </td>
                <td className="col-id" data-label="ID">
                  <code className="id-chip">{shortId}</code>
                </td>
                <td className="col-actions">
                  <div className="row-actions">
                    {/* Pass full UUID — backend uses .eq() instead of LIKE filter */}
                    <button
                      type="button"
                      onClick={() => onEdit(exp.id)}
                      className="action-btn edit-btn"
                      aria-label={`Edit ${exp.category} expense`}
                      title="Edit"
                    >
                      <EditIcon />
                    </button>
                    <button
                      onClick={() => onDelete(exp.id)}
                      className="action-btn delete-btn"
                      disabled={deleting === exp.id}
                      aria-label={`Delete ${exp.category} expense`}
                      title="Delete"
                    >
                      {deleting === exp.id ? <span className="action-busy" aria-hidden>…</span> : <DeleteIcon />}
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
          border: 1px solid var(--border-light);
          border-radius: 6px;
          /* Raised marble slab: the ledger sits on a lit surface, not the pure
             void. A real brass top rule — a single fitting catching light. */
          background: var(--surface);
          border-top: 2px solid var(--accent);
        }

        .table {
          width: 100%;
          border-collapse: collapse;
          font-size: 0.8125rem;
        }

        /* Brass rule under the header separates the ledger's column titles
           from its figures — a fuller warm accent line up top. */
        .table thead tr {
          border-bottom: 2px solid var(--accent-dim);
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
          background: var(--surface-2);
        }

        /* Crisper --border-light dividers so each entry is clearly bounded,
           not lost in the near-black void. */
        .table-row {
          border-bottom: 1px solid var(--border);
          transition: background 0.12s ease;
        }
        .table-row:last-child { border-bottom: none; }
        /* Zebra banding — alternating ruled lines carry the eye down the column
           of figures, like entries in a bank book. Tonal, not decorative. */
        .table-row:nth-child(even) { background: var(--surface-2); }
        /* Warm brass-dim hover — a fitting catching low light as you reach. */
        .table-row:hover { background: var(--accent-dim); }
        /* P0: reveal row actions on hover AND keyboard focus — opacity:0 alone
           left Edit/Delete unreachable for keyboard users. */
        .table-row:hover .row-actions,
        .table-row:focus-within .row-actions { opacity: 1; }

        .table td {
          padding: 0.75rem 1rem;
          vertical-align: middle;
        }

        .col-date { width: 100px; }
        .col-category { width: 150px; }
        .col-amount { width: 140px; }
        .col-desc { max-width: 240px; }
        .col-source { width: 48px; text-align: center; }
        .col-id { width: 100px; }
        .col-actions { width: 72px; }

        /* --- Intra-row hierarchy (T1 desktop) ---------------------------------
           Category is the promoted ivory anchor per row; Date / Description /
           Via / ID stay in the faint --text-2 tier; the currency-colored mono
           amount is the number focal point. Only two text tones in play. */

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

        /* Ivory anchor: the category is what users scan by. A small
           identity-colored dot gives the row its pop of color while the label
           stays ivory — deco definition, not a loud filled chip. */
        .category-tag {
          display: inline-flex;
          align-items: center;
          gap: 0.5rem;
        }
        .category-dot {
          flex: 0 0 auto;
          width: 8px;
          height: 8px;
          border-radius: 50%;
        }
        .category-label {
          font-size: 0.75rem;
          font-weight: 600;
          letter-spacing: 0.06em;
          color: var(--text-1);
        }

        .amount {
          font-family: var(--font-jetbrains), monospace;
          font-size: 1rem;
          font-weight: 700;
          letter-spacing: 0.01em;
          display: block;
        }
        .amount.sgd { color: var(--sgd); }
        .amount.myr { color: var(--myr); }

        .currency-tag {
          font-family: var(--font-jetbrains), monospace;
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
        /* Non-text placeholder — drops to the decoration tier so a real
           description reads heavier than a blank one. */
        .no-desc { color: var(--border-light); }

        .source-dot {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          color: var(--text-2);
          cursor: default;
        }
        .source-icon {
          width: 15px;
          height: 15px;
        }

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
        /* Touch devices can't hover — keep actions permanently visible. */
        @media (hover: none) {
          .row-actions { opacity: 1; }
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
        .action-icon {
          width: 15px;
          height: 15px;
        }
        .action-busy { line-height: 1; }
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

        /* ≥44px touch targets on coarse pointers — visual size unchanged on desktop. */
        @media (pointer: coarse) {
          .action-btn { width: 44px; height: 44px; }
        }

        @media (prefers-reduced-motion: reduce) {
          .table-row,
          .row-actions,
          .action-btn { transition: none; }
        }

        /* ---------------------------------------------------------------------
           Mobile stacked cards (T1 mobile). The 7-column table can't fit a
           phone, so each row becomes a RAISED, BOUNDED card — a distinct object
           lifted onto --surface-2 with a full --border-light frame — laid out
           on a 2-col × 2-row grid that matches the design sketch:

             ┌──────────────────────────────────────────────┐
             │  $17.85 sgd                    ● FOOD         │  r1
             │                                02 Jul 26      │  r2 (date under cat)
             │  bar                     [src] [edit] [del]   │  r3
             └──────────────────────────────────────────────┘

           col1 = amount / description (left), col2 = category+date / actions
           (right). Explicit grid-row/column placement makes it robust to the
           desktop <td> DOM order. ID hidden; label pills suppressed.
        --------------------------------------------------------------------- */
        @media (max-width: 640px) {
          .table-wrap {
            overflow-x: visible;
            border: none;
            border-radius: 0;
            border-top: none;
            background: transparent;
          }
          .table thead {
            position: absolute;
            width: 1px; height: 1px;
            overflow: hidden;
            clip: rect(0 0 0 0);
            white-space: nowrap;
          }
          .table, .table tbody { display: block; width: 100%; }

          /* Raised bounded card: tonal lift onto --surface-2 + full
             --border-light frame so each entry reads as its own object against
             the near-black canvas. Flat — no drop shadow, no side stripe. */
          .table-row {
            display: grid;
            grid-template-columns: 1fr auto;
            grid-template-rows: auto auto auto;
            align-items: baseline;
            column-gap: 1rem;
            background: var(--surface-2);
            border: 1px solid var(--border-light);
            border-radius: 8px;
            margin-bottom: 0.75rem;
            padding: 0.875rem 1rem;
          }
          .table-row:last-child { border-bottom: 1px solid var(--border-light); }
          .table-row:hover { background: var(--surface-2); }

          /* Reset the desktop generic-cell layout inside cards. */
          .table td {
            display: block;
            width: auto;
            max-width: none;
            padding: 0;
            border-bottom: none;
          }
          /* Hide desktop label pills by default; specific cells opt back in. */
          .table td::before { content: none; }

          /* Row 1 left: amount — the large currency-colored mono lead figure. */
          .col-amount {
            grid-column: 1;
            grid-row: 1;
            display: flex;
            align-items: baseline;
            gap: 0.375rem;
          }
          .col-amount .amount {
            display: inline;
            font-size: 1.375rem;
            font-weight: 600;
          }
          .col-amount .currency-tag {
            display: inline;
            margin-top: 0;
            font-size: 0.6875rem;
          }

          /* Row 1 right: category dot + ivory label, top-right anchor. */
          .col-category {
            grid-column: 2;
            grid-row: 1;
            justify-self: end;
          }
          .col-category .category-tag {
            justify-content: flex-end;
          }
          .col-category .category-label {
            font-size: 0.6875rem;
          }

          /* Row 2 right: date sits directly UNDER the category, right-aligned,
             faint, with the time in mono. */
          .col-date {
            grid-column: 2;
            grid-row: 2;
            justify-self: end;
          }
          .cell-date {
            display: flex;
            align-items: baseline;
            justify-content: flex-end;
            gap: 0.5rem;
            margin-top: 0.25rem;
          }
          .cell-date-day, .cell-date-time { display: inline; margin-top: 0; }

          /* Row 3 left: description — readable, wraps cleanly, room to breathe. */
          .col-desc {
            grid-column: 1;
            grid-row: 3;
            align-self: center;
          }
          .cell-desc {
            white-space: normal;
            text-align: left;
            overflow: visible;
            text-overflow: clip;
            margin-top: 0.75rem;
            color: var(--text-1);
            font-size: 0.8125rem;
            line-height: 1.45;
            word-break: break-word;
            overflow-wrap: anywhere;
          }
          .cell-desc .no-desc { color: var(--border-light); }

          /* Row 3 right: action cluster — small source glyph grouped WITH the
             edit + delete buttons (source is no longer a wide centered row). */
          .col-source {
            grid-column: 2;
            grid-row: 3;
            display: inline-flex;
            align-items: center;
            justify-self: end;
            margin-top: 0.75rem;
            padding-right: 0.5rem;
          }
          .col-source::before { content: none; }
          .col-source .source-icon { width: 14px; height: 14px; }

          /* Low-value fields removed on mobile — does not touch desktop DOM. */
          .col-id { display: none; }

          .col-actions {
            grid-column: 2;
            grid-row: 3;
            display: flex;
            justify-content: flex-end;
            align-items: center;
            margin-top: 0.75rem;
          }
          .col-actions::before { content: none; }
          .row-actions { opacity: 1; }
        }
      `}</style>
    </div>
  )
}

"use client";

import type { Filters } from "@/types/expense";

interface Props {
  filters: Filters;
  onChange: (f: Filters) => void;
  categories: string[];
  defaultFilters?: Filters;
}

export default function ExpenseFilters({
  filters,
  onChange,
  categories,
  defaultFilters,
}: Props) {
  const defaults = defaultFilters ?? {
    category: "",
    currency: "",
    from_date: "",
    to_date: "",
  };

  function set(partial: Partial<Filters>) {
    onChange({ ...filters, ...partial });
  }

  function clear() {
    onChange(defaults);
  }

  const hasFilters =
    filters.category !== (defaults.category ?? "") ||
    filters.currency !== (defaults.currency ?? "") ||
    filters.from_date !== (defaults.from_date ?? "") ||
    filters.to_date !== (defaults.to_date ?? "");

  return (
    <div className="filters">
      <div className="filters-row">
        <input
          type="date"
          value={filters.from_date ?? ""}
          onChange={(e) => set({ from_date: e.target.value })}
          className="filter-date"
          aria-label="From date"
          style={{ width: "auto" }}
        />
        <span className="filter-date-sep">–</span>
        <input
          type="date"
          value={filters.to_date ?? ""}
          onChange={(e) => set({ to_date: e.target.value })}
          className="filter-date"
          aria-label="To date"
          style={{ width: "auto" }}
        />

        <select
          value={filters.category ?? ""}
          onChange={(e) => set({ category: e.target.value })}
          className="filter-select"
          aria-label="Filter by category"
        >
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c.toUpperCase()}
            </option>
          ))}
        </select>

        <div className="currency-toggle">
          {(["", "SGD", "MYR"] as const).map((cur) => (
            <button
              key={cur}
              onClick={() => set({ currency: cur as Filters["currency"] })}
              className={`cur-btn${filters.currency === cur ? " cur-active" : ""}`}
            >
              {cur || "ALL"}
            </button>
          ))}
        </div>

        {hasFilters && (
          <button onClick={clear} className="btn btn-ghost filter-clear">
            Clear
          </button>
        )}
      </div>

      <style>{`
        .filters {
          margin-bottom: 1.25rem;
        }
        .filters-row {
          display: flex;
          align-items: center;
          gap: 0.75rem;
          flex-wrap: wrap;
        }
        .filter-select {
          width: auto;
          min-width: 160px;
          padding: 0.4375rem 0.75rem;
          font-size: 0.8125rem;
          background: var(--surface);
          color: var(--text-2);
          border: 1px solid var(--border);
          border-radius: 4px;
          cursor: pointer;
        }
        .filter-date {
          padding: 0.4375rem 0.75rem;
          font-size: 0.8125rem;
          background: var(--surface);
          color: var(--text-2);
          border: 1px solid var(--border);
          border-radius: 4px;
          color-scheme: dark;
        }
        .filter-date-sep {
          color: var(--text-3);
          font-size: 0.875rem;
        }
        .currency-toggle {
          display: flex;
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: 4px;
          overflow: hidden;
          margin-left:auto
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
        .filter-clear {
          font-size: 0.75rem;
          padding: 0.4375rem 0.75rem;
          color: var(--text-3);
        }
        .filter-clear:hover {
          color: var(--text-1);
        }
      `}</style>
    </div>
  );
}

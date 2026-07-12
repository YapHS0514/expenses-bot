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
    currency: "SGD",
    from_date: "",
    to_date: "",
  };

  function set(partial: Partial<Filters>) {
    onChange({ ...filters, ...partial });
  }

  // Date range and currency live on the shared tab row, so this filter only
  // manages category vs default.
  const hasFilters = filters.category !== (defaults.category ?? "");

  function clearCategory() {
    onChange({ ...filters, category: "" });
  }

  return (
    <div className="filters">
      <div className="filters-row">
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

        {hasFilters && (
          <button onClick={clearCategory} className="btn btn-ghost filter-clear">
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

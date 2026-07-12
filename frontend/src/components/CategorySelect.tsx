"use client";

import * as React from "react";

interface Option {
  id: string;
  name: string;
}

interface Props {
  value: string;
  onChange: (name: string) => void;
  options: Option[];
  loading?: boolean;
  disabled?: boolean;
  emptyLabel?: string;
  id?: string;
  autoFocus?: boolean;
  required?: boolean;
}

export default function CategorySelect({
  value,
  onChange,
  options,
  loading = false,
  disabled = false,
  emptyLabel = "No categories available",
  id,
  autoFocus,
  required,
}: Props) {
  const [open, setOpen] = React.useState(false);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const isDisabled = disabled || loading || options.length === 0;

  const selectedLabel = React.useMemo(() => {
    if (loading) return "Loading categories…";
    if (options.length === 0) return emptyLabel;
    return value ? value.toUpperCase() : "Select category";
  }, [loading, options.length, value, emptyLabel]);

  React.useEffect(() => {
    if (autoFocus) triggerRef.current?.focus();
  }, [autoFocus]);

  React.useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="cs-root" ref={rootRef}>
      {/* Hidden native input keeps the form's `required` validation working
          without shipping a real <select> UI. */}
      {required && <input type="text" value={value} onChange={() => {}} required tabIndex={-1} aria-hidden className="cs-hidden" />}

      <button
        ref={triggerRef}
        id={id}
        type="button"
        className={`cs-trigger${open ? " cs-open" : ""}`}
        onClick={() => !isDisabled && setOpen((o) => !o)}
        disabled={isDisabled}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className={`cs-label${value ? "" : " cs-placeholder"}`}>{selectedLabel}</span>
        <svg
          className="cs-chev"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>

      {open && (
        <ul className="cs-pop" role="listbox">
          {options.map((opt) => {
            const active = opt.name === value;
            return (
              <li key={opt.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  className={`cs-option${active ? " cs-option-active" : ""}`}
                  onClick={() => {
                    onChange(opt.name);
                    setOpen(false);
                    triggerRef.current?.focus();
                  }}
                >
                  {opt.name.toUpperCase()}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <style>{`
        .cs-root {
          position: relative;
          width: 100%;
        }
        .cs-hidden {
          position: absolute;
          opacity: 0;
          pointer-events: none;
          width: 1px;
          height: 1px;
          padding: 0;
          border: 0;
        }
        .cs-trigger {
          display: flex;
          align-items: center;
          justify-content: space-between;
          width: 100%;
          padding: 0.5rem 0.75rem;
          font-family: inherit;
          font-size: 0.875rem;
          color: var(--text-1);
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: 4px;
          cursor: pointer;
          text-align: left;
          transition: border-color 0.15s ease, background 0.15s ease;
        }
        .cs-trigger:hover:not(:disabled) {
          border-color: var(--border-light);
        }
        .cs-trigger:focus-visible,
        .cs-open {
          outline: none;
          border-color: var(--accent);
        }
        .cs-trigger:disabled {
          opacity: 0.55;
          cursor: not-allowed;
        }
        .cs-label {
          letter-spacing: 0.03em;
        }
        .cs-placeholder {
          color: var(--text-3);
        }
        .cs-chev {
          width: 0.875rem;
          height: 0.875rem;
          color: var(--text-3);
          flex-shrink: 0;
          transition: transform 0.15s ease, color 0.15s ease;
        }
        .cs-open .cs-chev {
          transform: rotate(180deg);
          color: var(--text-2);
        }

        .cs-pop {
          position: absolute;
          top: calc(100% + 0.375rem);
          left: 0;
          right: 0;
          z-index: 40;
          list-style: none;
          margin: 0;
          padding: 0.25rem;
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: 6px;
          box-shadow: 0 12px 32px rgba(0, 0, 0, 0.55);
          max-height: 16rem;
          overflow-y: auto;
        }
        .cs-option {
          display: block;
          width: 100%;
          padding: 0.5rem 0.75rem;
          font-family: inherit;
          font-size: 0.8125rem;
          letter-spacing: 0.04em;
          color: var(--text-2);
          background: transparent;
          border: none;
          border-radius: 4px;
          text-align: left;
          cursor: pointer;
          transition: background 0.1s ease, color 0.1s ease;
        }
        .cs-option:hover {
          background: var(--surface-2);
          color: var(--text-1);
        }
        .cs-option-active {
          background: var(--accent-dim);
          color: var(--accent);
        }
      `}</style>
    </div>
  );
}

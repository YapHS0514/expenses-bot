"use client";

import * as React from "react";

import { useListboxNavigation } from "@/lib/useListboxNavigation";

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
  const listRef = React.useRef<HTMLUListElement>(null);
  const isDisabled = disabled || loading || options.length === 0;

  const listboxId = id ? `${id}-listbox` : "cs-listbox";
  const optionId = (i: number) => `${listboxId}-opt-${i}`;

  const selectedLabel = React.useMemo(() => {
    if (loading) return "Loading categories…";
    if (options.length === 0) return emptyLabel;
    return value ? value.toUpperCase() : "Select category";
  }, [loading, options.length, value, emptyLabel]);

  function selectAt(i: number) {
    const opt = options[i];
    if (!opt) return;
    onChange(opt.name);
    setOpen(false);
    triggerRef.current?.focus();
  }

  // Shared listbox keyboard model (Arrow / Home / End / Enter / Escape / Tab).
  const { activeIndex, setActiveIndex, handleKeyDown } = useListboxNavigation({
    itemCount: options.length,
    onSelect: selectAt,
    onEscape: () => {
      setOpen(false);
      triggerRef.current?.focus();
    },
    onTab: () => setOpen(false),
  });

  function openList(toIndex?: number) {
    const sel = options.findIndex((o) => o.name === value);
    setActiveIndex(toIndex ?? (sel >= 0 ? sel : 0));
    setOpen(true);
  }

  function onTriggerKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (isDisabled) return;
    if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      openList(e.key === "ArrowUp" ? options.length - 1 : undefined);
    }
  }

  React.useEffect(() => {
    if (autoFocus) triggerRef.current?.focus();
  }, [autoFocus]);

  // Close on outside click.
  React.useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  // On open, move focus into the listbox (nav is via aria-activedescendant).
  React.useEffect(() => {
    if (open) listRef.current?.focus();
  }, [open]);

  // Keep the highlighted option scrolled into view.
  React.useEffect(() => {
    if (!open) return;
    const el = listRef.current?.children[activeIndex] as HTMLElement | undefined;
    el?.scrollIntoView({ block: "nearest" });
  }, [open, activeIndex]);

  return (
    <div className="cs-root" ref={rootRef}>
      {/* Hidden native input keeps the form's `required` validation working
          without shipping a real <select> UI. */}
      {required && (
        <input type="text" value={value} onChange={() => {}} required tabIndex={-1} aria-hidden className="cs-hidden" />
      )}

      <button
        ref={triggerRef}
        id={id}
        type="button"
        className={`cs-trigger${open ? " cs-open" : ""}`}
        onClick={() => !isDisabled && (open ? setOpen(false) : openList())}
        onKeyDown={onTriggerKeyDown}
        disabled={isDisabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-required={required || undefined}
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
        <ul
          className="cs-pop"
          role="listbox"
          id={listboxId}
          aria-label="Categories"
          tabIndex={-1}
          ref={listRef}
          aria-activedescendant={optionId(activeIndex)}
          onKeyDown={handleKeyDown}
        >
          {options.map((opt, i) => {
            const selected = opt.name === value;
            const highlighted = i === activeIndex;
            return (
              <li
                key={opt.id}
                id={optionId(i)}
                role="option"
                aria-selected={selected}
                className={`cs-option${selected ? " cs-option-active" : ""}${highlighted ? " cs-option-hl" : ""}`}
                onClick={() => selectAt(i)}
                onMouseEnter={() => setActiveIndex(i)}
              >
                {opt.name.toUpperCase()}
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
          color: var(--text-2);
        }
        .cs-chev {
          width: 0.875rem;
          height: 0.875rem;
          color: var(--text-2);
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
        .cs-pop:focus {
          outline: none;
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
          border-radius: 4px;
          text-align: left;
          cursor: pointer;
          transition: background 0.1s ease, color 0.1s ease;
        }
        .cs-option:hover,
        .cs-option-hl {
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

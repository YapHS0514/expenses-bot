"use client";

import * as React from "react";
import { format, parse } from "date-fns";
import { DayPicker } from "react-day-picker";
import "react-day-picker/style.css";

interface Props {
  from: string; // "YYYY-MM-DD"
  to: string;
  onChange: (from: string, to: string) => void;
}

function toISODate(d: Date): string {
  return format(d, "yyyy-MM-dd");
}

function fromISODate(s: string): Date | undefined {
  if (!s) return undefined;
  return parse(s, "yyyy-MM-dd", new Date());
}

function formatButtonLabel(iso: string): string {
  const d = fromISODate(iso);
  if (!d) return "Select";
  const thisYear = d.getFullYear() === new Date().getFullYear();
  return format(d, thisYear ? "MMM d" : "MMM d, yyyy");
}

interface SingleProps {
  value: string;
  onChange: (iso: string) => void;
  ariaLabel: string;
  disabled?: (date: Date) => boolean;
}

function SingleDropdown({ value, onChange, ariaLabel, disabled }: SingleProps) {
  const [open, setOpen] = React.useState(false);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const selected = React.useMemo(() => fromISODate(value), [value]);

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
    <div className="dp-root" ref={rootRef}>
      <button
        type="button"
        className="dp-trigger"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel}
      >
        <span className="dp-label">{formatButtonLabel(value)}</span>
        <svg
          className="dp-icon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <rect x="3.5" y="5" width="17" height="15" rx="2" />
          <path d="M3.5 10h17" />
          <path d="M8 3.5v3M16 3.5v3" />
        </svg>
      </button>

      {open && (
        <div className="dp-pop" role="dialog" aria-label={ariaLabel}>
          <DayPicker
            mode="single"
            defaultMonth={selected ?? new Date()}
            selected={selected}
            onSelect={(d) => {
              if (!d) return;
              onChange(toISODate(d));
              setOpen(false);
            }}
            numberOfMonths={1}
            disabled={disabled}
            showOutsideDays
            weekStartsOn={0}
          />
        </div>
      )}
    </div>
  );
}

export default function DateRangePicker({ from, to, onChange }: Props) {
  const fromDate = React.useMemo(() => fromISODate(from), [from]);
  const toDate = React.useMemo(() => fromISODate(to), [to]);

  return (
    <div className="drp-split">
      <SingleDropdown
        value={from}
        onChange={(iso) => onChange(iso, to)}
        ariaLabel="Start date"
        disabled={(date) => {
          if (date > new Date()) return true;
          if (date < new Date("1900-01-01")) return true;
          if (toDate && date > toDate) return true;
          return false;
        }}
      />
      <svg
        className="drp-sep"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        role="img"
        aria-label="to"
      >
        <path d="M5 12h13" />
        <path d="M13 7l5 5-5 5" />
      </svg>
      <SingleDropdown
        value={to}
        onChange={(iso) => onChange(from, iso)}
        ariaLabel="End date"
        disabled={(date) => {
          if (date > new Date()) return true;
          if (date < new Date("1900-01-01")) return true;
          if (fromDate && date < fromDate) return true;
          return false;
        }}
      />

      <style>{`
        .drp-split {
          display: inline-flex;
          align-items: center;
          gap: 0.5rem;
        }
        .drp-sep {
          width: 0.875rem;
          height: 0.875rem;
          color: var(--text-2);
          flex-shrink: 0;
        }
        .dp-root {
          position: relative;
          display: inline-block;
        }
        .dp-trigger {
          display: inline-flex;
          align-items: center;
          gap: 0.5rem;
          padding: 0.4375rem 0.75rem;
          font-size: 0.8125rem;
          font-family: inherit;
          background: var(--surface);
          color: var(--text-2);
          border: 1px solid var(--border);
          border-radius: 4px;
          cursor: pointer;
          transition: background 0.12s ease, color 0.12s ease, border-color 0.12s ease;
        }
        .dp-trigger:hover {
          background: var(--surface-2);
          color: var(--text-1);
          border-color: var(--border-light);
        }
        .dp-label {
          letter-spacing: 0.02em;
        }
        .dp-icon {
          width: 0.875rem;
          height: 0.875rem;
          color: var(--text-2);
          flex-shrink: 0;
        }
        .dp-trigger:hover .dp-icon {
          color: var(--text-2);
        }
        .dp-pop {
          position: absolute;
          top: calc(100% + 0.375rem);
          right: 0;
          z-index: 40;
          padding: 0.875rem;
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: 8px;
          box-shadow: 0 12px 32px rgba(0, 0, 0, 0.55);
        }

        /* Skin react-day-picker to match the reference: subtle round highlight
           on the selected day, no font-size or weight change, sans body font. */
        .dp-pop .rdp-root {
          --rdp-accent-color: var(--accent);
          --rdp-accent-background-color: var(--accent-dim);
          --rdp-background-color: transparent;
          --rdp-day-height: 2rem;
          --rdp-day-width: 2rem;
          --rdp-day_button-height: 1.75rem;
          --rdp-day_button-width: 1.75rem;
          --rdp-day_button-border-radius: 999px;
          --rdp-selected-border: none;
          --rdp-today-color: var(--accent);
          --rdp-outside-opacity: 0.25;
          --rdp-disabled-opacity: 0.2;
          --rdp-nav_button-height: 1.75rem;
          --rdp-nav_button-width: 1.75rem;
          font-family: inherit;
          font-size: 0.8125rem;
          color: var(--text-1);
        }
        .dp-pop .rdp-month_caption {
          font-family: var(--font-playfair), serif;
          font-size: 0.9375rem;
          font-weight: 600;
          color: var(--text-1);
          letter-spacing: 0.02em;
          padding: 0.25rem 0 0.5rem;
        }
        .dp-pop .rdp-weekday {
          font-size: 0.6875rem;
          color: var(--text-2);
          font-weight: 500;
          letter-spacing: 0.06em;
          text-transform: uppercase;
        }
        .dp-pop .rdp-day_button {
          font-family: inherit;
          font-size: 0.8125rem;
          font-weight: 400;
          color: var(--text-2);
          border: none;
          background: transparent;
          transition: background 0.12s ease, color 0.12s ease;
        }
        .dp-pop .rdp-day_button:hover:not([disabled]) {
          background: var(--surface-2);
          color: var(--text-1);
        }
        /* Selected: light disc, dark ink, same font weight — matches the
           reference where "11" and "12" sit in a subtle circle. */
        .dp-pop .rdp-selected .rdp-day_button,
        .dp-pop .rdp-selected .rdp-day_button:hover {
          background: var(--text-1);
          color: var(--surface);
          font-weight: 500;
        }
        .dp-pop .rdp-today:not(.rdp-selected) .rdp-day_button {
          color: var(--accent);
        }
        .dp-pop .rdp-outside .rdp-day_button {
          color: var(--text-2);
        }
        .dp-pop .rdp-nav button {
          background: transparent;
          color: var(--text-2);
          border: none;
          border-radius: 4px;
        }
        .dp-pop .rdp-nav button:hover:not([disabled]) {
          background: var(--surface-2);
          color: var(--text-1);
        }
      `}</style>
    </div>
  );
}

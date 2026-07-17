'use client'

import { useEffect, useRef } from 'react'
import { useFocusTrap } from '@/lib/useFocusTrap'

interface Props {
  open: boolean
  title: string
  /** Body copy. State the specific action and its consequence. */
  message: React.ReactNode
  /** Label for the confirming action, e.g. "Delete expense". Never "OK"/"Yes". */
  confirmLabel: string
  cancelLabel?: string
  /** Destructive actions render the confirm button in the danger style. */
  danger?: boolean
  /** Disables buttons + swaps the confirm label for a busy state while true. */
  busy?: boolean
  busyLabel?: string
  /** Inline error shown inside the dialog when the action fails. */
  error?: string | null
  onConfirm: () => void
  onCancel: () => void
}

/**
 * In-app replacement for native confirm(). An accessible alertdialog: labelled +
 * described for screen readers, focus-trapped, Escape / backdrop-click cancels,
 * initial focus on Cancel so a destructive default isn't one stray Enter away.
 * Reuses `useFocusTrap` (the Phase-3 shared hook).
 */
export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancel',
  danger = false,
  busy = false,
  busyLabel,
  error,
  onConfirm,
  onCancel,
}: Props) {
  const shellRef = useRef<HTMLDivElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)

  // Trap focus and land it on Cancel while open; restore on close.
  useFocusTrap(shellRef, open, cancelRef)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onCancel])

  if (!open) return null

  return (
    <>
      <style>{CONFIRM_CSS}</style>
      <div className="cd-backdrop" onClick={() => !busy && onCancel()}>
        <div
          className="cd-shell"
          ref={shellRef}
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="cd-title"
          aria-describedby="cd-message"
          onClick={(e) => e.stopPropagation()}
        >
          <h2 className="cd-title" id="cd-title">{title}</h2>
          <p className="cd-message" id="cd-message">{message}</p>

          {error ? (
            <p className="cd-error" role="alert">{error}</p>
          ) : null}

          <div className="cd-actions">
            <button
              type="button"
              className="btn btn-ghost"
              ref={cancelRef}
              onClick={onCancel}
              disabled={busy}
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
              onClick={onConfirm}
              disabled={busy}
              data-testid="confirm-accept"
            >
              {busy ? (busyLabel ?? `${confirmLabel}…`) : confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </>
  )
}

const CONFIRM_CSS = `
.cd-backdrop {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.25rem;
  background: rgba(0, 0, 0, 0.72);
  animation: cd-fade 160ms ease-out both;
}
.cd-shell {
  position: relative;
  width: 100%;
  max-width: 400px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 1.5rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  box-shadow: 0 24px 60px -20px rgba(0, 0, 0, 0.7);
  animation: cd-shell-in 200ms cubic-bezier(0.16, 1, 0.3, 1) both;
}
.cd-title {
  font-family: var(--font-playfair), Georgia, serif;
  font-size: 1.25rem;
  font-weight: 600;
  color: var(--text-1);
  margin: 0;
  letter-spacing: -0.01em;
}
.cd-message {
  font-size: 0.875rem;
  color: var(--text-2);
  line-height: 1.55;
  margin: 0;
}
.cd-error {
  font-size: 0.8125rem;
  color: var(--red);
  background: var(--red-dim);
  border-radius: 4px;
  padding: 0.5rem 0.75rem;
  margin: 0;
}
.cd-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.625rem;
  margin-top: 0.25rem;
}
@keyframes cd-fade {
  from { opacity: 0 }
  to { opacity: 1 }
}
@keyframes cd-shell-in {
  from { opacity: 0; transform: translateY(6px) scale(0.98); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

/* Reduced motion: dialog appears at rest — no slide or scale (backdrop still
   fades on opacity only, which carries no movement). */
@media (prefers-reduced-motion: reduce) {
  .cd-shell { animation: none; }
}
`

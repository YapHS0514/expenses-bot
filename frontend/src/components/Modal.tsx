'use client'

import { useEffect, useId, useRef } from 'react'
import { useFocusTrap } from '@/lib/useFocusTrap'

interface Props {
  open: boolean
  /** Heading shown in the modal header and used as the dialog's accessible name. */
  title: string
  /** Called on Escape, backdrop click, or the close (×) button. */
  onClose: () => void
  children: React.ReactNode
}

/**
 * Generic centered modal dialog. Backdrop + focus-trap + Escape / backdrop-click
 * / close-button dismissal, restoring focus on close. Follows DESIGN.md: the one
 * overlay shadow, solid surface, no glassmorphism blur. Reuses `useFocusTrap`.
 *
 * The consumer's content owns its own submit/cancel actions; `onClose` is the
 * single dismissal path (cancel button, Escape, backdrop, ×).
 */
export default function Modal({ open, title, onClose, children }: Props) {
  const shellRef = useRef<HTMLDivElement>(null)
  const titleId = useId()

  // Trap focus within the shell while open; land on the first focusable field.
  useFocusTrap(shellRef, open)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <>
      <style>{MODAL_CSS}</style>
      <div className="mo-backdrop" onClick={onClose}>
        <div
          className="mo-shell"
          ref={shellRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="mo-header">
            <h2 className="mo-title" id={titleId}>{title}</h2>
            <button type="button" className="mo-close" onClick={onClose} aria-label="Close">
              <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
                <path d="M5.2 5.2l9.6 9.6M14.8 5.2l-9.6 9.6" strokeLinecap="round" />
              </svg>
            </button>
          </div>
          <div className="mo-body">{children}</div>
        </div>
      </div>
    </>
  )
}

const MODAL_CSS = `
.mo-backdrop {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.25rem;
  background: rgba(0, 0, 0, 0.72);
  animation: mo-fade 160ms ease-out both;
}
.mo-shell {
  position: relative;
  width: 100%;
  max-width: 440px;
  max-height: calc(100vh - 2.5rem);
  overflow-y: auto;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 8px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
  animation: mo-shell-in 200ms cubic-bezier(0.16, 1, 0.3, 1) both;
}
.mo-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 1.25rem 1.5rem 0;
}
.mo-title {
  font-family: var(--font-playfair), Georgia, serif;
  font-size: 1.75rem;
  font-weight: 600;
  line-height: 1.1;
  color: var(--text-1);
  margin: 0;
}
.mo-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.75rem;
  height: 1.75rem;
  flex-shrink: 0;
  margin: -0.25rem -0.375rem 0 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--text-2);
  cursor: pointer;
  transition: color 120ms ease, background 120ms ease;
}
.mo-close:hover {
  color: var(--text-1);
  background: var(--surface-2);
}
.mo-body {
  padding: 1.25rem 1.5rem 1.5rem;
}
@keyframes mo-fade {
  from { opacity: 0 }
  to { opacity: 1 }
}
@keyframes mo-shell-in {
  from { opacity: 0; transform: translateY(6px) scale(0.98); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

/* Mobile: full-width sheet, still centered vertically. */
@media (max-width: 480px) {
  .mo-backdrop { padding: 0.75rem; }
  .mo-header { padding: 1rem 1.125rem 0; }
  .mo-body { padding: 1rem 1.125rem 1.25rem; }
}

/* Reduced motion: appear at rest — no slide or scale (backdrop fades on opacity
   only, which carries no movement). */
@media (prefers-reduced-motion: reduce) {
  .mo-shell { animation: none; }
}
`

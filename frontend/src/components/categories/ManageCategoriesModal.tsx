'use client'

import { useEffect, useState, useCallback, useRef, useMemo } from 'react'
import { api } from '@/lib/api'
import type { Category } from '@/types/expense'
import { useFocusTrap } from '@/lib/useFocusTrap'

interface Props {
  open: boolean
  onClose: () => void
  onChange?: () => void
}

const NAME_RE = /^[a-z0-9_\-]{1,40}$/

function normalize(raw: string) {
  return raw.trim().toLowerCase()
}

function validateName(raw: string): string | null {
  const n = normalize(raw)
  if (n.length === 0) return 'name required'
  if (n.length > 40) return 'max 40 characters'
  if (!NAME_RE.test(n)) return 'use a–z, 0–9, - or _'
  return null
}

// ── Icons ─────────────────────────────────────────────────────────────────────
// Monoline, 13px, stroke=currentColor so button color drives them.

function PencilIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
      <path d="M13.7 3.2a1.8 1.8 0 0 1 2.5 2.5L6.8 15.1l-3.4.9.9-3.4 9.4-9.4z" strokeLinejoin="round" strokeLinecap="round" />
      <path d="M12.3 4.6l3.1 3.1" strokeLinecap="round" />
    </svg>
  )
}

function TrashIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
      <path d="M4 6h12" strokeLinecap="round" />
      <path d="M8.2 3.5h3.6a1 1 0 0 1 1 1V6H7.2V4.5a1 1 0 0 1 1-1z" strokeLinejoin="round" />
      <path d="M5.6 6.2l.7 9.6a1.5 1.5 0 0 0 1.5 1.4h4.4a1.5 1.5 0 0 0 1.5-1.4l.7-9.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8.6 9v5.2M11.4 9v5.2" strokeLinecap="round" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <path d="M4 10.4l3.6 3.6L16 5.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function XIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      <path d="M5.2 5.2l9.6 9.6M14.8 5.2l-9.6 9.6" strokeLinecap="round" />
    </svg>
  )
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function ManageCategoriesModal({ open, onClose, onChange }: Props) {
  const [items, setItems] = useState<Category[]>([])
  const [loading, setLoading] = useState(false)
  const [addValue, setAddValue] = useState('')
  const [addError, setAddError] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')
  const [rowError, setRowError] = useState<Record<string, string>>({})
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const changedRef = useRef(false)
  const shellRef = useRef<HTMLDivElement>(null)

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api.categories.list()
      setItems(res.items)
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Failed to load')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!open) return
    setAddValue('')
    setAddError(null)
    setEditingId(null)
    setEditValue('')
    setRowError({})
    setConfirmDeleteId(null)
    changedRef.current = false
    void refresh()
  }, [open, refresh])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  // Trap focus within the dialog shell while open; restore on close.
  useFocusTrap(shellRef, open)

  const anyConfirmActive = confirmDeleteId !== null
  const confirmingCat = useMemo(
    () => (confirmDeleteId ? items.find((c) => c.id === confirmDeleteId) : null),
    [confirmDeleteId, items],
  )

  function handleClose() {
    if (changedRef.current) onChange?.()
    onClose()
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault()
    setAddError(null)
    const err = validateName(addValue)
    if (err) {
      setAddError(err)
      return
    }
    try {
      await api.categories.create(normalize(addValue))
      setAddValue('')
      changedRef.current = true
      await refresh()
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to add'
      setAddError(msg.includes('409') ? 'that name already exists' : msg)
    }
  }

  function startRename(cat: Category) {
    setConfirmDeleteId(null)
    setEditingId(cat.id)
    setEditValue(cat.name)
    setRowError((r) => ({ ...r, [cat.id]: '' }))
  }

  function cancelRename() {
    setEditingId(null)
    setEditValue('')
  }

  async function saveRename(cat: Category) {
    const err = validateName(editValue)
    if (err) {
      setRowError((r) => ({ ...r, [cat.id]: err }))
      return
    }
    const newName = normalize(editValue)
    if (newName === cat.name) {
      cancelRename()
      return
    }
    try {
      await api.categories.rename(cat.name, newName)
      changedRef.current = true
      cancelRename()
      await refresh()
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to rename'
      setRowError((r) => ({
        ...r,
        [cat.id]: msg.includes('409') ? 'that name already exists' : msg,
      }))
    }
  }

  function startConfirmDelete(cat: Category) {
    setEditingId(null)
    setConfirmDeleteId(cat.id)
    setRowError((r) => ({ ...r, [cat.id]: '' }))
  }

  async function handleDelete(cat: Category) {
    try {
      await api.categories.remove(cat.name)
      changedRef.current = true
      setConfirmDeleteId(null)
      await refresh()
    } catch (err) {
      setRowError((r) => ({
        ...r,
        [cat.id]: err instanceof Error ? err.message : 'Failed to delete',
      }))
      setConfirmDeleteId(null)
    }
  }

  if (!open) return null

  return (
    <>
      <style>{MODAL_CSS}</style>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Your Categories"
        className="mcm-backdrop"
        onClick={handleClose}
      >
        <div className="mcm-shell" ref={shellRef} onClick={(e) => e.stopPropagation()}>
          <header className="mcm-head">
            <div className="mcm-eyebrow">the ledger</div>
            <h2 className="mcm-title">Your Categories</h2>
            <button
              type="button"
              className="mcm-close"
              onClick={handleClose}
              aria-label="Close"
            >
              <XIcon />
            </button>
            <div className="mcm-rule">
              <span className="mcm-rule-ornament">◇</span>
            </div>
          </header>

          <div className="mcm-body">
            {loading && items.length === 0 ? (
              <div className="mcm-empty">
                <div className="mcm-empty-title">Loading…</div>
              </div>
            ) : items.length === 0 ? (
              <div className="mcm-empty">
                <div className="mcm-empty-title">No categories yet.</div>
                <div className="mcm-empty-sub">Add one below to begin.</div>
              </div>
            ) : (
              <div className="mcm-chips">
                {items.map((cat, i) => {
                  const isEditing = editingId === cat.id
                  const isConfirming = confirmDeleteId === cat.id
                  const state = isEditing ? 'editing' : isConfirming ? 'confirming' : 'idle'
                  return (
                    <div
                      key={cat.id}
                      className="mcm-chip"
                      data-state={state}
                      style={{ animationDelay: `${Math.min(i * 22, 440)}ms` }}
                    >
                      {isEditing ? (
                        <>
                          <input
                            type="text"
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            autoFocus
                            className="mcm-chip-input"
                            data-testid={`rename-input-${cat.name}`}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void saveRename(cat)
                              if (e.key === 'Escape') cancelRename()
                            }}
                          />
                          <button
                            type="button"
                            className="mcm-icon-btn"
                            data-role="save"
                            onClick={() => void saveRename(cat)}
                            aria-label="Save"
                            data-testid={`rename-save-${cat.name}`}
                          >
                            <CheckIcon />
                          </button>
                          <button
                            type="button"
                            className="mcm-icon-btn"
                            data-role="cancel"
                            onClick={cancelRename}
                            aria-label="Cancel"
                          >
                            <XIcon />
                          </button>
                        </>
                      ) : isConfirming ? (
                        <>
                          <span
                            className="mcm-chip-name"
                            data-testid={`cat-name-${cat.name}`}
                          >
                            {cat.name}
                          </span>
                          <button
                            type="button"
                            className="mcm-icon-btn"
                            data-role="confirm-delete"
                            onClick={() => void handleDelete(cat)}
                            aria-label={`Confirm delete ${cat.name}`}
                            data-testid={`delete-confirm-${cat.name}`}
                          >
                            <CheckIcon />
                          </button>
                          <button
                            type="button"
                            className="mcm-icon-btn"
                            data-role="cancel"
                            onClick={() => setConfirmDeleteId(null)}
                            aria-label="Cancel"
                          >
                            <XIcon />
                          </button>
                        </>
                      ) : (
                        <>
                          <span
                            className="mcm-chip-name"
                            data-testid={`cat-name-${cat.name}`}
                          >
                            {cat.name}
                          </span>
                          <button
                            type="button"
                            className="mcm-icon-btn"
                            data-role="edit"
                            onClick={() => startRename(cat)}
                            aria-label={`Rename ${cat.name}`}
                            data-testid={`rename-btn-${cat.name}`}
                          >
                            <PencilIcon />
                          </button>
                          <button
                            type="button"
                            className="mcm-icon-btn"
                            data-role="delete"
                            onClick={() => startConfirmDelete(cat)}
                            aria-label={`Delete ${cat.name}`}
                            data-testid={`delete-btn-${cat.name}`}
                          >
                            <TrashIcon />
                          </button>
                        </>
                      )}
                      {rowError[cat.id] ? (
                        <div className="mcm-chip-error" role="alert">{rowError[cat.id]}</div>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {anyConfirmActive && confirmingCat ? (
            <div className="mcm-disclaimer">
              delete <em>{confirmingCat.name}</em> — existing expenses keep this label; the picker will drop it.
            </div>
          ) : null}

          <form className="mcm-add" onSubmit={handleAdd}>
            <input
              type="text"
              value={addValue}
              onChange={(e) => setAddValue(e.target.value)}
              placeholder="new category…"
              className="mcm-add-input"
              data-testid="add-category-input"
              aria-label="New category name"
              aria-invalid={addError ? true : undefined}
              aria-describedby={addError ? 'mcm-add-error' : undefined}
            />
            <button
              type="submit"
              className="mcm-add-btn"
              data-testid="add-category-btn"
            >
              + Add
            </button>
            {addError ? <div className="mcm-add-error" id="mcm-add-error" role="alert">{addError}</div> : null}
          </form>
        </div>
      </div>
    </>
  )
}

// ── Styles ────────────────────────────────────────────────────────────────────

const MODAL_CSS = `
.mcm-backdrop {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.25rem;
  background:
    radial-gradient(ellipse at center, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.82) 100%);
  backdrop-filter: blur(2px);
  -webkit-backdrop-filter: blur(2px);
  animation: mcm-fade 180ms ease-out both;
}

.mcm-shell {
  position: relative;
  width: 100%;
  max-width: 552px;
  aspect-ratio: 1 / 1.02;
  max-height: 92vh;
  display: flex;
  flex-direction: column;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 3px;
  padding: 1px;
  animation: mcm-shell-in 260ms cubic-bezier(0.16, 1, 0.3, 1) both;
  box-shadow:
    0 24px 60px -20px rgba(0, 0, 0, 0.7),
    0 0 0 1px rgba(201, 148, 43, 0.04) inset;
}
.mcm-shell::before {
  content: '';
  position: absolute;
  inset: 6px;
  border: 1px solid rgba(201, 148, 43, 0.12);
  border-radius: 2px;
  pointer-events: none;
}
/* Phones: drop the fixed square so wrapping chips size to content instead of
   forcing internal scroll on short/landscape viewports. */
@media (max-width: 640px) {
  .mcm-shell {
    aspect-ratio: auto;
    max-height: 88vh;
  }
}

/* Header ───────────────────────────────────────── */
.mcm-head {
  position: relative;
  padding: 1.4rem 1.5rem 0.75rem;
  text-align: center;
}
.mcm-eyebrow {
  font-family: var(--font-jetbrains), 'JetBrains Mono', monospace;
  font-size: 0.5625rem;
  letter-spacing: 0.4em;
  color: var(--accent);
  text-transform: uppercase;
  margin-bottom: 0.5rem;
  opacity: 0.75;
}
.mcm-title {
  font-family: var(--font-playfair), 'Playfair Display', Georgia, serif;
  font-size: 1.8rem;
  font-weight: 500;
  color: var(--text-1);
  margin: 0;
  letter-spacing: -0.015em;
  line-height: 1.1;
}
.mcm-close {
  position: absolute;
  top: 0.9rem;
  right: 0.9rem;
  width: 26px;
  height: 26px;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  border: 1px solid transparent;
  color: var(--text-2);
  cursor: pointer;
  border-radius: 2px;
  transition: color 140ms ease, border-color 140ms ease;
}
.mcm-close:hover {
  color: var(--text-1);
  border-color: var(--border-light);
}
.mcm-rule {
  position: relative;
  margin: 0.85rem auto 0;
  width: 60%;
  height: 1px;
  background: linear-gradient(
    to right,
    transparent,
    rgba(201, 148, 43, 0.55) 20%,
    rgba(201, 148, 43, 0.55) 80%,
    transparent
  );
}
.mcm-rule-ornament {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  background: var(--surface);
  padding: 0 0.5rem;
  color: var(--accent);
  font-size: 0.5rem;
  letter-spacing: 0;
}

/* Body ──────────────────────────────────────────── */
.mcm-body {
  flex: 1;
  overflow-y: auto;
  padding: 1.1rem 1.5rem 0.6rem;
  min-height: 0;
}

/* Chips ─────────────────────────────────────────── */
.mcm-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-content: flex-start;
}

.mcm-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.4rem 0.45rem 0.4rem 0.875rem;
  background: var(--surface-2);
  border: 1px solid var(--border-light);
  border-radius: 999px;
  font-size: 0.9rem;
  font-family: var(--font-jetbrains), 'JetBrains Mono', monospace;
  letter-spacing: 0.015em;
  color: var(--text-1);
  position: relative;
  transition: border-color 160ms ease, background 160ms ease, transform 160ms ease;
  animation: mcm-chip-in 320ms cubic-bezier(0.16, 1, 0.3, 1) both;
}
.mcm-chip:hover {
  border-color: rgba(201, 148, 43, 0.35);
}
.mcm-chip[data-state='confirming'] {
  background: rgba(239, 68, 68, 0.07);
  border-color: rgba(239, 68, 68, 0.4);
}
.mcm-chip[data-state='editing'] {
  background: var(--surface);
  border-color: rgba(201, 148, 43, 0.5);
  box-shadow: 0 0 0 3px rgba(201, 148, 43, 0.06);
}

.mcm-chip-name {
  padding-right: 0.15rem;
  white-space: nowrap;
}

.mcm-chip-input.mcm-chip-input {
  padding: 0;
  margin: 0;
  border: none;
  border-radius: 0;
  background: transparent;
  color: var(--text-1);
  font: inherit;
  font-family: var(--font-jetbrains), 'JetBrains Mono', monospace;
  letter-spacing: 0.015em;
  width: 8rem;
  min-width: 4rem;
  outline: none;
  border-bottom: 1px dashed rgba(201, 148, 43, 0.6);
}
.mcm-chip-input.mcm-chip-input:focus {
  border-bottom-color: var(--accent);
}

.mcm-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--text-2);
  cursor: pointer;
  border-radius: 999px;
  transition: color 140ms ease, background 140ms ease, transform 140ms ease;
}
.mcm-icon-btn:hover {
  transform: scale(1.08);
}
.mcm-icon-btn[data-role='edit']:hover {
  color: var(--accent);
  background: rgba(201, 148, 43, 0.1);
}
.mcm-icon-btn[data-role='delete']:hover {
  color: var(--red);
  background: rgba(239, 68, 68, 0.1);
}
.mcm-icon-btn[data-role='save'] {
  color: var(--accent);
}
.mcm-icon-btn[data-role='save']:hover {
  background: rgba(201, 148, 43, 0.15);
}
.mcm-icon-btn[data-role='confirm-delete'] {
  color: var(--red);
}
.mcm-icon-btn[data-role='confirm-delete']:hover {
  background: rgba(239, 68, 68, 0.15);
}
.mcm-icon-btn[data-role='cancel']:hover {
  color: var(--text-1);
  background: var(--surface-2);
}

.mcm-chip-error {
  position: absolute;
  top: calc(100% + 4px);
  left: 0.5rem;
  color: var(--red);
  font-size: 0.6875rem;
  font-family: var(--font-ibm-plex), sans-serif;
  font-style: italic;
  white-space: nowrap;
}

/* Empty ─────────────────────────────────────────── */
.mcm-empty {
  padding: 2.5rem 1rem;
  text-align: center;
}
.mcm-empty-title {
  font-family: var(--font-playfair), Georgia, serif;
  font-style: italic;
  font-size: 1.0625rem;
  color: var(--text-2);
  margin-bottom: 0.375rem;
}
.mcm-empty-sub {
  font-size: 0.75rem;
  color: var(--text-2);
  letter-spacing: 0.03em;
}

/* Disclaimer during confirm-delete ─────────────── */
.mcm-disclaimer {
  padding: 0.5rem 1.5rem 0.75rem;
  font-family: var(--font-ibm-plex), sans-serif;
  font-style: italic;
  font-size: 0.8125rem;
  color: var(--text-1);
  text-align: center;
  animation: mcm-fade 180ms ease-out both;
}
.mcm-disclaimer em {
  color: var(--red);
  font-style: normal;
  font-family: var(--font-jetbrains), monospace;
  letter-spacing: 0.02em;
  font-weight: 500;
}

/* Add form (footer) ────────────────────────────── */
.mcm-add {
  position: relative;
  padding: 1rem 1.5rem 1.25rem;
  border-top: 1px solid var(--border);
  background:
    linear-gradient(to bottom, rgba(201, 148, 43, 0.025), transparent 60%);
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 0.5rem;
  align-items: center;
}

.mcm-add-input.mcm-add-input {
  background: var(--bg);
  border: 1px solid var(--border-light);
  border-radius: 2px;
  padding: 0.55rem 0.75rem;
  font-size: 0.8125rem;
  font-family: var(--font-jetbrains), monospace;
  letter-spacing: 0.02em;
  color: var(--text-1);
  width: 100%;
  transition: border-color 160ms ease;
}
.mcm-add-input.mcm-add-input::placeholder {
  color: var(--text-2);
  font-family: var(--font-playfair), Georgia, serif;
  font-style: italic;
  letter-spacing: 0;
  font-size: 0.8125rem;
}
.mcm-add-input.mcm-add-input:focus {
  outline: none;
  border-color: var(--accent);
}

.mcm-add-btn {
  padding: 0.5rem 0.95rem;
  background: transparent;
  border: 1px solid var(--accent);
  color: var(--accent);
  border-radius: 2px;
  cursor: pointer;
  font-family: var(--font-ibm-plex), sans-serif;
  font-size: 0.75rem;
  font-weight: 500;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  transition: background 160ms ease, color 160ms ease;
}
.mcm-add-btn:hover {
  background: var(--accent);
  color: #0f0f0f;
}

.mcm-add-error {
  grid-column: 1 / -1;
  color: var(--red);
  font-family: var(--font-ibm-plex), sans-serif;
  font-style: italic;
  font-size: 0.6875rem;
  margin-top: 0.125rem;
}

/* Keyframes ──────────────────────────────────── */
@keyframes mcm-fade {
  from { opacity: 0 }
  to { opacity: 1 }
}
@keyframes mcm-shell-in {
  from { opacity: 0; transform: translateY(6px) scale(0.98); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes mcm-chip-in {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}

/* Reduced motion: the modal and its chips appear at rest — no slide, scale, or
   per-chip stagger. The backdrop still fades (opacity only, no movement). */
@media (prefers-reduced-motion: reduce) {
  .mcm-shell,
  .mcm-chip { animation: none; }
}
`

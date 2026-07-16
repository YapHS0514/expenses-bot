'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '@/lib/auth/AuthProvider'

export default function DashboardNav() {
  const { email, logout } = useAuth()
  const router = useRouter()
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!menuOpen) return

    function onDocClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setMenuOpen(false)
    }

    document.addEventListener('mousedown', onDocClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  function handleSettings() {
    setMenuOpen(false)
    router.push('/dashboard/settings')
  }

  async function handleLogout() {
    setMenuOpen(false)
    await logout()
  }

  return (
    <nav className="nav">
      <div className="nav-inner">
        <Link href="/dashboard" className="nav-brand">
          THE LEDGER
        </Link>
        <div className="nav-right">
          <div className="nav-menu" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              className="nav-gear"
              aria-label="Account menu"
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              title="Account"
              data-tour="settings-gear"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </button>
            {menuOpen && (
              <div className="nav-dropdown" role="menu">
                <button type="button" onClick={handleSettings} className="nav-dropdown-item" role="menuitem">
                  User Settings
                </button>
                <div className="nav-dropdown-sep" />
                <button type="button" onClick={handleLogout} className="nav-dropdown-item nav-dropdown-danger" role="menuitem">
                  Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <style>{`
        .nav {
          border-bottom: 1px solid var(--border);
          background: var(--bg);
          position: sticky;
          top: 0;
          z-index: 100;
        }
        .nav-inner {
          max-width: 1280px;
          margin: 0 auto;
          padding: 0 2rem;
          height: 56px;
          display: flex;
          align-items: center;
          justify-content: space-between;
        }
        .nav-brand {
          font-family: var(--font-playfair), serif;
          font-size: 1.125rem;
          font-weight: 600;
          color: var(--text-1);
          letter-spacing: 0.12em;
          text-decoration: none;
          transition: color 0.15s ease;
        }
        .nav-brand:hover {
          color: var(--accent);
        }
        .nav-right {
          display: flex;
          align-items: center;
          gap: 1rem;
        }
        .nav-email {
          font-size: 0.75rem;
          color: var(--text-2);
          letter-spacing: 0.02em;
        }
        .nav-menu {
          position: relative;
        }
        .nav-gear {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 32px;
          height: 32px;
          background: transparent;
          border: 1px solid transparent;
          border-radius: 4px;
          color: var(--text-2);
          cursor: pointer;
          transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
        }
        .nav-gear:hover, .nav-gear[aria-expanded="true"] {
          background: var(--surface-2);
          color: var(--text-1);
          border-color: var(--border);
        }
        /* ≥44px touch target on coarse pointers — visual size unchanged on desktop. */
        @media (pointer: coarse) {
          .nav-gear { width: 44px; height: 44px; }
        }
        .nav-dropdown {
          position: absolute;
          top: calc(100% + 6px);
          right: 0;
          min-width: 180px;
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: 6px;
          padding: 0.375rem;
          display: flex;
          flex-direction: column;
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
          z-index: 110;
        }
        .nav-dropdown-item {
          text-align: left;
          background: transparent;
          border: 0;
          padding: 0.5rem 0.75rem;
          font-size: 0.8125rem;
          color: var(--text-1);
          border-radius: 4px;
          cursor: pointer;
          transition: background 0.12s ease, color 0.12s ease;
        }
        .nav-dropdown-item:hover {
          background: var(--surface-2);
        }
        .nav-dropdown-danger {
          color: var(--red);
        }
        .nav-dropdown-danger:hover {
          background: var(--red-dim);
        }
        .nav-dropdown-sep {
          height: 1px;
          background: var(--border);
          margin: 0.25rem 0;
        }
        @media (max-width: 640px) {
          .nav-inner { padding: 0 1rem; }
          .nav-email { display: none; }
        }
      `}</style>
    </nav>
  )
}

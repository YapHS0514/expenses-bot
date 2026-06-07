'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export default function DashboardNav({ email }: { email: string }) {
  const router = useRouter()

  async function signOut() {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push('/login')
  }

  return (
    <nav className="nav">
      <div className="nav-inner">
        <Link href="/dashboard" className="nav-brand">
          THE LEDGER
        </Link>
        <div className="nav-right">
          <span className="nav-email">{email}</span>
          <button onClick={signOut} className="btn btn-ghost nav-signout">
            Sign out
          </button>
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
          color: var(--text-3);
          letter-spacing: 0.02em;
        }
        .nav-signout {
          font-size: 0.75rem;
          padding: 0.375rem 0.75rem;
        }
        @media (max-width: 640px) {
          .nav-inner { padding: 0 1rem; }
          .nav-email { display: none; }
        }
      `}</style>
    </nav>
  )
}

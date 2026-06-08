'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')

    const supabase = createClient()
    const { error: authError } = await supabase.auth.signInWithPassword({ email, password })

    if (authError) {
      setError(authError.message)
      setLoading(false)
    } else {
      router.push('/dashboard')
      router.refresh()
    }
  }

  return (
    <div className="login-root">
      <div className="login-card">
        <div className="login-brand">
          <span className="login-brand-name">THE LEDGER</span>
          <span className="login-brand-sub">Personal expense tracker</span>
        </div>

        <div className="login-divider" />

        <form onSubmit={handleSubmit} className="login-form">
          <label className="login-label" htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            required
            autoFocus
          />
          <label className="login-label" htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            required
          />
          {error && <p className="login-error">{error}</p>}
          <button type="submit" className="btn btn-primary login-submit" disabled={loading}>
            {loading ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <p className="login-footer">Your personal expense ledger.</p>
      </div>

      <style>{`
        .login-root {
          min-height: 100vh;
          display: flex;
          align-items: center;
          justify-content: center;
          background: var(--bg);
          background-image: radial-gradient(ellipse 80% 60% at 50% -10%, rgba(201,148,43,0.06) 0%, transparent 70%);
          padding: 2rem;
        }
        .login-card {
          width: 100%;
          max-width: 380px;
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: 8px;
          padding: 2.5rem 2rem;
          display: flex;
          flex-direction: column;
          gap: 1.5rem;
        }
        .login-brand {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 0.375rem;
          text-align: center;
        }
        .login-brand-name {
          font-family: var(--font-playfair), serif;
          font-size: 2rem;
          font-weight: 600;
          color: var(--text-1);
          letter-spacing: 0.12em;
        }
        .login-brand-sub {
          font-size: 0.75rem;
          color: var(--text-2);
          letter-spacing: 0.08em;
          text-transform: uppercase;
        }
        .login-divider {
          height: 1px;
          background: var(--border);
        }
        .login-form {
          display: flex;
          flex-direction: column;
          gap: 0.75rem;
        }
        .login-label {
          font-size: 0.75rem;
          color: var(--text-2);
          letter-spacing: 0.04em;
          text-transform: uppercase;
        }
        .login-error {
          font-size: 0.8125rem;
          color: var(--red);
          margin: 0;
        }
        .login-submit {
          margin-top: 0.25rem;
          justify-content: center;
          width: 100%;
          padding: 0.625rem 1rem;
          font-size: 0.875rem;
          letter-spacing: 0.04em;
        }
        .login-footer {
          font-size: 0.75rem;
          color: var(--text-3);
          text-align: center;
          margin: 0;
        }
      `}</style>
    </div>
  )
}

'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')

    const supabase = createClient()
    const { error: authError } = await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
    })

    if (authError) {
      setError(authError.message)
    } else {
      setSent(true)
    }
    setLoading(false)
  }

  return (
    <div className="login-root">
      <div className="login-card">
        <div className="login-brand">
          <span className="login-brand-name">THE LEDGER</span>
          <span className="login-brand-sub">Personal expense tracker</span>
        </div>

        <div className="login-divider" />

        {sent ? (
          <div className="login-sent">
            <div className="login-sent-icon">✦</div>
            <p className="login-sent-title">Check your inbox</p>
            <p className="login-sent-desc">
              Magic link sent to <strong>{email}</strong>. Click it to sign in.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="login-form">
            <label className="login-label" htmlFor="email">
              Email address
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
              autoFocus
            />
            {error && <p className="login-error">{error}</p>}
            <button type="submit" className="btn btn-primary login-submit" disabled={loading}>
              {loading ? 'Sending…' : 'Send magic link'}
            </button>
          </form>
        )}

        <p className="login-footer">No password needed — one link, you&apos;re in.</p>
      </div>

      <style>{`
        .login-root {
          min-height: 100vh;
          display: flex;
          align-items: center;
          justify-content: center;
          background: var(--bg);
          background-image:
            radial-gradient(ellipse 80% 60% at 50% -10%, rgba(201,148,43,0.06) 0%, transparent 70%);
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

        .login-sent {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 0.5rem;
          text-align: center;
          padding: 0.5rem 0;
        }

        .login-sent-icon {
          font-size: 1.5rem;
          color: var(--accent);
        }

        .login-sent-title {
          font-size: 1rem;
          font-weight: 600;
          color: var(--text-1);
          margin: 0;
        }

        .login-sent-desc {
          font-size: 0.875rem;
          color: var(--text-2);
          margin: 0;
          line-height: 1.6;
        }

        .login-sent-desc strong {
          color: var(--text-1);
          font-weight: 500;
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

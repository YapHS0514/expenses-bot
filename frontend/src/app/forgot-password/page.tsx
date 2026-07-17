'use client'

import { useState } from 'react'
import { AuthCard, AuthSwitchLink } from '@/components/auth/AuthCard'
import { TermsFooter } from '@/components/legal/TermsFooter'
import { useRateLimitCountdown } from '@/lib/auth/useRateLimitCountdown'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const rateLimit = useRateLimitCountdown()

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)

    const res = await fetch('/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
      credentials: 'include',
    })

    const data = await res.json().catch(() => ({}))

    if (!res.ok) {
      if (res.status === 429 && typeof data.retryAfterSeconds === 'number') {
        rateLimit.start(data.retryAfterSeconds)
      }
      setError(data.error ?? 'Something went wrong. Try again.')
      setLoading(false)
      return
    }

    setSent(true)
    setLoading(false)
  }

  return (
    <AuthCard>
      {sent ? (
        <p className="login-confirm" role="status">
          If <strong>{email}</strong> is registered, we&rsquo;ve sent a password reset link. Check your inbox.
        </p>
      ) : (
        <>
          <p className="forgot-copy">
            Enter your email and we&rsquo;ll send you a link to set a new password.
          </p>
          <form onSubmit={handleSubmit} className="login-form">
            <label className="login-label" htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              required
              autoFocus
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'forgot-error' : undefined}
            />
            {error && (
              <p className="login-error" id="forgot-error" role="alert">
                {error}
                {rateLimit.remaining > 0 && ` Try again in ${rateLimit.formatted}.`}
              </p>
            )}
            <button
              type="submit"
              className="btn btn-primary login-submit"
              disabled={loading || rateLimit.remaining > 0}
            >
              {loading ? 'Sending…' : rateLimit.remaining > 0 ? `Wait ${rateLimit.formatted}` : 'Send reset link'}
            </button>
          </form>
        </>
      )}

      <AuthSwitchLink href="/login" prompt="Remembered it?" linkText="Sign in" />

      <TermsFooter variant="auth" />

      <style>{`
        .forgot-copy {
          font-size: 0.8125rem;
          color: var(--text-2);
          line-height: 1.5;
          margin: 0;
        }
      `}</style>
    </AuthCard>
  )
}

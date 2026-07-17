'use client'

import Link from 'next/link'
import { Suspense, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { announceLogin, useAuth } from '@/lib/auth/AuthProvider'
import { AuthCard, AuthOrDivider, AuthSwitchLink, GoogleButton } from '@/components/auth/AuthCard'
import { TermsFooter } from '@/components/legal/TermsFooter'
import { useRateLimitCountdown } from '@/lib/auth/useRateLimitCountdown'

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginPageInner />
    </Suspense>
  )
}

function LoginPageInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const resetFlash = searchParams.get('reset') === '1'
  const { refresh } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [error, setError] = useState('')
  const rateLimit = useRateLimitCountdown()

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')

    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
      credentials: 'include',
    })

    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      if (res.status === 429 && typeof data.retryAfterSeconds === 'number') {
        rateLimit.start(data.retryAfterSeconds)
      }
      setError(data.error ?? 'Sign in failed')
      setLoading(false)
      return
    }

    const data = await res.json().catch(() => ({}))
    if (data.email) announceLogin(data.email)
    await refresh()
    router.push('/dashboard')
  }

  function handleGoogleSignIn() {
    setGoogleLoading(true)
    window.location.href = '/api/auth/google?next=/dashboard'
  }

  return (
    <AuthCard>
      {resetFlash && (
        <p className="login-flash" role="status">Password updated. Sign in with your new password.</p>
      )}

      <GoogleButton loading={googleLoading} disabled={loading} onClick={handleGoogleSignIn} />

      <AuthOrDivider />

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
        />
        <div className="login-label-row">
          <label className="login-label" htmlFor="password">Password</label>
          <Link href="/forgot-password" className="login-forgot-link">Forgot password?</Link>
        </div>
        <input
          id="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
          autoComplete="current-password"
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'login-error' : undefined}
        />
        {error && (
          <p className="login-error" id="login-error" role="alert">
            {error}
            {rateLimit.remaining > 0 && ` Try again in ${rateLimit.formatted}.`}
          </p>
        )}
        <button
          type="submit"
          className="btn btn-primary login-submit"
          disabled={loading || rateLimit.remaining > 0}
        >
          {loading ? 'Signing in…' : rateLimit.remaining > 0 ? `Wait ${rateLimit.formatted}` : 'Sign in'}
        </button>
      </form>

      <AuthSwitchLink href="/signup" prompt="Don't have an account?" linkText="Create one" />

      <TermsFooter variant="auth" />

      <style>{`
        .login-flash {
          font-size: 0.8125rem;
          color: var(--sgd);
          background: rgba(34, 197, 94, 0.08);
          border: 1px solid rgba(34, 197, 94, 0.2);
          border-radius: 4px;
          padding: 0.625rem 0.875rem;
          margin: 0;
        }
        .login-label-row {
          display: flex;
          align-items: baseline;
          justify-content: space-between;
          gap: 0.75rem;
        }
        .login-forgot-link {
          font-size: 0.6875rem;
          color: var(--text-2);
          text-decoration: none;
          letter-spacing: 0.02em;
          transition: color 0.15s ease;
        }
        .login-forgot-link:hover { color: var(--accent); }
      `}</style>
    </AuthCard>
  )
}

'use client'

import { useState } from 'react'
import { announceLogin } from '@/lib/auth/AuthProvider'
import { AuthCard, AuthOrDivider, AuthSwitchLink, GoogleButton } from '@/components/auth/AuthCard'
import { useRateLimitCountdown } from '@/lib/auth/useRateLimitCountdown'
import { validatePassword } from '@/lib/auth/password'

export default function SignupPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [error, setError] = useState('')
  const [confirmEmail, setConfirmEmail] = useState('')
  const rateLimit = useRateLimitCountdown()

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')

    const pwError = validatePassword(password)
    if (pwError) {
      setError(pwError)
      return
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    setLoading(true)

    const res = await fetch('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
      credentials: 'include',
    })

    const data = await res.json().catch(() => ({}))

    if (!res.ok) {
      if (res.status === 429 && typeof data.retryAfterSeconds === 'number') {
        rateLimit.start(data.retryAfterSeconds)
      }
      setError(data.error ?? 'Sign up failed')
      setLoading(false)
      return
    }

    if (data.status === 'confirm_email') {
      setConfirmEmail(data.email ?? email)
      setLoading(false)
      return
    }

    if (data.status === 'signed_in') {
      if (data.email) announceLogin(data.email)
      window.location.href = '/dashboard'
      return
    }

    setError('Unexpected response')
    setLoading(false)
  }

  function handleGoogleSignIn() {
    setGoogleLoading(true)
    window.location.href = '/api/auth/google?next=/dashboard'
  }

  return (
    <AuthCard>
      {confirmEmail ? (
        <p className="login-confirm">
          Check <strong>{confirmEmail}</strong> for a confirmation link to activate your account.
        </p>
      ) : (
        <>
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
              required
              autoFocus
            />
            <label className="login-label" htmlFor="password">Password</label>
            <div className="pw-wrap">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="8+ chars, upper + lower + digit + symbol"
                minLength={8}
                required
              />
              <button
                type="button"
                className="pw-eye"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                tabIndex={-1}
              >
                <EyeIcon open={showPassword} />
              </button>
            </div>
            <label className="login-label" htmlFor="confirm-password">Confirm password</label>
            <div className="pw-wrap">
              <input
                id="confirm-password"
                type={showConfirmPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                minLength={8}
                required
              />
              <button
                type="button"
                className="pw-eye"
                onClick={() => setShowConfirmPassword((v) => !v)}
                aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                tabIndex={-1}
              >
                <EyeIcon open={showConfirmPassword} />
              </button>
            </div>
            {error && (
              <p className="login-error">
                {error}
                {rateLimit.remaining > 0 && ` Try again in ${rateLimit.formatted}.`}
              </p>
            )}
            <button
              type="submit"
              className="btn btn-primary login-submit"
              disabled={loading || rateLimit.remaining > 0}
            >
              {loading ? 'Creating account…' : rateLimit.remaining > 0 ? `Wait ${rateLimit.formatted}` : 'Create account'}
            </button>
          </form>
        </>
      )}

      <AuthSwitchLink href="/login" prompt="Already have an account?" linkText="Sign in" />

      <style>{`
        .pw-wrap {
          position: relative;
          display: flex;
          align-items: center;
        }
        .pw-wrap input {
          width: 100%;
          padding-right: 2.5rem;
        }
        .pw-eye {
          position: absolute;
          right: 0.5rem;
          top: 50%;
          transform: translateY(-50%);
          display: flex;
          align-items: center;
          justify-content: center;
          width: 1.75rem;
          height: 1.75rem;
          background: transparent;
          border: 0;
          padding: 0;
          color: var(--text-2);
          cursor: pointer;
        }
        .pw-eye:hover {
          color: var(--text-1);
        }
      `}</style>
    </AuthCard>
  )
}

function EyeIcon({ open }: { open: boolean }) {
  if (open) {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
    )
  }
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a19.77 19.77 0 0 1 5.06-5.94M9.9 4.24A10.94 10.94 0 0 1 12 4c7 0 11 8 11 8a19.77 19.77 0 0 1-3.17 4.19" />
      <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  )
}

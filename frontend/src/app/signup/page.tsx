'use client'

import Link from 'next/link'
import { useState } from 'react'
import { announceLogin } from '@/lib/auth/AuthProvider'
import { AuthCard, AuthOrDivider, AuthSwitchLink, GoogleButton } from '@/components/auth/AuthCard'
import { EyeIcon } from '@/components/auth/EyeIcon'
import { useRateLimitCountdown } from '@/lib/auth/useRateLimitCountdown'
import { PASSWORD_HINT, validatePassword } from '@/lib/auth/password'

export default function SignupPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [termsAccepted, setTermsAccepted] = useState(false)
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [error, setError] = useState('')
  const [errorReason, setErrorReason] = useState<string | null>(null)
  const [confirmEmail, setConfirmEmail] = useState('')
  const rateLimit = useRateLimitCountdown()

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setErrorReason(null)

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
      body: JSON.stringify({ email, password, terms_accepted: termsAccepted }),
      credentials: 'include',
    })

    const data = await res.json().catch(() => ({}))

    if (!res.ok) {
      if (res.status === 429 && typeof data.retryAfterSeconds === 'number') {
        rateLimit.start(data.retryAfterSeconds)
      }
      setError(data.error ?? 'Sign up failed')
      setErrorReason(typeof data.reason === 'string' ? data.reason : null)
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
    if (!termsAccepted) return
    setGoogleLoading(true)
    window.location.href = '/api/auth/google?next=/dashboard'
  }

  return (
    <AuthCard>
      {confirmEmail ? (
        <p className="login-confirm" role="status">
          Check <strong>{confirmEmail}</strong> for a confirmation link to activate your account.
        </p>
      ) : (
        <>
          <GoogleButton
            loading={googleLoading}
            disabled={loading || !termsAccepted}
            onClick={handleGoogleSignIn}
          />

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
            <label className="login-label" htmlFor="password">Password</label>
            <div className="pw-wrap">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create a password"
                minLength={8}
                autoComplete="new-password"
                required
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'signup-pw-hint signup-error' : 'signup-pw-hint'}
              />
              <button
                type="button"
                className="pw-eye"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
              >
                <EyeIcon open={showPassword} />
              </button>
            </div>
            <p className="login-hint" id="signup-pw-hint">{PASSWORD_HINT}</p>
            <label className="login-label" htmlFor="confirm-password">Confirm password</label>
            <div className="pw-wrap">
              <input
                id="confirm-password"
                type={showConfirmPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                minLength={8}
                autoComplete="new-password"
                required
              />
              <button
                type="button"
                className="pw-eye"
                onClick={() => setShowConfirmPassword((v) => !v)}
                aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showConfirmPassword}
              >
                <EyeIcon open={showConfirmPassword} />
              </button>
            </div>
            {error && (
              <p className="login-error" id="signup-error" role="alert">
                {error}
                {errorReason === 'email_exists' && (
                  <>
                    {' '}
                    <Link href="/forgot-password" className="login-switch-link">Forgot your password?</Link>
                  </>
                )}
                {rateLimit.remaining > 0 && ` Try again in ${rateLimit.formatted}.`}
              </p>
            )}
            <label className="terms-consent">
              <input
                type="checkbox"
                checked={termsAccepted}
                onChange={(e) => setTermsAccepted(e.target.checked)}
                required
              />
              <span>
                I agree to the{' '}
                <Link href="/terms" target="_blank" rel="noopener">Terms of Service</Link>
                {' '}and{' '}
                <Link href="/privacy" target="_blank" rel="noopener">Privacy Policy</Link>.
              </span>
            </label>
            <button
              type="submit"
              className="btn btn-primary login-submit"
              disabled={loading || rateLimit.remaining > 0 || !termsAccepted}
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
        /* ≥44px touch target on coarse pointers — icon stays centered, button is transparent. */
        @media (pointer: coarse) {
          .pw-eye { width: 2.75rem; height: 2.75rem; }
        }
        .terms-consent {
          display: flex;
          align-items: flex-start;
          gap: 0.5rem;
          font-size: 0.75rem;
          color: var(--text-2);
          line-height: 1.5;
          margin: 0.25rem 0 0.125rem;
          cursor: pointer;
        }
        .terms-consent input[type="checkbox"] {
          flex-shrink: 0;
          margin-top: 0.125rem;
          width: 1.125rem;
          height: 1.125rem;
          accent-color: var(--accent);
          cursor: pointer;
        }
        .terms-consent a {
          color: var(--accent);
          text-decoration: none;
        }
        .terms-consent a:hover { text-decoration: underline; }
      `}</style>
    </AuthCard>
  )
}


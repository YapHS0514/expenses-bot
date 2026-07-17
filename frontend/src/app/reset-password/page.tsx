'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AuthCard } from '@/components/auth/AuthCard'
import { EyeIcon } from '@/components/auth/EyeIcon'
import { TermsFooter } from '@/components/legal/TermsFooter'
import { PASSWORD_HINT, validatePassword } from '@/lib/auth/password'

type Tokens = { accessToken: string; refreshToken: string }

function parseHash(hash: string): Tokens | null {
  if (!hash || hash.length < 2) return null
  const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash)
  const accessToken = params.get('access_token')
  const refreshToken = params.get('refresh_token')
  const type = params.get('type')
  if (!accessToken || !refreshToken || type !== 'recovery') return null
  return { accessToken, refreshToken }
}

export default function ResetPasswordPage() {
  const router = useRouter()
  const [tokens, setTokens] = useState<Tokens | null>(null)
  const [linkChecked, setLinkChecked] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showNew, setShowNew] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const parsed = parseHash(window.location.hash)
    setTokens(parsed)
    setLinkChecked(true)
    // Scrub tokens from the URL so they don't stick in browser history /
    // referrer headers if the user navigates away.
    if (parsed) {
      window.history.replaceState(null, '', window.location.pathname)
    }
  }, [])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')

    if (!tokens) return

    const pwError = validatePassword(newPassword)
    if (pwError) {
      setError(pwError)
      return
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    setSubmitting(true)
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
          newPassword,
        }),
        credentials: 'include',
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(data.error ?? 'Password reset failed')
        return
      }
      router.push('/login?reset=1')
    } finally {
      setSubmitting(false)
    }
  }

  if (!linkChecked) {
    return (
      <AuthCard>
        <p className="reset-copy">Loading…</p>
      </AuthCard>
    )
  }

  if (!tokens) {
    return (
      <AuthCard>
        <p className="reset-copy reset-invalid" role="alert">
          This reset link is invalid or has expired. Request a new one from the login page.
        </p>
      </AuthCard>
    )
  }

  return (
    <AuthCard>
      <p className="reset-copy">Set a new password for your account.</p>
      <form onSubmit={handleSubmit} className="login-form">
        <label className="login-label" htmlFor="new-password">New password</label>
        <div className="pw-wrap">
          <input
            id="new-password"
            type={showNew ? 'text' : 'password'}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Create a new password"
            minLength={8}
            autoComplete="new-password"
            required
            autoFocus
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'reset-pw-hint reset-error' : 'reset-pw-hint'}
          />
          <button
            type="button"
            className="pw-eye"
            onClick={() => setShowNew((v) => !v)}
            aria-label={showNew ? 'Hide password' : 'Show password'}
            aria-pressed={showNew}
          >
            <EyeIcon open={showNew} />
          </button>
        </div>
        <p className="login-hint" id="reset-pw-hint">{PASSWORD_HINT}</p>

        <label className="login-label" htmlFor="confirm-password">Confirm password</label>
        <div className="pw-wrap">
          <input
            id="confirm-password"
            type={showConfirm ? 'text' : 'password'}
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
            onClick={() => setShowConfirm((v) => !v)}
            aria-label={showConfirm ? 'Hide password' : 'Show password'}
            aria-pressed={showConfirm}
          >
            <EyeIcon open={showConfirm} />
          </button>
        </div>

        {error && <p className="login-error" id="reset-error" role="alert">{error}</p>}
        <button type="submit" className="btn btn-primary login-submit" disabled={submitting}>
          {submitting ? 'Updating…' : 'Set new password'}
        </button>
      </form>

      <TermsFooter variant="auth" />

      <style>{`
        .reset-copy {
          font-size: 0.8125rem;
          color: var(--text-2);
          line-height: 1.5;
          margin: 0;
        }
        .reset-invalid {
          color: var(--red);
        }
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
        .pw-eye:hover { color: var(--text-1); }
        /* ≥44px touch target on coarse pointers — transparent button, icon stays centered. */
        @media (pointer: coarse) {
          .pw-eye { width: 2.75rem; height: 2.75rem; }
        }
      `}</style>
    </AuthCard>
  )
}

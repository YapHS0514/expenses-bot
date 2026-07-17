'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { EyeIcon } from '@/components/auth/EyeIcon'
import { useAuth } from '@/lib/auth/AuthProvider'
import { csrfHeader } from '@/lib/auth/csrfClient'
import { PASSWORD_HINT, validatePassword } from '@/lib/auth/password'
import { useRateLimitCountdown } from '@/lib/auth/useRateLimitCountdown'

export default function ChangePasswordPage() {
  const router = useRouter()
  const { authProviders, loading } = useAuth()

  // OAuth-only accounts have no password to change — bounce back to settings.
  // The server also rejects, but the UX would be a broken form otherwise.
  useEffect(() => {
    if (!loading && authProviders.length > 0 && !authProviders.includes('email')) {
      router.replace('/dashboard/settings')
    }
  }, [loading, authProviders, router])

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  const [showCurrent, setShowCurrent] = useState(false)
  const [showNew, setShowNew] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)

  const [reauthToken, setReauthToken] = useState<string | null>(null)
  const [verifying, setVerifying] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const rateLimit = useRateLimitCountdown()
  const locked = reauthToken === null

  async function handleValidate() {
    setError('')
    setVerifying(true)
    try {
      const res = await fetch('/api/auth/verify-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...csrfHeader() },
        body: JSON.stringify({ password: currentPassword }),
        credentials: 'include',
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        if (res.status === 429 && typeof data.retryAfterSeconds === 'number') {
          rateLimit.start(data.retryAfterSeconds)
        }
        setError(data.error ?? 'Validation failed')
        return
      }
      setReauthToken(data.reauthToken)
    } finally {
      setVerifying(false)
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')

    if (!reauthToken) return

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
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...csrfHeader() },
        body: JSON.stringify({ reauthToken, newPassword }),
        credentials: 'include',
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        if (res.status === 401) {
          // Reauth expired — force user back to step 1.
          setReauthToken(null)
          setCurrentPassword('')
        }
        setError(data.error ?? 'Password change failed')
        return
      }
      router.push('/dashboard/settings?updated=1')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="pw-page">
      <div className="pw-header">
        <Link href="/dashboard/settings" className="back-link">← Settings</Link>
        <h1 className="pw-title">Change password</h1>
      </div>

      <div className="pw-card">
        <ol className="pw-steps">
          <li className={`pw-step ${reauthToken ? 'pw-step-done' : 'pw-step-active'}`}>
            <div className="pw-step-head">
              <span className="pw-step-n">1</span>
              <span>Verify current password</span>
              {reauthToken && <span className="pw-step-check">✓ Validated</span>}
            </div>
            <div className="pw-step-body">
              <label className="pw-label" htmlFor="current-password">Current password</label>
              <div className="pw-input-wrap">
                <input
                  id="current-password"
                  type={showCurrent ? 'text' : 'password'}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  disabled={!!reauthToken || rateLimit.remaining > 0}
                  autoFocus
                  autoComplete="current-password"
                  aria-invalid={error && locked ? true : undefined}
                  aria-describedby={error && locked ? 'pw-error' : undefined}
                />
                <button
                  type="button"
                  className="pw-eye"
                  onClick={() => setShowCurrent((v) => !v)}
                  aria-label={showCurrent ? 'Hide password' : 'Show password'}
                  aria-pressed={showCurrent}
                >
                  <EyeIcon open={showCurrent} />
                </button>
              </div>
              {!reauthToken && (
                <button
                  type="button"
                  className="btn btn-primary pw-validate"
                  onClick={handleValidate}
                  disabled={verifying || currentPassword.length === 0 || rateLimit.remaining > 0}
                >
                  {verifying ? 'Validating…' : rateLimit.remaining > 0 ? `Wait ${rateLimit.formatted}` : 'Validate'}
                </button>
              )}
            </div>
          </li>

          <li className={`pw-step ${locked ? 'pw-step-locked' : 'pw-step-active'}`}>
            <div className="pw-step-head">
              <span className="pw-step-n">2</span>
              <span>Set a new password</span>
              {locked && <span className="pw-step-lock">🔒 Locked</span>}
            </div>
            <form onSubmit={handleSubmit} className="pw-step-body">
              <label className="pw-label" htmlFor="new-password">New password</label>
              <div className="pw-input-wrap">
                <input
                  id="new-password"
                  type={showNew ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Create a new password"
                  disabled={locked}
                  minLength={8}
                  autoComplete="new-password"
                  aria-invalid={error && !locked ? true : undefined}
                  aria-describedby={error && !locked ? 'pw-new-hint pw-error' : 'pw-new-hint'}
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
              <p className="pw-hint" id="pw-new-hint">{PASSWORD_HINT}</p>

              <label className="pw-label" htmlFor="confirm-password">Confirm new password</label>
              <div className="pw-input-wrap">
                <input
                  id="confirm-password"
                  type={showConfirm ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  disabled={locked}
                  minLength={8}
                  autoComplete="new-password"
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

              <button
                type="submit"
                className="btn btn-primary pw-submit"
                disabled={locked || submitting}
              >
                {submitting ? 'Updating…' : 'Update password'}
              </button>
            </form>
          </li>
        </ol>

        {error && (
          <p className="pw-error" id="pw-error" role="alert">
            {error}
            {rateLimit.remaining > 0 && ` Try again in ${rateLimit.formatted}.`}
          </p>
        )}
      </div>

      <style>{`
        .pw-page {
          padding-top: 2rem;
          max-width: 560px;
          margin: 0 auto;
          padding-inline: 2rem;
        }
        .pw-header {
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
          margin-bottom: 1.5rem;
        }
        .pw-title {
          font-family: var(--font-playfair), serif;
          font-size: 1.75rem;
          font-weight: 600;
          color: var(--text-1);
          margin: 0;
        }
        .pw-card {
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: 8px;
          padding: 1.75rem;
        }
        .pw-steps {
          list-style: none;
          margin: 0;
          padding: 0;
          display: flex;
          flex-direction: column;
          gap: 1.5rem;
        }
        .pw-step {
          display: flex;
          flex-direction: column;
          gap: 0.875rem;
        }
        .pw-step-locked { opacity: 0.5; }
        .pw-step-head {
          display: flex;
          align-items: center;
          gap: 0.625rem;
          font-size: 0.875rem;
          color: var(--text-1);
        }
        .pw-step-n {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 1.5rem;
          height: 1.5rem;
          border-radius: 50%;
          background: var(--surface-2);
          border: 1px solid var(--border-light);
          font-family: var(--font-jetbrains), monospace;
          font-size: 0.75rem;
          color: var(--text-2);
        }
        .pw-step-done .pw-step-n {
          background: var(--accent-dim);
          border-color: var(--accent);
          color: var(--accent);
        }
        .pw-step-check {
          margin-left: auto;
          font-size: 0.75rem;
          color: var(--sgd);
        }
        .pw-step-lock {
          margin-left: auto;
          font-size: 0.75rem;
          color: var(--text-2);
        }
        .pw-step-body {
          display: flex;
          flex-direction: column;
          gap: 0.75rem;
          padding-left: 2.125rem;
        }
        .pw-label {
          font-size: 0.75rem;
          color: var(--text-2);
          letter-spacing: 0.04em;
          text-transform: uppercase;
        }
        .pw-hint {
          font-size: 0.75rem;
          color: var(--text-2);
          line-height: 1.5;
          margin: -0.375rem 0 0;
        }
        .pw-input-wrap {
          position: relative;
          display: flex;
          align-items: center;
        }
        .pw-input-wrap input {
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
        .pw-eye:disabled { opacity: 0.4; cursor: not-allowed; }
        /* ≥44px touch target on coarse pointers — transparent button, icon stays centered. */
        @media (pointer: coarse) {
          .pw-eye { width: 2.75rem; height: 2.75rem; }
        }
        .pw-validate, .pw-submit {
          margin-top: 0.25rem;
          justify-content: center;
          padding: 0.625rem 1rem;
          font-size: 0.875rem;
        }
        .pw-error {
          margin-top: 1rem;
          font-size: 0.8125rem;
          color: var(--red);
          background: var(--red-dim);
          border-radius: 4px;
          padding: 0.625rem 0.875rem;
        }
        @media (max-width: 640px) {
          .pw-page { padding-inline: 1rem; }
        }
      `}</style>
    </div>
  )
}

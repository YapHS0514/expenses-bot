'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { useAuth } from '@/lib/auth/AuthProvider'
import { useFocusTrap } from '@/lib/useFocusTrap'

// One-time consent gate shown on the dashboard when
// user_settings.terms_accepted_at IS NULL. Fires for:
//   - Google-OAuth signups (the email signup route stamps the timestamp
//     during POST; OAuth has no equivalent choke point pre-redirect).
//   - Pre-launch users whose rows predate migration 007.
// Modal blocks the dashboard until acknowledged, then PATCHes NOW().
export function TermsAckModal() {
  const { isAuthenticated, loading } = useAuth()
  const [needsAck, setNeedsAck] = useState(false)
  const [checked, setChecked] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const cardRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (loading || !isAuthenticated || checked) return

    let cancelled = false
    ;(async () => {
      try {
        const prefs = await api.settings.onboarding.get()
        if (!cancelled && prefs.terms_accepted_at === null) {
          setNeedsAck(true)
        }
      } catch {
        // Silent — if the fetch fails we don't want to lock the user out.
      } finally {
        if (!cancelled) setChecked(true)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [isAuthenticated, loading, checked])

  // Lock body scroll while the blocking gate is up so the dashboard behind
  // can't be scrolled past the modal.
  useEffect(() => {
    if (!needsAck) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [needsAck])

  // Trap focus in the dialog while the blocking gate is up.
  useFocusTrap(cardRef, needsAck)

  async function handleAccept() {
    setSubmitting(true)
    setError('')
    try {
      await api.settings.onboarding.patch({ terms_accepted_at: new Date().toISOString() })
      setNeedsAck(false)
    } catch {
      setError('Could not save your acknowledgement. Try again.')
    } finally {
      setSubmitting(false)
    }
  }

  if (!needsAck) return null

  return (
    <div className="terms-ack-overlay" role="dialog" aria-modal="true" aria-labelledby="terms-ack-title">
      <div className="terms-ack-card" ref={cardRef}>
        <h2 id="terms-ack-title">Terms &amp; Privacy</h2>
        <p>
          We&rsquo;ve published a{' '}
          <Link href="/terms" target="_blank" rel="noopener">Terms of Service</Link>
          {' '}and a{' '}
          <Link href="/privacy" target="_blank" rel="noopener">Privacy Policy</Link>.
          Please review and acknowledge before continuing.
        </p>
        <p className="terms-ack-fine">
          Nothing about your account or data changes — this is a one-time
          confirmation that you&rsquo;ve seen the policies.
        </p>
        {error && <p className="terms-ack-error">{error}</p>}
        <button
          type="button"
          className="btn btn-primary terms-ack-submit"
          onClick={handleAccept}
          disabled={submitting}
        >
          {submitting ? 'Saving…' : 'I agree'}
        </button>
      </div>

      <style>{`
        .terms-ack-overlay {
          position: fixed;
          inset: 0;
          z-index: 200;
          background: rgba(0, 0, 0, 0.72);
          backdrop-filter: blur(3px);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 1.5rem;
        }
        .terms-ack-card {
          width: 100%;
          max-width: 440px;
          max-height: 90vh;
          overflow-y: auto;
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: 8px;
          padding: 2rem 2rem 1.75rem;
          display: flex;
          flex-direction: column;
          gap: 1rem;
          color: var(--text-1);
        }
        .terms-ack-card h2 {
          font-family: var(--font-playfair), serif;
          font-size: 1.375rem;
          font-weight: 600;
          margin: 0;
        }
        .terms-ack-card p {
          margin: 0;
          font-size: 0.875rem;
          color: var(--text-2);
          line-height: 1.6;
        }
        .terms-ack-fine {
          font-size: 0.75rem !important;
          color: var(--text-2) !important;
        }
        .terms-ack-card a {
          color: var(--accent);
          text-decoration: none;
        }
        .terms-ack-card a:hover { text-decoration: underline; }
        .terms-ack-error {
          font-size: 0.8125rem !important;
          color: var(--red) !important;
        }
        .terms-ack-submit {
          margin-top: 0.25rem;
          justify-content: center;
          padding: 0.625rem 1rem;
          font-size: 0.875rem;
          letter-spacing: 0.04em;
        }
      `}</style>
    </div>
  )
}

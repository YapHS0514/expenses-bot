'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { useAuth } from '@/lib/auth/AuthProvider'
import { api } from '@/lib/api'
import { formatCountdown } from '@/lib/auth/useRateLimitCountdown'
import { useAnomalyThreshold } from '@/lib/useAnomalyThreshold'
import ConfirmDialog from '@/components/ConfirmDialog'

const BOT_USERNAME = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ?? 'LedgerExpensesBot'

type LinkStatus = { linked: boolean; telegram_user_id: number | null }
type ActiveCode = { code: string; expiresAt: number }

export default function SettingsPage() {
  const { email, authProviders } = useAuth()
  const hasPassword = authProviders.includes('email')
  const searchParams = useSearchParams()
  const router = useRouter()
  const updated = searchParams.get('updated') === '1'

  const [status, setStatus] = useState<LinkStatus | null>(null)
  const [statusError, setStatusError] = useState('')
  const [activeCode, setActiveCode] = useState<ActiveCode | null>(null)
  const [codeRemaining, setCodeRemaining] = useState(0)
  const [generating, setGenerating] = useState(false)
  const [unlinking, setUnlinking] = useState(false)
  const [confirmUnlink, setConfirmUnlink] = useState(false)
  const [replaying, setReplaying] = useState(false)
  const anomaly = useAnomalyThreshold()

  async function handleReplayTour() {
    setReplaying(true)
    try {
      await api.settings.onboarding.patch({ tour_dismissed_at: null })
      // Tour only fires on /dashboard root — route there so it opens immediately.
      router.push('/dashboard')
    } catch (err) {
      console.error('Failed to reset tour', err)
      setReplaying(false)
    }
  }

  useEffect(() => {
    let cancelled = false
    api.settings.telegram
      .linkStatus()
      .then((s) => {
        if (!cancelled) setStatus(s)
      })
      .catch((err: Error) => {
        if (!cancelled) setStatusError(err.message)
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!activeCode) return
    const tick = () => {
      const secs = Math.max(0, Math.ceil((activeCode.expiresAt - Date.now()) / 1000))
      setCodeRemaining(secs)
      if (secs <= 0) setActiveCode(null)
    }
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [activeCode])

  async function handleGenerateCode() {
    setGenerating(true)
    setStatusError('')
    try {
      const { code, expires_at } = await api.settings.telegram.generateCode()
      setActiveCode({ code, expiresAt: new Date(expires_at).getTime() })
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Failed to generate code')
    } finally {
      setGenerating(false)
    }
  }

  async function handleUnlink() {
    setUnlinking(true)
    setStatusError('')
    try {
      await api.settings.telegram.unlink()
      setStatus({ linked: false, telegram_user_id: null })
      setActiveCode(null)
      setConfirmUnlink(false)
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Failed to unlink')
      setConfirmUnlink(false)
    } finally {
      setUnlinking(false)
    }
  }

  return (
    <div className="settings-page">
      <div className="settings-header">
        <Link href="/dashboard" className="back-link">← Dashboard</Link>
        <h1 className="settings-title">Settings</h1>
      </div>

      {updated && (
        <div className="settings-flash" role="status">Password updated.</div>
      )}

      <section className="settings-card">
        <h2 className="settings-h2">Account</h2>
        <dl className="settings-row">
          <dt>Email</dt>
          <dd className="settings-mono">{email ?? '—'}</dd>
        </dl>
      </section>

      <section className="settings-card">
        <h2 className="settings-h2">Security</h2>
        <div className="settings-row settings-row-action">
          <div>
            <div className="settings-row-label">Password</div>
            <div className="settings-row-hint">
              {hasPassword
                ? 'Rotate your password. Requires re-entering the current one.'
                : 'You signed in with Google. Manage your password at accounts.google.com.'}
            </div>
          </div>
          {hasPassword ? (
            <Link href="/dashboard/settings/password" className="btn btn-ghost">
              Change password
            </Link>
          ) : (
            <button type="button" className="btn btn-ghost" disabled>
              Change password
            </button>
          )}
        </div>
      </section>

      <section className="settings-card">
        <h2 className="settings-h2">Integrations</h2>
        {status === null && !statusError ? (
          <div className="settings-row-hint">Loading…</div>
        ) : status?.linked ? (
          <div className="settings-row settings-row-action">
            <div>
              <div className="settings-row-label">Telegram</div>
              <div className="settings-row-hint">
                Linked to Telegram user <span className="settings-mono">{status.telegram_user_id}</span>.
              </div>
            </div>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                setStatusError('')
                setConfirmUnlink(true)
              }}
              disabled={unlinking}
            >
              {unlinking ? 'Unlinking…' : 'Unlink'}
            </button>
          </div>
        ) : activeCode && codeRemaining > 0 ? (
          <div className="settings-row">
            <div className="settings-row-label">
              Message <span className="settings-mono">@{BOT_USERNAME}</span> on Telegram:
            </div>
            <div className="tg-code-block">
              <code className="tg-code">/link {activeCode.code}</code>
              <span className="tg-code-info" title="Refresh this page once you receive 'Linked!' from the bot.">
                <InfoIcon />
              </span>
            </div>
            <div className="settings-row-hint">
              Expires in <span className="settings-mono">{formatCountdown(codeRemaining)}</span>. Refresh this page after the bot confirms.
            </div>
          </div>
        ) : (
          <div className="settings-row settings-row-action">
            <div>
              <div className="settings-row-label">Link your Telegram</div>
              <div className="settings-row-hint">
                Connect your Telegram account so the bot can log expenses under this account.
              </div>
            </div>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={handleGenerateCode}
              disabled={generating}
            >
              {generating ? 'Generating…' : 'Link Telegram'}
            </button>
          </div>
        )}
        {statusError && <div className="settings-error" role="alert">{statusError}</div>}
      </section>

      <section className="settings-card">
        <h2 className="settings-h2">Analytics</h2>
        <div className="settings-row settings-row-action">
          <div>
            <label htmlFor="settings-anomaly-threshold" className="settings-row-label">
              Anomaly threshold
            </label>
            <div className="settings-row-hint">
              Any single expense at or above this amount is flagged on the Analytics tab.
              Compared to the raw amount — no currency conversion, so it applies to
              SGD and MYR alike.
            </div>
          </div>
          <input
            id="settings-anomaly-threshold"
            className="settings-input settings-mono"
            type="number"
            inputMode="decimal"
            min="0.01"
            step="0.01"
            value={anomaly.draft}
            disabled={anomaly.loading}
            onChange={(e) => anomaly.setDraft(e.target.value)}
            onBlur={anomaly.commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                anomaly.commit()
              }
            }}
          />
        </div>
        {anomaly.error && <div className="settings-error" role="alert">{anomaly.error}</div>}
      </section>

      <section className="settings-card">
        <h2 className="settings-h2">Onboarding</h2>
        <div className="settings-row settings-row-action">
          <div>
            <div className="settings-row-label">Product tour</div>
            <div className="settings-row-hint">
              Replay the guided walkthrough of the essentials.
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={handleReplayTour}
            disabled={replaying}
          >
            {replaying ? 'Opening…' : 'Replay tour'}
          </button>
        </div>
      </section>

      <ConfirmDialog
        open={confirmUnlink}
        title="Unlink Telegram?"
        message="The bot will stop logging expenses under this account. You can relink at any time from this page."
        confirmLabel="Unlink"
        busyLabel="Unlinking…"
        danger
        busy={unlinking}
        onConfirm={handleUnlink}
        onCancel={() => setConfirmUnlink(false)}
      />

      <style>{`
        .settings-page {
          padding-top: 2rem;
          max-width: 720px;
          margin: 0 auto;
          padding-inline: 2rem;
          display: flex;
          flex-direction: column;
          gap: 1.25rem;
        }
        .settings-header {
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
          margin-bottom: 0.5rem;
        }
        .settings-title {
          font-family: var(--font-playfair), serif;
          font-size: 1.75rem;
          font-weight: 600;
          color: var(--text-1);
          margin: 0;
        }
        .settings-flash {
          font-size: 0.8125rem;
          color: var(--sgd);
          background: rgba(34, 197, 94, 0.08);
          border: 1px solid rgba(34, 197, 94, 0.2);
          border-radius: 4px;
          padding: 0.625rem 0.875rem;
        }
        .settings-card {
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: 8px;
          padding: 1.5rem;
          display: flex;
          flex-direction: column;
          gap: 1rem;
        }
        .settings-card-muted {
          opacity: 0.75;
        }
        .settings-h2 {
          font-size: 0.6875rem;
          font-weight: 500;
          letter-spacing: 0.1em;
          text-transform: uppercase;
          color: var(--text-2);
          margin: 0;
        }
        .settings-row {
          display: flex;
          flex-direction: column;
          gap: 0.25rem;
          margin: 0;
        }
        .settings-row dt {
          font-size: 0.75rem;
          color: var(--text-2);
          letter-spacing: 0.04em;
          text-transform: uppercase;
        }
        .settings-row dd {
          margin: 0;
          font-size: 0.9375rem;
          color: var(--text-1);
        }
        .settings-mono {
          font-family: var(--font-jetbrains), monospace;
        }
        .settings-row-action {
          flex-direction: row;
          align-items: center;
          justify-content: space-between;
          gap: 1.5rem;
        }
        .settings-row-label {
          font-size: 0.9375rem;
          color: var(--text-1);
          margin-bottom: 0.125rem;
        }
        .settings-row-hint {
          font-size: 0.75rem;
          color: var(--text-2);
          line-height: 1.5;
        }
        .tg-code-block {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          padding: 0.75rem 1rem;
          background: var(--surface-2);
          border: 1px solid var(--border);
          border-radius: 6px;
        }
        .tg-code {
          font-family: var(--font-jetbrains), monospace;
          font-size: 0.9375rem;
          color: var(--accent);
          letter-spacing: 0.04em;
          flex: 1;
        }
        .tg-code-info {
          display: inline-flex;
          align-items: center;
          color: var(--text-2);
          cursor: help;
        }
        .tg-code-info:hover { color: var(--text-1); }
        .settings-error {
          font-size: 0.8125rem;
          color: var(--red);
          background: var(--red-dim);
          border-radius: 4px;
          padding: 0.5rem 0.75rem;
        }
        /* Numeric preference field — sized to the widest storable amount so the
           figure never scrolls inside its own input. */
        .settings-input {
          width: 7.5rem;
          flex-shrink: 0;
          padding: 0.5rem 0.625rem;
          background: var(--surface-2);
          border: 1px solid var(--border-light);
          border-radius: 4px;
          color: var(--text-1);
          font-size: 0.9375rem;
          letter-spacing: 0.02em;
          text-align: right;
        }
        .settings-input:focus-visible {
          outline: 2px solid var(--accent);
          outline-offset: 1px;
        }
        .settings-input:disabled {
          opacity: 0.6;
        }
        @media (max-width: 640px) {
          .settings-page { padding-inline: 1rem; }
          .settings-row-action { flex-direction: column; align-items: flex-start; }
        }
      `}</style>
    </div>
  )
}

function InfoIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="16" x2="12" y2="12" />
      <line x1="12" y1="8" x2="12.01" y2="8" />
    </svg>
  )
}

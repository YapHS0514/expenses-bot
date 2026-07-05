'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useAuth } from '@/lib/auth/AuthProvider'

export default function SettingsPage() {
  const { email } = useAuth()
  const searchParams = useSearchParams()
  const updated = searchParams.get('updated') === '1'

  return (
    <div className="settings-page">
      <div className="settings-header">
        <Link href="/dashboard" className="back-link">← Dashboard</Link>
        <h1 className="settings-title">Settings</h1>
      </div>

      {updated && (
        <div className="settings-flash">Password updated.</div>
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
            <div className="settings-row-hint">Rotate your password. Requires re-entering the current one.</div>
          </div>
          <Link href="/dashboard/settings/password" className="btn btn-ghost">
            Change password
          </Link>
        </div>
      </section>

      <section className="settings-card settings-card-muted">
        <h2 className="settings-h2">Integrations</h2>
        <div className="settings-row settings-row-action">
          <div>
            <div className="settings-row-label">Link your Telegram</div>
            <div className="settings-row-hint">
              Coming soon. You&rsquo;ll be able to connect your Telegram account so the bot logs expenses under this account.
            </div>
          </div>
          <button type="button" className="btn btn-ghost" disabled>
            Coming soon
          </button>
        </div>
      </section>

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
          color: var(--text-3);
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
          color: var(--text-3);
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
          color: var(--text-3);
          line-height: 1.5;
        }
        @media (max-width: 640px) {
          .settings-page { padding-inline: 1rem; }
          .settings-row-action { flex-direction: column; align-items: flex-start; }
        }
      `}</style>
    </div>
  )
}

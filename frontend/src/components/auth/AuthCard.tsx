'use client'

import Link from 'next/link'

export function AuthCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="login-root">
      <div className="login-card">
        <div className="login-brand">
          <h1 className="login-brand-name">THE LEDGER</h1>
          <span className="login-brand-sub">Personal expense tracker</span>
        </div>

        <div className="login-divider" />

        {children}
      </div>

      <style>{`
        .login-root {
          min-height: 100vh;
          display: flex;
          align-items: center;
          justify-content: center;
          background: var(--bg);
          background-image: radial-gradient(ellipse 80% 60% at 50% -10%, rgba(201,148,43,0.06) 0%, transparent 70%);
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
          margin: 0;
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
        .btn-google {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 0.625rem;
          width: 100%;
          padding: 0.625rem 1rem;
          font-size: 0.8125rem;
          font-weight: 500;
          letter-spacing: 0.02em;
          color: var(--text-1);
          background: var(--surface-2);
          border: 1px solid var(--border-light);
          border-radius: 4px;
          cursor: pointer;
          transition: background 0.15s ease, border-color 0.15s ease;
        }
        .btn-google:hover {
          background: #1c1c1c;
          border-color: #383838;
        }
        .btn-google:disabled {
          opacity: 0.4;
          cursor: not-allowed;
        }
        .login-or {
          position: relative;
          display: flex;
          align-items: center;
          justify-content: center;
          margin: -0.5rem 0;
        }
        .login-or::before {
          content: '';
          position: absolute;
          left: 0;
          right: 0;
          height: 1px;
          background: var(--border);
        }
        .login-or span {
          position: relative;
          background: var(--surface);
          padding: 0 0.75rem;
          font-size: 0.6875rem;
          color: var(--text-2);
          letter-spacing: 0.06em;
          text-transform: uppercase;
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
        .login-hint {
          font-size: 0.75rem;
          color: var(--text-2);
          line-height: 1.5;
          margin: -0.375rem 0 0;
        }
        .login-submit {
          margin-top: 0.25rem;
          justify-content: center;
          width: 100%;
          padding: 0.625rem 1rem;
          font-size: 0.875rem;
          letter-spacing: 0.04em;
        }
        .login-confirm {
          font-size: 0.875rem;
          color: var(--text-1);
          text-align: center;
          line-height: 1.6;
          margin: 0;
        }
        .login-confirm strong {
          color: var(--accent);
          font-weight: 600;
        }
        .login-switch {
          font-size: 0.8125rem;
          color: var(--text-2);
          text-align: center;
          margin: 0;
        }
        .login-switch-link {
          color: var(--accent);
          text-decoration: none;
          font-weight: 500;
        }
        .login-switch-link:hover {
          text-decoration: underline;
        }
      `}</style>
    </div>
  )
}

export function GoogleButton({
  loading,
  disabled,
  onClick,
}: {
  loading: boolean
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button type="button" onClick={onClick} className="btn-google" disabled={disabled || loading}>
      <svg width="16" height="16" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <path d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.616z" fill="#4285F4"/>
        <path d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332C2.438 15.983 5.482 18 9 18z" fill="#34A853"/>
        <path d="M3.964 10.706A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.706V4.962H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.038l3.007-2.332z" fill="#FBBC05"/>
        <path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0 5.482 0 2.438 2.017.957 4.962L3.964 7.294C4.672 5.167 6.656 3.58 9 3.58z" fill="#EA4335"/>
      </svg>
      <span>{loading ? 'Redirecting…' : 'Continue with Google'}</span>
    </button>
  )
}

export function AuthOrDivider() {
  return (
    <div className="login-or">
      <span>or continue with email</span>
    </div>
  )
}

export function AuthSwitchLink({ href, prompt, linkText }: { href: string; prompt: string; linkText: string }) {
  return (
    <p className="login-switch">
      {prompt} <Link href={href} className="login-switch-link">{linkText}</Link>
    </p>
  )
}

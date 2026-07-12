import Link from 'next/link'

type Variant = 'auth' | 'shell'

// Small legal footer used on auth pages (login/forgot/reset — a subtle
// "by continuing you agree" line) and the dashboard shell (a plain
// Terms · Privacy link row). Signup has its own inline consent checkbox
// and does not render this component.
export function TermsFooter({ variant }: { variant: Variant }) {
  if (variant === 'auth') {
    return (
      <p className="terms-footer terms-footer-auth">
        By continuing you agree to our{' '}
        <Link href="/terms">Terms</Link>
        {' '}and{' '}
        <Link href="/privacy">Privacy Policy</Link>.
        <style>{`
          .terms-footer-auth {
            font-size: 0.6875rem;
            color: var(--text-3);
            text-align: center;
            line-height: 1.6;
            margin: 0;
            letter-spacing: 0.02em;
          }
          .terms-footer-auth a {
            color: var(--text-2);
            text-decoration: none;
          }
          .terms-footer-auth a:hover {
            color: var(--accent);
            text-decoration: underline;
          }
        `}</style>
      </p>
    )
  }

  return (
    <div className="terms-footer terms-footer-shell">
      <Link href="/terms">Terms</Link>
      <span aria-hidden="true">·</span>
      <Link href="/privacy">Privacy</Link>
      <style>{`
        .terms-footer-shell {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 0.625rem;
          padding: 1.5rem 1rem 2rem;
          font-size: 0.6875rem;
          color: var(--text-3);
          letter-spacing: 0.04em;
        }
        .terms-footer-shell a {
          color: var(--text-3);
          text-decoration: none;
          transition: color 0.15s ease;
        }
        .terms-footer-shell a:hover {
          color: var(--accent);
        }
      `}</style>
    </div>
  )
}

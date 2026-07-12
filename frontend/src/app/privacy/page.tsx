import Link from 'next/link'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Privacy Policy · The Ledger',
  description: 'Privacy Policy for The Ledger expense tracker.',
}

const EFFECTIVE_DATE = '12 July 2026'
const CONTACT_EMAIL = 'codex12390@gmail.com'

export default function PrivacyPage() {
  return (
    <div className="legal-root">
      <article className="legal-card">
        <header className="legal-header">
          <span className="legal-brand">THE LEDGER</span>
          <h1>Privacy Policy</h1>
          <p className="legal-effective">Effective {EFFECTIVE_DATE}</p>
        </header>

        <section>
          <h2>What this covers</h2>
          <p>
            The Ledger is a personal expense tracker. This page explains, in
            plain terms, what data the app collects, how it uses that data,
            and which third parties are involved. It applies to the web
            dashboard and to the Telegram bot linked from your account.
          </p>
        </section>

        <section>
          <h2>Data we collect</h2>
          <ul>
            <li>
              <strong>Account:</strong> email address and — for
              email/password signups — a hashed password stored by Supabase
              Auth. We never see or store the plain-text password.
            </li>
            <li>
              <strong>Expenses:</strong> the entries you record — amount,
              currency, category, an optional short description, and the
              date. This is the data the app exists to store.
            </li>
            <li>
              <strong>Telegram link (optional):</strong> if you choose to
              link the Telegram bot, we store your Telegram user ID so
              messages from the bot can be attributed to your account. You
              can unlink at any time from the dashboard.
            </li>
            <li>
              <strong>Authentication logs:</strong> your IP address is seen
              transiently during login and signup to enforce rate limits.
              These IPs are not retained in our database beyond the short
              rate-limit window.
            </li>
            <li>
              <strong>No payment data:</strong> the app records the amount
              of an expense as a number. It does not — and cannot — store
              card numbers, bank details, or any payment credential.
            </li>
          </ul>
        </section>

        <section>
          <h2>How we use it</h2>
          <p>
            Your data is used only to run the service for you: rendering
            your dashboard, computing your analytics, and replying to your
            Telegram bot messages. We do not sell data, run ads, or share
            data with anyone outside the third parties listed below.
          </p>
        </section>

        <section>
          <h2>Third parties we rely on</h2>
          <p>These providers process data on behalf of the app:</p>
          <ul>
            <li>
              <strong>Supabase</strong> — authentication and the primary
              database. Your account and all expense entries are stored
              here.
            </li>
            <li>
              <strong>Vercel</strong> — hosts the web dashboard and its API
              routes. Standard access logs may be retained by Vercel per
              their policies.
            </li>
            <li>
              <strong>Fly.io</strong> — hosts the backend that powers the
              Telegram bot and background jobs. Standard access logs may be
              retained by Fly.io per their policies.
            </li>
            <li>
              <strong>Google</strong> — only if you choose &ldquo;Continue
              with Google&rdquo; on sign in. Google confirms your email to
              Supabase; no other Google data is stored by us.
            </li>
            <li>
              <strong>Telegram</strong> — only if you link the bot. The bot
              receives the messages you send it, forwards them to our
              backend, and delivers replies. Telegram sees message contents
              in transit; we recommend not sending sensitive data through it.
            </li>
            <li>
              <strong>Upstash</strong> — Redis service used to hold
              short-lived rate-limit counters (login attempts, signup
              attempts). No expense data is stored here.
            </li>
            <li>
              <strong>Sentry</strong> — error monitoring. Before an error
              report is sent to Sentry, the app scrubs your email address,
              IP address, auth cookies, and Authorization headers. Some
              error context (e.g., stack traces, request paths) is retained
              per Sentry&apos;s policies.
            </li>
          </ul>
        </section>

        <section>
          <h2>Cookies</h2>
          <p>
            The app uses a small number of first-party cookies solely to
            keep you signed in and to protect against cross-site request
            forgery. There are no analytics or advertising cookies.
          </p>
        </section>

        <section>
          <h2>Your controls</h2>
          <ul>
            <li>Edit or delete individual expenses from the dashboard.</li>
            <li>Unlink the Telegram bot from the dashboard settings at any time.</li>
            <li>Change your email or password through the standard account flows.</li>
            <li>
              Request full deletion of your account and all data by emailing{' '}
              <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. Data
              is hard-deleted within seven days of a confirmed request. A
              self-serve delete button is planned.
            </li>
          </ul>
        </section>

        <section>
          <h2>Retention</h2>
          <p>
            Account and expense data are retained for as long as your
            account exists. Deleted expenses are held in a soft-deleted
            state for a short window (planned: 30 days) so they can be
            restored, then hard-deleted. Sentry error events follow
            Sentry&apos;s default retention.
          </p>
        </section>

        <section>
          <h2>Children</h2>
          <p>
            The Ledger is not directed at children under 13. If you believe
            a child has created an account, email us and we will delete it.
          </p>
        </section>

        <section>
          <h2>Changes</h2>
          <p>
            As the project grows, this policy may change. Updates will be
            reflected in the effective date above and, where practical,
            surfaced in the app.
          </p>
        </section>

        <section>
          <h2>Contact</h2>
          <p>
            Privacy questions, deletion requests, or complaints:{' '}
            <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
          </p>
        </section>

        <footer className="legal-footer">
          <Link href="/terms">Terms of Service</Link>
          <span aria-hidden="true">·</span>
          <Link href="/login">Sign in</Link>
        </footer>
      </article>

      <style>{`
        .legal-root {
          min-height: 100vh;
          background: var(--bg);
          background-image: radial-gradient(ellipse 80% 60% at 50% -10%, rgba(201,148,43,0.06) 0%, transparent 70%);
          padding: 3rem 1.5rem 4rem;
          display: flex;
          justify-content: center;
        }
        .legal-card {
          width: 100%;
          max-width: 720px;
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: 8px;
          padding: 3rem 2.5rem;
          color: var(--text-1);
          font-family: var(--font-ibm-plex), system-ui, sans-serif;
          line-height: 1.7;
        }
        .legal-header {
          text-align: center;
          margin-bottom: 2.5rem;
          padding-bottom: 1.5rem;
          border-bottom: 1px solid var(--border);
        }
        .legal-brand {
          display: block;
          font-family: var(--font-playfair), serif;
          font-size: 1.5rem;
          font-weight: 600;
          letter-spacing: 0.12em;
          color: var(--text-1);
          margin-bottom: 0.75rem;
        }
        .legal-header h1 {
          font-family: var(--font-playfair), serif;
          font-size: 2rem;
          font-weight: 600;
          margin: 0;
          color: var(--text-1);
        }
        .legal-effective {
          margin: 0.5rem 0 0;
          font-size: 0.75rem;
          text-transform: uppercase;
          letter-spacing: 0.08em;
          color: var(--text-3);
        }
        .legal-card section {
          margin-bottom: 1.75rem;
        }
        .legal-card h2 {
          font-family: var(--font-playfair), serif;
          font-size: 1.125rem;
          font-weight: 600;
          margin: 0 0 0.5rem;
          color: var(--text-1);
        }
        .legal-card p, .legal-card li {
          font-size: 0.9375rem;
          color: var(--text-2);
          margin: 0 0 0.75rem;
        }
        .legal-card ul {
          padding-left: 1.25rem;
          margin: 0.5rem 0 0.75rem;
        }
        .legal-card a {
          color: var(--accent);
          text-decoration: none;
        }
        .legal-card a:hover { text-decoration: underline; }
        .legal-card strong { color: var(--text-1); }
        .legal-footer {
          margin-top: 2.5rem;
          padding-top: 1.5rem;
          border-top: 1px solid var(--border);
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 0.75rem;
          font-size: 0.8125rem;
          color: var(--text-3);
        }
      `}</style>
    </div>
  )
}

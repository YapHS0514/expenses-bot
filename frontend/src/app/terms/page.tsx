import Link from 'next/link'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Terms of Service · The Ledger',
  description: 'Terms of Service for The Ledger expense tracker.',
}

const EFFECTIVE_DATE = '12 July 2026'
const CONTACT_EMAIL = 'codex12390@gmail.com'

export default function TermsPage() {
  return (
    <div className="legal-root">
      <article className="legal-card">
        <header className="legal-header">
          <span className="legal-brand">THE LEDGER</span>
          <h1>Terms of Service</h1>
          <p className="legal-effective">Effective {EFFECTIVE_DATE}</p>
        </header>

        <section>
          <h2>1. What this is</h2>
          <p>
            The Ledger is a personal project — a small expense tracker with a
            web dashboard and a Telegram bot for logging expenses on the go.
            It is provided as-is, free of charge, with no warranty of any kind.
            By creating an account or continuing to use the service, you agree
            to these terms and to the <Link href="/privacy">Privacy Policy</Link>.
          </p>
        </section>

        <section>
          <h2>2. Your account</h2>
          <p>
            You are responsible for keeping your login credentials secure and
            for all activity that happens under your account. Use a real email
            address you can access — password resets and important notices go
            there. If you sign in with Google, that account is treated the
            same as an email/password account for the purposes of these terms.
          </p>
        </section>

        <section>
          <h2>3. Acceptable use</h2>
          <ul>
            <li>Do not store data you cannot afford to lose. This is a personal project without formal backup guarantees.</li>
            <li>Do not attempt to bypass rate limits, brute-force other accounts, or probe the service for vulnerabilities without permission.</li>
            <li>Do not use the Telegram bot to send spam, harass others, or attempt to disrupt the service.</li>
            <li>Do not upload or record data that is illegal, or that you do not have the right to store.</li>
          </ul>
        </section>

        <section>
          <h2>4. Your data</h2>
          <p>
            Everything you record — expense amounts, categories, descriptions,
            and dates — belongs to you. We only use it to render your
            dashboard, run analytics for your own account, and reply to your
            Telegram messages. Details of what is collected and which third
            parties process it are in the <Link href="/privacy">Privacy Policy</Link>.
          </p>
          <p>
            <strong>No payment information is ever stored.</strong> The Ledger
            records the <em>amount</em> of an expense as a number — it does
            not store card numbers, bank account details, or any payment
            credential. If you paste one into a description, please delete
            it: we have no interest in it and no ability to protect it beyond
            standard database security.
          </p>
        </section>

        <section>
          <h2>5. Deletion and termination</h2>
          <p>
            You can request deletion of your account and all associated data
            by emailing <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
            A self-serve delete button is planned; until it ships, email is
            the contract. Data is hard-deleted within seven days of a
            confirmed request. We reserve the right to close accounts that
            violate these terms or that we reasonably believe are being used
            to abuse the service.
          </p>
        </section>

        <section>
          <h2>6. Availability</h2>
          <p>
            The service runs on shared infrastructure (Vercel, Fly.io,
            Supabase, Upstash) and depends on Telegram&apos;s Bot API for the
            bot. Any of these can experience downtime. We make no uptime
            guarantee and are not liable for lost time, lost data, or missed
            entries caused by outages.
          </p>
        </section>

        <section>
          <h2>7. Limitation of liability</h2>
          <p>
            To the maximum extent permitted by law, The Ledger, its author,
            and its infrastructure providers are not liable for any indirect,
            incidental, or consequential damages arising from your use of the
            service. If you do not accept this limitation, do not use the
            service.
          </p>
        </section>

        <section>
          <h2>8. Changes to these terms</h2>
          <p>
            We may update these terms as the project evolves. Material
            changes will be reflected in the effective date above and, where
            practical, surfaced in the app. Continued use after an update
            means you accept the revised terms.
          </p>
        </section>

        <section>
          <h2>9. Contact</h2>
          <p>
            Questions, deletion requests, or complaints:{' '}
            <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
          </p>
        </section>

        <footer className="legal-footer">
          <Link href="/privacy">Privacy Policy</Link>
          <span aria-hidden="true">·</span>
          <Link href="/login">Sign in</Link>
        </footer>
      </article>
    </div>
  )
}

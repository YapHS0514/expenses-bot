import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import DashboardNav from '@/components/DashboardNav'
import OnboardingTour from '@/components/onboarding/OnboardingTour'
import { TermsAckModal } from '@/components/legal/TermsAckModal'
import { TermsFooter } from '@/components/legal/TermsFooter'
import { SESSION_MARKER_COOKIE } from '@/lib/auth/cookies'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies()
  const hasSession = !!cookieStore.get(SESSION_MARKER_COOKIE)

  // Presence-only check, not signature/expiry-verified — a UX fast path.
  // FastAPI validates the Bearer access token on every request and is the real auth boundary.
  if (!hasSession) {
    redirect('/login')
  }

  return (
    <div className="dashboard-shell">
      <DashboardNav />
      <main className="dashboard-main">{children}</main>
      <TermsFooter variant="shell" />
      <OnboardingTour />
      <TermsAckModal />

      <style>{`
        .dashboard-shell {
          min-height: 100vh;
          display: flex;
          flex-direction: column;
          background: var(--bg);
        }
        .dashboard-main {
          flex: 1;
          padding: 0 2rem 3rem;
          max-width: 1280px;
          width: 100%;
          margin: 0 auto;
        }
        @media (max-width: 768px) {
          .dashboard-main {
            padding: 0 1rem 2rem;
          }
        }
      `}</style>
    </div>
  )
}

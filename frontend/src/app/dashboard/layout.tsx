import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import DashboardNav from '@/components/DashboardNav'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  return (
    <div className="dashboard-shell">
      <DashboardNav email={user.email ?? ''} />
      <main className="dashboard-main">{children}</main>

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

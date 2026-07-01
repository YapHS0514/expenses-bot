import { createClient } from '@supabase/supabase-js'
import { type NextRequest, NextResponse } from 'next/server'
import { setAuthCookies } from '@/lib/auth/cookies'
import { generateCsrfToken } from '@/lib/auth/csrf'

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const next = searchParams.get('next') ?? '/dashboard'

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=no_code`)
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  )

  const { data, error } = await supabase.auth.exchangeCodeForSession(code)
  if (error || !data.session) {
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(error?.message ?? 'exchange_failed')}`)
  }

  const response = NextResponse.redirect(`${origin}${next}`)
  setAuthCookies(response, data.session, generateCsrfToken())
  return response
}

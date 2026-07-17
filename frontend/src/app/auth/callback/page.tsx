'use client'

import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { announceLogin } from '@/lib/auth/AuthProvider'

// Google OAuth and signup email confirmation redirect here.
// Supabase's default flow for both is implicit — access_token +
// refresh_token land in the URL fragment. Fragments never hit the
// server, so this is a client page: read the hash, POST tokens to a
// server route that sets httpOnly cookies, then navigate to `next`.

export default function AuthCallbackPage() {
  return (
    <Suspense fallback={<div role="status" style={{ padding: '4rem 2rem', textAlign: 'center', color: 'var(--text-2)' }}>Signing you in…</div>}>
      <AuthCallbackInner />
    </Suspense>
  )
}

function AuthCallbackInner() {
  const searchParams = useSearchParams()
  const [error, setError] = useState('')

  useEffect(() => {
    const next = searchParams.get('next') ?? '/dashboard'
    const hash = window.location.hash
    if (!hash || hash.length < 2) {
      window.location.href = `/login?error=no_tokens`
      return
    }

    const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash)

    // Supabase surfaces its own errors in the fragment.
    const supabaseErr = params.get('error') || params.get('error_code')
    if (supabaseErr) {
      const desc = params.get('error_description') ?? supabaseErr
      window.location.href = `/login?error=${encodeURIComponent(desc)}`
      return
    }

    const accessToken = params.get('access_token')
    const refreshToken = params.get('refresh_token')
    const expiresAtRaw = params.get('expires_at')
    if (!accessToken || !refreshToken) {
      window.location.href = `/login?error=no_tokens`
      return
    }

    async function complete() {
      try {
        const res = await fetch('/api/auth/complete-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            accessToken,
            refreshToken,
            expiresAt: expiresAtRaw ? Number(expiresAtRaw) : undefined,
          }),
          credentials: 'include',
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) {
          setError(data.error ?? 'Sign-in failed')
          return
        }
        if (data.email) announceLogin(data.email)
        // Scrub the tokens from history before navigating.
        window.location.replace(next)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Sign-in failed')
      }
    }
    complete()
  }, [searchParams])

  if (error) {
    return (
      <div role="alert" style={{ padding: '4rem 2rem', maxWidth: 480, margin: '0 auto', color: 'var(--text-1)' }}>
        <h1 style={{ fontSize: '1.25rem', marginBottom: '0.75rem' }}>Sign-in failed</h1>
        <p style={{ fontSize: '0.875rem', color: 'var(--text-2)' }}>{error}</p>
        <p style={{ fontSize: '0.8125rem', marginTop: '1rem' }}>
          <a href="/login" style={{ color: 'var(--accent)' }}>Back to login</a>
        </p>
      </div>
    )
  }

  return (
    <div role="status" style={{ padding: '4rem 2rem', textAlign: 'center', color: 'var(--text-2)' }}>
      Signing you in…
    </div>
  )
}

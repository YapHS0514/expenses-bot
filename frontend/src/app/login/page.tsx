'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { announceLogin, useAuth } from '@/lib/auth/AuthProvider'
import { AuthCard, AuthOrDivider, AuthSwitchLink, GoogleButton } from '@/components/auth/AuthCard'
import { useRateLimitCountdown } from '@/lib/auth/useRateLimitCountdown'

export default function LoginPage() {
  const router = useRouter()
  const { refresh } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [error, setError] = useState('')
  const rateLimit = useRateLimitCountdown()

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')

    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
      credentials: 'include',
    })

    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      if (res.status === 429 && typeof data.retryAfterSeconds === 'number') {
        rateLimit.start(data.retryAfterSeconds)
      }
      setError(data.error ?? 'Sign in failed')
      setLoading(false)
      return
    }

    const data = await res.json().catch(() => ({}))
    if (data.email) announceLogin(data.email)
    await refresh()
    router.push('/dashboard')
  }

  function handleGoogleSignIn() {
    setGoogleLoading(true)
    window.location.href = '/api/auth/google?next=/dashboard'
  }

  return (
    <AuthCard>
      <GoogleButton loading={googleLoading} disabled={loading} onClick={handleGoogleSignIn} />

      <AuthOrDivider />

      <form onSubmit={handleSubmit} className="login-form">
        <label className="login-label" htmlFor="email">Email</label>
        <input
          id="email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          required
          autoFocus
        />
        <label className="login-label" htmlFor="password">Password</label>
        <input
          id="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
          required
        />
        {error && (
          <p className="login-error">
            {error}
            {rateLimit.remaining > 0 && ` Try again in ${rateLimit.formatted}.`}
          </p>
        )}
        <button
          type="submit"
          className="btn btn-primary login-submit"
          disabled={loading || rateLimit.remaining > 0}
        >
          {loading ? 'Signing in…' : rateLimit.remaining > 0 ? `Wait ${rateLimit.formatted}` : 'Sign in'}
        </button>
      </form>

      <AuthSwitchLink href="/signup" prompt="Don't have an account?" linkText="Create one" />
    </AuthCard>
  )
}

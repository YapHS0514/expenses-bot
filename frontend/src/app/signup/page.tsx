'use client'

import { useState } from 'react'
import { announceLogin } from '@/lib/auth/AuthProvider'
import { AuthCard, AuthOrDivider, AuthSwitchLink, GoogleButton } from '@/components/auth/AuthCard'

const PASSWORD_RE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/

export default function SignupPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [error, setError] = useState('')
  const [confirmEmail, setConfirmEmail] = useState('')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')

    if (!PASSWORD_RE.test(password)) {
      setError('Password must be 8+ chars with uppercase, lowercase, number, and symbol.')
      return
    }

    setLoading(true)

    const res = await fetch('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
      credentials: 'include',
    })

    const data = await res.json().catch(() => ({}))

    if (!res.ok) {
      setError(data.error ?? 'Sign up failed')
      setLoading(false)
      return
    }

    if (data.status === 'confirm_email') {
      setConfirmEmail(data.email ?? email)
      setLoading(false)
      return
    }

    if (data.status === 'signed_in') {
      if (data.email) announceLogin(data.email)
      window.location.href = '/dashboard'
      return
    }

    setError('Unexpected response')
    setLoading(false)
  }

  function handleGoogleSignIn() {
    setGoogleLoading(true)
    window.location.href = '/api/auth/google?next=/dashboard'
  }

  return (
    <AuthCard>
      {confirmEmail ? (
        <p className="login-confirm">
          Check <strong>{confirmEmail}</strong> for a confirmation link to activate your account.
        </p>
      ) : (
        <>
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
              placeholder="8+ chars, upper + lower + digit + symbol"
              minLength={8}
              required
            />
            {error && <p className="login-error">{error}</p>}
            <button type="submit" className="btn btn-primary login-submit" disabled={loading}>
              {loading ? 'Creating account…' : 'Create account'}
            </button>
          </form>
        </>
      )}

      <AuthSwitchLink href="/login" prompt="Already have an account?" linkText="Sign in" />
    </AuthCard>
  )
}

'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import * as Sentry from '@sentry/nextjs'
import { csrfHeader } from './csrfClient'

type AuthContextValue = {
  email: string | null
  authProviders: string[]
  loading: boolean
  isAuthenticated: boolean
  refresh: () => Promise<boolean>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

const PUBLIC_ROUTES = new Set(['/login', '/signup', '/forgot-password', '/reset-password', '/auth/callback'])

// Coordinate logout across tabs so a session ended in one tab clears state everywhere.
const AUTH_CHANNEL = 'auth'
type AuthMessage = { type: 'logout' } | { type: 'login'; email: string }

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const [email, setEmail] = useState<string | null>(null)
  const [authProviders, setAuthProviders] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const channelRef = useRef<BroadcastChannel | null>(null)

  const refresh = useCallback(async (): Promise<boolean> => {
    try {
      const res = await fetch('/api/auth/me', { credentials: 'include' })
      if (!res.ok) {
        setEmail(null)
        setAuthProviders([])
        Sentry.setUser(null)
        return false
      }
      const data = await res.json()
      setEmail(data.email ?? null)
      setAuthProviders(Array.isArray(data.authProviders) ? data.authProviders : [])
      if (data.id) Sentry.setUser({ id: data.id })
      return true
    } catch {
      setEmail(null)
      setAuthProviders([])
      Sentry.setUser(null)
      return false
    }
  }, [])

  const logout = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: csrfHeader(),
      })
    } catch {
      // Ignore; cookies clear regardless via server response
    }
    setEmail(null)
    setAuthProviders([])
    Sentry.setUser(null)
    channelRef.current?.postMessage({ type: 'logout' } satisfies AuthMessage)
    router.push('/login')
  }, [router])

  useEffect(() => {
    let cancelled = false

    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(AUTH_CHANNEL)
      ch.onmessage = (evt: MessageEvent<AuthMessage>) => {
        if (evt.data.type === 'logout') {
          setEmail(null)
          setAuthProviders([])
          Sentry.setUser(null)
          router.push('/login')
        } else if (evt.data.type === 'login') {
          setEmail(evt.data.email)
          // Providers will be filled by the next /me fetch; refresh proactively.
          refresh()
        }
      }
      channelRef.current = ch
    }

    async function bootstrap() {
      if (PUBLIC_ROUTES.has(pathname)) {
        if (!cancelled) setLoading(false)
        return
      }
      await refresh()
      if (!cancelled) setLoading(false)
    }
    bootstrap()

    return () => {
      cancelled = true
      channelRef.current?.close()
      channelRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <AuthContext.Provider
      value={{ email, authProviders, loading, isAuthenticated: !!email, refresh, logout }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return ctx
}

// Broadcast a login so other tabs pick up the new session without waiting for their next fetch.
export function announceLogin(email: string): void {
  if (typeof BroadcastChannel === 'undefined') return
  const ch = new BroadcastChannel(AUTH_CHANNEL)
  ch.postMessage({ type: 'login', email } satisfies AuthMessage)
  ch.close()
}

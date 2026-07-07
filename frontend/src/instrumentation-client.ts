import * as Sentry from '@sentry/nextjs'

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN

if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV,
    tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
    sendDefaultPii: false,
    beforeSend(event) {
      if (event.user) {
        delete event.user.email
        delete event.user.ip_address
      }
      const cookies = event.request?.cookies as Record<string, unknown> | undefined
      if (cookies) {
        delete cookies.access_token
        delete cookies.refresh_token
        delete cookies.has_session
      }
      const headers = event.request?.headers as Record<string, unknown> | undefined
      if (headers) {
        delete headers.authorization
        delete headers.Authorization
        delete headers.cookie
        delete headers.Cookie
      }
      const status = (event.tags?.['http.status_code'] ??
        (event.contexts?.response as Record<string, unknown> | undefined)?.status_code) as
        | number
        | string
        | undefined
      if (typeof status === 'number' && status >= 400 && status < 500) {
        return null
      }
      return event
    },
  })
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart

import { createServerFn } from '@tanstack/react-start'
import { setResponseHeader } from '@tanstack/react-start/server'
import { isExpiredSessionStatus } from '~/lib/auth'
import { loadDigest } from './alltime'
import { loadDigestNarrative } from './digest-narrative'
import { GitHubApiError, redactToken } from './github'
import { clearSessionCookie, currentSession } from './session'
import { resolveSessionLogin } from './session-login'

export const refreshDigestNarrative = createServerFn({ method: 'POST' }).handler(async () => {
  const session = await currentSession()
  if (!session) return { data: null, error: null, unauthenticated: true, expired: false }
  try {
    const login = await resolveSessionLogin(session)
    const digest = await loadDigest(session.token, new Date(), { login })
    const narrative = await loadDigestNarrative(digest, { force: true, login })
    return { data: narrative, error: null, unauthenticated: false }
  } catch (error) {
    if (error instanceof GitHubApiError && isExpiredSessionStatus(error.status)) {
      setResponseHeader('Set-Cookie', clearSessionCookie())
      return { data: null, error: null, unauthenticated: true, expired: true }
    }
    return {
      data: null,
      error: redactToken(error instanceof Error ? error.message : String(error), session.token),
      unauthenticated: false,
    }
  }
})

import { createServerFn } from '@tanstack/react-start'
import { setResponseHeader } from '@tanstack/react-start/server'
import { isExpiredSessionStatus } from '~/lib/auth'
import { loadDigest } from './alltime'
import { loadDigestNarrative } from './digest-narrative'
import { GitHubApiError } from './github'
import { clearSessionCookie, currentSession } from './session'

export const refreshDigestNarrative = createServerFn({ method: 'POST' }).handler(async () => {
  const session = await currentSession()
  if (!session) return { data: null, error: null, unauthenticated: true, expired: false }
  try {
    const digest = await loadDigest(session.token)
    const narrative = await loadDigestNarrative(digest, { force: true })
    return { data: narrative, error: null, unauthenticated: false }
  } catch (error) {
    if (error instanceof GitHubApiError && isExpiredSessionStatus(error.status)) {
      setResponseHeader('Set-Cookie', clearSessionCookie())
      return { data: null, error: null, unauthenticated: true, expired: true }
    }
    return {
      data: null,
      error: error instanceof Error ? error.message : String(error),
      unauthenticated: false,
    }
  }
})

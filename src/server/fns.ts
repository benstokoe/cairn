import { createServerFn } from '@tanstack/react-start'
import { setResponseHeader } from '@tanstack/react-start/server'
import { isExpiredSessionStatus } from '~/lib/auth'
import { loadAllTime, loadDayDetail, loadDigest, loadRepoDetail } from './alltime'
import { type DashboardData, loadDashboard } from './dashboard'
import { GitHubApiError } from './github'
import { clearSessionCookie, currentSession, oauthConfig } from './session'

export type DashboardResult = DashboardResultOf<DashboardData>

export type AuthInfo = {
  authenticated: boolean
  configured: boolean
  missing: string[]
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}

export function isSessionExpiredError(error: unknown): boolean {
  return error instanceof GitHubApiError && isExpiredSessionStatus(error.status)
}

async function guarded<T>(load: (token: string) => Promise<T>): Promise<DashboardResultOf<T>> {
  const session = await currentSession()
  if (!session) return { data: null, error: null, unauthenticated: true, expired: false }
  try {
    return { data: await load(session.token), error: null, unauthenticated: false }
  } catch (error) {
    if (isSessionExpiredError(error)) {
      setResponseHeader('Set-Cookie', clearSessionCookie())
      return { data: null, error: null, unauthenticated: true, expired: true }
    }
    return { data: null, error: errorMessage(error), unauthenticated: false }
  }
}

export type DashboardResultOf<T> =
  | { data: T; error: null; unauthenticated: false }
  | { data: null; error: string; unauthenticated: false }
  | { data: null; error: null; unauthenticated: true; expired: boolean }

export const getDashboard = createServerFn({ method: 'GET' }).handler(async (): Promise<DashboardResult> => {
  return guarded((token) => loadDashboard(token))
})

export const getAllTime = createServerFn({ method: 'GET' }).handler(async () => {
  return guarded((token) => loadAllTime(token))
})

export const getRepoDetail = createServerFn({ method: 'GET' })
  .validator((input: { name: string }) => input)
  .handler(async ({ data }) => {
    return guarded((token) => loadRepoDetail(token, data.name))
  })

export const getDayDetail = createServerFn({ method: 'GET' })
  .validator((input: { day: string }) => input)
  .handler(async ({ data }) => {
    return guarded((token) => loadDayDetail(token, data.day))
  })

export const getDigest = createServerFn({ method: 'GET' }).handler(async () => {
  return guarded((token) => loadDigest(token))
})

export const getAuthInfo = createServerFn({ method: 'GET' }).handler(async (): Promise<AuthInfo> => {
  const session = await currentSession()
  const config = oauthConfig()
  return {
    authenticated: Boolean(session),
    configured: config.missing.length === 0,
    missing: config.missing,
  }
})

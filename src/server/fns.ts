import { createServerFn } from '@tanstack/react-start'
import { type DashboardData, loadDashboard } from './dashboard'
import { currentSession, oauthConfig } from './session'

export type DashboardResult =
  | { data: DashboardData; error: null; unauthenticated: false }
  | { data: null; error: string; unauthenticated: false }
  | { data: null; error: null; unauthenticated: true }

export type AuthInfo = {
  authenticated: boolean
  configured: boolean
  missing: string[]
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}

export const getDashboard = createServerFn({ method: 'GET' }).handler(async (): Promise<DashboardResult> => {
  const session = currentSession()
  if (!session) return { data: null, error: null, unauthenticated: true }
  try {
    return { data: await loadDashboard(session.token), error: null, unauthenticated: false }
  } catch (error) {
    return { data: null, error: errorMessage(error), unauthenticated: false }
  }
})

export const getAuthInfo = createServerFn({ method: 'GET' }).handler(async (): Promise<AuthInfo> => {
  const session = currentSession()
  const config = oauthConfig()
  return {
    authenticated: Boolean(session),
    configured: config.missing.length === 0,
    missing: config.missing,
  }
})

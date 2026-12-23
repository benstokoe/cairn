import { createServerFn } from '@tanstack/react-start'
import { loadDashboard, type DashboardData } from './dashboard'

export type DashboardResult =
  | { data: DashboardData; error: null }
  | { data: null; error: string }

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}

export const getDashboard = createServerFn({ method: 'GET' }).handler(async (): Promise<DashboardResult> => {
  try {
    return { data: await loadDashboard(), error: null }
  } catch (error) {
    return { data: null, error: errorMessage(error) }
  }
})

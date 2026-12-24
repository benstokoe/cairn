import { redirect } from '@tanstack/react-router'
import { getDashboard } from './fns'

export async function requireDashboard() {
  const result = await getDashboard()
  if (result.unauthenticated) throw redirect({ to: '/login' })
  return result
}

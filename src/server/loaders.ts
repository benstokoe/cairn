import { getDashboard } from './fns'
import { redirectToLogin } from './guards'

export async function requireDashboard() {
  const result = await getDashboard()
  if (result.unauthenticated) throw redirectToLogin(result.expired)
  return result
}

import type { SessionPayload } from '~/lib/auth'
import { canonicalLogin } from '~/lib/profile'
import { type DashboardData, loadDashboard, publicDashboard, readSnapshot } from './dashboard'
import { resolveSessionLogin } from './session-login'

export type PublicDashboardResult = { login: string | null; data: DashboardData | null }

export function requestedPublicLogin(request: Request): string | null {
  const raw = new URL(request.url).searchParams.get('login')
  if (raw === null) return null
  return canonicalLogin(raw)
}

export async function loadPublicDashboard(
  request: Request,
  session: SessionPayload | null,
): Promise<PublicDashboardResult> {
  const params = new URL(request.url).searchParams
  if (params.has('login')) {
    const login = requestedPublicLogin(request)
    if (!login) return { login: null, data: null }
    const key = login.toLowerCase()
    if (session) {
      try {
        const sessionLogin = await resolveSessionLogin(session)
        if (sessionLogin === key) {
          const fresh = await loadDashboard(session.token, new Date(), { login: key })
          return { login: key, data: publicDashboard(fresh) }
        }
      } catch {
        // Fall back to the warmed snapshot for public requests.
      }
    }
    const snapshot = await readSnapshot(key)
    return { login: key, data: snapshot ? publicDashboard(snapshot) : null }
  }
  if (!session) return { login: null, data: null }
  try {
    const login = await resolveSessionLogin(session)
    const fresh = await loadDashboard(session.token, new Date(), { login })
    return { login, data: publicDashboard(fresh) }
  } catch {
    const login = session.login?.trim().toLowerCase()
    if (!login) return { login: null, data: null }
    const snapshot = await readSnapshot(login)
    return { login, data: snapshot ? publicDashboard(snapshot) : null }
  }
}

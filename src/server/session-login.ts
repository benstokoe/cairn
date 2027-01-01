import type { SessionPayload } from '~/lib/auth'
import { viewerLogin } from './github'
import { currentSession } from './session'
import { hasGitHubToken, saveGitHubToken } from './token-store'

export async function resolveSessionLogin(session: SessionPayload): Promise<string> {
  const explicit = session.login?.trim().toLowerCase()
  if (explicit) {
    try {
      if (!(await hasGitHubToken(explicit))) await saveGitHubToken(explicit, session.token)
    } catch {
      // A signed session still carries its own token; persistence can retry later.
    }
    return explicit
  }
  const login = (await viewerLogin(session.token)).trim().toLowerCase()
  try {
    await saveGitHubToken(login, session.token)
  } catch {
    // Legacy sessions keep working even if token persistence is temporarily unavailable.
  }
  return login
}

export async function currentSessionWithLogin(): Promise<{ session: SessionPayload; login: string } | null> {
  const session = await currentSession()
  if (!session) return null
  const login = await resolveSessionLogin(session)
  return { session, login }
}

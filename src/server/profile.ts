import { createServerFn } from '@tanstack/react-start'
import { buildPublicProfile, canonicalLogin, type ProfileData } from '~/lib/profile'
import { publicDashboard, readSnapshot } from './dashboard'
import { devFixture } from './dev-fixture'
import { hasGitHubToken } from './token-store'

export type PublicProfileResult =
  | { status: 'ok'; login: string; profile: ProfileData }
  | { status: 'cold'; login: string }
  | { status: 'not-found' }

export async function loadPublicProfile(rawLogin: string): Promise<PublicProfileResult> {
  const login = canonicalLogin(rawLogin)
  if (!login) return { status: 'not-found' }
  const snapshot = await readSnapshot(login)
  if (snapshot) {
    const profile = buildPublicProfile(publicDashboard(snapshot), login)
    if (profile) return { status: 'ok', login, profile }
    return { status: 'cold', login }
  }
  if (await hasGitHubToken(login)) return { status: 'cold', login }
  return { status: 'not-found' }
}

export const getPublicProfile = createServerFn({ method: 'GET' })
  .validator((input: { login: string }) => ({
    login: typeof input?.login === 'string' ? input.login : '',
  }))
  .handler(async ({ data }) => {
    const fixture = await devFixture<PublicProfileResult>('profile', {
      login: canonicalLogin(data.login) ?? undefined,
    })
    if (fixture) return fixture
    return loadPublicProfile(data.login)
  })

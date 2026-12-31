import { createServerFn } from '@tanstack/react-start'
import { buildPublicProfile, canonicalLogin, loginMatches, type ProfileData } from '~/lib/profile'
import { readConfig } from './config'
import { readSnapshot } from './dashboard'

export type PublicProfileResult =
  | { status: 'ok'; login: string; profile: ProfileData }
  | { status: 'cold'; login: string }
  | { status: 'not-found' }

export async function loadPublicProfile(rawLogin: string): Promise<PublicProfileResult> {
  const candidate = canonicalLogin(rawLogin)
  if (!candidate) return { status: 'not-found' }
  const config = await readConfig()
  const login = loginMatches(candidate, config.githubUser)
  if (!login) return { status: 'not-found' }
  const snapshot = await readSnapshot()
  const profile = buildPublicProfile(snapshot, login)
  if (!profile) return { status: 'cold', login }
  return { status: 'ok', login, profile }
}

export const getPublicProfile = createServerFn({ method: 'GET' })
  .validator((input: { login: string }) => ({
    login: typeof input?.login === 'string' ? input.login : '',
  }))
  .handler(({ data }) => loadPublicProfile(data.login))

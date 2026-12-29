import { describe, expect, it } from 'vitest'
import {
  guardApi,
  guardPage,
  isExpiredSessionStatus,
  missingOAuthEnv,
  parseCookies,
  SESSION_EXPIRED_COPY,
  SESSION_EXPIRED_ERROR,
  serializeCookie,
  signSession,
  verifySession,
} from './auth'

const secret = 'test-secret'
const now = 1_800_000_000_000

function makeSession(ttlSeconds = 3600) {
  return signSession(
    { token: 'gho_test', iat: Math.floor(now / 1000), exp: Math.floor(now / 1000) + ttlSeconds },
    secret,
  )
}

describe('session signing', () => {
  it('round-trips a signed session', async () => {
    const value = await makeSession()
    const payload = await verifySession(value, secret, now)
    expect(payload?.token).toBe('gho_test')
  })

  it('rejects tampering, wrong secrets and expired sessions', async () => {
    const value = await makeSession()
    const [body, sig] = value.split('.')
    expect(await verifySession(`${body}x.${sig}`, secret, now)).toBeNull()
    expect(await verifySession(value, 'other-secret', now)).toBeNull()
    expect(await verifySession(value, secret, now + 3_600_001_000)).toBeNull()
    expect(await verifySession('garbage', secret, now)).toBeNull()
    expect(await verifySession(undefined, secret, now)).toBeNull()
  })
})

describe('cookie helpers', () => {
  it('parses request cookie headers', () => {
    expect(parseCookies('a=1; cairn_session=abc.def; theme=dark')).toEqual({
      a: '1',
      cairn_session: 'abc.def',
      theme: 'dark',
    })
    expect(parseCookies(null)).toEqual({})
  })

  it('serialises secure httpOnly cookies', () => {
    const header = serializeCookie('cairn_session', 'a.b', { maxAge: 60, secure: true })
    expect(header).toContain('cairn_session=a.b')
    expect(header).toContain('HttpOnly')
    expect(header).toContain('SameSite=Lax')
    expect(header).toContain('Secure')
    expect(header).toContain('Max-Age=60')
  })
})

describe('guards', () => {
  it('redirects unauthenticated pages to login except public routes', () => {
    expect(guardPage('/', false)).toBe('redirect-login')
    expect(guardPage('/history', false)).toBe('redirect-login')
    expect(guardPage('/login', false)).toBe('allow')
    expect(guardPage('/auth/callback', false)).toBe('allow')
    expect(guardPage('/', true)).toBe('allow')
  })

  it('returns 401 for unauthenticated API requests', () => {
    expect(guardApi('/api/today', false)).toBe('unauthorized')
    expect(guardApi('/api/history', false)).toBe('unauthorized')
    expect(guardApi('/api/today', true)).toBe('allow')
    expect(guardApi('/login', false)).toBe('allow')
  })

  it('names missing OAuth env variables', () => {
    expect(missingOAuthEnv({})).toEqual(['GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET'])
    expect(missingOAuthEnv({ GITHUB_CLIENT_ID: 'id' })).toEqual(['GITHUB_CLIENT_SECRET'])
    expect(missingOAuthEnv({ GITHUB_CLIENT_ID: 'id', GITHUB_CLIENT_SECRET: 's' })).toEqual([])
  })
})

describe('expired GitHub session', () => {
  it('treats only a GitHub 401 as an expired session', () => {
    expect(isExpiredSessionStatus(401)).toBe(true)
    expect(isExpiredSessionStatus(403)).toBe(false)
    expect(isExpiredSessionStatus(500)).toBe(false)
  })

  it('names the expired login notice', () => {
    expect(SESSION_EXPIRED_ERROR).toBe('expired')
    expect(SESSION_EXPIRED_COPY).toBe('Your GitHub session expired — sign in again.')
  })
})

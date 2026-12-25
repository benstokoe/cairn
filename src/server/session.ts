import { randomBytes } from 'node:crypto'
import { getRequestHeaders } from '@tanstack/react-start/server'
import {
  parseCookies,
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  type SessionPayload,
  serializeCookie,
  signSession,
  verifySession,
} from '~/lib/auth'

export type OAuthConfig = {
  clientId: string
  clientSecret: string
  oauthBase: string
  apiBase: string
  missing: string[]
}

const bootSecret = randomBytes(32).toString('hex')

export function sessionSecret(): string {
  return process.env.SESSION_SECRET?.trim() || bootSecret
}

export function oauthConfig(): OAuthConfig {
  const clientId = process.env.GITHUB_CLIENT_ID?.trim() ?? ''
  const clientSecret = process.env.GITHUB_CLIENT_SECRET?.trim() ?? ''
  const missing: string[] = []
  if (!clientId) missing.push('GITHUB_CLIENT_ID')
  if (!clientSecret) missing.push('GITHUB_CLIENT_SECRET')
  return {
    clientId,
    clientSecret,
    oauthBase: (process.env.GITHUB_OAUTH_BASE?.trim() || 'https://github.com').replace(/\/$/, ''),
    apiBase: (process.env.GITHUB_API_URL?.trim() || 'https://api.github.com').replace(/\/$/, ''),
    missing,
  }
}

export function isProduction(): boolean {
  return process.env.NODE_ENV === 'production'
}

export function callbackUrl(requestUrl: string): string {
  const configured = process.env.GITHUB_OAUTH_CALLBACK?.trim()
  if (configured) return configured
  return new URL('/auth/callback', requestUrl).toString()
}

type HeadersLike =
  { get?: (name: string) => string | null } | Record<string, string | string[] | undefined> | undefined

export function cookieHeaderFrom(headers: HeadersLike): string | null {
  if (!headers) return null
  if (typeof (headers as { get?: unknown }).get === 'function') {
    return (headers as { get: (name: string) => string | null }).get('cookie')
  }
  const value = (headers as Record<string, string | string[] | undefined>).cookie
  if (Array.isArray(value)) return value.join('; ')
  return value ?? null
}

export function sessionFromCookieHeader(cookieHeader: string | null): SessionPayload | null {
  const cookies = parseCookies(cookieHeader)
  return verifySession(cookies[SESSION_COOKIE], sessionSecret())
}

export function currentSession(): SessionPayload | null {
  return sessionFromCookieHeader(cookieHeaderFrom(getRequestHeaders()))
}

export function createSessionValue(token: string): string {
  const now = Math.floor(Date.now() / 1000)
  return signSession({ token, iat: now, exp: now + SESSION_TTL_SECONDS }, sessionSecret())
}

export function createSessionCookie(token: string): string {
  const value = createSessionValue(token)
  return serializeCookie(SESSION_COOKIE, value, {
    maxAge: SESSION_TTL_SECONDS,
    path: '/',
    secure: isProduction(),
  })
}

export function clearSessionCookie(): string {
  return serializeCookie(SESSION_COOKIE, '', { maxAge: 0, path: '/', secure: isProduction() })
}

export function createStateCookie(state: string): string {
  return serializeCookie('cairn_oauth_state', state, {
    maxAge: 600,
    path: '/auth',
    secure: isProduction(),
  })
}

export function clearStateCookie(): string {
  return serializeCookie('cairn_oauth_state', '', { maxAge: 0, path: '/auth', secure: isProduction() })
}

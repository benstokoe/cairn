import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

export const SESSION_COOKIE = 'cairn_session'
export const STATE_COOKIE = 'cairn_oauth_state'
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30
export const LOGIN_PATH = '/login'

export type SessionPayload = {
  token: string
  iat: number
  exp: number
}

export type GuardResult = 'allow' | 'redirect-login' | 'unauthorized'

const PUBLIC_PAGES = new Set([LOGIN_PATH])
const AUTH_ROUTES = new Set(['/auth/login', '/auth/callback', '/auth/logout'])

export function isAuthRoute(pathname: string): boolean {
  return AUTH_ROUTES.has(pathname)
}

export function guardPage(pathname: string, authenticated: boolean): GuardResult {
  if (PUBLIC_PAGES.has(pathname) || isAuthRoute(pathname)) return 'allow'
  if (!authenticated) return 'redirect-login'
  return 'allow'
}

export function guardApi(pathname: string, authenticated: boolean): GuardResult {
  if (!pathname.startsWith('/api/')) return 'allow'
  if (!authenticated) return 'unauthorized'
  return 'allow'
}

export function randomState(): string {
  return randomBytes(24).toString('base64url')
}

function sign(value: string, secret: string): string {
  return createHmac('sha256', secret).update(value).digest('base64url')
}

export function signSession(payload: SessionPayload, secret: string): string {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return `${body}.${sign(body, secret)}`
}

export function verifySession(
  value: string | undefined | null,
  secret: string,
  nowMs: number = Date.now(),
): SessionPayload | null {
  if (!value) return null
  const [body, signature] = value.split('.')
  if (!body || !signature) return null
  const expected = sign(body, secret)
  const a = Buffer.from(signature)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionPayload
    if (!payload?.token || typeof payload.exp !== 'number') return null
    if (payload.exp * 1000 <= nowMs) return null
    return payload
  } catch {
    return null
  }
}

export function parseCookies(header: string | null | undefined): Record<string, string> {
  const cookies: Record<string, string> = {}
  if (!header) return cookies
  for (const part of header.split(';')) {
    const index = part.indexOf('=')
    if (index === -1) continue
    const name = part.slice(0, index).trim()
    const raw = part.slice(index + 1).trim()
    if (!name) continue
    try {
      cookies[name] = decodeURIComponent(raw)
    } catch {
      cookies[name] = raw
    }
  }
  return cookies
}

export type CookieOptions = {
  maxAge?: number
  path?: string
  secure: boolean
}

export function serializeCookie(name: string, value: string, opts: CookieOptions): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${opts.path ?? '/'}`,
    'HttpOnly',
    'SameSite=Lax',
  ]
  if (opts.maxAge !== undefined) parts.push(`Max-Age=${opts.maxAge}`)
  if (opts.secure) parts.push('Secure')
  return parts.join('; ')
}

export function missingOAuthEnv(env: Record<string, string | undefined>): string[] {
  const missing: string[] = []
  if (!env.GITHUB_CLIENT_ID?.trim()) missing.push('GITHUB_CLIENT_ID')
  if (!env.GITHUB_CLIENT_SECRET?.trim()) missing.push('GITHUB_CLIENT_SECRET')
  return missing
}

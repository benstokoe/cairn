export const SESSION_COOKIE = 'cairn_session'
export const STATE_COOKIE = 'cairn_oauth_state'
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30
export const LOGIN_PATH = '/login'
export const SESSION_EXPIRED_ERROR = 'expired'
export const SESSION_EXPIRED_COPY = 'Your GitHub session expired — sign in again.'

export type SessionPayload = {
  token: string
  login?: string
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

export function isExpiredSessionStatus(status: number): boolean {
  return status === 401
}

export function guardApi(pathname: string, authenticated: boolean): GuardResult {
  if (!pathname.startsWith('/api/')) return 'allow'
  if (!authenticated) return 'unauthorized'
  return 'allow'
}

const encoder = new TextEncoder()
const decoder = new TextDecoder()

function base64url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64url(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export function randomState(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(24)))
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ])
}

async function sign(value: string, secret: string): Promise<string> {
  const signature = await crypto.subtle.sign('HMAC', await hmacKey(secret), encoder.encode(value))
  return base64url(new Uint8Array(signature))
}

export async function signSession(payload: SessionPayload, secret: string): Promise<string> {
  const body = base64url(encoder.encode(JSON.stringify(payload)))
  return `${body}.${await sign(body, secret)}`
}

export async function verifySession(
  value: string | undefined | null,
  secret: string,
  nowMs: number = Date.now(),
): Promise<SessionPayload | null> {
  if (!value) return null
  const [body, signature] = value.split('.')
  if (!body || !signature) return null
  try {
    const valid = await crypto.subtle.verify(
      'HMAC',
      await hmacKey(secret),
      fromBase64url(signature),
      encoder.encode(body),
    )
    if (!valid) return null
    const payload = JSON.parse(decoder.decode(fromBase64url(body))) as SessionPayload
    if (!payload?.token || typeof payload.exp !== 'number') return null
    if (payload.login !== undefined && typeof payload.login !== 'string') return null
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

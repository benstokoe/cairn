import type { PushEnvironment } from './push-store'

export const APNS_SECRET_NAMES = ['APNS_KEY_ID', 'APNS_TEAM_ID', 'APNS_KEY', 'APNS_BUNDLE_ID'] as const

export type ApnsCredentials = {
  keyId: string
  teamId: string
  privateKey: string
  bundleId: string
}

export type ApnsNotification = {
  title: string
  body: string
  deeplink: string
  kind: string
}

export type ApnsSendResult = {
  ok: boolean
  skipped?: boolean
  status?: number
  reason?: string
  environment?: PushEnvironment
  unregistered?: boolean
}

type EnvLike = Record<string, string | undefined>

function envValue(env: EnvLike | undefined, name: string): string {
  const scope = env ?? (typeof process !== 'undefined' ? (process.env as EnvLike) : {})
  return scope[name]?.trim() ?? ''
}

function normalizePem(raw: string): string {
  return raw.replace(/\\n/g, '\n').trim()
}

export function missingApnsSecrets(env?: EnvLike): string[] {
  const missing: string[] = []
  for (const name of APNS_SECRET_NAMES) {
    if (!envValue(env, name)) missing.push(name)
  }
  return missing
}

export function apnsCredentials(env?: EnvLike): ApnsCredentials | null {
  if (missingApnsSecrets(env).length > 0) return null
  return {
    keyId: envValue(env, 'APNS_KEY_ID'),
    teamId: envValue(env, 'APNS_TEAM_ID'),
    privateKey: normalizePem(envValue(env, 'APNS_KEY')),
    bundleId: envValue(env, 'APNS_BUNDLE_ID'),
  }
}

const encoder = new TextEncoder()

function base64url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

function pemToPkcs8(pem: string): Uint8Array<ArrayBuffer> {
  const body = pem
    .replace(/-----BEGIN [^-]+-----/g, '')
    .replace(/-----END [^-]+-----/g, '')
    .replace(/\s+/g, '')
  return fromBase64(body)
}

let cachedJwt: { token: string; expiresAt: number; keyId: string; teamId: string } | null = null

export function clearApnsJwtCache(): void {
  cachedJwt = null
}

export async function apnsJwt(credentials: ApnsCredentials, nowMs: number = Date.now()): Promise<string> {
  if (
    cachedJwt &&
    cachedJwt.keyId === credentials.keyId &&
    cachedJwt.teamId === credentials.teamId &&
    nowMs < cachedJwt.expiresAt
  ) {
    return cachedJwt.token
  }
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToPkcs8(credentials.privateKey),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  )
  const header = base64url(encoder.encode(JSON.stringify({ alg: 'ES256', kid: credentials.keyId })))
  const claims = base64url(
    encoder.encode(JSON.stringify({ iss: credentials.teamId, iat: Math.floor(nowMs / 1000) })),
  )
  const signingInput = `${header}.${claims}`
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    encoder.encode(signingInput),
  )
  const token = `${signingInput}.${base64url(new Uint8Array(signature))}`
  cachedJwt = {
    token,
    expiresAt: nowMs + 50 * 60 * 1000,
    keyId: credentials.keyId,
    teamId: credentials.teamId,
  }
  return token
}

export function apnsPayload(notification: ApnsNotification): Record<string, unknown> {
  return {
    aps: {
      alert: { title: notification.title, body: notification.body },
      sound: 'default',
    },
    deeplink: notification.deeplink,
    event: notification.kind,
  }
}

function apnsHost(environment: PushEnvironment): string {
  return environment === 'sandbox' ? 'api.sandbox.push.apple.com' : 'api.push.apple.com'
}

async function attempt(
  credentials: ApnsCredentials,
  token: string,
  environment: PushEnvironment,
  payload: Record<string, unknown>,
  fetchImpl: typeof fetch,
  nowMs: number,
): Promise<ApnsSendResult> {
  let jwt: string
  try {
    jwt = await apnsJwt(credentials, nowMs)
  } catch (error) {
    return { ok: false, reason: `apns jwt failed: ${(error as Error).message}`, environment }
  }
  let response: Response
  try {
    response = await fetchImpl(`https://${apnsHost(environment)}/3/device/${token}`, {
      method: 'POST',
      headers: {
        authorization: `bearer ${jwt}`,
        'apns-topic': credentials.bundleId,
        'apns-push-type': 'alert',
        'apns-priority': '10',
        'content-type': 'application/json',
      },
      body: JSON.stringify(payload),
    })
  } catch (error) {
    return {
      ok: false,
      status: 0,
      reason: (error as Error).message,
      environment,
      unregistered: false,
    }
  }
  let reason: string | undefined
  try {
    const text = await response.text()
    if (response.status !== 200 && text) {
      const parsed = JSON.parse(text) as { reason?: unknown }
      if (typeof parsed.reason === 'string') reason = parsed.reason
    }
  } catch {
    // APNs error bodies are JSON; an unreadable body still carries the status.
  }
  return {
    ok: response.status === 200,
    status: response.status,
    reason,
    environment,
    unregistered: response.status === 410 || reason === 'Unregistered',
  }
}

export async function sendApnsNotification(input: {
  device: { token: string; environment: PushEnvironment }
  notification: ApnsNotification
  credentials: ApnsCredentials | null
  fetchImpl?: typeof fetch
  nowMs?: number
}): Promise<ApnsSendResult> {
  const { device, notification, credentials } = input
  if (!credentials) return { ok: false, skipped: true, reason: 'not-configured' }
  const payload = apnsPayload(notification)
  const fetchImpl = input.fetchImpl ?? fetch
  const nowMs = input.nowMs ?? Date.now()
  const first = await attempt(credentials, device.token, device.environment, payload, fetchImpl, nowMs)
  if (first.ok || first.skipped || first.unregistered) return first
  if (first.status === 400 && first.reason === 'BadDeviceToken') {
    const alternate: PushEnvironment = device.environment === 'sandbox' ? 'production' : 'sandbox'
    const second = await attempt(credentials, device.token, alternate, payload, fetchImpl, nowMs)
    if (second.ok || second.unregistered || second.status !== 400) return second
  }
  return first
}

import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  apnsCredentials,
  apnsJwt,
  apnsPayload,
  clearApnsJwtCache,
  missingApnsSecrets,
  sendApnsNotification,
} from './apns'

function fromBase64url(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

async function makeKeyPair(): Promise<{ pem: string; publicKey: CryptoKey }> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey))
  let binary = ''
  for (const byte of pkcs8) binary += String.fromCharCode(byte)
  const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(binary)}\n-----END PRIVATE KEY-----\n`
  return { pem, publicKey: pair.publicKey }
}

const credentials = {
  keyId: 'KEYID12345',
  teamId: 'TEAMID1234',
  privateKey: 'placeholder',
  bundleId: 'com.benstokoe.cairn',
}

afterEach(() => {
  clearApnsJwtCache()
  delete process.env.APNS_KEY_ID
  delete process.env.APNS_TEAM_ID
  delete process.env.APNS_KEY
  delete process.env.APNS_BUNDLE_ID
})

describe('apns credentials', () => {
  it('is null until all four secrets are present', () => {
    expect(apnsCredentials()).toBeNull()
    expect(missingApnsSecrets()).toEqual(['APNS_KEY_ID', 'APNS_TEAM_ID', 'APNS_KEY', 'APNS_BUNDLE_ID'])
    process.env.APNS_KEY_ID = 'K'
    process.env.APNS_TEAM_ID = 'T'
    process.env.APNS_KEY = 'PEM'
    expect(apnsCredentials()).toBeNull()
    expect(missingApnsSecrets()).toEqual(['APNS_BUNDLE_ID'])
    process.env.APNS_BUNDLE_ID = 'com.benstokoe.cairn'
    expect(apnsCredentials()).toEqual({
      keyId: 'K',
      teamId: 'T',
      privateKey: 'PEM',
      bundleId: 'com.benstokoe.cairn',
    })
  })

  it('accepts escaped newlines in the .p8 secret', () => {
    process.env.APNS_KEY_ID = 'K'
    process.env.APNS_TEAM_ID = 'T'
    process.env.APNS_KEY = '-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----'
    process.env.APNS_BUNDLE_ID = 'com.benstokoe.cairn'
    expect(apnsCredentials()?.privateKey).toBe('-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----')
  })
})

describe('apns jwt', () => {
  it('signs an ES256 provider token that verifies with the key and caches it', async () => {
    const { pem, publicKey } = await makeKeyPair()
    const signed = await apnsJwt({ ...credentials, privateKey: pem }, 1_700_000_000_000)
    const [header, claims, signature] = signed.split('.')
    expect(JSON.parse(new TextDecoder().decode(fromBase64url(header)))).toEqual({
      alg: 'ES256',
      kid: credentials.keyId,
    })
    expect(JSON.parse(new TextDecoder().decode(fromBase64url(claims)))).toEqual({
      iss: credentials.teamId,
      iat: 1_700_000_000,
    })
    const verified = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      publicKey,
      fromBase64url(signature),
      new TextEncoder().encode(`${header}.${claims}`),
    )
    expect(verified).toBe(true)
    expect(await apnsJwt({ ...credentials, privateKey: pem }, 1_700_000_100_000)).toBe(signed)
    expect(await apnsJwt({ ...credentials, privateKey: pem }, 1_700_000_000_000 + 51 * 60 * 1000)).not.toBe(
      signed,
    )
  })
})

describe('apns payload and delivery', () => {
  const notification = {
    title: 'Weekly goal met',
    body: '20 of 20 PRs.',
    deeplink: 'cairn://today',
    kind: 'goal-met',
  }

  it('builds an alert payload with a deep link', () => {
    expect(apnsPayload(notification)).toEqual({
      aps: { alert: { title: notification.title, body: notification.body }, sound: 'default' },
      deeplink: 'cairn://today',
      event: 'goal-met',
    })
  })

  it('is inert without credentials', async () => {
    const fetchImpl = vi.fn()
    const result = await sendApnsNotification({
      device: { token: 'a'.repeat(64), environment: 'production' },
      notification,
      credentials: null,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    expect(result).toEqual({ ok: false, skipped: true, reason: 'not-configured' })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('posts to the device environment host with APNs headers', async () => {
    const { pem } = await makeKeyPair()
    const fetchImpl = vi.fn(async () => new Response(null, { status: 200 }))
    const token = 'ab'.repeat(32)
    const result = await sendApnsNotification({
      device: { token, environment: 'sandbox' },
      notification,
      credentials: { ...credentials, privateKey: pem },
      fetchImpl: fetchImpl as unknown as typeof fetch,
      nowMs: 1_700_000_000_000,
    })
    expect(result.ok).toBe(true)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(`https://api.sandbox.push.apple.com/3/device/${token}`)
    const headers = init.headers as Record<string, string>
    expect(headers['apns-topic']).toBe('com.benstokoe.cairn')
    expect(headers['apns-push-type']).toBe('alert')
    expect(headers['apns-priority']).toBe('10')
    expect(headers.authorization).toMatch(/^bearer [^.]+\.[^.]+\.[^.]+$/)
    expect(JSON.parse(String(init.body))).toEqual(apnsPayload(notification))
  })

  it('retries production when sandbox returns BadDeviceToken, and vice versa', async () => {
    const { pem } = await makeKeyPair()
    const token = 'cd'.repeat(32)
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ reason: 'BadDeviceToken' }), { status: 400 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
    const result = await sendApnsNotification({
      device: { token, environment: 'sandbox' },
      notification,
      credentials: { ...credentials, privateKey: pem },
      fetchImpl: fetchImpl as unknown as typeof fetch,
      nowMs: 1_700_000_000_000,
    })
    expect(result.ok).toBe(true)
    expect(result.environment).toBe('production')
    const urls = fetchImpl.mock.calls.map((call) => (call as unknown as [string])[0])
    expect(urls).toEqual([
      `https://api.sandbox.push.apple.com/3/device/${token}`,
      `https://api.push.apple.com/3/device/${token}`,
    ])
  })

  it('flags 410 Unregistered devices for removal', async () => {
    const { pem } = await makeKeyPair()
    const fetchImpl = vi.fn(
      async () => new Response(JSON.stringify({ reason: 'Unregistered' }), { status: 410 }),
    )
    const result = await sendApnsNotification({
      device: { token: 'ef'.repeat(32), environment: 'production' },
      notification,
      credentials: { ...credentials, privateKey: pem },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    expect(result.ok).toBe(false)
    expect(result.unregistered).toBe(true)
    expect(result.status).toBe(410)
  })

  it('surfaces transport errors without throwing', async () => {
    const { pem } = await makeKeyPair()
    const fetchImpl = vi.fn(async () => {
      throw new Error('offline')
    })
    const result = await sendApnsNotification({
      device: { token: '12'.repeat(32), environment: 'production' },
      notification,
      credentials: { ...credentials, privateKey: pem },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    expect(result).toEqual({
      ok: false,
      status: 0,
      reason: 'offline',
      environment: 'production',
      unregistered: false,
    })
  })
})

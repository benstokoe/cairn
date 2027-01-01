import fs from 'node:fs/promises'
import path from 'node:path'
import { cacheDir } from './config'
import { kvStore } from './kv'
import { saveGitHubToken } from './token-store'

export type PushEnvironment = 'sandbox' | 'production'

export type PushDevice = {
  deviceId: string
  token: string
  environment: PushEnvironment
  registeredAt: string
  updatedAt: string
}

export type PushRegistration = {
  login: string
  devices: PushDevice[]
  sent: Record<string, number>
  updatedAt: string
}

export const PUSH_KEY_PREFIX = 'cairn:push:'
export const PUSH_INDEX_KEY = 'cairn:push:index'
const SENT_TTL_MS = 45 * 24 * 60 * 60 * 1000
const TOKEN_PATTERN = /^[0-9a-f]{32,512}$/
const DEVICE_ID_PATTERN = /^[A-Za-z0-9._-]{1,128}$/

function loginKey(login: string): string {
  return login.trim().toLowerCase()
}

function registrationKey(login: string): string {
  return `${PUSH_KEY_PREFIX}${loginKey(login)}`
}

function localFile(key: string): string {
  if (key === PUSH_INDEX_KEY) return path.join(cacheDir(), 'push-index.json')
  const safe = key.slice(PUSH_KEY_PREFIX.length).replace(/[^a-z0-9-]+/g, '') || 'default'
  return path.join(cacheDir(), `push-${safe}.json`)
}

async function readRaw(key: string): Promise<string | null> {
  const kv = await kvStore()
  if (kv) {
    try {
      return await kv.get(key)
    } catch (error) {
      console.warn(`cairn: push store read from KV failed: ${(error as Error).message}`)
    }
  }
  try {
    return await fs.readFile(localFile(key), 'utf8')
  } catch {
    return null
  }
}

async function writeRaw(key: string, value: string): Promise<void> {
  const kv = await kvStore()
  if (kv) {
    await kv.put(key, value)
    return
  }
  const file = localFile(key)
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, value, { mode: 0o600 })
}

export function normalizePushToken(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const token = raw.trim().toLowerCase()
  return TOKEN_PATTERN.test(token) ? token : null
}

export function normalizeDeviceId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const id = raw.trim()
  return DEVICE_ID_PATTERN.test(id) ? id : null
}

export function normalizePushEnvironment(raw: unknown): PushEnvironment {
  return raw === 'sandbox' ? 'sandbox' : 'production'
}

function normalizeDevice(raw: unknown): PushDevice | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Partial<PushDevice>
  const token = normalizePushToken(value.token)
  const deviceId = normalizeDeviceId(value.deviceId)
  if (!token || !deviceId) return null
  const registeredAt = typeof value.registeredAt === 'string' ? value.registeredAt : new Date().toISOString()
  const updatedAt = typeof value.updatedAt === 'string' ? value.updatedAt : registeredAt
  return {
    deviceId,
    token,
    environment: normalizePushEnvironment(value.environment),
    registeredAt,
    updatedAt,
  }
}

function normalizeSent(raw: unknown): Record<string, number> {
  const sent: Record<string, number> = {}
  if (!raw || typeof raw !== 'object') return sent
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === 'number' && Number.isFinite(value)) sent[key] = value
  }
  return sent
}

function normalizeRegistration(raw: unknown, login: string): PushRegistration | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Partial<PushRegistration>
  const devices: PushDevice[] = []
  if (Array.isArray(value.devices)) {
    for (const item of value.devices) {
      const device = normalizeDevice(item)
      if (device) devices.push(device)
    }
  }
  return {
    login: loginKey(login),
    devices,
    sent: normalizeSent(value.sent),
    updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : new Date().toISOString(),
  }
}

export async function readPushRegistration(login: string): Promise<PushRegistration | null> {
  const raw = await readRaw(registrationKey(login))
  if (!raw) return null
  try {
    return normalizeRegistration(JSON.parse(raw), login)
  } catch {
    return null
  }
}

export async function writePushRegistration(registration: PushRegistration): Promise<void> {
  const normalized: PushRegistration = {
    login: loginKey(registration.login),
    devices: registration.devices,
    sent: registration.sent,
    updatedAt: new Date().toISOString(),
  }
  await writeRaw(registrationKey(normalized.login), JSON.stringify(normalized))
}

async function readIndex(): Promise<string[]> {
  const raw = await readRaw(PUSH_INDEX_KEY)
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return [...new Set(parsed.filter((entry): entry is string => typeof entry === 'string').map(loginKey))]
  } catch {
    return []
  }
}

async function writeIndex(logins: string[]): Promise<void> {
  await writeRaw(PUSH_INDEX_KEY, JSON.stringify([...new Set(logins.map(loginKey))].sort()))
}

export async function listPushLogins(): Promise<string[]> {
  return readIndex()
}

async function addToIndex(login: string): Promise<void> {
  const index = await readIndex()
  if (index.includes(loginKey(login))) return
  index.push(loginKey(login))
  await writeIndex(index)
}

async function removeFromIndex(login: string): Promise<void> {
  const index = await readIndex()
  const next = index.filter((entry) => entry !== loginKey(login))
  if (next.length === index.length) return
  await writeIndex(next)
}

export async function registerPushDevice(input: {
  login: string
  githubToken?: string
  deviceId: string
  token: string
  environment: PushEnvironment
  now?: Date
}): Promise<PushRegistration> {
  const nowIso = (input.now ?? new Date()).toISOString()
  if (typeof input.githubToken === 'string' && input.githubToken.trim()) {
    await saveGitHubToken(input.login, input.githubToken, input.now ?? new Date())
  }
  const existing = await readPushRegistration(input.login)
  const devices = existing ? [...existing.devices] : []
  const index = devices.findIndex((device) => device.deviceId === input.deviceId)
  const device: PushDevice = {
    deviceId: input.deviceId,
    token: input.token,
    environment: input.environment,
    registeredAt: index >= 0 ? devices[index].registeredAt : nowIso,
    updatedAt: nowIso,
  }
  if (index >= 0) devices[index] = device
  else devices.push(device)
  const registration: PushRegistration = {
    login: loginKey(input.login),
    devices,
    sent: existing?.sent ?? {},
    updatedAt: nowIso,
  }
  await writePushRegistration(registration)
  await addToIndex(input.login)
  return registration
}

export async function unregisterPushDevice(
  login: string,
  deviceId: string,
): Promise<{ registration: PushRegistration | null; removed: boolean }> {
  const existing = await readPushRegistration(login)
  if (!existing) return { registration: null, removed: false }
  const devices = existing.devices.filter((device) => device.deviceId !== deviceId)
  const removed = devices.length !== existing.devices.length
  if (!removed) return { registration: existing, removed: false }
  const registration: PushRegistration = { ...existing, devices, updatedAt: new Date().toISOString() }
  await writePushRegistration(registration)
  if (devices.length === 0) await removeFromIndex(login)
  return { registration, removed: true }
}

export async function removePushDevices(login: string, deviceIds: string[]): Promise<void> {
  if (deviceIds.length === 0) return
  const existing = await readPushRegistration(login)
  if (!existing) return
  const dead = new Set(deviceIds)
  const devices = existing.devices.filter((device) => !dead.has(device.deviceId))
  if (devices.length === existing.devices.length) return
  await writePushRegistration({ ...existing, devices })
  if (devices.length === 0) await removeFromIndex(login)
}

export async function updatePushGithubToken(login: string, githubToken: string): Promise<void> {
  if (!githubToken.trim()) return
  await saveGitHubToken(login, githubToken)
}

export async function markEventsSent(login: string, keys: string[], now: Date = new Date()): Promise<void> {
  if (keys.length === 0) return
  const existing = await readPushRegistration(login)
  if (!existing) return
  const sent: Record<string, number> = {}
  const cutoff = now.getTime() - SENT_TTL_MS
  for (const [key, at] of Object.entries(existing.sent)) {
    if (at >= cutoff) sent[key] = at
  }
  for (const key of keys) sent[key] = now.getTime()
  await writePushRegistration({ ...existing, sent })
}

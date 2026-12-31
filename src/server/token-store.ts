import fs from 'node:fs/promises'
import path from 'node:path'
import { cacheDir } from './config'
import { kvStore } from './kv'
import { sessionSecret } from './session'

export const GITHUB_TOKEN_KEY = 'cairn:github-token'
export const GITHUB_TOKEN_PREFIX = 'cairn:github-token:'
export const GITHUB_TOKEN_INDEX_KEY = 'cairn:github-token:index'
const TOKEN_INDEX_FILE = 'github-token-index.json'
const LEGACY_TOKEN_FILE = 'github-token.json'

type EncryptedToken = {
  v: 1
  login: string
  iv: string
  ciphertext: string
  updatedAt: string
}

type LegacyStoredToken = {
  token?: string
  recordedAt?: string
  v?: number
  iv?: string
  ciphertext?: string
}

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export function normalizeLogin(login: string): string {
  return login.trim().toLowerCase()
}

function safeLogin(login: string): string {
  return normalizeLogin(login).replace(/[^a-z0-9-]+/g, '') || 'default'
}

function tokenKey(login: string): string {
  return `${GITHUB_TOKEN_PREFIX}${normalizeLogin(login)}`
}

function tokenFile(login: string): string {
  return path.join(cacheDir(), `github-token-${safeLogin(login)}.json`)
}

function legacyTokenFile(): string {
  return path.join(cacheDir(), LEGACY_TOKEN_FILE)
}

function indexFile(): string {
  return path.join(cacheDir(), TOKEN_INDEX_FILE)
}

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

async function tokenCryptoKey(): Promise<CryptoKey> {
  const configured = process.env.CAIRN_TOKEN_KEY?.trim()
  const secret = configured || `cairn-token:${sessionSecret()}`
  const material = await crypto.subtle.digest('SHA-256', encoder.encode(secret))
  return crypto.subtle.importKey('raw', material, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])
}

async function encryptToken(login: string, token: string, now: Date): Promise<EncryptedToken> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await tokenCryptoKey()
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(token))
  return {
    v: 1,
    login: normalizeLogin(login),
    iv: base64url(iv),
    ciphertext: base64url(new Uint8Array(ciphertext)),
    updatedAt: now.toISOString(),
  }
}

function isEncrypted(value: unknown): value is EncryptedToken {
  const entry = value as Partial<EncryptedToken> | null
  return (
    Boolean(entry) &&
    entry?.v === 1 &&
    typeof entry.login === 'string' &&
    typeof entry.iv === 'string' &&
    typeof entry.ciphertext === 'string'
  )
}

async function decryptToken(entry: EncryptedToken): Promise<string | null> {
  try {
    const key = await tokenCryptoKey()
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64url(entry.iv) },
      key,
      fromBase64url(entry.ciphertext),
    )
    const token = decoder.decode(plaintext).trim()
    return token || null
  } catch {
    return null
  }
}

async function readIndex(): Promise<string[]> {
  let raw: string | null = null
  const kv = await kvStore()
  if (kv) {
    try {
      raw = await kv.get(GITHUB_TOKEN_INDEX_KEY)
    } catch (error) {
      console.warn(`cairn: GitHub token index read from KV failed: ${(error as Error).message}`)
    }
  }
  if (!raw) {
    try {
      raw = await fs.readFile(indexFile(), 'utf8')
    } catch {
      raw = null
    }
  }
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return [
      ...new Set(
        parsed
          .filter((item): item is string => typeof item === 'string')
          .map(normalizeLogin)
          .filter(Boolean),
      ),
    ].sort()
  } catch {
    return []
  }
}

async function writeIndex(logins: string[]): Promise<void> {
  const normalized = [...new Set(logins.map(normalizeLogin).filter(Boolean))].sort()
  const value = JSON.stringify(normalized)
  const kv = await kvStore()
  if (kv) {
    await kv.put(GITHUB_TOKEN_INDEX_KEY, value)
    return
  }
  const file = indexFile()
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, value, { mode: 0o600 })
}

async function addToIndex(login: string): Promise<void> {
  const normalized = normalizeLogin(login)
  if (!normalized) return
  const logins = await readIndex()
  if (!logins.includes(normalized)) await writeIndex([...logins, normalized])
}

async function removeFromIndex(login: string): Promise<void> {
  const normalized = normalizeLogin(login)
  const logins = await readIndex()
  if (logins.includes(normalized)) await writeIndex(logins.filter((item) => item !== normalized))
}

async function readRawEntry(key: string, file: string): Promise<string | null> {
  const kv = await kvStore()
  if (kv) {
    try {
      const raw = await kv.get(key)
      if (raw) return raw
    } catch (error) {
      console.warn(`cairn: token storage read failed: ${(error as Error).message}`)
    }
  }
  try {
    return await fs.readFile(file, 'utf8')
  } catch {
    return null
  }
}

async function writeRawEntry(key: string, file: string, value: string): Promise<void> {
  const kv = await kvStore()
  if (kv) {
    await kv.put(key, value)
    return
  }
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, value, { mode: 0o600 })
}

async function deleteRawEntry(key: string, file: string): Promise<void> {
  const kv = await kvStore()
  if (kv) {
    await kv.delete?.(key)
    if (!kv.delete) await kv.put(key, '')
  }
  try {
    await fs.rm(file, { force: true })
  } catch {
    // ignore file removal failures
  }
}

export async function saveGitHubToken(login: string, token: string, now = new Date()): Promise<void> {
  const normalized = normalizeLogin(login)
  const value = token.trim()
  if (!normalized || !value) throw new Error('login and token are required')
  const encrypted = await encryptToken(normalized, value, now)
  await writeRawEntry(tokenKey(normalized), tokenFile(normalized), JSON.stringify(encrypted))
  await addToIndex(normalized)
}

export async function readGitHubToken(login: string): Promise<string | null> {
  const normalized = normalizeLogin(login)
  if (!normalized) return null
  const raw = await readRawEntry(tokenKey(normalized), tokenFile(normalized))
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as unknown
    if (isEncrypted(parsed)) return await decryptToken(parsed)
    return null
  } catch {
    return null
  }
}

export async function listGitHubTokenLogins(): Promise<string[]> {
  return readIndex()
}

export async function hasGitHubToken(login: string): Promise<boolean> {
  return (await readGitHubToken(login)) !== null
}

export async function removeGitHubToken(login: string): Promise<void> {
  const normalized = normalizeLogin(login)
  if (!normalized) return
  await deleteRawEntry(tokenKey(normalized), tokenFile(normalized))
  await removeFromIndex(normalized)
}

export async function readLegacyGitHubToken(): Promise<string | null> {
  const raw = await readRawEntry(GITHUB_TOKEN_KEY, legacyTokenFile())
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as LegacyStoredToken
    if (typeof parsed.token === 'string' && parsed.token.trim()) return parsed.token.trim()
    if (isEncrypted(parsed)) return await decryptToken(parsed)
    return null
  } catch {
    return null
  }
}

export async function clearLegacyGitHubToken(): Promise<void> {
  await deleteRawEntry(GITHUB_TOKEN_KEY, legacyTokenFile())
}

export async function recordGitHubToken(token: string, now = new Date()): Promise<void> {
  const value = token.trim()
  if (!value) throw new Error('token is required')
  const encrypted = await encryptToken('legacy', value, now)
  const legacy = {
    v: 1,
    login: 'legacy',
    iv: encrypted.iv,
    ciphertext: encrypted.ciphertext,
    recordedAt: now.toISOString(),
  }
  await writeRawEntry(GITHUB_TOKEN_KEY, legacyTokenFile(), JSON.stringify(legacy))
}

export async function readStoredGitHubToken(): Promise<string | null> {
  return readLegacyGitHubToken()
}

export async function migrateLegacyGitHubToken(
  resolveLogin: (token: string) => Promise<string | null>,
): Promise<{ login: string; token: string } | null> {
  const token = await readLegacyGitHubToken()
  if (!token) return null
  let login: string | null = null
  try {
    login = await resolveLogin(token)
  } catch (error) {
    console.warn(
      `cairn: legacy GitHub token login lookup failed: ${(error as Error).message.split(token).join('[redacted]')}`,
    )
    return null
  }
  if (!login) return null
  const normalized = normalizeLogin(login)
  await saveGitHubToken(normalized, token)
  await clearLegacyGitHubToken()
  return { login: normalized, token }
}

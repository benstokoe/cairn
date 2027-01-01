import fs from 'node:fs/promises'
import path from 'node:path'
import { cacheDir } from './config'
import { kvStore } from './kv'
import { normalizeLogin } from './token-store'

const TRACKED_PREFIX = 'cairn:tracked-repos:'
const TRACKED_INDEX_KEY = 'cairn:tracked-repos:index'
const TRACKED_INDEX_FILE = 'tracked-repos-index.json'

export type TrackedReposRecord = {
  login: string
  repos: string[]
  updatedAt: string
}

function safeLogin(login: string): string {
  return normalizeLogin(login).replace(/[^a-z0-9-]+/g, '') || 'default'
}

function recordKey(login: string): string {
  return `${TRACKED_PREFIX}${normalizeLogin(login)}`
}

function recordFile(login: string): string {
  return path.join(cacheDir(), `tracked-repos-${safeLogin(login)}.json`)
}

function indexFile(): string {
  return path.join(cacheDir(), TRACKED_INDEX_FILE)
}

async function readRaw(key: string, file: string): Promise<string | null> {
  const kv = await kvStore()
  if (kv) {
    try {
      const raw = await kv.get(key)
      if (raw) return raw
    } catch {
      // fall back to local file
    }
  }
  try {
    return await fs.readFile(file, 'utf8')
  } catch {
    return null
  }
}

async function writeRaw(key: string, file: string, value: string, mode?: number): Promise<void> {
  const kv = await kvStore()
  if (kv) {
    await kv.put(key, value)
    return
  }
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, value, mode ? { mode } : undefined)
}

export async function recordTrackedRepos(login: string, repos: string[], now = new Date()): Promise<void> {
  const normalized = normalizeLogin(login)
  if (!normalized) return
  const unique = [...new Set(repos.map((repo) => repo.trim()).filter(Boolean))].sort()
  const record: TrackedReposRecord = { login: normalized, repos: unique, updatedAt: now.toISOString() }
  await writeRaw(recordKey(normalized), recordFile(normalized), JSON.stringify(record), 0o600)
  const logins = await listTrackedRepoLogins()
  if (!logins.includes(normalized)) {
    const next = [...logins, normalized].sort()
    await writeRaw(TRACKED_INDEX_KEY, indexFile(), JSON.stringify(next), 0o600)
  }
}

export async function readTrackedRepos(login: string): Promise<string[]> {
  const raw = await readRaw(recordKey(login), recordFile(login))
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as Partial<TrackedReposRecord>
    if (!Array.isArray(parsed.repos)) return []
    return parsed.repos.filter((repo): repo is string => typeof repo === 'string')
  } catch {
    return []
  }
}

export async function listTrackedRepoLogins(): Promise<string[]> {
  const raw = await readRaw(TRACKED_INDEX_KEY, indexFile())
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

export async function loginsTrackingRepo(repoFullName: string): Promise<string[]> {
  const target = repoFullName.trim().toLowerCase()
  if (!target) return []
  const owner = target.split('/')[0] ?? ''
  const logins = await listTrackedRepoLogins()
  const matches: string[] = []
  for (const login of logins) {
    const repos = await readTrackedRepos(login)
    const exact = repos.some((repo) => repo.trim().toLowerCase() === target)
    const sameOwner = owner
      ? repos.some((repo) => (repo.trim().toLowerCase().split('/')[0] ?? '') === owner)
      : false
    if (exact || sameOwner) matches.push(login)
  }
  return matches
}

export async function removeTrackedRepos(login: string): Promise<void> {
  const normalized = normalizeLogin(login)
  if (!normalized) return
  const kv = await kvStore()
  if (kv) {
    const key = recordKey(normalized)
    if (kv.delete) await kv.delete(key)
    else await kv.put(key, '')
  }
  try {
    await fs.rm(recordFile(normalized), { force: true })
  } catch {
    // ignore
  }
  const logins = await listTrackedRepoLogins()
  if (logins.includes(normalized)) {
    const next = logins.filter((item) => item !== normalized)
    await writeRaw(TRACKED_INDEX_KEY, indexFile(), JSON.stringify(next), 0o600)
  }
}

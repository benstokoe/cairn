import fs from 'node:fs/promises'
import path from 'node:path'
import { cacheDir } from './config'
import { kvStore } from './kv'
import { normalizeLogin } from './token-store'

const PENDING_INDEX_KEY = 'cairn:pending-refresh:index'
const PENDING_INDEX_FILE = 'pending-refresh-index.json'

function indexFile(): string {
  return path.join(cacheDir(), PENDING_INDEX_FILE)
}

async function readPending(): Promise<string[]> {
  let raw: string | null = null
  const kv = await kvStore()
  if (kv) {
    try {
      raw = await kv.get(PENDING_INDEX_KEY)
    } catch {
      raw = null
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

async function writePending(logins: string[]): Promise<void> {
  const normalized = [...new Set(logins.map(normalizeLogin).filter(Boolean))].sort()
  const value = JSON.stringify(normalized)
  const kv = await kvStore()
  if (kv) {
    await kv.put(PENDING_INDEX_KEY, value)
    return
  }
  const file = indexFile()
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, value, { mode: 0o600 })
}

export async function listPendingRefreshes(): Promise<string[]> {
  return readPending()
}

export async function markRefreshPending(login: string): Promise<void> {
  const normalized = normalizeLogin(login)
  if (!normalized) return
  const current = await readPending()
  if (current.includes(normalized)) return
  await writePending([...current, normalized])
}

export async function clearRefreshPending(login: string): Promise<void> {
  const normalized = normalizeLogin(login)
  if (!normalized) return
  const current = await readPending()
  if (!current.includes(normalized)) return
  await writePending(current.filter((item) => item !== normalized))
}

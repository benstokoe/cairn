import fs from 'node:fs/promises'
import path from 'node:path'
import { cacheDir } from './config'
import { kvStore } from './settings'

export const GITHUB_TOKEN_KEY = 'cairn:github-token'

type StoredToken = {
  token: string
  recordedAt: string
}

function tokenFile(): string {
  return path.join(cacheDir(), 'github-token.json')
}

function parseStored(raw: string | null): string | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Partial<StoredToken>
    const token = typeof parsed.token === 'string' ? parsed.token.trim() : ''
    return token || null
  } catch {
    return null
  }
}

export async function recordGitHubToken(token: string, now = new Date()): Promise<void> {
  const value = JSON.stringify({ token, recordedAt: now.toISOString() } satisfies StoredToken)
  const kv = await kvStore()
  if (kv) {
    await kv.put(GITHUB_TOKEN_KEY, value)
    return
  }
  const file = tokenFile()
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, value, { mode: 0o600 })
}

export async function readStoredGitHubToken(): Promise<string | null> {
  const kv = await kvStore()
  if (kv) {
    try {
      return parseStored(await kv.get(GITHUB_TOKEN_KEY))
    } catch (error) {
      console.warn(`cairn: GitHub token read from KV failed: ${(error as Error).message}`)
    }
  }
  try {
    return parseStored(await fs.readFile(tokenFile(), 'utf8'))
  } catch {
    return null
  }
}

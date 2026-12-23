import fs from 'node:fs/promises'
import path from 'node:path'
import { cacheDir } from './config'

type CacheEntry<T> = { storedAt: number; data: T }

type CachedOptions = {
  ttlMs: number
  staleWhileRevalidate?: boolean
  maxAgeMs?: number
}

const fileCache = new Map<string, CacheEntry<unknown>>()
const inflight = new Map<string, Promise<unknown>>()

function cacheFile(key: string): string {
  return path.join(cacheDir(), `${key.replace(/[^a-zA-Z0-9._-]/g, '_')}.json`)
}

async function readEntry<T>(key: string): Promise<CacheEntry<T> | null> {
  if (fileCache.has(key)) return fileCache.get(key) as CacheEntry<T>
  try {
    const raw = await fs.readFile(cacheFile(key), 'utf8')
    const entry = JSON.parse(raw) as CacheEntry<T>
    if (typeof entry?.storedAt !== 'number') return null
    fileCache.set(key, entry)
    return entry
  } catch {
    return null
  }
}

async function writeEntry<T>(key: string, data: T): Promise<void> {
  const entry: CacheEntry<T> = { storedAt: Date.now(), data }
  fileCache.set(key, entry)
  const file = cacheFile(key)
  const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(tmp, JSON.stringify(entry))
  await fs.rename(tmp, file)
}

function refresh<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const existing = inflight.get(key)
  if (existing) return existing as Promise<T>
  const promise = fetcher()
    .then(async (data) => {
      await writeEntry(key, data)
      return data
    })
    .finally(() => {
      inflight.delete(key)
    })
  inflight.set(key, promise)
  return promise
}

export async function cached<T>(key: string, opts: CachedOptions, fetcher: () => Promise<T>): Promise<T> {
  const maxAgeMs = opts.maxAgeMs ?? opts.ttlMs * 24
  const entry = await readEntry<T>(key)
  const age = entry ? Date.now() - entry.storedAt : Infinity

  if (entry && age < opts.ttlMs) return entry.data

  if (entry && opts.staleWhileRevalidate && age < maxAgeMs) {
    refresh(key, fetcher).catch(() => {})
    return entry.data
  }

  try {
    return await refresh(key, fetcher)
  } catch (error) {
    if (entry && age < maxAgeMs) return entry.data
    throw error
  }
}

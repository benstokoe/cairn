import fs from 'node:fs/promises'
import path from 'node:path'
import { cacheDir } from './config'
import { dedupeInRequest, reserveSubrequest, scheduleBackground } from './request-scope'

type CacheEntry<T> = { storedAt: number; data: T }

type CachedOptions = {
  ttlMs: number
  staleWhileRevalidate?: boolean
  maxAgeMs?: number
  forceRefresh?: boolean
}

const memoryCache = new Map<string, CacheEntry<unknown>>()
let fileCacheEnabled: boolean | null = null

function cacheFile(key: string): string {
  return path.join(cacheDir(), `${key.replace(/[^a-zA-Z0-9._-]/g, '_')}.json`)
}

function edgeCache(): Cache | null {
  const store = (globalThis as { caches?: { default?: Cache } }).caches
  return store?.default ?? null
}

function edgeRequest(key: string): Request {
  return new Request(`https://cairn-cache.internal/${encodeURIComponent(key)}`)
}

async function edgeRead<T>(key: string): Promise<CacheEntry<T> | null> {
  const cache = edgeCache()
  if (!cache) return null
  if (!reserveSubrequest()) return null
  try {
    const response = await cache.match(edgeRequest(key))
    if (!response) return null
    const entry = (await response.json()) as CacheEntry<T>
    return typeof entry?.storedAt === 'number' ? entry : null
  } catch {
    return null
  }
}

async function edgeWrite<T>(key: string, entry: CacheEntry<T>, maxAgeMs: number): Promise<void> {
  const cache = edgeCache()
  if (!cache) return
  if (!reserveSubrequest()) return
  try {
    const maxAge = Math.max(1, Math.floor(maxAgeMs / 1000))
    await cache.put(
      edgeRequest(key),
      new Response(JSON.stringify(entry), {
        headers: {
          'content-type': 'application/json',
          'cache-control': `public, max-age=${maxAge}`,
        },
      }),
    )
  } catch {
    return
  }
}

async function canUseFileCache(): Promise<boolean> {
  if (fileCacheEnabled !== null) return fileCacheEnabled
  try {
    await fs.mkdir(cacheDir(), { recursive: true })
    fileCacheEnabled = true
  } catch {
    fileCacheEnabled = false
  }
  return fileCacheEnabled
}

async function readEntry<T>(key: string): Promise<CacheEntry<T> | null> {
  if (memoryCache.has(key)) return memoryCache.get(key) as CacheEntry<T>
  if (await canUseFileCache()) {
    try {
      const raw = await fs.readFile(cacheFile(key), 'utf8')
      const entry = JSON.parse(raw) as CacheEntry<T>
      if (typeof entry?.storedAt === 'number') {
        memoryCache.set(key, entry)
        return entry
      }
    } catch {
      // fall through to the edge cache
    }
  }
  const entry = await edgeRead<T>(key)
  if (entry) memoryCache.set(key, entry)
  return entry
}

async function writeEntry<T>(key: string, data: T, maxAgeMs: number): Promise<void> {
  const entry: CacheEntry<T> = { storedAt: Date.now(), data }
  memoryCache.set(key, entry)
  if (await canUseFileCache()) {
    try {
      const file = cacheFile(key)
      const tmp = `${file}.${Math.random().toString(36).slice(2)}.tmp`
      await fs.mkdir(path.dirname(file), { recursive: true })
      await fs.writeFile(tmp, JSON.stringify(entry))
      await fs.rename(tmp, file)
    } catch {
      fileCacheEnabled = false
    }
  }
  await edgeWrite(key, entry, maxAgeMs)
}

export async function readPersisted<T>(key: string): Promise<T | null> {
  const entry = await readEntry<T>(key)
  return entry ? entry.data : null
}

export async function writePersisted<T>(key: string, data: T, maxAgeMs: number): Promise<void> {
  await writeEntry(key, data, maxAgeMs)
}

export async function invalidatePersisted(key: string): Promise<void> {
  memoryCache.delete(key)
  if (await canUseFileCache()) {
    try {
      await fs.rm(cacheFile(key), { force: true })
    } catch {
      // ignore file removal failures
    }
  }
  const cache = edgeCache()
  if (cache && reserveSubrequest()) {
    try {
      await cache.delete(edgeRequest(key))
    } catch {
      // ignore edge cache failures
    }
  }
}

function refresh<T>(key: string, fetcher: () => Promise<T>, maxAgeMs: number): Promise<T> {
  return dedupeInRequest(key, async () => {
    const data = await fetcher()
    await writeEntry(key, data, maxAgeMs)
    return data
  })
}

export async function cached<T>(key: string, opts: CachedOptions, fetcher: () => Promise<T>): Promise<T> {
  const maxAgeMs = opts.maxAgeMs ?? opts.ttlMs * 24
  const entry = opts.forceRefresh ? null : await readEntry<T>(key)
  const age = entry ? Date.now() - entry.storedAt : Infinity

  if (entry && age < opts.ttlMs) return entry.data

  if (entry && opts.staleWhileRevalidate && age < maxAgeMs) {
    scheduleBackground(refresh(key, fetcher, maxAgeMs))
    return entry.data
  }

  try {
    return await refresh(key, fetcher, maxAgeMs)
  } catch (error) {
    if (entry && age < maxAgeMs) return entry.data
    throw error
  }
}

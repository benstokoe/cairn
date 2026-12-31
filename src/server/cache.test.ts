import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cached, readPersisted, writePersisted } from './cache'
import { runWithRequestScope } from './request-scope'

let dir = ''

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cairn-cache-'))
  process.env.CAIRN_CACHE_DIR = dir
})

afterEach(async () => {
  delete process.env.CAIRN_CACHE_DIR
  await fs.rm(dir, { recursive: true, force: true })
})

describe('request-scoped cache', () => {
  it('serves warm entries without fetching and fetches cold entries', async () => {
    const warmKey = 'warm-read'
    await writePersisted(warmKey, 'warm', 60_000)
    const warm = await runWithRequestScope(
      () =>
        cached(warmKey, { ttlMs: 60_000 }, async () => {
          throw new Error('warm read should not fetch')
        }),
      { waitUntil: () => {} },
    )
    expect(warm).toBe('warm')

    let coldCalls = 0
    const coldKey = 'cold-read'
    const cold = await runWithRequestScope(
      () =>
        cached(coldKey, { ttlMs: 60_000 }, async () => {
          coldCalls += 1
          return 'cold'
        }),
      { waitUntil: () => {} },
    )
    expect(cold).toBe('cold')
    expect(coldCalls).toBe(1)
    expect(await readPersisted(coldKey)).toBe('cold')
  })

  it('never reuses a never-settling refresh promise from another request', async () => {
    const key = 'cross-request-never-settles'
    await writePersisted(key, 'stale', 60_000)
    let callsA = 0
    const requestA = await runWithRequestScope(
      () =>
        cached(key, { ttlMs: 0, staleWhileRevalidate: true, maxAgeMs: 60_000 }, () => {
          callsA += 1
          return new Promise<string>(() => {})
        }),
      { waitUntil: () => {} },
    )
    expect(requestA).toBe('stale')
    expect(callsA).toBe(1)

    let callsB = 0
    const requestB = await Promise.race([
      runWithRequestScope(
        () =>
          cached(key, { ttlMs: 0, maxAgeMs: 60_000 }, async () => {
            callsB += 1
            return 'fresh'
          }),
        { waitUntil: () => {} },
      ),
      new Promise<string>((_, reject) => {
        setTimeout(() => reject(new Error('request B awaited request A promise')), 250)
      }),
    ])
    expect(requestB).toBe('fresh')
    expect(callsB).toBe(1)
  })

  it('schedules stale-while-revalidate through waitUntil and writes fresh data', async () => {
    const key = 'swr-scheduled'
    await writePersisted(key, 'stale', 60_000)
    const scheduled: Promise<unknown>[] = []
    let calls = 0
    const result = await runWithRequestScope(
      () =>
        cached(key, { ttlMs: 0, staleWhileRevalidate: true, maxAgeMs: 60_000 }, async () => {
          calls += 1
          return 'fresh'
        }),
      { waitUntil: (promise) => scheduled.push(promise) },
    )
    expect(result).toBe('stale')
    expect(calls).toBe(1)
    expect(scheduled).toHaveLength(1)
    await Promise.allSettled(scheduled)
    expect(await readPersisted(key)).toBe('fresh')
  })

  it('does not poison later reads when a stale refresh rejects', async () => {
    const key = 'swr-rejects'
    await writePersisted(key, 'stale', 60_000)
    const scheduled: Promise<unknown>[] = []
    const first = await runWithRequestScope(
      () =>
        cached(key, { ttlMs: 0, staleWhileRevalidate: true, maxAgeMs: 60_000 }, async () => {
          throw new Error('refresh failed')
        }),
      { waitUntil: (promise) => scheduled.push(promise) },
    )
    expect(first).toBe('stale')
    await Promise.allSettled(scheduled)
    const second = await runWithRequestScope(
      () => cached(key, { ttlMs: 0, maxAgeMs: 60_000 }, async () => 'recovered'),
      { waitUntil: () => {} },
    )
    expect(second).toBe('recovered')
  })
})

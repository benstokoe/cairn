import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { checkinAt, checkinsKey, normalizeCheckins, readCheckins, recordCheckin } from './checkins'

let dir = ''

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cairn-checkins-'))
  process.env.CAIRN_CACHE_DIR = dir
})

afterEach(async () => {
  delete process.env.CAIRN_CACHE_DIR
  delete process.env.CAIRN_KV
  await fs.rm(dir, { recursive: true, force: true })
})

describe('check-ins', () => {
  it('records today once per login and stays checked in after re-reads', async () => {
    const first = await recordCheckin('BenStokoe', '2026-12-31', new Date('2026-12-31T08:00:00.000Z'))
    expect(first).toEqual({
      day: '2026-12-31',
      checkedInAt: '2026-12-31T08:00:00.000Z',
      created: true,
    })
    const again = await recordCheckin('BenStokoe', '2026-12-31', new Date('2026-12-31T09:30:00.000Z'))
    expect(again).toEqual({
      day: '2026-12-31',
      checkedInAt: '2026-12-31T08:00:00.000Z',
      created: false,
    })
    const store = await readCheckins('benstokoe')
    expect(checkinAt(store, '2026-12-31')).toBe('2026-12-31T08:00:00.000Z')
    expect(checkinAt(store, '2026-12-30')).toBeNull()
    expect((await readCheckins('someoneelse')).days).toEqual({})
  })

  it('keeps separate logs per login', async () => {
    await recordCheckin('benstokoe', '2026-12-31', new Date('2026-12-31T08:00:00.000Z'))
    await recordCheckin('other', '2026-12-30', new Date('2026-12-30T10:00:00.000Z'))
    expect(Object.keys((await readCheckins('benstokoe')).days)).toEqual(['2026-12-31'])
    expect(Object.keys((await readCheckins('other')).days)).toEqual(['2026-12-30'])
  })

  it('rejects a malformed day and drops malformed stored entries', async () => {
    await expect(recordCheckin('benstokoe', '31-12-2026')).rejects.toThrow(
      'Check-in day must be an ISO day like 2026-12-31.',
    )
    expect(
      normalizeCheckins({
        days: {
          '2026-12-31': '2026-12-31T08:00:00.000Z',
          nope: '2026-12-31T08:00:00.000Z',
          '2026-12-30': 'not-a-date',
          '2026-12-29': 42,
        },
      }),
    ).toEqual({ days: { '2026-12-31': '2026-12-31T08:00:00.000Z' } })
  })

  it('keys the KV store per normalized login', () => {
    expect(checkinsKey(' BenStokoe ')).toBe('cairn:checkins:benstokoe')
  })
})

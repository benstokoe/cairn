import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  preferenceFor,
  readSettings,
  setRepoPreference,
  setStreakSettings,
  streakConfigFor,
} from './settings'

let dir = ''

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cairn-settings-'))
  process.env.CAIRN_CACHE_DIR = dir
})

afterEach(async () => {
  delete process.env.CAIRN_CACHE_DIR
  await fs.rm(dir, { recursive: true, force: true })
})

describe('repo settings', () => {
  it('stores a hidden flag and display name per GitHub login', async () => {
    await setRepoPreference('BenStokoe', 'benstokoe/cairn', {
      hidden: true,
      displayName: '  Cairn HQ  ',
    })
    const mine = await readSettings('benstokoe')
    expect(preferenceFor(mine, 'benstokoe/cairn')).toEqual({ hidden: true, displayName: 'Cairn HQ' })
    expect(mine.repos['benstokoe/cairn']).toBeDefined()
    expect(await readSettings('someoneelse')).toEqual({ repos: {} })
  })

  it('drops the preference when it is back to defaults', async () => {
    await setRepoPreference('benstokoe', 'benstokoe/cairn', { hidden: true })
    await setRepoPreference('benstokoe', 'benstokoe/cairn', { hidden: false, displayName: '' })
    expect(await readSettings('benstokoe')).toEqual({ repos: {} })
  })
})

describe('repo goals in settings', () => {
  it('persists a per-repo goal beside rename and hidden flags', async () => {
    await setRepoPreference('benstokoe', 'benstokoe/cairn', {
      displayName: 'Cairn HQ',
      goal: { metric: 'lines', period: 'month', target: 1500 },
    })
    const stored = await readSettings('benstokoe')
    expect(preferenceFor(stored, 'benstokoe/cairn')).toEqual({
      displayName: 'Cairn HQ',
      goal: { metric: 'lines', period: 'month', target: 1500 },
    })
  })

  it('clears the goal without losing the rest of the preference', async () => {
    await setRepoPreference('benstokoe', 'benstokoe/cairn', {
      hidden: true,
      displayName: 'Cairn HQ',
      goal: { metric: 'prs', period: 'week', target: 4 },
    })
    await setRepoPreference('benstokoe', 'benstokoe/cairn', {
      hidden: true,
      displayName: 'Cairn HQ',
    })
    expect(await readSettings('benstokoe')).toEqual({
      repos: { 'benstokoe/cairn': { hidden: true, displayName: 'Cairn HQ' } },
    })
  })
})

describe('streak settings', () => {
  it('keeps defaults when no settings are stored', async () => {
    expect(await readSettings('benstokoe')).toEqual({ repos: {} })
  })

  it('persists streak config beside repo preferences', async () => {
    await setRepoPreference('benstokoe', 'benstokoe/cairn', { hidden: true, displayName: 'Cairn' })
    const saved = await setStreakSettings('BenStokoe', {
      timeZone: 'America/New_York',
      restDays: [6, 0, 6],
      graceDays: 2,
      graceWindowDays: 14,
    })
    expect(saved).toEqual({
      timeZone: 'America/New_York',
      restDays: [0, 6],
      graceDays: 2,
      graceWindowDays: 14,
    })
    const stored = await readSettings('benstokoe')
    expect(streakConfigFor(stored)).toEqual(saved)
    expect(preferenceFor(stored, 'benstokoe/cairn')).toEqual({ hidden: true, displayName: 'Cairn' })
  })

  it('keeps streak settings when repo preference changes and clears', async () => {
    const config = { timeZone: 'UTC', restDays: [], graceDays: 0, graceWindowDays: 7 }
    await setStreakSettings('benstokoe', config)
    await setRepoPreference('benstokoe', 'benstokoe/cairn', { hidden: true })
    await setRepoPreference('benstokoe', 'benstokoe/cairn', { hidden: false })
    expect(await readSettings('benstokoe')).toEqual({ repos: {}, streak: config })
  })
})

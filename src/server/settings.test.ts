import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { preferenceFor, readSettings, setRepoPreference } from './settings'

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

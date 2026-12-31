import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  listTrackedRepoLogins,
  loginsTrackingRepo,
  readTrackedRepos,
  recordTrackedRepos,
  removeTrackedRepos,
} from './tracked-store'

let dir = ''

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cairn-tracked-'))
  process.env.CAIRN_CACHE_DIR = dir
  delete process.env.CAIRN_KV
})

afterEach(async () => {
  delete process.env.CAIRN_CACHE_DIR
  await fs.rm(dir, { recursive: true, force: true })
})

describe('tracked repos store', () => {
  it('records repos per login and finds logins by exact repo or owner', async () => {
    await recordTrackedRepos('Alice', ['Org/Repo', 'org/other'])
    await recordTrackedRepos('bob', ['other/repo'])
    expect(await readTrackedRepos('ALICE')).toEqual(['Org/Repo', 'org/other'])
    expect(await listTrackedRepoLogins()).toEqual(['alice', 'bob'])
    expect(await loginsTrackingRepo('org/repo')).toEqual(['alice'])
    expect(await loginsTrackingRepo('ORG/REPO')).toEqual(['alice'])
    expect(await loginsTrackingRepo('org/missing')).toEqual(['alice'])
    expect(await loginsTrackingRepo('nobody/repo')).toEqual([])
    expect(await loginsTrackingRepo('')).toEqual([])
  })

  it('removes a login from the index when its tracked repos are removed', async () => {
    await recordTrackedRepos('alice', ['org/repo'])
    await recordTrackedRepos('bob', ['other/repo'])
    await removeTrackedRepos('alice')
    expect(await readTrackedRepos('alice')).toEqual([])
    expect(await listTrackedRepoLogins()).toEqual(['bob'])
    expect(await loginsTrackingRepo('org/repo')).toEqual([])
  })
})

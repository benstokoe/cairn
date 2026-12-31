import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  listPushLogins,
  markEventsSent,
  normalizeDeviceId,
  normalizePushEnvironment,
  normalizePushToken,
  readPushRegistration,
  registerPushDevice,
  removePushDevices,
  unregisterPushDevice,
  updatePushGithubToken,
} from './push-store'
import { readGitHubToken } from './token-store'

let dir = ''
const tokenA = 'aa'.repeat(32)
const tokenB = 'bb'.repeat(32)

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cairn-push-'))
  process.env.CAIRN_CACHE_DIR = dir
})

afterEach(async () => {
  delete process.env.CAIRN_CACHE_DIR
  await fs.rm(dir, { recursive: true, force: true })
})

describe('push store normalization', () => {
  it('validates tokens, device ids and environments', () => {
    expect(normalizePushToken(tokenA.toUpperCase())).toBe(tokenA)
    expect(normalizePushToken('xyz')).toBeNull()
    expect(normalizePushToken('a'.repeat(31))).toBeNull()
    expect(normalizePushToken('g'.repeat(64))).toBeNull()
    expect(normalizeDeviceId(' iPhone-15.2 ')).toBe('iPhone-15.2')
    expect(normalizeDeviceId('bad id')).toBeNull()
    expect(normalizePushEnvironment('sandbox')).toBe('sandbox')
    expect(normalizePushEnvironment('anything')).toBe('production')
  })
})

describe('push registrations', () => {
  it('registers a device per login and keeps a login index', async () => {
    const registration = await registerPushDevice({
      login: 'BenStokoe',
      githubToken: 'gho_secret',
      deviceId: 'phone',
      token: tokenA,
      environment: 'sandbox',
    })
    expect(registration.login).toBe('benstokoe')
    expect('githubToken' in registration).toBe(false)
    expect(registration.devices).toHaveLength(1)
    expect(await listPushLogins()).toEqual(['benstokoe'])
    expect(await readPushRegistration('BENSTOKOE')).toMatchObject({
      login: 'benstokoe',
      devices: registration.devices,
      sent: {},
    })
    const raw = await fs.readFile(path.join(dir, 'push-benstokoe.json'), 'utf8')
    expect(raw).not.toContain('gho_secret')
    const tokenRaw = await fs.readFile(path.join(dir, 'github-token-benstokoe.json'), 'utf8')
    expect(tokenRaw).not.toContain('gho_secret')
    expect(await readGitHubToken('benstokoe')).toBe('gho_secret')
  })

  it('updates the same device id without duplicating it', async () => {
    await registerPushDevice({
      login: 'benstokoe',
      githubToken: 'one',
      deviceId: 'phone',
      token: tokenA,
      environment: 'sandbox',
    })
    await registerPushDevice({
      login: 'benstokoe',
      githubToken: 'two',
      deviceId: 'phone',
      token: tokenB,
      environment: 'production',
    })
    const registration = await readPushRegistration('benstokoe')
    expect(registration?.devices).toHaveLength(1)
    expect(registration?.devices[0]).toMatchObject({ token: tokenB, environment: 'production' })
    expect(await readGitHubToken('benstokoe')).toBe('two')
  })

  it('unregisters a device and drops the login from the index when empty', async () => {
    await registerPushDevice({
      login: 'benstokoe',
      githubToken: 'one',
      deviceId: 'phone',
      token: tokenA,
      environment: 'sandbox',
    })
    await registerPushDevice({
      login: 'benstokoe',
      githubToken: 'one',
      deviceId: 'ipad',
      token: tokenB,
      environment: 'sandbox',
    })
    const first = await unregisterPushDevice('benstokoe', 'phone')
    expect(first.removed).toBe(true)
    expect(first.registration?.devices.map((device) => device.deviceId)).toEqual(['ipad'])
    expect(await listPushLogins()).toEqual(['benstokoe'])
    const second = await unregisterPushDevice('benstokoe', 'ipad')
    expect(second.registration?.devices).toEqual([])
    expect(await listPushLogins()).toEqual([])
    expect((await unregisterPushDevice('benstokoe', 'missing')).removed).toBe(false)
  })

  it('removes dead devices, updates the GitHub token and prunes old sent keys', async () => {
    await registerPushDevice({
      login: 'benstokoe',
      githubToken: 'old',
      deviceId: 'phone',
      token: tokenA,
      environment: 'sandbox',
    })
    await updatePushGithubToken('benstokoe', 'new-token')
    expect(await readGitHubToken('benstokoe')).toBe('new-token')
    const raw = await fs.readFile(path.join(dir, 'github-token-benstokoe.json'), 'utf8')
    expect(raw).not.toContain('new-token')

    const now = new Date('2026-12-31T12:00:00Z')
    await markEventsSent('benstokoe', ['old-key'], new Date('2026-11-01T00:00:00Z'))
    await markEventsSent('benstokoe', ['fresh-key'], now)
    const sent = (await readPushRegistration('benstokoe'))?.sent ?? {}
    expect(sent['old-key']).toBeUndefined()
    expect(sent['fresh-key']).toBe(now.getTime())

    await removePushDevices('benstokoe', ['phone'])
    const after = await readPushRegistration('benstokoe')
    expect(after?.devices).toEqual([])
    expect(await listPushLogins()).toEqual([])
  })
})

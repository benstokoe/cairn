import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearLegacyGitHubToken,
  hasGitHubToken,
  listGitHubTokenLogins,
  migrateLegacyGitHubToken,
  readGitHubToken,
  readLegacyGitHubToken,
  recordGitHubToken,
  removeGitHubToken,
  saveGitHubToken,
} from './token-store'

let dir = ''
let envBackup: Record<string, string | undefined> = {}

beforeEach(async () => {
  envBackup = {
    CAIRN_CACHE_DIR: process.env.CAIRN_CACHE_DIR,
    CAIRN_KV: process.env.CAIRN_KV,
    CAIRN_TOKEN_KEY: process.env.CAIRN_TOKEN_KEY,
    SESSION_SECRET: process.env.SESSION_SECRET,
  }
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cairn-token-'))
  process.env.CAIRN_CACHE_DIR = dir
  process.env.SESSION_SECRET = 'token-store-test-secret'
  delete process.env.CAIRN_KV
  delete process.env.CAIRN_TOKEN_KEY
})

afterEach(async () => {
  for (const [key, value] of Object.entries(envBackup)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  vi.restoreAllMocks()
  await fs.rm(dir, { recursive: true, force: true })
})

describe('GitHub token store', () => {
  it('encrypts tokens at rest and indexes logins case-insensitively', async () => {
    await saveGitHubToken('BenStokoe', 'gho_secret_alice')
    const raw = await fs.readFile(path.join(dir, 'github-token-benstokoe.json'), 'utf8')
    expect(raw).not.toContain('gho_secret_alice')
    expect(JSON.parse(raw)).toMatchObject({ v: 1, login: 'benstokoe' })
    expect(await readGitHubToken('ALICE')).toBeNull()
    expect(await readGitHubToken('BENSTOKOE')).toBe('gho_secret_alice')
    expect(await hasGitHubToken('benstokoe')).toBe(true)
    expect(await listGitHubTokenLogins()).toEqual(['benstokoe'])

    await saveGitHubToken('alice', 'gho_secret_alice')
    expect(await listGitHubTokenLogins()).toEqual(['alice', 'benstokoe'])

    await removeGitHubToken('BENSTOKOE')
    expect(await readGitHubToken('benstokoe')).toBeNull()
    expect(await listGitHubTokenLogins()).toEqual(['alice'])
  })

  it('cannot decrypt a token after CAIRN_TOKEN_KEY rotates', async () => {
    process.env.CAIRN_TOKEN_KEY = 'key-one'
    await saveGitHubToken('alice', 'gho_secret_alice')
    expect(await readGitHubToken('alice')).toBe('gho_secret_alice')

    process.env.CAIRN_TOKEN_KEY = 'key-two'
    expect(await readGitHubToken('alice')).toBeNull()

    process.env.CAIRN_TOKEN_KEY = 'key-one'
    expect(await readGitHubToken('alice')).toBe('gho_secret_alice')
  })

  it('migrates a legacy global token into an encrypted per-login record once', async () => {
    await recordGitHubToken('legacy-secret-token')
    expect(await readLegacyGitHubToken()).toBe('legacy-secret-token')
    const migrated = await migrateLegacyGitHubToken(async (token) => {
      expect(token).toBe('legacy-secret-token')
      return 'LegacyUser'
    })
    expect(migrated).toEqual({ login: 'legacyuser', token: 'legacy-secret-token' })
    expect(await readGitHubToken('legacyuser')).toBe('legacy-secret-token')
    expect(await listGitHubTokenLogins()).toEqual(['legacyuser'])
    expect(await readLegacyGitHubToken()).toBeNull()
    expect((await fs.readdir(dir)).some((name) => name === 'github-token.json')).toBe(false)
  })

  it('keeps the legacy token and redacts it when login lookup fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await recordGitHubToken('legacy-secret-token')
    const migrated = await migrateLegacyGitHubToken(async (token) => {
      throw new Error(`GitHub rejected ${token}`)
    })
    expect(migrated).toBeNull()
    expect(await readLegacyGitHubToken()).toBe('legacy-secret-token')
    expect(warn).toHaveBeenCalled()
    expect(String(warn.mock.calls[0]?.[0])).not.toContain('legacy-secret-token')
    expect(String(warn.mock.calls[0]?.[0])).toContain('[redacted]')
  })

  it('returns null when there is no legacy token to migrate', async () => {
    await clearLegacyGitHubToken()
    expect(await migrateLegacyGitHubToken(async () => 'alice')).toBeNull()
    expect(await listGitHubTokenLogins()).toEqual([])
  })
})

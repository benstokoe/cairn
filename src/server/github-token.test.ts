import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readStoredGitHubToken, recordGitHubToken } from './github-token'

let dir = ''
const originalKv = process.env.CAIRN_KV

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cairn-token-'))
  process.env.CAIRN_CACHE_DIR = dir
  delete process.env.CAIRN_KV
})

afterEach(async () => {
  delete process.env.CAIRN_CACHE_DIR
  if (originalKv === undefined) delete process.env.CAIRN_KV
  else process.env.CAIRN_KV = originalKv
  await fs.rm(dir, { recursive: true, force: true })
})

describe('stored GitHub token', () => {
  it('falls back to a local file when no KV binding is present', async () => {
    expect(await readStoredGitHubToken()).toBeNull()
    await recordGitHubToken('local-dev-token')
    expect(await readStoredGitHubToken()).toBe('local-dev-token')
    const file = path.join(dir, 'github-token.json')
    const stored = JSON.parse(await fs.readFile(file, 'utf8')) as { token: string; recordedAt: string }
    expect(stored.token).toBe('local-dev-token')
    expect(Number.isNaN(Date.parse(stored.recordedAt))).toBe(false)
  })

  it('ignores malformed stored values', async () => {
    await fs.writeFile(path.join(dir, 'github-token.json'), 'not json')
    expect(await readStoredGitHubToken()).toBeNull()
    await fs.writeFile(path.join(dir, 'github-token.json'), JSON.stringify({ token: '   ' }))
    expect(await readStoredGitHubToken()).toBeNull()
  })
})

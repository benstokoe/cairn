import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loadDashboard: vi.fn(),
  clearDashboardMemo: vi.fn(),
  clearDashboardSnapshot: vi.fn(),
  clearAllTimeMemo: vi.fn(),
  clearYearMemo: vi.fn(),
}))

vi.mock('./dashboard', () => ({
  loadDashboard: mocks.loadDashboard,
  clearDashboardMemo: mocks.clearDashboardMemo,
  clearDashboardSnapshot: mocks.clearDashboardSnapshot,
}))
vi.mock('./alltime', () => ({ clearAllTimeMemo: mocks.clearAllTimeMemo }))
vi.mock('./year', () => ({ clearYearMemo: mocks.clearYearMemo }))

const { refreshLoginSnapshot, refreshSnapshots, resumePendingRefreshes } = await import('./cron')
const { listPendingRefreshes, markRefreshPending } = await import('./refresh-queue')
const { listGitHubTokenLogins, readGitHubToken, recordGitHubToken, readLegacyGitHubToken, saveGitHubToken } =
  await import('./token-store')

let dir = ''
const now = new Date('2026-12-31T03:00:00.000Z')

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cairn-cron-'))
  process.env.CAIRN_CACHE_DIR = dir
  process.env.SESSION_SECRET = 'cron-test-secret'
  delete process.env.CAIRN_KV
  delete process.env.CAIRN_TOKEN_KEY
  vi.clearAllMocks()
})

afterEach(async () => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  delete process.env.CAIRN_CACHE_DIR
  delete process.env.SESSION_SECRET
  await fs.rm(dir, { recursive: true, force: true })
})

describe('nightly snapshot refresh', () => {
  it('refreshes every stored login with bounded concurrency', async () => {
    const logins = ['alice', 'bob', 'carol', 'dave', 'erin']
    for (const login of logins) await saveGitHubToken(login, `token-${login}`)
    let active = 0
    let maxActive = 0
    mocks.loadDashboard.mockImplementation(
      async (_token: string, _now: Date, _options: { login: string }) => {
        active += 1
        maxActive = Math.max(maxActive, active)
        await new Promise((resolve) => setTimeout(resolve, 20))
        active -= 1
        return { today: '2026-12-31', generatedAt: '2026-12-31T03:00:00.000Z' }
      },
    )

    const summary = await refreshSnapshots(now, { concurrency: 2 })
    expect(summary).toMatchObject({ logins: 5, refreshed: 5, failed: 0, skipped: 0 })
    expect(summary.results.map((result) => result.login)).toEqual(logins)
    expect(maxActive).toBe(2)
    for (const login of logins) {
      expect(mocks.clearDashboardMemo).toHaveBeenCalledWith(login)
      expect(mocks.clearAllTimeMemo).toHaveBeenCalledWith(login)
      expect(mocks.clearYearMemo).toHaveBeenCalledWith(login)
      expect(mocks.loadDashboard).toHaveBeenCalledWith(`token-${login}`, now, {
        login,
        forceRefresh: true,
      })
    }
  })

  it('skips logins without a stored token', async () => {
    await saveGitHubToken('alice', 'token-alice')
    mocks.loadDashboard.mockResolvedValue({ today: '2026-12-31', generatedAt: '2026-12-31T03:00:00.000Z' })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const summary = await refreshSnapshots(now, { logins: ['alice', 'ghost'] })
    expect(summary).toMatchObject({ logins: 2, refreshed: 1, failed: 0, skipped: 1 })
    expect(summary.results[1]).toMatchObject({ login: 'ghost', refreshed: false, reason: 'no-token' })
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('ghost'))
  })

  it('isolates failures, redacts tokens and does not clear persisted snapshots', async () => {
    await saveGitHubToken('alice', 'token-alice')
    await saveGitHubToken('bad', 'secret-bad-token')
    mocks.loadDashboard.mockImplementation(async (token: string) => {
      if (token === 'secret-bad-token') throw new Error('upstream rejected secret-bad-token')
      return { today: '2026-12-31', generatedAt: '2026-12-31T03:00:00.000Z' }
    })
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const summary = await refreshSnapshots(now)
    expect(summary).toMatchObject({ logins: 2, refreshed: 1, failed: 1, skipped: 0 })
    const failed = summary.results.find((result) => result.login === 'bad')
    expect(failed).toMatchObject({ refreshed: false, reason: 'failed' })
    if (failed && !failed.refreshed) {
      expect(failed.error).toContain('[redacted]')
      expect(failed.error).not.toContain('secret-bad-token')
    }
    expect(error).toHaveBeenCalled()
    expect(String(error.mock.calls[0]?.[0])).not.toContain('secret-bad-token')
    expect(mocks.clearDashboardSnapshot).not.toHaveBeenCalled()
    expect(mocks.loadDashboard).toHaveBeenCalledWith('token-alice', now, {
      login: 'alice',
      forceRefresh: true,
    })
  })

  it('migrates the legacy global token when no per-login tokens exist', async () => {
    await recordGitHubToken('legacy-migration-token')
    vi.stubGlobal('fetch', async () => {
      return new Response(JSON.stringify({ data: { viewer: { login: 'LegacyUser' } } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    })
    mocks.loadDashboard.mockResolvedValue({ today: '2026-12-31', generatedAt: '2026-12-31T03:00:00.000Z' })
    const summary = await refreshSnapshots(now)
    expect(summary).toMatchObject({ logins: 1, refreshed: 1, failed: 0, skipped: 0 })
    expect(summary.results[0]).toMatchObject({ login: 'legacyuser', refreshed: true })
    expect(await listGitHubTokenLogins()).toEqual(['legacyuser'])
    expect(await readGitHubToken('legacyuser')).toBe('legacy-migration-token')
    expect(await readLegacyGitHubToken()).toBeNull()
    expect(mocks.loadDashboard).toHaveBeenCalledWith('legacy-migration-token', now, {
      login: 'legacyuser',
      forceRefresh: true,
    })
  })

  it('refreshes a single login through refreshLoginSnapshot', async () => {
    await saveGitHubToken('alice', 'token-alice')
    mocks.loadDashboard.mockResolvedValue({ today: '2026-12-31', generatedAt: '2026-12-31T03:00:00.000Z' })
    const result = await refreshLoginSnapshot('ALICE', now)
    expect(result).toMatchObject({ refreshed: true, login: 'alice', today: '2026-12-31' })
  })

  it('marks partially refreshed logins pending and clears them after completion', async () => {
    await saveGitHubToken('alice', 'token-alice')
    vi.spyOn(console, 'log').mockImplementation(() => {})
    mocks.loadDashboard.mockResolvedValueOnce({
      today: '2026-12-31',
      generatedAt: '2026-12-31T03:00:00.000Z',
      refreshPending: true,
    })
    const partial = await refreshLoginSnapshot('alice', now)
    expect(partial).toEqual({
      refreshed: true,
      login: 'alice',
      today: '2026-12-31',
      generatedAt: '2026-12-31T03:00:00.000Z',
      pending: true,
    })
    expect(await listPendingRefreshes()).toEqual(['alice'])

    mocks.loadDashboard.mockResolvedValueOnce({
      today: '2026-12-31',
      generatedAt: '2026-12-31T03:00:00.000Z',
    })
    const complete = await refreshLoginSnapshot('alice', now)
    expect(complete).toEqual({
      refreshed: true,
      login: 'alice',
      today: '2026-12-31',
      generatedAt: '2026-12-31T03:00:00.000Z',
    })
    expect(await listPendingRefreshes()).toEqual([])
  })

  it('clears a pending marker when the stored token is missing', async () => {
    await markRefreshPending('ghost')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const result = await refreshLoginSnapshot('ghost', now)
    expect(result).toEqual({ refreshed: false, login: 'ghost', reason: 'no-token' })
    expect(await listPendingRefreshes()).toEqual([])
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('ghost'))
  })

  it('resumes only marked logins and keeps markers for still-partial refreshes', async () => {
    await saveGitHubToken('alice', 'token-alice')
    await saveGitHubToken('bob', 'token-bob')
    await saveGitHubToken('carol', 'token-carol')
    expect(await resumePendingRefreshes(now)).toBeNull()
    await markRefreshPending('alice')
    await markRefreshPending('bob')
    vi.spyOn(console, 'log').mockImplementation(() => {})
    mocks.loadDashboard.mockImplementation(async (_token: string, _now: Date, options: { login: string }) => {
      if (options.login === 'alice') {
        return { today: '2026-12-31', generatedAt: '2026-12-31T03:00:00.000Z', refreshPending: true }
      }
      return { today: '2026-12-31', generatedAt: '2026-12-31T03:00:00.000Z' }
    })

    const summary = await resumePendingRefreshes(now)
    expect(summary).toMatchObject({ logins: 2, refreshed: 2, failed: 0, skipped: 0 })
    expect(summary?.results.map((result) => result.login)).toEqual(['alice', 'bob'])
    expect(mocks.loadDashboard).toHaveBeenCalledTimes(2)
    expect(mocks.loadDashboard).toHaveBeenCalledWith('token-alice', now, {
      login: 'alice',
      forceRefresh: true,
    })
    expect(mocks.loadDashboard).toHaveBeenCalledWith('token-bob', now, {
      login: 'bob',
      forceRefresh: true,
    })
    expect(mocks.loadDashboard).not.toHaveBeenCalledWith('token-carol', now, expect.anything())
    expect(await listPendingRefreshes()).toEqual(['alice'])

    const again = await resumePendingRefreshes(now)
    expect(again).toMatchObject({ logins: 1, refreshed: 1, failed: 0, skipped: 0 })
    expect(await listPendingRefreshes()).toEqual(['alice'])
  })
})

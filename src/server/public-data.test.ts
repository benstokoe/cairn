import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_STREAK_CONFIG } from '~/lib/streak'

vi.mock('./dashboard', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./dashboard')>()
  return { ...actual, loadDashboard: vi.fn(actual.loadDashboard) }
})

const { clearDashboardMemo, clearDashboardSnapshot, loadDashboard, writeSnapshot } = await import(
  './dashboard'
)
const { loadPublicDashboard, requestedPublicLogin } = await import('./public-data')
const { loadPublicProfile } = await import('./profile')
const { saveGitHubToken } = await import('./token-store')

let dir = ''

type Pull = { repo: string; repoName: string; number: number; title: string; landedLines: number }

function dashboardFixture(options: {
  today?: string
  publicRepos: string[]
  pulls: Pull[]
}): import('./dashboard').DashboardData {
  const today = options.today ?? '2026-12-31'
  const day = '2026-12-30'
  const prs = options.pulls.map((pull) => ({
    repo: pull.repo,
    repoName: pull.repoName,
    number: pull.number,
    title: pull.title,
    url: `https://github.com/${pull.repo}/pull/${pull.number}`,
    mergedAt: `${day}T12:00:00.000Z`,
    author: 'alice',
    landedLines: pull.landedLines,
    source: 'owned' as const,
  }))
  const reps = options.publicRepos
  return {
    generatedAt: '2026-12-31T03:00:00.000Z',
    today,
    gridStart: '2026-10-05',
    timeZone: 'Europe/London',
    timeZoneLabel: 'London',
    streakConfig: DEFAULT_STREAK_CONFIG,
    days: [
      {
        day,
        landedWork: prs.length,
        landedLines: prs.reduce((sum, pr) => sum + pr.landedLines, 0),
        repos: [],
        prs,
      },
    ],
    weeks: [{ startDay: '2026-12-28', landedWork: prs.length, landedLines: 10 }],
    todaySummary: { day: today, landedWork: 0, landedLines: 0, repos: [], prs: [] },
    streak: 0,
    weekSoFar: { days: [], landedWork: 0, landedLines: 0 },
    repoTotals: [],
    overall: { landedWork: 0, landedLines: 0 },
    trackedRepos: reps,
    publicRepos: reps,
    goal: { target: 20, landedWork: 0 },
    repoGoals: [],
  }
}

const aliceMixed = () =>
  dashboardFixture({
    publicRepos: ['org/public'],
    pulls: [
      { repo: 'org/public', repoName: 'public', number: 1, title: 'Public one', landedLines: 10 },
      { repo: 'org/public', repoName: 'public', number: 2, title: 'Public two', landedLines: 20 },
      { repo: 'secret/private', repoName: 'private', number: 3, title: 'Private secret', landedLines: 999 },
    ],
  })

const bobFixture = () =>
  dashboardFixture({
    publicRepos: ['bob/public'],
    pulls: [{ repo: 'bob/public', repoName: 'public', number: 7, title: 'Bob public', landedLines: 12 }],
  })

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cairn-public-'))
  process.env.CAIRN_CACHE_DIR = dir
  process.env.SESSION_SECRET = 'public-test-secret'
  delete process.env.CAIRN_KV
  delete process.env.CAIRN_TOKEN_KEY
  vi.clearAllMocks()
})

afterEach(async () => {
  await clearDashboardSnapshot()
  clearDashboardMemo()
  vi.restoreAllMocks()
  delete process.env.CAIRN_CACHE_DIR
  delete process.env.SESSION_SECRET
  await fs.rm(dir, { recursive: true, force: true })
})

describe('public dashboard data', () => {
  it('reads requested logins and rejects missing or malformed ones', () => {
    expect(requestedPublicLogin(new Request('https://cairn.test/badge.svg'))).toBeNull()
    expect(requestedPublicLogin(new Request('https://cairn.test/badge.svg?login=Alice'))).toBe('Alice')
    expect(requestedPublicLogin(new Request('https://cairn.test/badge.svg?login=bad%20login'))).toBeNull()
  })

  it('serves only public repos for a requested login and never the legacy global snapshot', async () => {
    await writeSnapshot(aliceMixed(), 'alice')
    await writeSnapshot(bobFixture(), 'bob')
    await writeSnapshot(
      dashboardFixture({
        publicRepos: ['legacy/repo'],
        pulls: [{ repo: 'legacy/repo', repoName: 'repo', number: 9, title: 'Legacy global', landedLines: 1 }],
      }),
    )

    expect(await loadPublicDashboard(new Request('https://cairn.test/badge.svg'), null)).toEqual({
      login: null,
      data: null,
    })

    const alice = await loadPublicDashboard(new Request('https://cairn.test/badge.svg?login=alice'), null)
    expect(alice.login).toBe('alice')
    expect(alice.data).not.toBeNull()
    expect(alice.data?.overall).toEqual({ landedWork: 2, landedLines: 30 })
    expect(alice.data?.trackedRepos).toEqual(['org/public'])
    expect(alice.data?.days[0]?.prs.map((pr) => pr.title)).toEqual(['Public one', 'Public two'])
    expect(JSON.stringify(alice.data)).not.toContain('secret/private')
    expect(JSON.stringify(alice.data)).not.toContain('Private secret')

    const bob = await loadPublicDashboard(new Request('https://cairn.test/badge.svg?login=BOB'), null)
    expect(bob.login).toBe('bob')
    expect(bob.data?.days[0]?.prs.map((pr) => pr.title)).toEqual(['Bob public'])

    expect(await loadPublicDashboard(new Request('https://cairn.test/badge.svg?login=carol'), null)).toEqual({
      login: 'carol',
      data: null,
    })
    expect(await loadPublicDashboard(new Request('https://cairn.test/badge.svg?login='), null)).toEqual({
      login: null,
      data: null,
    })
  })

  it('loads a signed-in session login fresh and keeps other-login queries isolated', async () => {
    await writeSnapshot(bobFixture(), 'bob')
    vi.mocked(loadDashboard).mockResolvedValueOnce(aliceMixed())
    const signedIn = await loadPublicDashboard(new Request('https://cairn.test/badge.svg'), {
      token: 'session-token',
      login: 'alice',
      iat: 0,
      exp: 4_000_000_000,
    })
    expect(signedIn.login).toBe('alice')
    expect(signedIn.data?.overall).toEqual({ landedWork: 2, landedLines: 30 })
    expect(JSON.stringify(signedIn.data)).not.toContain('secret/private')
    expect(loadDashboard).toHaveBeenCalledWith('session-token', expect.any(Date), { login: 'alice' })

    vi.mocked(loadDashboard).mockClear()
    const other = await loadPublicDashboard(new Request('https://cairn.test/badge.svg?login=bob'), {
      token: 'session-token',
      login: 'alice',
      iat: 0,
      exp: 4_000_000_000,
    })
    expect(other.login).toBe('bob')
    expect(other.data?.days[0]?.prs.map((pr) => pr.title)).toEqual(['Bob public'])
    expect(loadDashboard).not.toHaveBeenCalled()
  })

  it('falls back to the session login snapshot when fresh loading fails', async () => {
    await writeSnapshot(aliceMixed(), 'alice')
    vi.mocked(loadDashboard).mockRejectedValueOnce(new Error('network down'))
    const result = await loadPublicDashboard(new Request('https://cairn.test/badge.svg'), {
      token: 'session-token',
      login: 'alice',
      iat: 0,
      exp: 4_000_000_000,
    })
    expect(result.login).toBe('alice')
    expect(result.data?.overall).toEqual({ landedWork: 2, landedLines: 30 })
  })
})

describe('public profile', () => {
  it('builds a public-repos-only profile from a stored login snapshot', async () => {
    await writeSnapshot(aliceMixed(), 'alice')
    const result = await loadPublicProfile('ALICE')
    expect(result.status).toBe('ok')
    if (result.status === 'ok') {
      expect(result.login).toBe('ALICE')
      expect(result.profile.login).toBe('ALICE')
      expect(result.profile.totals.landedWork).toBe(2)
      expect(result.profile.totals.landedLines).toBe(30)
      expect(result.profile.topRepos.map((repo) => repo.repo)).toEqual(['org/public'])
      expect(JSON.stringify(result.profile)).not.toContain('secret/private')
      expect(JSON.stringify(result.profile)).not.toContain('Private secret')
    }
  })

  it('distinguishes cold stored logins from unknown or malformed logins', async () => {
    await saveGitHubToken('cold', 'cold-token')
    expect(await loadPublicProfile('cold')).toMatchObject({ status: 'cold', login: 'cold' })
    expect(await loadPublicProfile('nobody')).toEqual({ status: 'not-found' })
    expect(await loadPublicProfile('bad login')).toEqual({ status: 'not-found' })
  })
})

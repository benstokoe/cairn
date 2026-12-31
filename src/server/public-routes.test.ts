import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_STREAK_CONFIG } from '~/lib/streak'
import { summarizeYear } from '~/lib/year'

const mocks = vi.hoisted(() => ({
  loadYear: vi.fn(),
  renderSharePng: vi.fn(),
}))

vi.mock('./year', () => ({ loadYear: mocks.loadYear }))
vi.mock('./share', () => ({ renderSharePng: mocks.renderSharePng }))

const { handleYearCardRequest } = await import('./year-share')
const { handleProfileCardRequest } = await import('./profile-card')
const { clearDashboardMemo, clearDashboardSnapshot, writeSnapshot } = await import('./dashboard')
const { saveGitHubToken } = await import('./token-store')

let dir = ''

function dashboardWith(options: {
  publicRepos: string[]
  repos: string[]
}): import('./dashboard').DashboardData {
  const prs = options.repos.map((repo, index) => ({
    repo,
    repoName: repo.split('/')[1] ?? repo,
    number: index + 1,
    title: `PR ${index + 1}`,
    url: `https://github.com/${repo}/pull/${index + 1}`,
    mergedAt: '2026-12-30T12:00:00.000Z',
    author: 'alice',
    landedLines: 10,
    source: 'owned' as const,
  }))
  return {
    generatedAt: '2026-12-31T03:00:00.000Z',
    today: '2026-12-31',
    gridStart: '2026-10-05',
    timeZone: 'Europe/London',
    timeZoneLabel: 'London',
    streakConfig: DEFAULT_STREAK_CONFIG,
    days: [
      {
        day: '2026-12-30',
        landedWork: prs.length,
        landedLines: 10 * prs.length,
        repos: [],
        prs,
      },
    ],
    weeks: [],
    todaySummary: { day: '2026-12-31', landedWork: 0, landedLines: 0, repos: [], prs: [] },
    streak: 0,
    weekSoFar: { days: [], landedWork: 0, landedLines: 0 },
    repoTotals: [],
    overall: { landedWork: 0, landedLines: 0 },
    trackedRepos: options.repos,
    publicRepos: options.publicRepos,
    goal: { target: 20, landedWork: 0 },
    repoGoals: [],
  }
}

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cairn-public-routes-'))
  process.env.CAIRN_CACHE_DIR = dir
  process.env.SESSION_SECRET = 'public-routes-secret'
  delete process.env.CAIRN_KV
  delete process.env.CAIRN_TOKEN_KEY
  mocks.loadYear.mockReset()
  mocks.renderSharePng.mockReset()
  mocks.loadYear.mockImplementation(async () => summarizeYear(2026, '2026-12-31', []))
  mocks.renderSharePng.mockResolvedValue(new Uint8Array([137, 80, 78, 71]))
})

afterEach(async () => {
  await clearDashboardSnapshot()
  clearDashboardMemo()
  vi.restoreAllMocks()
  delete process.env.CAIRN_CACHE_DIR
  delete process.env.SESSION_SECRET
  await fs.rm(dir, { recursive: true, force: true })
})

describe('public share route shapes', () => {
  it('renders year cards for the query and profile path shapes using public repos only', async () => {
    await saveGitHubToken('alice', 'token-alice')
    await saveGitHubToken('bob', 'token-bob')

    const query = await handleYearCardRequest(new Request('https://cairn.test/year/2026.png?login=ALICE'))
    expect(query?.status).toBe(200)
    expect(query?.headers.get('content-type')).toBe('image/png')
    expect(mocks.loadYear).toHaveBeenCalledWith('token-alice', 2026, expect.any(Date), {
      login: 'alice',
      publicOnly: true,
    })

    const pathShape = await handleYearCardRequest(new Request('https://cairn.test/u/Alice/year/2026.png'))
    expect(pathShape?.status).toBe(200)
    expect(mocks.loadYear).toHaveBeenLastCalledWith('token-alice', 2026, expect.any(Date), {
      login: 'alice',
      publicOnly: true,
    })

    expect(await handleYearCardRequest(new Request('https://cairn.test/year/2026.png'))).toMatchObject({
      status: 404,
    })
    expect(
      (await handleYearCardRequest(new Request('https://cairn.test/year/2026.png?login=bad%20login')))
        ?.status,
    ).toBe(404)
    expect(
      (await handleYearCardRequest(new Request('https://cairn.test/year/1999.png?login=alice')))?.status,
    ).toBe(404)
    expect(
      (await handleYearCardRequest(new Request('https://cairn.test/year/2026.png?login=ghost')))?.status,
    ).toBe(404)
    expect(
      await handleYearCardRequest(
        new Request('https://cairn.test/u/alice/year/2026.png', { method: 'POST' }),
      ),
    ).toBeNull()
    expect(await handleYearCardRequest(new Request('https://cairn.test/other'))).toBeNull()
  })

  it('returns 502 when year rendering fails', async () => {
    await saveGitHubToken('alice', 'token-alice')
    mocks.renderSharePng.mockRejectedValueOnce(new Error('render failed'))
    const response = await handleYearCardRequest(new Request('https://cairn.test/u/alice/year/2026.png'))
    expect(response?.status).toBe(502)
  })

  it('renders profile cards only for logins with public work and rejects unknown or cold logins', async () => {
    await writeSnapshot(dashboardWith({ publicRepos: ['org/public'], repos: ['org/public'] }), 'alice')
    await saveGitHubToken('cold', 'cold-token')
    await writeSnapshot(dashboardWith({ publicRepos: ['org/public'], repos: ['org/private'] }), 'privateonly')

    const ok = await handleProfileCardRequest(new Request('https://cairn.test/u/alice.png'))
    expect(ok?.status).toBe(200)
    expect(ok?.headers.get('content-type')).toBe('image/png')
    expect(mocks.renderSharePng).toHaveBeenCalledTimes(1)

    const unknown = await handleProfileCardRequest(new Request('https://cairn.test/u/nobody.png'))
    expect(unknown?.status).toBe(404)
    expect(await unknown?.text()).toBe('Not found')

    const cold = await handleProfileCardRequest(new Request('https://cairn.test/u/cold.png'))
    expect(cold?.status).toBe(404)
    expect(await cold?.text()).toContain('warm')

    const privateOnly = await handleProfileCardRequest(new Request('https://cairn.test/u/privateonly.png'))
    expect(privateOnly?.status).toBe(404)
    expect(await privateOnly?.text()).toBe('Nothing public to show yet.')

    expect(
      await handleProfileCardRequest(new Request('https://cairn.test/u/alice.png', { method: 'POST' })),
    ).toBeNull()
    expect(await handleProfileCardRequest(new Request('https://cairn.test/alice.png'))).toBeNull()
  })
})

import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { clearAllTimeMemo, loadAllTime } from './alltime'
import {
  contributionSearchQuery,
  contributionsFromNodes,
  dedupePulls,
  fetchContributions,
  pullIdentity,
} from './contributions'
import { clearDashboardSnapshot } from './dashboard'
import { listAllMergedPrs, listAllMergedPullDays, listTrackedRepos } from './github'
import { clearYearMemo } from './year'

describe('contributionSearchQuery', () => {
  it('asks for merged PRs authored by the user outside their own repos', () => {
    expect(contributionSearchQuery('benstokoe')).toBe('is:pr is:merged author:benstokoe -user:benstokoe')
  })
})

describe('pullIdentity', () => {
  it('keys pulls by lowercased repo and number', () => {
    expect(pullIdentity({ repo: 'BenStokoe/Cairn', number: 12 })).toBe('benstokoe/cairn#12')
  })
})

describe('dedupePulls', () => {
  it('keeps the first pull for each repo and number', () => {
    const pulls = [
      { repo: 'oss/lib', number: 1, title: 'first' },
      { repo: 'OSS/LIB', number: 1, title: 'dup' },
      { repo: 'oss/lib', number: 2, title: 'second' },
    ]
    expect(dedupePulls(pulls).map((pull) => pull.title)).toEqual(['first', 'second'])
  })
})

describe('contributionsFromNodes', () => {
  const node = (overrides: Record<string, unknown> = {}) => ({
    number: 7,
    title: 'Fix the thing',
    url: 'https://github.com/oss/lib/pull/7',
    createdAt: '2026-12-19T12:00:00Z',
    mergedAt: '2026-12-20T12:00:00Z',
    additions: 50,
    author: { login: 'BenStokoe' },
    repository: {
      nameWithOwner: 'oss/lib',
      name: 'lib',
      description: ' An OSS library ',
      pushedAt: '2026-12-19T00:00:00Z',
      isPrivate: false,
      owner: { login: 'oss' },
      defaultBranchRef: { name: 'main' },
    },
    files: {
      pageInfo: { hasNextPage: false },
      nodes: [
        { path: 'src/index.ts', additions: 30 },
        { path: 'yarn.lock', additions: 20 },
      ],
    },
    ...overrides,
  })

  it('keeps authored merges in other owners repos and computes landed lines', () => {
    const result = contributionsFromNodes(
      [
        node(),
        node({
          number: 8,
          author: { login: 'someone-else' },
          repository: { ...node().repository, nameWithOwner: 'other/not-mine', name: 'not-mine' },
        }),
        node({
          number: 9,
          repository: {
            ...node().repository,
            nameWithOwner: 'benstokoe/cairn',
            owner: { login: 'benstokoe' },
          },
        }),
        node({ number: 7 }),
        null,
      ],
      'benstokoe',
    )
    expect(result.repos).toEqual([
      {
        fullName: 'oss/lib',
        name: 'lib',
        displayName: 'lib',
        description: 'An OSS library',
        defaultBranch: 'main',
        pushedAt: '2026-12-19T00:00:00Z',
        source: 'contributed',
        isPrivate: false,
      },
    ])
    expect(result.pulls).toEqual([
      {
        repo: 'oss/lib',
        repoName: 'lib',
        number: 7,
        title: 'Fix the thing',
        url: 'https://github.com/oss/lib/pull/7',
        createdAt: '2026-12-19T12:00:00Z',
        mergedAt: '2026-12-20T12:00:00Z',
        author: 'BenStokoe',
        landedLines: 30,
        source: 'contributed',
      },
    ])
  })

  it('falls back to total additions minus excluded lines when the file list is truncated', () => {
    const result = contributionsFromNodes(
      [
        node({
          additions: 500,
          files: {
            pageInfo: { hasNextPage: true },
            nodes: [
              { path: 'src/index.ts', additions: 100 },
              { path: 'src/lock/yarn.lock', additions: 150 },
            ],
          },
        }),
      ],
      'benstokoe',
    )
    expect(result.pulls[0]?.landedLines).toBe(350)
  })

  it('ignores unmerged pulls and missing repositories', () => {
    const result = contributionsFromNodes(
      [node({ mergedAt: null }), node({ number: 2, repository: null }), node({ number: 3, mergedAt: null })],
      'benstokoe',
    )
    expect(result).toEqual({ repos: [], pulls: [] })
  })
})

describe('fetchContributions', () => {
  it('pages through search results and dedupes pulls across pages', async () => {
    const pageNode = (number: number) => ({
      number,
      title: `PR ${number}`,
      url: `https://github.com/oss/lib/pull/${number}`,
      mergedAt: '2026-12-20T12:00:00Z',
      additions: 5,
      author: { login: 'benstokoe' },
      repository: {
        nameWithOwner: 'oss/lib',
        name: 'lib',
        description: null,
        pushedAt: '2026-12-19T00:00:00Z',
        isPrivate: false,
        owner: { login: 'oss' },
        defaultBranchRef: { name: 'main' },
      },
      files: { pageInfo: { hasNextPage: false }, nodes: [{ path: 'a.ts', additions: 5 }] },
    })
    const calls: Record<string, unknown>[] = []
    const pages = [
      { pageInfo: { hasNextPage: true, endCursor: 'c1' }, nodes: [pageNode(1), pageNode(2)] },
      { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [pageNode(2), pageNode(3)] },
    ]
    const result = await fetchContributions('benstokoe', async (_operation, _query, variables) => {
      calls.push(variables)
      return { search: pages[calls.length - 1] }
    })
    expect(calls).toEqual([
      { q: 'is:pr is:merged author:benstokoe -user:benstokoe', cursor: null },
      { q: 'is:pr is:merged author:benstokoe -user:benstokoe', cursor: 'c1' },
    ])
    expect(result.repos).toHaveLength(1)
    expect(result.pulls.map((pull) => pull.number)).toEqual([1, 2, 3])
  })
})

const LOGIN = 'contrib-test-user'
const TOKEN = 'contrib-test-token'
const NOW = new Date('2031-03-10T12:00:00Z')

function graphqlResponse(data: unknown) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ data }),
    text: async () => JSON.stringify({ data }),
  }
}

function searchPull(
  repo: string,
  owner: string,
  number: number,
  author: string,
  mergedAt: string,
  additions = 10,
) {
  return {
    number,
    title: `PR ${number}`,
    url: `https://github.com/${repo}/pull/${number}`,
    mergedAt,
    additions,
    author: { login: author },
    repository: {
      nameWithOwner: repo,
      name: repo.split('/')[1],
      description: null,
      pushedAt: mergedAt,
      isPrivate: false,
      owner: { login: owner },
      defaultBranchRef: { name: 'main' },
    },
    files: {
      pageInfo: { hasNextPage: false },
      nodes: [{ path: 'src/a.ts', additions }],
    },
  }
}

describe('contributed repos across github and all-time', () => {
  let tempDir = ''
  const envBackup: Record<string, string | undefined> = {}

  beforeAll(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cairn-contrib-'))
    for (const key of ['CAIRN_CONFIG', 'CAIRN_CACHE_DIR', 'CAIRN_KV']) {
      envBackup[key] = process.env[key]
    }
    const configPath = path.join(tempDir, 'cairn.config.json')
    await fs.writeFile(
      configPath,
      JSON.stringify({ githubUser: LOGIN, trackedWindowDays: 90, pinnedRepos: [], weeklyGoalPrs: 20 }),
    )
    process.env.CAIRN_CONFIG = configPath
    process.env.CAIRN_CACHE_DIR = path.join(tempDir, 'cache')
    delete process.env.CAIRN_KV
    clearAllTimeMemo()
    clearYearMemo()
    await clearDashboardSnapshot()

    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as { query?: string }
      const query = body.query ?? ''
      if (query.includes('query Viewer')) return graphqlResponse({ viewer: { login: LOGIN } })
      if (query.includes('query OwnedRepos')) {
        return graphqlResponse({
          viewer: {
            repositories: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [
                {
                  nameWithOwner: `${LOGIN}/owned`,
                  name: 'owned',
                  description: 'Owned repo',
                  pushedAt: '2031-03-09T00:00:00Z',
                  isPrivate: false,
                  owner: { login: LOGIN },
                  defaultBranchRef: { name: 'main' },
                },
              ],
            },
          },
        })
      }
      if (query.includes('query ContributedWork')) {
        return graphqlResponse({
          search: {
            pageInfo: { hasNextPage: false, endCursor: null },
            nodes: [
              searchPull(`${LOGIN}/owned`, LOGIN, 1, LOGIN, '2031-03-08T10:00:00Z'),
              searchPull('oss/lib', 'oss', 7, LOGIN, '2031-03-09T10:00:00Z', 12),
              searchPull('oss/lib', 'oss', 7, LOGIN, '2031-03-09T10:00:00Z', 12),
              searchPull('oss/lib', 'oss', 8, 'someone-else', '2031-03-09T11:00:00Z', 50),
              searchPull('other/oss', 'other', 3, LOGIN.toUpperCase(), '2031-03-10T11:00:00Z', 4),
            ],
          },
        })
      }
      if (query.includes('query MergedPulls')) {
        return graphqlResponse({
          repository: {
            pullRequests: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [
                {
                  number: 10,
                  title: 'Owned early',
                  url: `https://github.com/${LOGIN}/owned/pull/10`,
                  mergedAt: '2031-03-08T10:00:00Z',
                  additions: 8,
                  author: { login: LOGIN },
                  files: { pageInfo: { hasNextPage: false }, nodes: [{ path: 'src/a.ts', additions: 8 }] },
                },
                {
                  number: 11,
                  title: 'Owned today',
                  url: `https://github.com/${LOGIN}/owned/pull/11`,
                  mergedAt: '2031-03-10T09:00:00Z',
                  additions: 5,
                  author: { login: LOGIN },
                  files: { pageInfo: { hasNextPage: false }, nodes: [{ path: 'src/b.ts', additions: 5 }] },
                },
              ],
            },
          },
        })
      }
      throw new Error(`unexpected fetch ${String(input)} ${query}`)
    })
  })

  afterAll(async () => {
    vi.unstubAllGlobals()
    for (const [key, value] of Object.entries(envBackup)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    await fs.rm(tempDir, { recursive: true, force: true })
  })

  it('tracks discovered contributed repos alongside owned repos', async () => {
    const repos = await listTrackedRepos(TOKEN, NOW)
    expect(repos.map((repo) => [repo.fullName, repo.source])).toEqual([
      [`${LOGIN}/owned`, 'owned'],
      ['oss/lib', 'contributed'],
      ['other/oss', 'contributed'],
    ])
  })

  it('returns only authored pulls for contributed repos and dedupes them', async () => {
    const contributed = {
      fullName: 'oss/lib',
      name: 'lib',
      displayName: 'lib',
      description: '',
      defaultBranch: 'main',
      pushedAt: '2031-03-09T10:00:00Z',
      source: 'contributed' as const,
      isPrivate: false,
    }
    const pulls = await listAllMergedPrs(contributed, TOKEN)
    expect(pulls).toHaveLength(1)
    expect(pulls[0]).toMatchObject({
      repo: 'oss/lib',
      number: 7,
      author: LOGIN,
      landedLines: 12,
      source: 'contributed',
    })
    expect(await listAllMergedPullDays(contributed, TOKEN)).toEqual(['2031-03-09T10:00:00Z'])
  })

  it('includes contributed merges in all-time totals and streak continuity', async () => {
    const data = await loadAllTime(TOKEN, NOW)
    expect(data.overall.landedWork).toBe(4)
    expect(data.overall.landedLines).toBe(8 + 12 + 5 + 4)
    expect(data.repoTotals.map((repo) => [repo.repo, repo.landedWork, repo.source])).toEqual([
      [`${LOGIN}/owned`, 2, 'owned'],
      ['oss/lib', 1, 'contributed'],
      ['other/oss', 1, 'contributed'],
    ])
    expect(data.earliestDay).toBe('2031-03-08')
    expect(data.streak).toBe(3)
    expect(data.activeDays).toBe(3)
    const byDay = Object.fromEntries(data.days.map((day) => [day.day, day.landedWork]))
    expect(byDay['2031-03-08']).toBe(1)
    expect(byDay['2031-03-09']).toBe(1)
    expect(byDay['2031-03-10']).toBe(2)
  })
})

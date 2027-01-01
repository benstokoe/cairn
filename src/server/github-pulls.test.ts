import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readPersisted, writePersisted } from './cache'
import { loadMergedPullsForRepos, type MergedPull, type RepoInfo, viewerLogin } from './github'
import {
  remainingSubrequests,
  runWithRequestScope,
  SubrequestBudgetError,
  subrequestCount,
} from './request-scope'

let dir = ''

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cairn-pulls-'))
  process.env.CAIRN_CACHE_DIR = dir
  delete process.env.CAIRN_KV
  delete process.env.CAIRN_TOKEN_KEY
})

afterEach(async () => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  delete process.env.CAIRN_CACHE_DIR
  delete process.env.CAIRN_KV
  delete process.env.CAIRN_TOKEN_KEY
  await fs.rm(dir, { recursive: true, force: true })
})

type QueryCall = { op: string; query: string; variables: Record<string, unknown> }

function jsonResponse(data: unknown): Response {
  const body = JSON.stringify({ data })
  return {
    ok: true,
    status: 200,
    json: async () => ({ data }),
    text: async () => body,
  } as unknown as Response
}

function stubGitHub(dataFor: (call: QueryCall) => unknown): QueryCall[] {
  const calls: QueryCall[] = []
  vi.stubGlobal('fetch', async (_input: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as {
      query?: string
      variables?: Record<string, unknown>
    }
    const query = String(body.query ?? '')
    const call: QueryCall = {
      op: query.match(/query\s+(\w+)/)?.[1] ?? '',
      query,
      variables: body.variables ?? {},
    }
    calls.push(call)
    return jsonResponse(dataFor(call))
  })
  return calls
}

function makeRepo(owner: string, name: string, overrides: Partial<RepoInfo> = {}): RepoInfo {
  return {
    fullName: `${owner}/${name}`,
    name,
    displayName: name,
    description: '',
    defaultBranch: 'main',
    pushedAt: '2031-03-10T00:00:00Z',
    source: 'owned',
    isPrivate: false,
    ...overrides,
  }
}

function connection(nodes: unknown[], options: { hasNext?: boolean; endCursor?: string | null } = {}) {
  return {
    pageInfo: { hasNextPage: options.hasNext ?? false, endCursor: options.endCursor ?? null },
    nodes,
  }
}

function pullNode(number: number, overrides: Record<string, unknown> = {}) {
  return {
    number,
    title: `PR ${number}`,
    url: `https://example.test/pull/${number}`,
    createdAt: '2031-03-09T10:00:00Z',
    mergedAt: '2031-03-10T10:00:00Z',
    additions: 10,
    author: { login: 'tester' },
    files: { pageInfo: { hasNextPage: false }, nodes: [{ path: 'src/a.ts', additions: 10 }] },
    ...overrides,
  }
}

function batchData(
  variables: Record<string, unknown>,
  pullsFor: (name: string, cursor: string | null) => unknown,
): Record<string, unknown> {
  const data: Record<string, unknown> = {}
  for (let index = 0; ; index++) {
    const name = variables[`name${index}`]
    if (typeof name !== 'string') break
    const cursor = (variables[`cursor${index}`] as string | null) ?? null
    data[`r${index}`] = { pullRequests: pullsFor(name, cursor) }
  }
  return data
}

function pullNumbers(lists: MergedPull[][]): number[][] {
  return lists.map((pulls) => pulls.map((pull) => pull.number))
}

describe('merged pull loading and refresh jobs', () => {
  it('batches multi-repo pages, preserves landed lines, and skips empty or unmerged repos', async () => {
    const login = 'pulls-batch-test'
    const token = 'token-batch-test'
    const alpha = makeRepo(login, 'alpha', { displayName: 'Alpha Display' })
    const beta = makeRepo(login, 'beta')
    const gamma = makeRepo(login, 'gamma')
    const delta = makeRepo(login, 'delta')
    const calls = stubGitHub((call) => {
      if (call.op !== 'MergedPullsBatch') throw new Error(`unexpected ${call.op}`)
      return batchData(call.variables, (name, cursor) => {
        if (name === 'alpha') {
          if (!cursor) {
            return connection(
              [
                pullNode(1, {
                  additions: 100,
                  files: {
                    pageInfo: { hasNextPage: true },
                    nodes: [
                      { path: 'src/a.ts', additions: 20 },
                      { path: 'yarn.lock', additions: 40 },
                    ],
                  },
                }),
              ],
              { hasNext: true, endCursor: 'a-next' },
            )
          }
          if (cursor === 'a-next') return connection([pullNode(2)])
          return connection([])
        }
        if (name === 'beta') {
          if (!cursor) return connection([pullNode(4)], { hasNext: true, endCursor: 'b-next' })
          if (cursor === 'b-next') return connection([pullNode(5)])
          return connection([])
        }
        if (name === 'gamma') return connection([])
        if (name === 'delta') return connection([pullNode(9, { mergedAt: null })])
        return connection([])
      })
    })

    const result = await runWithRequestScope(
      () => loadMergedPullsForRepos([alpha, beta, gamma, delta], token, { login }),
      { subrequestLimit: 20 },
    )

    expect(calls).toHaveLength(2)
    expect(calls[0].query).toContain('query MergedPullsBatch')
    expect(calls[0].query).toContain('r3: repository')
    expect(calls[0].variables).toMatchObject({
      owner0: login,
      name0: 'alpha',
      cursor0: null,
      owner1: login,
      name1: 'beta',
      cursor1: null,
      owner2: login,
      name2: 'gamma',
      cursor2: null,
      owner3: login,
      name3: 'delta',
      cursor3: null,
    })
    expect(calls[1].variables).toMatchObject({
      owner0: login,
      name0: 'alpha',
      cursor0: 'a-next',
      owner1: login,
      name1: 'beta',
      cursor1: 'b-next',
    })
    expect(calls[1].variables).not.toHaveProperty('owner2')
    expect(result.partial).toBe(false)
    expect(result.complete).toBe(true)
    expect(pullNumbers(result.lists)).toEqual([[1, 2], [4, 5], [], []])
    expect(result.lists[0].map((pull) => [pull.repoName, pull.landedLines])).toEqual([
      ['Alpha Display', 60],
      ['Alpha Display', 10],
    ])
    expect(result.lists[1].map((pull) => [pull.repoName, pull.landedLines])).toEqual([
      ['beta', 10],
      ['beta', 10],
    ])
  })

  it('uses the single-repo query shape and applies display names', async () => {
    const login = 'pulls-single-test'
    const repo = makeRepo(login, 'solo', { displayName: 'Solo Display' })
    const calls = stubGitHub((call) => {
      expect(call.op).toBe('MergedPulls')
      expect(call.variables).toEqual({ owner: login, name: 'solo', cursor: null })
      return {
        repository: {
          pullRequests: connection([
            pullNode(1, {
              additions: 30,
              files: {
                pageInfo: { hasNextPage: true },
                nodes: [
                  { path: 'src/s.ts', additions: 5 },
                  { path: 'yarn.lock', additions: 4 },
                ],
              },
            }),
          ]),
        },
      }
    })

    const result = await runWithRequestScope(
      () => loadMergedPullsForRepos([repo], 'token-single-test', { login }),
      { subrequestLimit: 5 },
    )

    expect(calls).toHaveLength(1)
    expect(result.complete).toBe(true)
    expect(result.lists[0]).toMatchObject([
      {
        repo: `${login}/solo`,
        repoName: 'Solo Display',
        number: 1,
        landedLines: 26,
        source: 'owned',
      },
    ])
  })

  it('merges contributed pulls and applies display names', async () => {
    const login = 'pulls-contrib-test'
    const token = 'token-contrib-test'
    const owned = makeRepo(login, 'mine')
    const contributed = makeRepo('oss', 'lib', { source: 'contributed', displayName: 'Lib Display' })
    const calls = stubGitHub((call) => {
      if (call.op === 'ContributedWork') {
        expect(call.variables.q).toBe(`is:pr is:merged author:${login} -user:${login}`)
        return {
          search: connection([
            {
              number: 11,
              title: 'External PR',
              url: 'https://example.test/pull/11',
              createdAt: '2031-03-09T10:00:00Z',
              mergedAt: '2031-03-10T10:00:00Z',
              additions: 15,
              author: { login },
              repository: {
                nameWithOwner: 'oss/lib',
                name: 'lib',
                description: '',
                pushedAt: '2031-03-10T00:00:00Z',
                isPrivate: false,
                owner: { login: 'oss' },
                defaultBranchRef: { name: 'main' },
              },
              files: {
                pageInfo: { hasNextPage: false },
                nodes: [{ path: 'src/x.ts', additions: 12 }],
              },
            },
          ]),
        }
      }
      if (call.op === 'MergedPulls') {
        return { repository: { pullRequests: connection([pullNode(1, { author: { login } })]) } }
      }
      throw new Error(`unexpected ${call.op}`)
    })

    const result = await runWithRequestScope(
      () => loadMergedPullsForRepos([owned, contributed], token, { login }),
      { subrequestLimit: 10 },
    )

    expect(calls.map((call) => call.op).sort()).toEqual(['ContributedWork', 'MergedPulls'])
    expect(pullNumbers(result.lists)).toEqual([[1], [11]])
    expect(result.lists[1][0]).toMatchObject({
      repo: 'oss/lib',
      repoName: 'Lib Display',
      number: 11,
      landedLines: 12,
      source: 'contributed',
    })
  })

  it('dedupes concurrent loads within one request scope', async () => {
    const login = 'pulls-dedupe-test'
    const token = 'token-dedupe-test'
    const repos = [makeRepo(login, 'alpha'), makeRepo(login, 'beta')]
    const calls = stubGitHub((call) => {
      expect(call.op).toBe('MergedPullsBatch')
      return batchData(call.variables, (name) => connection([pullNode(name === 'alpha' ? 1 : 2)]))
    })

    const [first, second] = await runWithRequestScope(
      () =>
        Promise.all([
          loadMergedPullsForRepos(repos, token, { login }),
          loadMergedPullsForRepos(repos, token, { login }),
        ]),
      { subrequestLimit: 10 },
    )

    expect(calls).toHaveLength(1)
    expect(pullNumbers(first.lists)).toEqual([[1], [2]])
    expect(pullNumbers(second.lists)).toEqual([[1], [2]])
  })

  it('persists partial progress across invocations and finishes on the next call', async () => {
    const login = 'pulls-partial-test'
    const token = 'token-partial-test'
    const repos = [makeRepo(login, 'alpha'), makeRepo(login, 'beta')]
    const calls = stubGitHub((call) => {
      expect(call.op).toBe('MergedPullsBatch')
      return batchData(call.variables, (name, cursor) => {
        if (!cursor) {
          return connection([pullNode(name === 'alpha' ? 1 : 4)], {
            hasNext: true,
            endCursor: `${name}-next`,
          })
        }
        if (cursor === `${name}-next`) {
          return connection([pullNode(name === 'alpha' ? 2 : 5)])
        }
        return connection([])
      })
    })

    const first = await runWithRequestScope(() => loadMergedPullsForRepos(repos, token, { login }), {
      subrequestLimit: 3,
    })

    expect(calls).toHaveLength(1)
    expect(first.partial).toBe(true)
    expect(first.complete).toBe(false)
    expect(pullNumbers(first.lists)).toEqual([[1], [4]])
    const partialBundle = await readPersisted<{
      job: { entries: { repo: RepoInfo; cursor: string | null; pulls: MergedPull[] }[] } | null
    }>(`pulls:v4:${login}`)
    expect(partialBundle?.job?.entries).toHaveLength(2)
    expect(partialBundle?.job?.entries.map((entry) => entry.cursor).sort()).toEqual([
      'alpha-next',
      'beta-next',
    ])

    const second = await runWithRequestScope(() => loadMergedPullsForRepos(repos, token, { login }), {
      subrequestLimit: 5,
    })

    expect(calls).toHaveLength(2)
    expect(second.partial).toBe(false)
    expect(second.complete).toBe(true)
    expect(pullNumbers(second.lists)).toEqual([
      [1, 2],
      [4, 5],
    ])
    expect((await readPersisted<{ job: unknown }>(`pulls:v4:${login}`))?.job).toBeNull()
  })

  it('resumes a forced refresh across invocations without losing warm data', async () => {
    const login = 'pulls-force-test'
    const token = 'token-force-test'
    const repos = [makeRepo(login, 'alpha'), makeRepo(login, 'beta')]
    let generation = 1
    const calls = stubGitHub((call) => {
      expect(call.op).toBe('MergedPullsBatch')
      return batchData(call.variables, (name, cursor) => {
        const base = name === 'alpha' ? 100 : 200
        const offset = generation === 1 ? 0 : 10
        if (!cursor) {
          return connection([pullNode(base + offset + 1)], {
            hasNext: true,
            endCursor: `${name}-next`,
          })
        }
        if (cursor === `${name}-next`) return connection([pullNode(base + offset + 2)])
        return connection([])
      })
    })
    let now = 1_900_000_000_000
    const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => now)
    try {
      const warm = await runWithRequestScope(() => loadMergedPullsForRepos(repos, token, { login }), {
        subrequestLimit: 10,
      })
      expect(warm.complete).toBe(true)
      expect(pullNumbers(warm.lists)).toEqual([
        [101, 102],
        [201, 202],
      ])

      generation = 2
      now += 1000
      const partial = await runWithRequestScope(
        () => loadMergedPullsForRepos(repos, token, { login, forceRefresh: true }),
        { subrequestLimit: 3 },
      )
      expect(calls).toHaveLength(3)
      expect(partial.partial).toBe(false)
      expect(partial.complete).toBe(false)
      expect(pullNumbers(partial.lists)).toEqual([
        [101, 102],
        [201, 202],
      ])
      const forcedBundle = await readPersisted<{
        job: { force: boolean; entries: unknown[] } | null
      }>(`pulls:v4:${login}`)
      expect(forcedBundle?.job?.force).toBe(true)
      expect(forcedBundle?.job?.entries).toHaveLength(2)

      now += 1000
      const refreshed = await runWithRequestScope(
        () => loadMergedPullsForRepos(repos, token, { login, forceRefresh: true }),
        { subrequestLimit: 5 },
      )
      expect(calls).toHaveLength(4)
      expect(refreshed.partial).toBe(false)
      expect(refreshed.complete).toBe(true)
      expect(pullNumbers(refreshed.lists)).toEqual([
        [111, 112],
        [211, 212],
      ])
      expect((await readPersisted<{ job: unknown }>(`pulls:v4:${login}`))?.job).toBeNull()
    } finally {
      nowSpy.mockRestore()
    }
  })

  it('advances stale background refreshes in bounded batches and resumes later', async () => {
    const login = 'pulls-background-test'
    const token = 'token-background-test'
    const repos = Array.from({ length: 40 }, (_, index) => makeRepo(login, `repo-${index}`))
    const initialNow = Date.now()
    await writePersisted(
      `pulls:v4:${login}`,
      {
        repos: Object.fromEntries(
          repos.map((repo) => [
            repo.fullName.toLowerCase(),
            { fetchedAt: initialNow - 10 * 60 * 1000, pulls: [] as MergedPull[] },
          ]),
        ),
        job: null,
      },
      24 * 60 * 60 * 1000,
    )
    let fetchCalls = 0
    stubGitHub((call) => {
      fetchCalls += 1
      if (call.op !== 'MergedPullsBatch') throw new Error(`unexpected ${call.op}`)
      return batchData(call.variables, (name) => connection([pullNode(Number(name.split('-')[1]) + 1)]))
    })

    const scheduled: Promise<unknown>[] = []
    const first = await runWithRequestScope(() => loadMergedPullsForRepos(repos, token, { login }), {
      subrequestLimit: 44,
      waitUntil: (promise) => scheduled.push(promise),
    })
    expect(first.partial).toBe(false)
    expect(first.complete).toBe(false)
    expect(scheduled).toHaveLength(1)
    await Promise.allSettled(scheduled)

    expect(fetchCalls).toBe(8)
    const afterFirst = await readPersisted<{
      repos: Record<string, { pulls: MergedPull[] }>
      job: { entries: unknown[] } | null
    }>(`pulls:v4:${login}`)
    expect(afterFirst?.job?.entries).toHaveLength(8)
    expect(Object.keys(afterFirst?.repos ?? {})).toHaveLength(40)
    expect(Object.values(afterFirst?.repos ?? {}).filter((repo) => repo.pulls.length === 1)).toHaveLength(32)

    scheduled.length = 0
    const second = await runWithRequestScope(() => loadMergedPullsForRepos(repos, token, { login }), {
      subrequestLimit: 44,
      waitUntil: (promise) => scheduled.push(promise),
    })
    expect(second.partial).toBe(false)
    expect(second.complete).toBe(false)
    expect(scheduled).toHaveLength(1)
    await Promise.allSettled(scheduled)

    expect(fetchCalls).toBe(10)
    const afterSecond = await readPersisted<{
      repos: Record<string, { pulls: MergedPull[] }>
      job: unknown
    }>(`pulls:v4:${login}`)
    expect(afterSecond?.job).toBeNull()
    expect(Object.values(afterSecond?.repos ?? {}).filter((repo) => repo.pulls.length === 1)).toHaveLength(40)
  })

  it('throws before fetching when GitHub calls exhaust the request budget', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await expect(
      runWithRequestScope(() => viewerLogin('budget-token-exhausted'), { subrequestLimit: 0 }),
    ).rejects.toThrow(SubrequestBudgetError)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('reserves one subrequest for a GitHub viewer query', async () => {
    const calls = stubGitHub((call) => {
      expect(call.op).toBe('Viewer')
      return { viewer: { login: 'BudgetViewer' } }
    })
    const result = await runWithRequestScope(
      async () => ({
        login: await viewerLogin('budget-token-count'),
        used: subrequestCount(),
        remaining: remainingSubrequests(),
      }),
      { subrequestLimit: 2 },
    )
    expect(calls).toHaveLength(1)
    expect(result).toEqual({ login: 'BudgetViewer', used: 1, remaining: 1 })
  })
})

import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { writePersisted } from './cache'
import { refreshSnapshot } from './cron'
import { clearDashboardMemo, type DashboardData, type PrSummary, readSnapshot } from './dashboard'
import { recordGitHubToken } from './github-token'
import { runWithRequestScope } from './request-scope'

let dir = ''
const originalFetch = globalThis.fetch
const originalLog = console.log
const originalWarn = console.warn
const originalError = console.error
let logs: string[] = []
let requests: { query: string; auth: string | null }[] = []

function stalePull(): PrSummary {
  return {
    repo: 'benstokoe/cairn',
    repoName: 'cairn',
    number: 1,
    title: 'Stale PR',
    url: 'https://github.com/benstokoe/cairn/pull/1',
    mergedAt: '2026-12-30T10:00:00Z',
    author: 'benstokoe',
    landedLines: 3,
  }
}

function installFetchMock(now: Date, options: { status?: number; body?: string } = {}): void {
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    const body = init?.body ? (JSON.parse(String(init.body)) as { query: string }) : { query: '' }
    const headers = new Headers(init?.headers)
    requests.push({ query: body.query, auth: headers.get('authorization') })
    if (options.status) {
      return new Response(options.body ?? 'error', { status: options.status })
    }
    if (body.query.includes('OwnedRepos')) {
      return Response.json({
        data: {
          viewer: {
            repositories: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [
                {
                  nameWithOwner: 'benstokoe/cairn',
                  name: 'cairn',
                  description: 'Cairn dashboard',
                  pushedAt: now.toISOString(),
                  owner: { login: 'benstokoe' },
                  defaultBranchRef: { name: 'main' },
                },
              ],
            },
          },
        },
      })
    }
    if (body.query.includes('MergedPulls')) {
      return Response.json({
        data: {
          repository: {
            pullRequests: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [
                {
                  number: 42,
                  title: 'Fresh PR',
                  url: 'https://github.com/benstokoe/cairn/pull/42',
                  mergedAt: new Date(now.getTime() - 60 * 60 * 1000).toISOString(),
                  additions: 12,
                  author: { login: 'benstokoe' },
                  files: { pageInfo: { hasNextPage: false }, nodes: [] },
                },
              ],
            },
          },
        },
      })
    }
    if (body.query.includes('Viewer')) {
      return Response.json({ data: { viewer: { login: 'benstokoe' } } })
    }
    return Response.json({ data: { repository: null } })
  }) as typeof fetch
}

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cairn-cron-'))
  process.env.CAIRN_CACHE_DIR = dir
  delete process.env.CAIRN_KV
  clearDashboardMemo()
  logs = []
  requests = []
  console.log = (...args: unknown[]) => logs.push(args.join(' '))
  console.warn = (...args: unknown[]) => logs.push(args.join(' '))
  console.error = (...args: unknown[]) => logs.push(args.join(' '))
})

afterEach(async () => {
  globalThis.fetch = originalFetch
  console.log = originalLog
  console.warn = originalWarn
  console.error = originalError
  delete process.env.CAIRN_CACHE_DIR
  await fs.rm(dir, { recursive: true, force: true })
})

describe('nightly snapshot refresh', () => {
  it('rebuilds the snapshot from the stored token and forces fresh GitHub reads', async () => {
    const now = new Date('2026-12-31T03:00:00Z')
    installFetchMock(now)
    await recordGitHubToken('gho_cron_test_token')
    await writePersisted(
      'repos:benstokoe',
      [
        {
          fullName: 'benstokoe/cairn',
          name: 'cairn',
          displayName: 'cairn',
          description: '',
          defaultBranch: 'main',
          pushedAt: now.toISOString(),
        },
      ],
      24 * 60 * 60 * 1000,
    )
    await writePersisted('pulls:benstokoe/cairn', [stalePull()], 24 * 60 * 60 * 1000)

    const scheduled: Promise<unknown>[] = []
    const result = await runWithRequestScope(() => refreshSnapshot(now), {
      waitUntil: (promise) => scheduled.push(promise),
    })
    await Promise.allSettled(scheduled)

    expect(result.refreshed).toBe(true)
    if (result.refreshed) {
      expect(result.today).toBe('2026-12-31')
      expect(Number.isNaN(Date.parse(result.generatedAt))).toBe(false)
    }
    expect(requests.length).toBeGreaterThan(0)
    expect(requests.every((request) => request.auth === 'Bearer gho_cron_test_token')).toBe(true)

    const snapshot = await readSnapshot()
    expect(snapshot?.today).toBe('2026-12-31')
    const todayPrs = snapshot?.days.flatMap((day) => day.prs) ?? []
    expect(todayPrs.map((pr) => pr.title)).toContain('Fresh PR')
    expect(todayPrs.map((pr) => pr.title)).not.toContain('Stale PR')
    expect(logs.join('\n')).not.toContain('gho_cron_test_token')
  })

  it('skips cleanly when no GitHub token has been stored yet', async () => {
    let fetched = false
    globalThis.fetch = (async () => {
      fetched = true
      return Response.json({})
    }) as typeof fetch

    const result = await refreshSnapshot(new Date('2026-12-31T03:00:00Z'))

    expect(result).toEqual({ refreshed: false, reason: 'no-token' })
    expect(fetched).toBe(false)
    expect(logs.join('\n')).toContain('sign in once')
  })

  it('keeps the previous snapshot warm and redacts the token when GitHub fails', async () => {
    const token = 'gho_leak_check_token'
    await recordGitHubToken(token)
    const previous = { today: '2026-12-30', generatedAt: '2026-12-30T03:00:00.000Z' } as DashboardData
    await writePersisted('dashboard-snapshot', previous, 2 * 24 * 60 * 60 * 1000)
    clearDashboardMemo()
    installFetchMock(new Date('2026-12-31T03:00:00Z'), {
      status: 401,
      body: `token ${token} rejected`,
    })

    const result = await refreshSnapshot(new Date('2026-12-31T03:00:00Z'))

    expect(result.refreshed).toBe(false)
    if (!result.refreshed) {
      expect(result.reason).toBe('failed')
      expect(result.error).not.toContain(token)
      expect(result.error).toContain('[redacted]')
    }
    expect(logs.join('\n')).not.toContain(token)
    expect(logs.join('\n')).toContain('nightly snapshot refresh failed')
    const snapshot = await readSnapshot()
    expect(snapshot?.today).toBe('2026-12-30')
  })
})

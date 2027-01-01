import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { RepoSource } from '~/lib/domain'
import type { SlackMessage } from '~/lib/slack'
import { DEFAULT_STREAK_CONFIG } from '~/lib/streak'
import type { DashboardData, DaySummary, PrSummary } from './dashboard'
import { readSlackSettingsView, runSlackDigests, saveSlackSettings } from './slack'
import { readSlackConfigFor, readSlackLastSentFor, writeSlackConfig } from './slack-store'
import { saveGitHubToken } from './token-store'

const WEBHOOK = 'https://hooks.slack.com/services/T00000000/B00000000/SECRETSECRET1234'
const OTHER_WEBHOOK = 'https://hooks.slack.com/services/T00000001/B00000001/OTHERSECRET1234'
const NOW = new Date('2026-12-31T08:00:00.000Z')

let dir = ''

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cairn-slack-multi-'))
  process.env.CAIRN_CACHE_DIR = dir
  process.env.SESSION_SECRET = 'slack-multi-secret'
  delete process.env.CAIRN_KV
  delete process.env.CAIRN_TOKEN_KEY
})

afterEach(async () => {
  delete process.env.CAIRN_CACHE_DIR
  delete process.env.SESSION_SECRET
  await fs.rm(dir, { recursive: true, force: true })
})

function pr(overrides: Partial<PrSummary> = {}): PrSummary {
  return {
    repo: 'org/repo',
    repoName: 'repo',
    number: 42,
    title: 'Fix digest',
    url: 'https://github.com/org/repo/pull/42',
    mergedAt: '2026-12-30T12:00:00.000Z',
    author: 'alice',
    landedLines: 120,
    source: 'owned',
    ...overrides,
  }
}

function dashboard(): DashboardData {
  const prs = [pr()]
  const repos: { repo: string; repoName: string; landedLines: number; source?: RepoSource }[] = [
    { repo: 'org/repo', repoName: 'repo', landedLines: 120 },
  ]
  const day: DaySummary = {
    day: '2026-12-30',
    landedWork: prs.length,
    landedLines: 120,
    repos: repos.map((repo) => ({
      ...repo,
      source: repo.source ?? 'owned',
      landedWork: 1,
    })),
    prs,
  }
  return {
    generatedAt: '2026-12-31T03:00:00.000Z',
    today: '2026-12-31',
    gridStart: '2026-10-05',
    timeZone: DEFAULT_STREAK_CONFIG.timeZone,
    timeZoneLabel: 'London',
    streakConfig: DEFAULT_STREAK_CONFIG,
    days: [day],
    weeks: [],
    todaySummary: { day: '2026-12-31', landedWork: 0, landedLines: 0, repos: [], prs: [] },
    streak: 1,
    weekSoFar: { days: [], landedWork: 1, landedLines: 120 },
    repoTotals: [],
    overall: { landedWork: 1, landedLines: 120 },
    trackedRepos: ['org/repo'],
    publicRepos: [],
    goal: { target: 20, landedWork: 1 },
    repoGoals: [],
  }
}

describe('multi-login Slack digests', () => {
  it('saves settings separately per login', async () => {
    await saveSlackSettings({ webhookUrl: WEBHOOK, frequency: 'daily', enabled: true }, NOW, 'alice')
    await saveSlackSettings({ webhookUrl: OTHER_WEBHOOK, frequency: 'weekly', enabled: false }, NOW, 'BOB')
    const alice = await readSlackSettingsView('alice')
    const bob = await readSlackSettingsView('bob')
    expect(alice).toMatchObject({ configured: true, frequency: 'daily', enabled: true })
    expect(bob).toMatchObject({ configured: true, frequency: 'weekly', enabled: false })
    expect((await readSlackConfigFor('alice'))?.webhookUrl).toBe(WEBHOOK)
    expect((await readSlackConfigFor('bob'))?.webhookUrl).toBe(OTHER_WEBHOOK)
  })

  it('sends each login digest with its own token and last-sent marker', async () => {
    await saveGitHubToken('alice', 'token-alice')
    await saveGitHubToken('bob', 'token-bob')
    await saveSlackSettings({ webhookUrl: WEBHOOK, frequency: 'daily', enabled: true }, NOW, 'alice')
    await saveSlackSettings({ webhookUrl: OTHER_WEBHOOK, frequency: 'daily', enabled: true }, NOW, 'bob')
    const loadedTokens: string[] = []
    const posts: { url: string; message: SlackMessage }[] = []
    const results = await runSlackDigests(NOW, {
      baseUrl: 'https://cairn.example',
      loadData: async (token) => {
        loadedTokens.push(token)
        return dashboard()
      },
      post: async (url, message) => {
        posts.push({ url, message })
      },
      log: () => {},
      warn: () => {},
    })
    expect(results).toHaveLength(2)
    expect(results.map((entry) => entry.login).sort()).toEqual(['alice', 'bob'])
    expect(results.every((entry) => entry.result.sent)).toBe(true)
    expect(loadedTokens.sort()).toEqual(['token-alice', 'token-bob'])
    expect(posts.map((entry) => entry.url).sort()).toEqual([WEBHOOK, OTHER_WEBHOOK].sort())
    expect(await readSlackLastSentFor('alice')).toMatchObject({ marker: 'daily:2026-12-30' })
    expect(await readSlackLastSentFor('bob')).toMatchObject({ marker: 'daily:2026-12-30' })
    const second = await runSlackDigests(NOW, {
      loadData: async () => {
        throw new Error('should not load data for already-sent digests')
      },
      post: async () => {},
      log: () => {},
      warn: () => {},
    })
    expect(second.every((entry) => !entry.result.sent && entry.result.reason === 'already-sent')).toBe(true)
  })

  it('isolates a login failure and redacts its stored token', async () => {
    await saveGitHubToken('alice', 'token-alice')
    await saveGitHubToken('bad', 'secret-bad-token')
    await saveSlackSettings({ webhookUrl: WEBHOOK, frequency: 'daily', enabled: true }, NOW, 'alice')
    await saveSlackSettings({ webhookUrl: OTHER_WEBHOOK, frequency: 'daily', enabled: true }, NOW, 'bad')
    const warnings: string[] = []
    const results = await runSlackDigests(NOW, {
      baseUrl: 'https://cairn.example',
      loadData: async (token) => {
        if (token === 'secret-bad-token') throw new Error('upstream rejected secret-bad-token')
        return dashboard()
      },
      post: async () => {},
      log: () => {},
      warn: (line) => warnings.push(line),
    })
    const alice = results.find((entry) => entry.login === 'alice')
    const bad = results.find((entry) => entry.login === 'bad')
    expect(alice?.result).toMatchObject({ sent: true })
    expect(bad?.result).toMatchObject({ sent: false, reason: 'failed' })
    if (bad?.result.sent === false) {
      expect(bad.result.error).toContain('[redacted]')
      expect(bad.result.error).not.toContain('secret-bad-token')
    }
    expect(warnings.join('\n')).not.toContain('secret-bad-token')
  })

  it('redacts tokens when a worker fails before the digest try block', async () => {
    const results = await runSlackDigests(NOW, {
      logins: ['alice'],
      readConfig: async () => {
        throw new Error('config read failed for token-alice')
      },
      storedToken: async () => 'token-alice',
      log: () => {},
      warn: () => {},
    })
    expect(results[0]?.result).toMatchObject({ sent: false, reason: 'failed' })
    if (results[0]?.result.sent === false) {
      expect(results[0].result.error).toContain('[redacted]')
      expect(results[0].result.error).not.toContain('token-alice')
    }
  })

  it('migrates a legacy Slack config only when there is exactly one login', async () => {
    await writeSlackConfig({
      webhookUrl: WEBHOOK,
      frequency: 'daily',
      enabled: true,
      updatedAt: '2026-12-30T00:00:00.000Z',
    })
    await saveGitHubToken('alice', 'token-alice')
    const posted: string[] = []
    const results = await runSlackDigests(NOW, {
      baseUrl: 'https://cairn.example',
      loadData: async () => dashboard(),
      post: async (url) => {
        posted.push(url)
      },
      log: () => {},
      warn: () => {},
    })
    expect(results).toEqual([{ login: 'alice', result: expect.objectContaining({ sent: true }) }])
    expect(posted).toEqual([WEBHOOK])
    expect((await readSlackConfigFor('alice'))?.webhookUrl).toBe(WEBHOOK)
  })
})

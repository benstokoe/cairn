import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { RepoSource } from '~/lib/domain'
import type { SlackMessage } from '~/lib/slack'
import { DEFAULT_STREAK_CONFIG } from '~/lib/streak'
import type { DashboardData, DaySummary, PrSummary } from './dashboard'
import {
  buildSlackDigestInput,
  isSlackScheduledDay,
  readSlackSettingsView,
  runSlackDigest,
  type SlackDigestDeps,
  saveSlackSettings,
  sendSlackTestMessage,
  slackMarkerFor,
} from './slack'
import { readSlackConfig, type SlackConfig, writeSlackConfig, writeSlackLastSent } from './slack-store'

const WEBHOOK = 'https://hooks.slack.com/services/T00000000/B00000000/SECRETSECRET1234'
const DAILY_NOW = new Date('2026-12-31T08:00:00.000Z')
const MONDAY_NOW = new Date('2027-01-04T08:00:00.000Z')
const THURSDAY_NOW = new Date('2026-12-31T08:00:00.000Z')

let dir = ''

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cairn-slack-'))
  process.env.CAIRN_CACHE_DIR = dir
})

afterEach(async () => {
  delete process.env.CAIRN_CACHE_DIR
  await fs.rm(dir, { recursive: true, force: true })
})

function pr(overrides: Partial<PrSummary> = {}): PrSummary {
  return {
    repo: 'benstokoe/cairn',
    repoName: 'cairn',
    number: 42,
    title: 'Fix digest',
    url: 'https://github.com/benstokoe/cairn/pull/42',
    mergedAt: '2026-12-30T12:00:00.000Z',
    author: 'benstokoe',
    landedLines: 120,
    source: 'owned',
    ...overrides,
  }
}

function day(
  name: string,
  prs: PrSummary[],
  repos: { repo: string; repoName: string; landedLines: number; source?: RepoSource }[] = [],
): DaySummary {
  return {
    day: name,
    landedWork: prs.length,
    landedLines: prs.reduce((sum, entry) => sum + entry.landedLines, 0),
    repos: repos.map((repo) => ({
      ...repo,
      source: repo.source ?? 'owned',
      landedWork: prs.filter((entry) => entry.repo === repo.repo).length,
    })),
    prs,
  }
}

function fixture(): DashboardData {
  const days: DaySummary[] = [
    day(
      '2026-12-27',
      [pr({ repo: 'benstokoe/cairn', number: 9, landedLines: 999, title: 'Old PR' })],
      [{ repo: 'benstokoe/cairn', repoName: 'cairn', landedLines: 999 }],
    ),
    day(
      '2026-12-28',
      [pr({ number: 1, landedLines: 100, title: 'First' })],
      [{ repo: 'benstokoe/cairn', repoName: 'cairn', landedLines: 100 }],
    ),
    day(
      '2026-12-29',
      [
        pr({ number: 2, landedLines: 50, title: 'Cairn two' }),
        pr({ repo: 'benstokoe/ios', repoName: 'ios', number: 3, landedLines: 200, title: 'iOS three' }),
      ],
      [
        { repo: 'benstokoe/cairn', repoName: 'cairn', landedLines: 50 },
        { repo: 'benstokoe/ios', repoName: 'ios', landedLines: 200 },
      ],
    ),
    day(
      '2026-12-30',
      [pr({ number: 42, landedLines: 120, title: 'Yesterday PR' })],
      [{ repo: 'benstokoe/cairn', repoName: 'cairn', landedLines: 120 }],
    ),
    day(
      '2026-12-31',
      [pr({ number: 4, landedLines: 70, title: 'Today PR' })],
      [{ repo: 'benstokoe/cairn', repoName: 'cairn', landedLines: 70 }],
    ),
    day(
      '2027-01-02',
      [
        pr({ number: 5, landedLines: 300, title: 'New year cairn' }),
        pr({ repo: 'benstokoe/ios', repoName: 'ios', number: 6, landedLines: 120, title: 'New year iOS' }),
      ],
      [
        { repo: 'benstokoe/cairn', repoName: 'cairn', landedLines: 300 },
        { repo: 'benstokoe/ios', repoName: 'ios', landedLines: 120 },
      ],
    ),
  ]
  const zeroDay: DaySummary = {
    day: '2026-12-31',
    landedWork: 0,
    landedLines: 0,
    repos: [],
    prs: [],
  }
  return {
    generatedAt: '2026-12-31T08:00:00.000Z',
    today: '2026-12-31',
    gridStart: '2026-10-05',
    timeZone: DEFAULT_STREAK_CONFIG.timeZone,
    timeZoneLabel: 'London',
    streakConfig: DEFAULT_STREAK_CONFIG,
    days,
    weeks: [],
    todaySummary: zeroDay,
    streak: 4,
    weekSoFar: { days: [], landedWork: 1, landedLines: 70 },
    repoTotals: [],
    overall: { landedWork: 8, landedLines: 1839 },
    trackedRepos: ['benstokoe/cairn', 'benstokoe/ios'],
    publicRepos: [],
    goal: { target: 20, landedWork: 3 },
    repoGoals: [
      {
        repo: 'benstokoe/cairn',
        repoName: 'cairn',
        displayName: 'Cairn',
        goal: { metric: 'prs', period: 'week', target: 2 },
        current: 99,
        periodStart: '2026-12-28',
        periodEnd: '2027-01-03',
      },
      {
        repo: 'benstokoe/ios',
        repoName: 'ios',
        displayName: 'iOS',
        goal: { metric: 'lines', period: 'month', target: 100 },
        current: 99,
        periodStart: '2027-01-01',
        periodEnd: '2027-01-31',
      },
    ],
  }
}

function config(overrides: Partial<SlackConfig> = {}): SlackConfig {
  return {
    webhookUrl: WEBHOOK,
    frequency: 'daily',
    enabled: true,
    updatedAt: '2026-12-30T00:00:00.000Z',
    ...overrides,
  }
}

function deps(overrides: Partial<SlackDigestDeps> & { cfg?: SlackConfig | null } = {}) {
  const posts: { url: string; message: SlackMessage }[] = []
  const markers: unknown[] = []
  const logs: string[] = []
  const warnings: string[] = []
  let lastSent: { marker: string; period: 'daily' | 'weekly'; sentAt: string } | null = null
  let failNext: Error | null = null
  const base: SlackDigestDeps = {
    readConfig: async () => (overrides.cfg === undefined ? config() : overrides.cfg),
    readLastSent: async () => lastSent,
    writeLastSent: async (entry) => {
      lastSent = entry
      markers.push(entry)
    },
    storedToken: async () => 'gho_test',
    loadData: async () => fixture(),
    post: async (url, message) => {
      posts.push({ url, message })
      if (failNext) {
        const error = failNext
        failNext = null
        throw error
      }
    },
    baseUrl: 'https://cairn.example/',
    log: (line) => logs.push(line),
    warn: (line) => warnings.push(line),
    ...overrides,
  }
  return {
    deps: base,
    posts,
    markers,
    logs,
    warnings,
    setLastSent: (value: typeof lastSent) => {
      lastSent = value
    },
    failNextPost: (error: Error) => {
      failNext = error
    },
  }
}

describe('slack scheduling helpers', () => {
  it('uses yesterday for daily and last full Mon-Sun week for weekly markers', () => {
    expect(slackMarkerFor('daily', '2026-12-31')).toBe('daily:2026-12-30')
    expect(slackMarkerFor('weekly', '2027-01-04')).toBe('weekly:2026-12-28')
    expect(slackMarkerFor('weekly', '2027-01-03')).toBe('weekly:2026-12-21')
  })

  it('only posts weekly digests on Mondays', () => {
    expect(isSlackScheduledDay('daily', '2026-12-31')).toBe(true)
    expect(isSlackScheduledDay('weekly', '2027-01-04')).toBe(true)
    expect(isSlackScheduledDay('weekly', '2026-12-31')).toBe(false)
  })
})

describe('buildSlackDigestInput', () => {
  it('builds a daily digest from yesterday', () => {
    const input = buildSlackDigestInput(fixture(), 'daily', DAILY_NOW, 'https://cairn.example/')
    expect(input).toMatchObject({
      frequency: 'daily',
      periodStart: '2026-12-30',
      periodEnd: '2026-12-30',
      landedWork: 1,
      landedLines: 120,
      streak: 4,
      bestDay: null,
      weeklyGoal: { target: 20, landedWork: 3 },
      dashboardUrl: 'https://cairn.example/',
      digestUrl: 'https://cairn.example/digest',
    })
    expect(input.prs.map((entry) => entry.number)).toEqual([42])
    expect(input.repos).toMatchObject([{ repoName: 'cairn', landedWork: 1, landedLines: 120 }])
    expect(input.repoGoals.map((goal) => goal.copy)).toEqual(['99 of 2 PRs · met', '99 of 100 lines'])
  })

  it('returns an empty daily digest when yesterday has no summary', () => {
    const input = buildSlackDigestInput(
      fixture(),
      'daily',
      new Date('2026-12-26T08:00:00.000Z'),
      'https://cairn.example',
    )
    expect(input).toMatchObject({
      periodStart: '2026-12-25',
      landedWork: 0,
      landedLines: 0,
      repos: [],
      prs: [],
      dashboardUrl: 'https://cairn.example/',
    })
  })

  it('builds a weekly digest from the last full Mon-Sun week', () => {
    const input = buildSlackDigestInput(fixture(), 'weekly', MONDAY_NOW, 'https://cairn.example')
    expect(input).toMatchObject({
      frequency: 'weekly',
      periodStart: '2026-12-28',
      periodEnd: '2027-01-03',
      landedWork: 7,
      landedLines: 960,
      streak: 4,
      bestDay: { day: '2027-01-02', landedWork: 2, landedLines: 420 },
      weeklyGoal: { target: 20, landedWork: 7 },
    })
    expect(input.prs.map((entry) => entry.number)).toEqual([5, 3, 42, 6, 1, 4, 2])
    expect(input.prs.some((entry) => entry.title === 'Old PR')).toBe(false)
    expect(input.repos).toEqual([
      { repoName: 'cairn', landedWork: 5, landedLines: 640 },
      { repoName: 'ios', landedWork: 2, landedLines: 320 },
    ])
    expect(input.repoGoals).toEqual([
      { displayName: 'Cairn', periodLabel: 'week', copy: '5 of 2 PRs · met', met: true },
      { displayName: 'iOS', periodLabel: 'month', copy: '120 of 100 lines · met', met: true },
    ])
  })

  it('marks test input and derives the base URL without a trailing slash', () => {
    const input = buildSlackDigestInput(fixture(), 'daily', DAILY_NOW, 'https://cairn.example/', true)
    expect(input.test).toBe(true)
    expect(input.dashboardUrl).toBe('https://cairn.example/')
  })
})

describe('runSlackDigest', () => {
  it('posts once and skips a repeat run for the same day', async () => {
    const h = deps()
    const first = await runSlackDigest(DAILY_NOW, h.deps)
    expect(first).toEqual({
      sent: true,
      marker: 'daily:2026-12-30',
      period: 'daily',
      sentAt: DAILY_NOW.toISOString(),
    })
    expect(h.posts).toHaveLength(1)
    expect(h.posts[0]?.url).toBe(WEBHOOK)
    expect(h.posts[0]?.message.blocks[0]).toMatchObject({
      text: { text: 'Cairn daily digest' },
    })
    expect(JSON.stringify(h.posts[0]?.message.blocks)).toContain('Yesterday PR')
    expect(h.markers).toEqual([
      { marker: 'daily:2026-12-30', period: 'daily', sentAt: DAILY_NOW.toISOString() },
    ])
    expect(h.logs).toEqual(['cairn: slack digest daily:2026-12-30 sent'])

    const second = await runSlackDigest(DAILY_NOW, h.deps)
    expect(second).toEqual({ sent: false, reason: 'already-sent', marker: 'daily:2026-12-30' })
    expect(h.posts).toHaveLength(1)
    expect(h.markers).toHaveLength(1)
    expect(h.logs).toContain('cairn: slack digest daily:2026-12-30 already sent')
  })

  it('posts again on a new day and moves the marker', async () => {
    const h = deps()
    h.setLastSent({ marker: 'daily:2026-12-29', period: 'daily', sentAt: '2026-12-30T08:00:00.000Z' })
    const run = await runSlackDigest(DAILY_NOW, h.deps)
    expect(run.sent).toBe(true)
    expect(h.markers).toEqual([
      { marker: 'daily:2026-12-30', period: 'daily', sentAt: DAILY_NOW.toISOString() },
    ])
  })

  it('does not write a marker when the post fails, redacts the webhook and retries', async () => {
    const h = deps()
    h.failNextPost(new Error(`POST ${WEBHOOK} returned 500`))
    const failed = await runSlackDigest(DAILY_NOW, h.deps)
    expect(failed.sent).toBe(false)
    if (!failed.sent) {
      expect(failed.reason).toBe('failed')
      expect(failed.marker).toBe('daily:2026-12-30')
      expect(failed.error).toBe('POST https://hooks.slack.com/…1234 returned 500')
    }
    expect(h.markers).toHaveLength(0)
    expect(h.warnings).toEqual([
      'cairn: slack digest daily:2026-12-30 failed: POST https://hooks.slack.com/…1234 returned 500',
    ])
    expect([...h.logs, ...h.warnings, JSON.stringify(failed)].join('\n')).not.toContain('SECRETSECRET')

    const retried = await runSlackDigest(DAILY_NOW, h.deps)
    expect(retried.sent).toBe(true)
    expect(h.markers).toHaveLength(1)
    expect(h.posts).toHaveLength(2)
  })

  it('skips a weekly digest on a non-Monday and sends on Monday', async () => {
    const h = deps({ cfg: config({ frequency: 'weekly' }) })
    const skipped = await runSlackDigest(THURSDAY_NOW, h.deps)
    expect(skipped).toEqual({
      sent: false,
      reason: 'not-scheduled-day',
      marker: 'weekly:2026-12-21',
    })
    expect(h.posts).toHaveLength(0)
    expect(h.markers).toHaveLength(0)

    const sent = await runSlackDigest(MONDAY_NOW, h.deps)
    expect(sent.sent).toBe(true)
    if (sent.sent) expect(sent.marker).toBe('weekly:2026-12-28')
    expect(h.posts).toHaveLength(1)
    expect(h.posts[0]?.message.blocks[0]).toMatchObject({
      text: { text: 'Cairn weekly digest' },
    })
    expect(JSON.stringify(h.posts[0]?.message.blocks)).toContain('New year cairn')
    expect(JSON.stringify(h.posts[0]?.message.blocks)).not.toContain('Old PR')
  })

  it('does nothing when disabled or unconfigured', async () => {
    const disabled = deps({ cfg: config({ enabled: false }) })
    expect(await runSlackDigest(DAILY_NOW, disabled.deps)).toEqual({ sent: false, reason: 'disabled' })
    expect(disabled.posts).toHaveLength(0)

    const missing = deps({ cfg: null })
    expect(await runSlackDigest(DAILY_NOW, missing.deps)).toEqual({ sent: false, reason: 'disabled' })
    expect(missing.posts).toHaveLength(0)
  })

  it('skips with a warning when no GitHub token is stored', async () => {
    const h = deps({ storedToken: async () => null })
    const run = await runSlackDigest(DAILY_NOW, h.deps)
    expect(run).toEqual({ sent: false, reason: 'no-token', marker: 'daily:2026-12-30' })
    expect(h.posts).toHaveLength(0)
    expect(h.markers).toHaveLength(0)
    expect(h.warnings).toEqual([
      'cairn: slack digest skipped — no stored GitHub token. Sign in once to record one.',
    ])
  })

  it('passes baseUrl through and redacts errors thrown while loading data', async () => {
    const h = deps({
      loadData: async () => {
        throw new Error(`could not load using ${WEBHOOK}`)
      },
    })
    const run = await runSlackDigest(DAILY_NOW, h.deps)
    expect(run).toMatchObject({
      sent: false,
      reason: 'failed',
      error: 'could not load using https://hooks.slack.com/…1234',
    })
    expect(h.posts).toHaveLength(0)
  })
})

describe('slack settings storage', () => {
  it('saves a valid webhook and only returns a masked hint', async () => {
    const view = await saveSlackSettings(
      { webhookUrl: ` ${WEBHOOK}/ `, frequency: 'weekly', enabled: true },
      new Date('2026-12-30T10:00:00.000Z'),
    )
    expect(view).toEqual({
      configured: true,
      frequency: 'weekly',
      enabled: true,
      webhookHint: 'https://hooks.slack.com/…1234',
      lastSentAt: null,
      lastSentPeriod: null,
      lastSentMarker: null,
    })
    expect(JSON.stringify(view)).not.toContain('SECRETSECRET')
    expect(JSON.stringify(view)).not.toContain(WEBHOOK)
    const stored = await readSlackConfig()
    expect(stored).toEqual({
      webhookUrl: WEBHOOK,
      frequency: 'weekly',
      enabled: true,
      updatedAt: '2026-12-30T10:00:00.000Z',
    })
    const raw = await fs.readFile(path.join(dir, 'slack-config.json'), 'utf8')
    expect(JSON.parse(raw).webhookUrl).toBe(WEBHOOK)
    const mode = (await fs.stat(path.join(dir, 'slack-config.json'))).mode & 0o777
    expect(mode).toBe(0o600)
  })

  it('keeps the existing webhook when the field is left blank', async () => {
    await saveSlackSettings({ webhookUrl: WEBHOOK, frequency: 'daily', enabled: true })
    const view = await saveSlackSettings({ webhookUrl: '   ', frequency: 'daily', enabled: false })
    expect(view).toMatchObject({
      configured: true,
      enabled: false,
      webhookHint: 'https://hooks.slack.com/…1234',
    })
    expect((await readSlackConfig())?.webhookUrl).toBe(WEBHOOK)
  })

  it('rejects an invalid webhook and requires a webhook on first save', async () => {
    await expect(
      saveSlackSettings({ webhookUrl: 'https://example.com/hook', frequency: 'daily', enabled: true }),
    ).rejects.toThrow(
      'That does not look like a Slack incoming webhook URL. It starts with https://hooks.slack.com/services/.',
    )
    await expect(saveSlackSettings({ webhookUrl: '', frequency: 'daily', enabled: true })).rejects.toThrow(
      'Paste a Slack incoming webhook URL to save the digest.',
    )
    expect(await readSlackConfig()).toBeNull()
  })

  it('shows defaults before a webhook is saved and last-sent details afterwards', async () => {
    expect(await readSlackSettingsView()).toEqual({
      configured: false,
      frequency: 'daily',
      enabled: true,
      webhookHint: null,
      lastSentAt: null,
      lastSentPeriod: null,
      lastSentMarker: null,
    })
    await writeSlackConfig(config())
    await writeSlackLastSent({
      marker: 'daily:2026-12-30',
      period: 'daily',
      sentAt: '2026-12-31T08:00:00.000Z',
    })
    expect(await readSlackSettingsView()).toEqual({
      configured: true,
      frequency: 'daily',
      enabled: true,
      webhookHint: 'https://hooks.slack.com/…1234',
      lastSentAt: '2026-12-31T08:00:00.000Z',
      lastSentPeriod: 'daily',
      lastSentMarker: 'daily:2026-12-30',
    })
  })
})

describe('sendSlackTestMessage', () => {
  it('posts a marked test message and does not move the last-sent marker', async () => {
    const h = deps()
    const result = await sendSlackTestMessage('gho_session', DAILY_NOW, {
      readConfig: async () => config({ frequency: 'weekly' }),
      loadData: h.deps.loadData,
      post: h.deps.post,
      baseUrl: h.deps.baseUrl,
    })
    expect(result).toEqual({ sent: true, sentAt: DAILY_NOW.toISOString() })
    expect(h.posts).toHaveLength(1)
    expect(h.posts[0]?.message.blocks[0]).toMatchObject({
      text: { text: 'Cairn weekly digest (test)' },
    })
    expect(JSON.stringify(h.posts[0]?.message.blocks)).toContain('Test message, not the scheduled digest')
    expect(h.markers).toHaveLength(0)
  })

  it('requires a saved webhook and redacts webhook failures', async () => {
    await expect(
      sendSlackTestMessage('gho_session', DAILY_NOW, { readConfig: async () => null }),
    ).rejects.toThrow('Save a Slack webhook URL first.')

    await expect(
      sendSlackTestMessage('gho_session', DAILY_NOW, {
        readConfig: async () => config(),
        loadData: async () => fixture(),
        post: async () => {
          throw new Error(`bad hook ${WEBHOOK}`)
        },
      }),
    ).rejects.toThrow('bad hook https://hooks.slack.com/…1234')
  })
})

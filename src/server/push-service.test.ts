import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Milestones } from '~/lib/milestones'
import { DEFAULT_STREAK_CONFIG } from '~/lib/streak'
import type { AllTimeData } from './alltime'
import type { DashboardData } from './dashboard'

const mocks = vi.hoisted(() => ({
  loadDashboard: vi.fn(),
  loadAllTime: vi.fn(),
  loadMilestones: vi.fn(),
  sendApnsNotification: vi.fn(),
}))

vi.mock('./dashboard', () => ({ loadDashboard: mocks.loadDashboard }))
vi.mock('./alltime', () => ({ loadAllTime: mocks.loadAllTime }))
vi.mock('./milestones', () => ({ loadMilestones: mocks.loadMilestones }))
vi.mock('./apns', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./apns')>()
  return { ...actual, sendApnsNotification: mocks.sendApnsNotification }
})

const { evaluatePushForLogin, runPushChecks } = await import('./push-service')
const { listPushLogins, markEventsSent, readPushRegistration, registerPushDevice } = await import(
  './push-store'
)

let dir = ''
const tokenA = 'aa'.repeat(32)
const tokenB = 'bb'.repeat(32)

function dashboard(overrides: Partial<DashboardData> = {}): DashboardData {
  return {
    generatedAt: '2026-12-31T12:00:00.000Z',
    today: '2026-12-31',
    gridStart: '2026-10-05',
    timeZone: 'Europe/London',
    timeZoneLabel: 'London',
    streakConfig: DEFAULT_STREAK_CONFIG,
    days: [],
    weeks: [],
    todaySummary: { day: '2026-12-31', landedWork: 0, landedLines: 0, repos: [], prs: [] },
    streak: 3,
    weekSoFar: { days: [], landedWork: 0, landedLines: 0 },
    repoTotals: [],
    overall: { landedWork: 0, landedLines: 0 },
    trackedRepos: [],
    publicRepos: [],
    goal: { target: 20, landedWork: 20 },
    repoGoals: [],
    ...overrides,
  }
}

function allTime(): AllTimeData {
  return {
    generatedAt: '2026-12-31T12:00:00.000Z',
    today: '2026-12-31',
    earliestDay: '2026-12-01',
    timeZone: 'Europe/London',
    timeZoneLabel: 'London',
    streakConfig: DEFAULT_STREAK_CONFIG,
    days: [{ day: '2026-12-31', landedWork: 3, landedLines: 50, repos: [], prs: [] }],
    weeks: [],
    repoTotals: [],
    overall: { landedWork: 0, landedLines: 0 },
    bestDay: null,
    activeDays: 1,
    streak: 3,
  }
}

function milestones(): Milestones {
  const next = {
    kind: 'prs' as const,
    threshold: 10,
    current: 0,
    from: 0,
    remaining: 10,
    progress: 0,
    projectedDay: null,
  }
  return {
    today: '2026-12-31',
    earliestDay: '2026-12-01',
    timeZone: 'Europe/London',
    timeZoneLabel: 'London',
    streakConfig: DEFAULT_STREAK_CONFIG,
    totals: { prs: 3, lines: 50 },
    streak: 3,
    crossed: [],
    next: { prs: next, lines: { ...next, kind: 'lines' }, streak: { ...next, kind: 'streak' } },
    nextUp: next,
  }
}

function setApnsEnv() {
  process.env.APNS_KEY_ID = 'KEYID12345'
  process.env.APNS_TEAM_ID = 'TEAMID1234'
  process.env.APNS_KEY = 'placeholder-pem'
  process.env.APNS_BUNDLE_ID = 'com.benstokoe.cairn'
}

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cairn-push-service-'))
  process.env.CAIRN_CACHE_DIR = dir
  vi.clearAllMocks()
  mocks.loadDashboard.mockResolvedValue(dashboard())
  mocks.loadAllTime.mockResolvedValue(allTime())
  mocks.loadMilestones.mockResolvedValue(milestones())
})

afterEach(async () => {
  delete process.env.CAIRN_CACHE_DIR
  delete process.env.APNS_KEY_ID
  delete process.env.APNS_TEAM_ID
  delete process.env.APNS_KEY
  delete process.env.APNS_BUNDLE_ID
  await fs.rm(dir, { recursive: true, force: true })
})

describe('evaluatePushForLogin', () => {
  it('does no GitHub work when APNs credentials are missing', async () => {
    await registerPushDevice({
      login: 'benstokoe',
      githubToken: 'gho_token',
      deviceId: 'phone',
      token: tokenA,
      environment: 'sandbox',
    })
    const summary = await evaluatePushForLogin('benstokoe')
    expect(summary).toMatchObject({
      configured: false,
      skipped: 'not-configured',
      events: 0,
      sent: 0,
      errors: [],
    })
    expect(mocks.loadDashboard).not.toHaveBeenCalled()
    expect(mocks.sendApnsNotification).not.toHaveBeenCalled()
  })

  it('skips logins with no devices without calling GitHub', async () => {
    setApnsEnv()
    const summary = await evaluatePushForLogin('benstokoe')
    expect(summary.skipped).toBe('no-devices')
    expect(mocks.loadDashboard).not.toHaveBeenCalled()
  })

  it('delivers pending events and marks them sent only after a delivered send', async () => {
    setApnsEnv()
    await registerPushDevice({
      login: 'benstokoe',
      githubToken: 'gho_token',
      deviceId: 'phone',
      token: tokenA,
      environment: 'sandbox',
    })
    mocks.sendApnsNotification.mockResolvedValue({ ok: true, status: 200, environment: 'sandbox' })
    const now = new Date('2026-12-31T12:00:00Z')
    const summary = await evaluatePushForLogin('benstokoe', now)
    expect(summary.events).toBe(1)
    expect(summary.sent).toBe(1)
    expect(summary.deliveredKeys).toEqual(['goal:weekly:2026-12-28:20'])
    expect(mocks.sendApnsNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        device: { token: tokenA, environment: 'sandbox' },
        notification: expect.objectContaining({
          title: 'Weekly goal met',
          deeplink: 'cairn://today',
          kind: 'goal-met',
        }),
      }),
    )
    expect((await readPushRegistration('benstokoe'))?.sent['goal:weekly:2026-12-28:20']).toBe(now.getTime())

    mocks.sendApnsNotification.mockClear()
    const second = await evaluatePushForLogin('benstokoe', new Date(now.getTime() + 60_000))
    expect(second.events).toBe(0)
    expect(second.sent).toBe(0)
    expect(mocks.sendApnsNotification).not.toHaveBeenCalled()
  })

  it('does not mark an event sent when delivery fails', async () => {
    setApnsEnv()
    await registerPushDevice({
      login: 'benstokoe',
      githubToken: 'gho_token',
      deviceId: 'phone',
      token: tokenA,
      environment: 'sandbox',
    })
    mocks.sendApnsNotification.mockResolvedValue({ ok: false, status: 500, reason: 'InternalServerError' })
    const summary = await evaluatePushForLogin('benstokoe')
    expect(summary.events).toBe(1)
    expect(summary.sent).toBe(0)
    expect(summary.errors).toEqual(['phone: InternalServerError'])
    expect((await readPushRegistration('benstokoe'))?.sent).toEqual({})
  })

  it('removes devices that APNs reports as unregistered', async () => {
    setApnsEnv()
    await registerPushDevice({
      login: 'benstokoe',
      githubToken: 'gho_token',
      deviceId: 'old-phone',
      token: tokenA,
      environment: 'sandbox',
    })
    await registerPushDevice({
      login: 'benstokoe',
      githubToken: 'gho_token',
      deviceId: 'new-phone',
      token: tokenB,
      environment: 'sandbox',
    })
    mocks.sendApnsNotification.mockImplementation(async ({ device }: { device: { token: string } }) => {
      if (device.token === tokenA) return { ok: false, status: 410, unregistered: true }
      return { ok: true, status: 200 }
    })
    const summary = await evaluatePushForLogin('benstokoe')
    expect(summary.removedDevices).toBe(1)
    expect(summary.sent).toBe(1)
    const registration = await readPushRegistration('benstokoe')
    expect(registration?.devices.map((device) => device.deviceId)).toEqual(['new-phone'])
    expect(registration?.sent['goal:weekly:2026-12-28:20']).toBeTypeOf('number')
  })
})

describe('runPushChecks', () => {
  it('reports inert without credentials and keeps the index intact', async () => {
    await registerPushDevice({
      login: 'benstokoe',
      githubToken: 'gho_token',
      deviceId: 'phone',
      token: tokenA,
      environment: 'sandbox',
    })
    const summary = await runPushChecks()
    expect(summary).toEqual({ configured: false, logins: 1, sent: 0, results: [] })
    expect(await listPushLogins()).toEqual(['benstokoe'])
  })

  it('isolates one login failure from the rest', async () => {
    setApnsEnv()
    await registerPushDevice({
      login: 'broken',
      githubToken: 'gho_broken',
      deviceId: 'phone',
      token: tokenA,
      environment: 'sandbox',
    })
    await registerPushDevice({
      login: 'benstokoe',
      githubToken: 'gho_ok',
      deviceId: 'phone',
      token: tokenB,
      environment: 'sandbox',
    })
    mocks.loadDashboard.mockImplementation(async (token: string) => {
      if (token === 'gho_broken') throw new Error('github down')
      return dashboard()
    })
    mocks.sendApnsNotification.mockResolvedValue({ ok: true, status: 200 })
    const summary = await runPushChecks()
    expect(summary.configured).toBe(true)
    expect(summary.logins).toBe(2)
    expect(summary.sent).toBe(1)
    expect(summary.results.find((result) => result.login === 'broken')?.errors).toEqual(['github down'])
    expect(summary.results.find((result) => result.login === 'benstokoe')?.sent).toBe(1)
  })

  it('retries deduped events only when a prior run failed', async () => {
    setApnsEnv()
    await registerPushDevice({
      login: 'benstokoe',
      githubToken: 'gho_token',
      deviceId: 'phone',
      token: tokenA,
      environment: 'sandbox',
    })
    await markEventsSent('benstokoe', ['goal:weekly:2026-12-28:20'])
    mocks.sendApnsNotification.mockResolvedValue({ ok: true, status: 200 })
    const summary = await evaluatePushForLogin('benstokoe')
    expect(summary.events).toBe(0)
  })
})

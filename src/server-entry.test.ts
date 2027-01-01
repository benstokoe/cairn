import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  waitUntil: vi.fn(),
  refreshSnapshots: vi.fn(),
  resumePendingRefreshes: vi.fn(),
  runPushChecks: vi.fn(),
  runSlackDigests: vi.fn(),
  handleProfileCardRequest: vi.fn(),
  handleYearCardRequest: vi.fn(),
}))

vi.mock('cloudflare:workers', () => ({ waitUntil: mocks.waitUntil }))
vi.mock('@tanstack/react-start/server', () => ({
  createServerEntry: (entry: unknown) => entry,
  createStartHandler: () => () => new Response('ok'),
  defaultStreamHandler: () => {},
}))
vi.mock('./server/cron', () => ({
  refreshSnapshots: mocks.refreshSnapshots,
  resumePendingRefreshes: mocks.resumePendingRefreshes,
}))
vi.mock('./server/push-service', () => ({ runPushChecks: mocks.runPushChecks }))
vi.mock('./server/slack', () => ({ runSlackDigests: mocks.runSlackDigests }))
vi.mock('./server/profile-card', () => ({ handleProfileCardRequest: mocks.handleProfileCardRequest }))
vi.mock('./server/year-share', () => ({ handleYearCardRequest: mocks.handleYearCardRequest }))

const entry = (await import('./server-entry')).default

const now = new Date('2026-12-31T03:00:00.000Z')

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(now)
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('server entry scheduled jobs', () => {
  it('runs push checks then resumes pending snapshot refreshes on the hourly cron', async () => {
    const order: string[] = []
    mocks.runPushChecks.mockImplementation(async () => {
      order.push('push')
      return { configured: true, logins: 1, sent: 2, results: [{ errors: [] }] }
    })
    mocks.resumePendingRefreshes.mockImplementation(async () => {
      order.push('resume')
      return {
        logins: 1,
        refreshed: 1,
        failed: 0,
        skipped: 0,
        results: [
          {
            refreshed: true,
            login: 'alice',
            today: '2026-12-31',
            generatedAt: '2026-12-31T03:00:00.000Z',
          },
        ],
      }
    })
    const ctx = { waitUntil: vi.fn() }

    const result = await entry.scheduled({ cron: '0 * * * *' }, {}, ctx)

    expect(order).toEqual(['push', 'resume'])
    expect(mocks.runPushChecks).toHaveBeenCalledTimes(1)
    expect(mocks.resumePendingRefreshes).toHaveBeenCalledWith(now)
    expect(result).toMatchObject({
      configured: true,
      logins: 1,
      sent: 2,
      resumed: { logins: 1, refreshed: 1, failed: 0, skipped: 0 },
    })
    expect(mocks.refreshSnapshots).not.toHaveBeenCalled()
    expect(mocks.runSlackDigests).not.toHaveBeenCalled()
  })

  it('runs the nightly snapshot refresh at 3am without resuming pending logins', async () => {
    const summary = { logins: 1, refreshed: 1, failed: 0, skipped: 0, results: [] }
    mocks.refreshSnapshots.mockResolvedValue(summary)
    const ctx = { waitUntil: vi.fn() }

    const result = await entry.scheduled({ cron: '0 3 * * *' }, {}, ctx)

    expect(mocks.refreshSnapshots).toHaveBeenCalledWith(now)
    expect(mocks.resumePendingRefreshes).not.toHaveBeenCalled()
    expect(mocks.runPushChecks).not.toHaveBeenCalled()
    expect(result).toEqual(summary)
  })

  it('runs Slack digests at 8am', async () => {
    mocks.runSlackDigests.mockResolvedValue([{ result: { sent: true } }])
    const ctx = { waitUntil: vi.fn() }

    const result = await entry.scheduled(
      { cron: '0 8 * * *' },
      { CAIRN_PUBLIC_URL: 'https://cairn.example.test' },
      ctx,
    )

    expect(mocks.runSlackDigests).toHaveBeenCalledWith(now, {
      baseUrl: 'https://cairn.example.test',
    })
    expect(mocks.refreshSnapshots).not.toHaveBeenCalled()
    expect(mocks.resumePendingRefreshes).not.toHaveBeenCalled()
    expect(result).toBeUndefined()
  })
})

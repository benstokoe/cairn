import { describe, expect, it } from 'vitest'
import type { Milestones } from '~/lib/milestones'
import { DEFAULT_STREAK_CONFIG } from '~/lib/streak'
import type { AllTimeData } from './alltime'
import type { DashboardData } from './dashboard'
import { detectPushEvents, londonHour } from './push-events'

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
    streak: 4,
    weekSoFar: { days: [], landedWork: 0, landedLines: 0 },
    repoTotals: [],
    overall: { landedWork: 0, landedLines: 0 },
    trackedRepos: [],
    publicRepos: [],
    goal: { target: 20, landedWork: 0 },
    repoGoals: [],
    ...overrides,
  }
}

function allTime(days: { day: string; landedWork: number; landedLines: number }[]): AllTimeData {
  return {
    generatedAt: '2026-12-31T12:00:00.000Z',
    today: '2026-12-31',
    earliestDay: '2026-12-01',
    timeZone: 'Europe/London',
    timeZoneLabel: 'London',
    streakConfig: DEFAULT_STREAK_CONFIG,
    days: days.map((day) => ({ ...day, repos: [], prs: [] })),
    weeks: [],
    repoTotals: [],
    overall: { landedWork: 0, landedLines: 0 },
    bestDay: null,
    activeDays: 0,
    streak: 4,
  }
}

function milestones(overrides: Partial<Milestones> = {}): Milestones {
  const base = {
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
    totals: { prs: 0, lines: 0 },
    streak: 4,
    crossed: [],
    next: { prs: base, lines: { ...base, kind: 'lines' }, streak: { ...base, kind: 'streak' } },
    nextUp: base,
    ...overrides,
  }
}

const evening = new Date('2026-12-31T20:30:00.000Z')
const afternoon = new Date('2026-12-31T15:00:00.000Z')

describe('londonHour', () => {
  it('reads the Europe/London hour through GMT and BST', () => {
    expect(londonHour(new Date('2026-12-31T20:30:00Z'))).toBe(20)
    expect(londonHour(new Date('2026-07-01T20:30:00Z'))).toBe(21)
  })
})

describe('detectPushEvents', () => {
  it('emits a weekly goal event once the target is met', () => {
    const events = detectPushEvents({
      now: afternoon,
      dashboard: dashboard({ goal: { target: 20, landedWork: 20 } }),
      allTime: allTime([{ day: '2026-12-31', landedWork: 20, landedLines: 500 }]),
      milestones: milestones(),
    })
    expect(events).toEqual([
      {
        key: 'goal:weekly:2026-12-28:20',
        kind: 'goal-met',
        title: 'Weekly goal met',
        body: 'This week: 20 of 20 PRs.',
        deeplink: 'cairn://today',
      },
    ])
  })

  it('emits per-repo goal events with the repo display name', () => {
    const events = detectPushEvents({
      now: afternoon,
      dashboard: dashboard({
        goal: { target: 20, landedWork: 0 },
        repoGoals: [
          {
            repo: 'benstokoe/cairn',
            repoName: 'cairn',
            displayName: 'Cairn HQ',
            goal: { metric: 'prs', period: 'week', target: 5 },
            current: 6,
            periodStart: '2026-12-28',
            periodEnd: '2027-01-03',
          },
        ],
      }),
      allTime: allTime([{ day: '2026-12-31', landedWork: 0, landedLines: 0 }]),
      milestones: milestones(),
    })
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({
      key: 'goal:repo:benstokoe/cairn:prs:week:2026-12-28:5',
      kind: 'goal-met',
      title: 'Goal met · Cairn HQ',
      body: '6 of 5 PRs · met this week.',
      deeplink: 'cairn://today',
    })
  })

  it('reuses newRecords for record events and links to Records', () => {
    const events = detectPushEvents({
      now: afternoon,
      dashboard: dashboard(),
      allTime: allTime([
        { day: '2026-12-30', landedWork: 3, landedLines: 100 },
        { day: '2026-12-31', landedWork: 5, landedLines: 200 },
      ]),
      milestones: milestones(),
    })
    expect(events.map((event) => event.kind)).toEqual(['record-broken', 'record-broken'])
    expect(events[0]).toEqual({
      key: 'record:2026-12-31:day',
      kind: 'record-broken',
      title: 'New record',
      body: '5 PRs merged today — your best day yet.',
      deeplink: 'cairn://records',
    })
    expect(events[1].body).toBe('200 landed lines today — your best day yet.')
  })

  it('emits milestones crossed today and links to Milestones', () => {
    const events = detectPushEvents({
      now: afternoon,
      dashboard: dashboard(),
      allTime: allTime([{ day: '2026-12-31', landedWork: 1, landedLines: 20 }]),
      milestones: milestones({
        streak: 0,
        crossed: [
          { id: 'prs-250', kind: 'prs', threshold: 250, achievedDay: '2026-12-30' },
          { id: 'prs-500', kind: 'prs', threshold: 500, achievedDay: '2026-12-31' },
        ],
      }),
    })
    expect(events).toEqual([
      {
        key: 'milestone:2026-12-31:prs-500',
        kind: 'milestone-crossed',
        title: 'Milestone crossed',
        body: '500 PRs merged all-time.',
        deeplink: 'cairn://milestones',
      },
    ])
  })

  it('nudges an open streak only in the evening with no landed PRs today', () => {
    const input = {
      dashboard: dashboard(),
      allTime: allTime([
        { day: '2026-12-29', landedWork: 1, landedLines: 10 },
        { day: '2026-12-30', landedWork: 1, landedLines: 10 },
        { day: '2026-12-31', landedWork: 0, landedLines: 0 },
      ]),
      milestones: milestones(),
    }
    expect(detectPushEvents({ ...input, now: afternoon })).toEqual([])
    expect(detectPushEvents({ ...input, now: evening })).toEqual([
      {
        key: 'streak:2026-12-31',
        kind: 'streak-at-risk',
        title: 'Streak open',
        body: '4-day streak — no merged PR today yet.',
        deeplink: 'cairn://today',
      },
    ])
  })

  it('skips the streak nudge when today already landed work', () => {
    const events = detectPushEvents({
      now: evening,
      dashboard: dashboard(),
      allTime: allTime([
        { day: '2026-12-30', landedWork: 1, landedLines: 10 },
        { day: '2026-12-31', landedWork: 1, landedLines: 10 },
      ]),
      milestones: milestones(),
    })
    expect(events).toEqual([])
  })
})

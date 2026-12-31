import { describe, expect, it } from 'vitest'
import { goalPeriodRange, goalProgressCopy, goalProgressFor, normalizeGoal } from './goals'

describe('repo goals', () => {
  it('normalizes a valid goal and rejects bad input', () => {
    expect(normalizeGoal({ metric: 'prs', period: 'week', target: 5 })).toEqual({
      metric: 'prs',
      period: 'week',
      target: 5,
    })
    expect(normalizeGoal({ metric: 'lines', period: 'month', target: 1500.8 })).toEqual({
      metric: 'lines',
      period: 'month',
      target: 1500,
    })
    expect(normalizeGoal({ metric: 'prs', period: 'week', target: 0 })).toBeUndefined()
    expect(normalizeGoal({ metric: 'hours', period: 'week', target: 5 })).toBeUndefined()
    expect(normalizeGoal({ metric: 'prs', period: 'day', target: 5 })).toBeUndefined()
    expect(normalizeGoal(null)).toBeUndefined()
  })

  it('builds week and month ranges around a London day', () => {
    expect(goalPeriodRange('week', '2026-12-31')).toEqual({ start: '2026-12-28', end: '2027-01-03' })
    expect(goalPeriodRange('month', '2026-12-31')).toEqual({ start: '2026-12-01', end: '2026-12-31' })
    expect(goalPeriodRange('month', '2028-02-10')).toEqual({ start: '2028-02-01', end: '2028-02-29' })
  })

  it('counts PRs or landed lines for one repo within the current period', () => {
    const days = [
      { day: '2026-12-27', prs: [{ repo: 'benstokoe/cairn', landedLines: 500 }] },
      { day: '2026-12-28', prs: [{ repo: 'benstokoe/cairn', landedLines: 120 }] },
      {
        day: '2026-12-30',
        prs: [
          { repo: 'benstokoe/cairn', landedLines: 80 },
          { repo: 'benstokoe/stride', landedLines: 900 },
        ],
      },
    ]
    const weekPrs = goalProgressFor(
      { metric: 'prs', period: 'week', target: 3 },
      'benstokoe/cairn',
      days,
      '2026-12-31',
    )
    expect(weekPrs).toEqual({ current: 2, periodStart: '2026-12-28', periodEnd: '2027-01-03' })

    const monthLines = goalProgressFor(
      { metric: 'lines', period: 'month', target: 1000 },
      'benstokoe/cairn',
      days,
      '2026-12-31',
    )
    expect(monthLines).toEqual({ current: 700, periodStart: '2026-12-01', periodEnd: '2026-12-31' })
  })

  it('writes goal progress copy for under and over target', () => {
    const base = {
      repo: 'benstokoe/cairn',
      repoName: 'cairn',
      displayName: 'cairn',
      periodStart: '2026-12-28',
      periodEnd: '2027-01-03',
    }
    expect(
      goalProgressCopy({ ...base, goal: { metric: 'prs', period: 'week', target: 5 }, current: 3 }),
    ).toBe('3 of 5 PRs')
    expect(
      goalProgressCopy({ ...base, goal: { metric: 'prs', period: 'week', target: 1 }, current: 2 }),
    ).toBe('2 of 1 PR · met')
    expect(
      goalProgressCopy({ ...base, goal: { metric: 'lines', period: 'month', target: 500 }, current: 0 }),
    ).toBe('0 of 500 lines')
  })
})

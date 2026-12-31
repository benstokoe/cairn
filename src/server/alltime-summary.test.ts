import { describe, expect, it } from 'vitest'
import { summarizeAllTime } from './alltime-summary'

function pull(repo: string, mergedAt: string, landedLines: number) {
  return { repo, mergedAt, landedLines }
}

describe('summarizeAllTime', () => {
  it('sums every merged pull, not just the 12-week window', () => {
    const summary = summarizeAllTime(
      [
        pull('ben/cairn', '2024-01-02T10:00:00.000Z', 100),
        pull('ben/cairn', '2024-01-03T10:00:00.000Z', 50),
        pull('ben/other', '2024-02-10T10:00:00.000Z', 25),
        pull('ben/cairn', '2026-12-30T12:00:00.000Z', 10),
      ],
      '2026-12-31',
    )
    expect(summary).toEqual({
      landedWork: 4,
      landedLines: 185,
      activeDays: 4,
      earliestDay: '2024-01-02',
      repos: 2,
      longestStreak: 2,
    })
  })

  it('ignores pulls dated after today and sorts out the earliest day', () => {
    const summary = summarizeAllTime(
      [pull('ben/cairn', '2026-12-31T09:00:00.000Z', 5), pull('ben/cairn', '2027-01-01T09:00:00.000Z', 99)],
      '2026-12-31',
    )
    expect(summary.landedWork).toBe(1)
    expect(summary.landedLines).toBe(5)
    expect(summary.earliestDay).toBe('2026-12-31')
  })

  it('handles an empty history', () => {
    expect(summarizeAllTime([], '2026-12-31')).toEqual({
      landedWork: 0,
      landedLines: 0,
      activeDays: 0,
      earliestDay: '2026-12-31',
      repos: 0,
      longestStreak: 0,
    })
  })
})

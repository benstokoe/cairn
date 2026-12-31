import { describe, expect, it } from 'vitest'
import { summarizeYear, type YearPullInput } from './year'

function pull(day: string, repo: string, landedLines: number): YearPullInput {
  return {
    repo: `benstokoe/${repo}`,
    repoName: repo,
    mergedAt: `${day}T12:00:00Z`,
    landedLines,
    source: 'owned',
  }
}

describe('summarizeYear', () => {
  it('totals PRs, landed lines, repos, best day, best month, top repo and streak for the year', () => {
    const pulls = [
      pull('2026-01-02', 'cairn', 100),
      pull('2026-01-02', 'cairn', 50),
      pull('2026-01-03', 'stride', 30),
      pull('2026-03-04', 'cairn', 200),
      pull('2026-03-05', 'mexicolore', 10),
      pull('2026-03-06', 'cairn', 5),
      pull('2025-12-30', 'cairn', 999),
      pull('2026-12-31', 'cairn', 1),
    ]
    const data = summarizeYear(2026, '2026-03-07', pulls)

    expect(data.overall).toEqual({ landedWork: 6, landedLines: 395 })
    expect(data.repos).toBe(3)
    expect(data.topRepo?.repoName).toBe('cairn')
    expect(data.topRepo?.landedWork).toBe(4)
    expect(data.bestDay).toEqual({ day: '2026-01-02', landedWork: 2, landedLines: 150 })
    expect(data.bestMonth?.month).toBe('2026-03')
    expect(data.bestMonth?.landedWork).toBe(3)
    expect(data.bestStreak).toBe(3)
    expect(data.activeDays).toBe(5)
    expect(data.isCurrentYear).toBe(true)
    expect(data.endDay).toBe('2026-03-07')
    expect(data.months.map((month) => month.month)).toEqual(['2026-01', '2026-02', '2026-03'])
    expect(data.months.find((month) => month.month === '2026-02')?.landedWork).toBe(0)
  })

  it('covers the full calendar for a past year and ignores other years', () => {
    const pulls = [pull('2025-06-01', 'cairn', 10), pull('2026-01-01', 'cairn', 10)]
    const data = summarizeYear(2025, '2026-03-07', pulls)

    expect(data.overall).toEqual({ landedWork: 1, landedLines: 10 })
    expect(data.isCurrentYear).toBe(false)
    expect(data.endDay).toBe('2025-12-31')
    expect(data.months).toHaveLength(12)
    expect(data.bestMonth?.month).toBe('2025-06')
    expect(data.bestStreak).toBe(1)
  })

  it('returns empty highlights for a quiet year', () => {
    const data = summarizeYear(2024, '2026-03-07', [])
    expect(data.overall).toEqual({ landedWork: 0, landedLines: 0 })
    expect(data.bestDay).toBeNull()
    expect(data.bestMonth).toBeNull()
    expect(data.topRepo).toBeNull()
    expect(data.bestStreak).toBe(0)
  })
})

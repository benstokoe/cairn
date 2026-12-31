import { describe, expect, it } from 'vitest'
import {
  type CompareDay,
  compareRepos,
  defaultCompareRanges,
  formatRange,
  metricDelta,
  monthOfRange,
  monthRange,
  parseRange,
  previousMonth,
  summarizePeriod,
} from './compare'

function pr(repo: string, landedLines: number) {
  return { repo: `ben/${repo}`, repoName: repo, landedLines }
}

function day(day: string, prs: ReturnType<typeof pr>[]): CompareDay {
  return { day, prs }
}

describe('parseRange', () => {
  it('reads a from..to pair', () => {
    expect(parseRange('2026-11-01..2026-11-30')).toEqual({ from: '2026-11-01', to: '2026-11-30' })
  })

  it('rejects malformed, reversed and impossible dates', () => {
    expect(parseRange(undefined)).toBeNull()
    expect(parseRange('2026-11-01')).toBeNull()
    expect(parseRange('2026-11-30..2026-11-01')).toBeNull()
    expect(parseRange('2026-02-30..2026-03-01')).toBeNull()
    expect(parseRange('2026-13-01..2026-13-02')).toBeNull()
  })
})

describe('months', () => {
  it('builds full calendar month ranges', () => {
    expect(monthRange('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' })
    expect(monthRange('2024-02')).toEqual({ from: '2024-02-01', to: '2024-02-29' })
    expect(monthRange('2026-12')).toEqual({ from: '2026-12-01', to: '2026-12-31' })
  })

  it('recognises whole-month ranges only', () => {
    expect(monthOfRange({ from: '2026-11-01', to: '2026-11-30' })).toBe('2026-11')
    expect(monthOfRange({ from: '2026-11-02', to: '2026-11-30' })).toBeNull()
    expect(monthOfRange({ from: '2026-11-01', to: '2026-12-01' })).toBeNull()
  })

  it('steps to the previous month across a year boundary', () => {
    expect(previousMonth('2026-01')).toBe('2025-12')
    expect(previousMonth('2026-12')).toBe('2026-11')
  })

  it('defaults to the last two full months', () => {
    expect(defaultCompareRanges('2026-12-31')).toEqual({
      a: { from: '2026-10-01', to: '2026-10-31' },
      b: { from: '2026-11-01', to: '2026-11-30' },
    })
    expect(formatRange({ from: '2026-10-01', to: '2026-10-31' })).toBe('2026-10-01..2026-10-31')
  })
})

describe('summarizePeriod', () => {
  const days = [
    day('2026-11-02', [pr('cairn', 100), pr('cairn', 50), pr('stride', 20)]),
    day('2026-11-05', [pr('stride', 10)]),
    day('2026-11-20', []),
    day('2026-12-01', [pr('cairn', 30)]),
  ]
  const bounds = { earliestDay: '2026-11-01', today: '2026-12-31' }

  it('totals PRs, lines, active days and per-repo breakdown in range', () => {
    const stats = summarizePeriod(days, { from: '2026-11-01', to: '2026-11-30' }, bounds)
    expect(stats).toMatchObject({
      rangeDays: 30,
      coveredDays: 30,
      landedWork: 4,
      landedLines: 180,
      activeDays: 2,
      repoCount: 2,
    })
    expect(stats.repos).toEqual([
      { repo: 'ben/cairn', repoName: 'cairn', landedWork: 2, landedLines: 150 },
      { repo: 'ben/stride', repoName: 'stride', landedWork: 2, landedLines: 30 },
    ])
  })

  it('clips the range to the history Cairn holds', () => {
    const stats = summarizePeriod(days, { from: '2026-10-01', to: '2026-11-02' }, bounds)
    expect(stats.rangeDays).toBe(33)
    expect(stats.coveredDays).toBe(2)
    expect(stats.landedWork).toBe(3)
    expect(stats.landedLines).toBe(170)
  })

  it('returns zeros when the range is entirely outside history', () => {
    const stats = summarizePeriod(days, { from: '2025-01-01', to: '2025-01-31' }, bounds)
    expect(stats.coveredDays).toBe(0)
    expect(stats.landedWork).toBe(0)
    expect(stats.repos).toEqual([])
  })
})

describe('metricDelta', () => {
  it('reports direction, difference and percent against period A', () => {
    expect(metricDelta(10, 13)).toEqual({ a: 10, b: 13, diff: 3, pct: 30, direction: 'up' })
    expect(metricDelta(10, 8)).toEqual({ a: 10, b: 8, diff: -2, pct: -20, direction: 'down' })
    expect(metricDelta(10, 10)).toEqual({ a: 10, b: 10, diff: 0, pct: 0, direction: 'flat' })
  })

  it('omits percent growth from zero', () => {
    expect(metricDelta(0, 4)).toEqual({ a: 0, b: 4, diff: 4, pct: null, direction: 'up' })
    expect(metricDelta(0, 0)).toEqual({ a: 0, b: 0, diff: 0, pct: null, direction: 'flat' })
  })
})

describe('compareRepos', () => {
  it('unions repos from both periods and sorts by period B work', () => {
    const a = summarizePeriod(
      [day('2026-11-02', [pr('cairn', 100), pr('old', 5)])],
      { from: '2026-11-01', to: '2026-11-30' },
      { earliestDay: '2026-11-01', today: '2026-12-31' },
    )
    const b = summarizePeriod(
      [day('2026-12-01', [pr('cairn', 30), pr('cairn', 20), pr('stride', 10)])],
      { from: '2026-12-01', to: '2026-12-31' },
      { earliestDay: '2026-11-01', today: '2026-12-31' },
    )
    const rows = compareRepos(a, b)
    expect(rows.map((row) => row.repoName)).toEqual(['cairn', 'stride', 'old'])
    expect(rows[0]).toEqual({
      repo: 'ben/cairn',
      repoName: 'cairn',
      a: { landedWork: 1, landedLines: 100 },
      b: { landedWork: 2, landedLines: 50 },
    })
    expect(rows[2].b).toEqual({ landedWork: 0, landedLines: 0 })
  })
})

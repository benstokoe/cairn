import { describe, expect, it } from 'vitest'
import {
  addDays,
  computeStreak,
  countLandedLines,
  dayOfWeek,
  daysBetween,
  formatDayLabel,
  heatLevel,
  isExcludedPath,
  startOfDayUtc,
  toDayString,
  weekStart,
} from './domain'

describe('Europe/London days', () => {
  it('buckets UTC instants by London calendar day across BST', () => {
    expect(toDayString(new Date('2026-12-23T23:30:00Z'))).toBe('2026-12-23')
    expect(toDayString(new Date('2026-12-23T23:59:59Z'))).toBe('2026-12-23')
    expect(toDayString(new Date('2026-12-24T00:00:00Z'))).toBe('2026-12-24')
    expect(toDayString(new Date('2026-07-01T22:30:00Z'))).toBe('2026-07-01')
    expect(toDayString(new Date('2026-07-01T23:30:00Z'))).toBe('2026-07-02')
  })

  it('computes London midnight as the right UTC instant in winter and summer', () => {
    expect(startOfDayUtc('2026-12-23').toISOString()).toBe('2026-12-23T00:00:00.000Z')
    expect(startOfDayUtc('2026-07-01').toISOString()).toBe('2026-06-30T23:00:00.000Z')
  })

  it('does calendar arithmetic and weeks starting Monday', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(dayOfWeek('2026-12-23')).toBe(2)
    expect(weekStart('2026-12-23')).toBe('2026-12-21')
    expect(daysBetween('2026-12-21', '2026-12-23')).toEqual([
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
    ])
    expect(formatDayLabel('2026-12-23')).toBe('Wed 23 Dec')
  })
})

describe('Landed Lines filtering', () => {
  it('excludes lockfiles, minified files, snapshots and dist', () => {
    expect(isExcludedPath('pnpm-lock.yaml')).toBe(true)
    expect(isExcludedPath('apps/web/package-lock.json')).toBe(true)
    expect(isExcludedPath('yarn.lock')).toBe(true)
    expect(isExcludedPath('public/app.min.js')).toBe(true)
    expect(isExcludedPath('src/__snapshots__/foo.test.ts.snap')).toBe(true)
    expect(isExcludedPath('src/foo.test.ts.snap')).toBe(true)
    expect(isExcludedPath('dist/index.js')).toBe(true)
    expect(isExcludedPath('packages/ui/dist/index.js')).toBe(true)
    expect(isExcludedPath('src/foo.ts')).toBe(false)
    expect(isExcludedPath('src/distribution.ts')).toBe(false)
    expect(isExcludedPath('docs/minimums.md')).toBe(false)
  })

  it('sums only included additions', () => {
    expect(
      countLandedLines([
        { filename: 'src/app.ts', additions: 40 },
        { filename: 'pnpm-lock.yaml', additions: 900 },
        { filename: 'src/__snapshots__/a.snap', additions: 12 },
        { filename: 'src/app.test.ts', additions: 7 },
      ]),
    ).toEqual({ landedLines: 47, excludedLines: 912, totalAdditions: 959 })
  })
})

describe('streak and heat', () => {
  it('continues through a quiet today, counts today when it has work', () => {
    const days = new Set(['2026-12-20', '2026-12-21', '2026-12-22'])
    const hasWork = (d: string) => days.has(d)
    expect(computeStreak(hasWork, '2026-12-23')).toBe(3)
    expect(computeStreak(hasWork, '2026-12-22')).toBe(3)
    expect(computeStreak(hasWork, '2026-12-25')).toBe(0)
  })

  it('maps merged PR counts to heat levels', () => {
    expect([0, 1, 2, 3, 4, 6, 7, 30].map(heatLevel)).toEqual([0, 1, 2, 2, 3, 3, 4, 4])
  })
})

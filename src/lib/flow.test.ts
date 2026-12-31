import { describe, expect, it } from 'vitest'
import {
  ageDays,
  agingDistribution,
  FLOW_WEEKS,
  flowWindow,
  flowWindowPulls,
  formatAgeDays,
  formatDuration,
  median,
  p75,
  quantile,
  reviewSummary,
  sizeDistribution,
  timeToMergeMs,
  timeToMergeStats,
  weeklyMerges,
} from './flow'

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

function merged(createdAt: string | null | undefined, mergedAt: string | null | undefined) {
  return { createdAt, mergedAt }
}

describe('quantiles', () => {
  it('interpolates between ranks without mutating the input', () => {
    const values = [4, 1, 3, 2]
    expect(quantile(values, 0.5)).toBe(2.5)
    expect(quantile(values, 0.75)).toBe(3.25)
    expect(values).toEqual([4, 1, 3, 2])
  })

  it('handles empty, single and odd-length samples', () => {
    expect(quantile([], 0.5)).toBeNull()
    expect(median([])).toBeNull()
    expect(p75([])).toBeNull()
    expect(median([5])).toBe(5)
    expect(p75([5])).toBe(5)
    expect(median([1, 2, 3, 4, 5])).toBe(3)
    expect(p75([1, 2, 3, 4, 5])).toBe(4)
    expect(quantile([10, 20], 0)).toBe(10)
    expect(quantile([10, 20], 1)).toBe(20)
  })
})

describe('time to merge', () => {
  it('computes duration and ignores missing, invalid and negative timestamps', () => {
    expect(timeToMergeMs(merged('2026-01-01T00:00:00Z', '2026-01-01T02:30:00Z'))).toBe(2.5 * HOUR)
    expect(timeToMergeMs(merged(null, '2026-01-01T02:30:00Z'))).toBeNull()
    expect(timeToMergeMs(merged('2026-01-01T00:00:00Z', null))).toBeNull()
    expect(timeToMergeMs(merged('not-a-date', '2026-01-01T02:30:00Z'))).toBeNull()
    expect(timeToMergeMs(merged('2026-01-01T02:30:00Z', '2026-01-01T00:00:00Z'))).toBeNull()
    expect(timeToMergeMs(merged('2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'))).toBe(0)
  })

  it('reports median and p75 over valid pulls', () => {
    const stats = timeToMergeStats([
      merged('2026-01-01T00:00:00Z', '2026-01-01T02:00:00Z'),
      merged('2026-01-01T00:00:00Z', '2026-01-01T04:00:00Z'),
      merged('2026-01-01T00:00:00Z', '2026-01-01T10:00:00Z'),
      merged(null, '2026-01-01T10:00:00Z'),
    ])
    expect(stats.count).toBe(3)
    expect(stats.medianMs).toBe(4 * HOUR)
    expect(stats.p75Ms).toBe(7 * HOUR)
  })

  it('returns empty stats when nothing has valid timestamps', () => {
    expect(timeToMergeStats([])).toEqual({ count: 0, medianMs: null, p75Ms: null })
    expect(timeToMergeStats([merged(null, null)])).toEqual({ count: 0, medianMs: null, p75Ms: null })
  })
})

describe('flow window', () => {
  it('builds trailing London weeks ending on the week containing today', () => {
    const window = flowWindow('2026-12-31', 3)
    expect(window.startDay).toBe('2026-12-14')
    expect(window.endDay).toBe('2026-12-31')
    expect(window.weekStarts).toEqual(['2026-12-14', '2026-12-21', '2026-12-28'])
    expect(flowWindow('2026-12-31').weekStarts).toHaveLength(FLOW_WEEKS)
    expect(flowWindow('2026-12-31').startDay).toBe('2026-10-12')
    expect(flowWindow('2026-12-31', 0).weekStarts).toEqual([])
  })

  it('keeps only pulls merged inside the window', () => {
    const pulls = [
      merged('2026-12-01T00:00:00Z', '2026-12-13T12:00:00Z'),
      merged('2026-12-10T00:00:00Z', '2026-12-14T00:00:00Z'),
      merged('2026-12-20T00:00:00Z', '2026-12-29T12:00:00Z'),
      merged('2026-12-20T00:00:00Z', '2026-12-31T12:00:00Z'),
      merged('2026-12-20T00:00:00Z', '2027-01-01T12:00:00Z'),
      merged('2026-12-20T00:00:00Z', null),
    ]
    const filtered = flowWindowPulls(pulls, '2026-12-31', 3)
    expect(filtered).toHaveLength(3)
    expect(filtered.map((pull) => pull.mergedAt)).toEqual([
      '2026-12-14T00:00:00Z',
      '2026-12-29T12:00:00Z',
      '2026-12-31T12:00:00Z',
    ])
  })

  it('groups weekly merged counts with weekly median and p75', () => {
    const pulls = [
      merged('2026-12-14T01:00:00Z', '2026-12-14T03:00:00Z'),
      merged('2026-12-15T01:00:00Z', '2026-12-15T05:00:00Z'),
      merged('2026-12-01T00:00:00Z', '2026-12-02T00:00:00Z'),
      merged('2026-12-28T01:00:00Z', '2026-12-29T11:00:00Z'),
      merged(null, '2026-12-30T10:00:00Z'),
    ]
    const weeks = weeklyMerges(pulls, '2026-12-31', 3)
    expect(weeks).toHaveLength(3)
    expect(weeks[0]).toMatchObject({
      startDay: '2026-12-14',
      endDay: '2026-12-20',
      merged: 2,
      medianMs: 3 * HOUR,
      p75Ms: 3.5 * HOUR,
    })
    expect(weeks[1]).toMatchObject({
      startDay: '2026-12-21',
      merged: 0,
      medianMs: null,
      p75Ms: null,
    })
    expect(weeks[2]).toMatchObject({
      startDay: '2026-12-28',
      endDay: '2027-01-03',
      merged: 2,
      medianMs: 34 * HOUR,
      p75Ms: 34 * HOUR,
    })
  })
})

describe('PR size distribution', () => {
  it('places landed line counts in inclusive buckets', () => {
    const sizes = sizeDistribution([
      { landedLines: 0 },
      { landedLines: 50 },
      { landedLines: 51 },
      { landedLines: 150 },
      { landedLines: 151 },
      { landedLines: 500 },
      { landedLines: 501 },
      { landedLines: 1500 },
      { landedLines: 1501 },
    ])
    expect(sizes.total).toBe(9)
    expect(sizes.buckets.map((bucket) => bucket.count)).toEqual([2, 2, 2, 2, 1])
    expect(sizes.buckets.map((bucket) => bucket.label)).toEqual([
      '0–50',
      '51–150',
      '151–500',
      '501–1,500',
      '1,501+',
    ])
    expect(sizes.buckets[0].share).toBeCloseTo(2 / 9)
    expect(sizes.buckets[4].share).toBeCloseTo(1 / 9)
    expect(sizes.medianLines).toBe(151)
    expect(sizes.p75Lines).toBe(501)
  })

  it('treats missing or negative lines as zero and handles no pulls', () => {
    const sizes = sizeDistribution([{ landedLines: null }, {}, { landedLines: -5 }])
    expect(sizes.total).toBe(3)
    expect(sizes.buckets[0].count).toBe(3)
    expect(sizes.medianLines).toBe(0)

    const empty = sizeDistribution([])
    expect(empty.total).toBe(0)
    expect(empty.medianLines).toBeNull()
    expect(empty.p75Lines).toBeNull()
    expect(empty.buckets.every((bucket) => bucket.count === 0 && bucket.share === 0)).toBe(true)
  })
})

describe('open PR age and aging buckets', () => {
  const now = new Date('2026-12-31T12:00:00Z')
  const ago = (days: number) => new Date(now.getTime() - days * DAY).toISOString()

  it('computes age in days and clamps future or invalid dates', () => {
    expect(ageDays(ago(2), now)).toBeCloseTo(2)
    expect(ageDays(ago(0.5), now)).toBeCloseTo(0.5)
    expect(ageDays(new Date(now.getTime() + DAY).toISOString(), now)).toBe(0)
    expect(ageDays(null, now)).toBeNull()
    expect(ageDays('not-a-date', now)).toBeNull()
  })

  it('groups ages into exclusive upper-bound buckets', () => {
    const result = agingDistribution(
      [
        { createdAt: ago(0.5) },
        { createdAt: ago(1) },
        { createdAt: ago(2.9) },
        { createdAt: ago(3) },
        { createdAt: ago(6.5) },
        { createdAt: ago(7) },
        { createdAt: ago(13.9) },
        { createdAt: ago(14) },
        { createdAt: ago(29.5) },
        { createdAt: ago(30) },
        { createdAt: null },
        { createdAt: 'not-a-date' },
      ],
      now,
    )
    expect(result.total).toBe(10)
    expect(result.buckets.map((bucket) => bucket.label)).toEqual([
      '<1d',
      '1–2d',
      '3–6d',
      '7–13d',
      '14–29d',
      '30d+',
    ])
    expect(result.buckets.map((bucket) => bucket.count)).toEqual([1, 2, 2, 2, 2, 1])
    expect(result.buckets[5].share).toBeCloseTo(0.1)
  })

  it('handles no open pulls', () => {
    const result = agingDistribution([], now)
    expect(result.total).toBe(0)
    expect(result.buckets.every((bucket) => bucket.count === 0 && bucket.share === 0)).toBe(true)
  })
})

describe('review summary', () => {
  const reviews = (author: string, createdAt: string) => ({ author, createdAt })
  const comment = (author: string, createdAt: string) => ({ author, createdAt })

  it('counts reviews and comments given on other people pulls, case-insensitively', () => {
    const summary = reviewSummary(
      [
        {
          repo: 'benstokoe/one',
          number: 1,
          author: 'someone',
          reviews: [
            reviews('BenStokoe', '2026-12-15T10:00:00Z'),
            reviews('someone-else', '2026-12-15T11:00:00Z'),
          ],
          comments: [comment('benstokoe', '2026-12-16T10:00:00Z')],
        },
        {
          repo: 'benstokoe/two',
          number: 2,
          author: 'other',
          reviews: [],
          comments: [comment('benstokoe', '2026-12-29T10:00:00Z')],
        },
        {
          repo: 'benstokoe/three',
          number: 3,
          author: 'benstokoe',
          reviews: [reviews('benstokoe', '2026-12-20T10:00:00Z')],
          comments: [comment('benstokoe', '2026-12-20T11:00:00Z')],
        },
        {
          repo: 'benstokoe/four',
          number: 4,
          author: 'other',
          reviews: [reviews('benstokoe', '2026-11-01T10:00:00Z')],
          comments: [],
        },
      ],
      'benstokoe',
      '2026-12-31',
      3,
    )
    expect(summary.prsReviewed).toBe(2)
    expect(summary.reviews).toBe(2)
    expect(summary.comments).toBe(2)
    expect(summary.total).toBe(4)
    expect(summary.weekly).toEqual([
      { startDay: '2026-12-14', count: 2 },
      { startDay: '2026-12-21', count: 0 },
      { startDay: '2026-12-28', count: 1 },
    ])
  })

  it('keeps totals when events fall outside the weekly window and ignores bad dates', () => {
    const summary = reviewSummary(
      [
        {
          repo: 'benstokoe/one',
          number: 1,
          author: 'other',
          reviews: [reviews('benstokoe', '2025-01-01T10:00:00Z'), reviews('benstokoe', 'not-a-date')],
          comments: [comment('benstokoe', '2026-12-15T10:00:00Z')],
        },
      ],
      'benstokoe',
      '2026-12-31',
    )
    expect(summary.prsReviewed).toBe(1)
    expect(summary.reviews).toBe(2)
    expect(summary.comments).toBe(1)
    expect(summary.weekly).toHaveLength(FLOW_WEEKS)
    expect(summary.weekly.reduce((sum, week) => sum + week.count, 0)).toBe(1)
  })

  it('returns empty weekly buckets for no review activity', () => {
    const summary = reviewSummary([], 'benstokoe', '2026-12-31')
    expect(summary.prsReviewed).toBe(0)
    expect(summary.reviews).toBe(0)
    expect(summary.comments).toBe(0)
    expect(summary.total).toBe(0)
    expect(summary.weekly).toHaveLength(FLOW_WEEKS)
    expect(summary.weekly.every((week) => week.count === 0)).toBe(true)
  })
})

describe('flow formatting', () => {
  it('formats durations from minutes through days', () => {
    expect(formatDuration(null)).toBe('—')
    expect(formatDuration(-1)).toBe('—')
    expect(formatDuration(30_000)).toBe('<1m')
    expect(formatDuration(90_000)).toBe('2m')
    expect(formatDuration(HOUR)).toBe('1h')
    expect(formatDuration(1.5 * HOUR)).toBe('1.5h')
    expect(formatDuration(9.6 * HOUR)).toBe('9.6h')
    expect(formatDuration(10 * HOUR)).toBe('10h')
    expect(formatDuration(47 * HOUR)).toBe('47h')
    expect(formatDuration(2 * DAY)).toBe('2d')
    expect(formatDuration(9.5 * DAY)).toBe('9.5d')
    expect(formatDuration(10.4 * DAY)).toBe('10d')
    expect(formatDuration(45 * DAY)).toBe('45d')
  })

  it('formats open PR ages compactly', () => {
    expect(formatAgeDays(null)).toBe('—')
    expect(formatAgeDays(-2)).toBe('<1h')
    expect(formatAgeDays(0.01)).toBe('<1h')
    expect(formatAgeDays(0.2)).toBe('5h')
    expect(formatAgeDays(1)).toBe('1d')
    expect(formatAgeDays(2.4)).toBe('2.4d')
    expect(formatAgeDays(9.96)).toBe('10d')
    expect(formatAgeDays(46.2)).toBe('46d')
  })
})

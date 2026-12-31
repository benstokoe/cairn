import { describe, expect, it } from 'vitest'
import type { DigestData } from '~/server/alltime'
import { renderDigestHtml, renderDigestText } from './digest'

const digest: DigestData = {
  weekStart: '2026-12-14',
  weekEnd: '2026-12-20',
  landedWork: 12,
  landedLines: 1234,
  repos: [{ repo: 'benstokoe/cairn', repoName: 'cairn', landedWork: 12, landedLines: 1234, source: 'owned' }],
  bestDay: {
    day: '2026-12-16',
    landedWork: 5,
    landedLines: 500,
    repos: [],
    prs: [],
  },
  streak: 9,
  days: [
    { day: '2026-12-14', landedWork: 3, landedLines: 300 },
    { day: '2026-12-15', landedWork: 0, landedLines: 0 },
  ],
  topPrs: [],
  prs: [],
  timeZone: 'Europe/London',
  timeZoneLabel: 'London',
  streakConfig: { timeZone: 'Europe/London', restDays: [5, 6], graceDays: 1, graceWindowDays: 7 },
}

describe('weekly digest rendering', () => {
  it('prints last week totals as text', () => {
    const text = renderDigestText(digest)
    expect(text).toContain('PRs merged:   12')
    expect(text).toContain('Landed lines: 1,234')
    expect(text).toContain('Streak:       9 days')
    expect(text).toContain('Streak rules: rest days Sat, Sun · 1 grace day per 7 days')
    expect(text).toContain('Mon 14 Dec – Sun 20 Dec · London')
    expect(text).toContain('cairn')
  })

  it('renders an HTML email with escaped values', () => {
    const html = renderDigestHtml(digest)
    expect(html).toContain('Cairn weekly digest')
    expect(html).toContain('1,234')
    expect(html).toContain('Mon 14 Dec – Sun 20 Dec · London')
    expect(html).toContain('Active days only · rest days Sat, Sun · 1 grace day per 7 days')
    expect(html).not.toContain('<script')
  })

  it('uses the configured zone label and tolerates old digest snapshots', () => {
    const zone = renderDigestText({
      ...digest,
      timeZone: 'America/New_York',
      timeZoneLabel: 'New York',
      streakConfig: { ...digest.streakConfig, restDays: [], graceDays: 0 },
    })
    expect(zone).toContain('· New York')
    expect(zone).toContain('Streak rules: no rest days · no grace days')
    const old = renderDigestHtml({
      ...digest,
      timeZone: undefined as unknown as string,
      timeZoneLabel: undefined as unknown as string,
    })
    expect(old).toContain('· London')
    expect(old).toContain('Active days only · rest days Sat, Sun · 1 grace day per 7 days')
  })
})

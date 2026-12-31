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
}

describe('weekly digest rendering', () => {
  it('prints last week totals as text', () => {
    const text = renderDigestText(digest)
    expect(text).toContain('PRs merged:   12')
    expect(text).toContain('Landed lines: 1,234')
    expect(text).toContain('Streak:       9 days')
    expect(text).toContain('cairn')
  })

  it('renders an HTML email with escaped values', () => {
    const html = renderDigestHtml(digest)
    expect(html).toContain('Cairn weekly digest')
    expect(html).toContain('1,234')
    expect(html).not.toContain('<script')
  })
})

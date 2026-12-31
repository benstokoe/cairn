import { describe, expect, it } from 'vitest'
import { badgeInput, badgeValue, buildBadgeSvg, measureText, parseBadgeStat } from './badge'
import type { DashboardData } from './dashboard'

function fakeData(prsToday: number, streak: number): DashboardData {
  return { todaySummary: { landedWork: prsToday }, streak } as unknown as DashboardData
}

describe('badge', () => {
  it('defaults stat to prs and accepts streak', () => {
    expect(parseBadgeStat(null)).toBe('prs')
    expect(parseBadgeStat('nope')).toBe('prs')
    expect(parseBadgeStat('streak')).toBe('streak')
    expect(parseBadgeStat('prs')).toBe('prs')
  })

  it('formats values with correct pluralisation', () => {
    expect(badgeValue({ stat: 'prs', value: 1 })).toBe('1 PR today')
    expect(badgeValue({ stat: 'prs', value: 4 })).toBe('4 PRs today')
    expect(badgeValue({ stat: 'streak', value: 1 })).toBe('1 day streak')
    expect(badgeValue({ stat: 'streak', value: 12 })).toBe('12 days streak')
  })

  it('pulls today PRs or streak from the dashboard snapshot', () => {
    const data = fakeData(3, 9)
    expect(badgeInput(data, 'prs')).toEqual({ stat: 'prs', value: 3 })
    expect(badgeInput(data, 'streak')).toEqual({ stat: 'streak', value: 9 })
  })

  it('renders an SVG with light/dark styling and no data placeholder', () => {
    const svg = buildBadgeSvg({ stat: 'prs', value: 4 })
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"')
    expect(svg).toContain('prefers-color-scheme:dark')
    expect(svg).toContain('4 PRs today')
    expect(svg).toContain('aria-label="Cairn — 4 PRs today"')
    const cold = buildBadgeSvg(badgeInput(null, 'streak'))
    expect(cold).toContain('—')
    expect(cold).toContain('warm this badge')
  })

  it('sizes text and scales with digits', () => {
    expect(measureText('4 PRs today')).toBeLessThan(measureText('100 PRs today'))
    const wide = buildBadgeSvg({ stat: 'streak', value: 120 })
    const narrow = buildBadgeSvg({ stat: 'streak', value: 7 })
    expect(Number(wide.match(/width="(\d+)"/)?.[1])).toBeGreaterThan(
      Number(narrow.match(/width="(\d+)"/)?.[1]),
    )
  })
})

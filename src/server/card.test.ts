import { describe, expect, it } from 'vitest'
import { buildCardSvg, buildStreakCardSvg, cardInput, parseCardPath } from './card'
import type { DashboardData } from './dashboard'

function fakeData(streak: number, todayPrs: number): DashboardData {
  return {
    streak,
    todaySummary: { landedWork: todayPrs },
    allTime: {
      landedWork: 345,
      landedLines: 123456,
      activeDays: 128,
      earliestDay: '2024-01-02',
      repos: 6,
      longestStreak: 21,
    },
  } as unknown as DashboardData
}

describe('card', () => {
  it('maps card paths to kinds and rejects unknown files', () => {
    expect(parseCardPath('streak.svg')).toBe('streak')
    expect(parseCardPath('alltime.svg')).toBe('alltime')
    expect(parseCardPath('badge.svg')).toBeNull()
    expect(parseCardPath(null)).toBeNull()
  })

  it('pulls warm snapshot values for each card', () => {
    const data = fakeData(12, 3)
    expect(cardInput(data, 'streak')).toMatchObject({
      kind: 'streak',
      streak: 12,
      todayPrs: 3,
      longestStreak: 21,
      activeDays: 128,
    })
    expect(cardInput(data, 'alltime')).toMatchObject({
      kind: 'alltime',
      landedWork: 345,
      landedLines: 123456,
      activeDays: 128,
      repos: 6,
    })
  })

  it('renders the streak card from a warm snapshot', () => {
    const svg = buildCardSvg(cardInput(fakeData(12, 3), 'streak'))
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="208"')
    expect(svg).toContain('prefers-color-scheme:dark')
    expect(svg).toContain('aria-label="Cairn — 12 day streak"')
    expect(svg).toContain('consecutive days')
    expect(svg).toContain('Longest streak')
    expect(svg).toContain('>21<tspan')
    expect(svg).toContain('Active days')
    expect(svg).toContain('PRs today')
    expect(svg).toContain('>3<')
  })

  it('renders the all-time card from a warm snapshot', () => {
    const svg = buildCardSvg(cardInput(fakeData(12, 3), 'alltime'))
    expect(svg).toContain('aria-label="Cairn — 345 pull requests merged all time"')
    expect(svg).toContain('ALL TIME')
    expect(svg).toContain('pull requests merged')
    expect(svg).toContain('345')
    expect(svg).toContain('Landed lines')
    expect(svg).toContain('123,456')
    expect(svg).toContain('Active days')
    expect(svg).toContain('Repos')
    expect(svg).toContain('>6<')
  })

  it('switches palette with prefers-color-scheme for light and dark', () => {
    const svg = buildStreakCardSvg(cardInput(fakeData(5, 1), 'streak'))
    expect(svg).toContain('.surface{fill:#fdfaf4}')
    expect(svg).toContain('.ink{fill:#1d1a16}')
    expect(svg).toContain('.accent{fill:#c2410c}')
    expect(svg).toContain('@media (prefers-color-scheme:dark)')
    expect(svg).toContain('.surface{fill:#15171a}')
    expect(svg).toContain('.ink{fill:#f4efe6}')
    expect(svg).toContain('.accent{fill:#ff8a54}')
    expect(svg).toContain('.mark-mid{fill:#f4efe6}')
  })

  it('switches to a compact layout inside narrow README embeds', () => {
    const svg = buildCardSvg(cardInput(fakeData(12, 3), 'streak'))
    expect(svg).toContain('.small{display:none}')
    expect(svg).toContain('@media (max-width:520px)')
    expect(svg).toContain('class="wide"')
    expect(svg).toContain('class="small"')
  })

  it('renders a placeholder for a cold snapshot', () => {
    const streak = buildCardSvg(cardInput(null, 'streak'))
    const alltime = buildCardSvg(cardInput(null, 'alltime'))
    for (const svg of [streak, alltime]) {
      expect(svg).toContain('—')
      expect(svg).toContain('open Cairn signed in to warm this card')
      expect(svg).toContain('aria-label="Cairn — open the dashboard once to warm this card"')
      expect(svg).toContain('width="800" height="208"')
    }
  })

  it('keeps the streak card working on an older snapshot without all-time totals', () => {
    const old = { streak: 4, todaySummary: { landedWork: 2 } } as unknown as DashboardData
    const streak = buildStreakCardSvg(cardInput(old, 'streak'))
    expect(streak).toContain('aria-label="Cairn — 4 day streak"')
    expect(streak).toContain('>4<')
    expect(streak).toContain('>—<')
    const alltime = buildCardSvg(cardInput(old, 'alltime'))
    expect(alltime).toContain('aria-label="Cairn — open the dashboard once to warm this card"')
  })

  it('shrinks long all-time numbers so the stat columns keep their space', () => {
    const data = {
      streak: 1,
      todaySummary: { landedWork: 0 },
      allTime: {
        landedWork: 1,
        landedLines: 1234567890,
        activeDays: 400,
        earliestDay: '2015-01-01',
        repos: 12,
        longestStreak: 100,
      },
    } as unknown as DashboardData
    const svg = buildCardSvg(cardInput(data, 'alltime'))
    expect(svg).toContain('1 pull request merged')
    expect(svg).toContain('aria-label="Cairn — 1 pull request merged all time"')
    expect(svg).toContain('font-size="20"')
  })
})

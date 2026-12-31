import { describe, expect, it } from 'vitest'
import { type WidgetTodaySource, widgetTodayResponse } from './widget'

const source: WidgetTodaySource = {
  generatedAt: '2026-12-31T09:00:00.000Z',
  today: '2026-12-31',
  timeZone: 'Europe/London',
  timeZoneLabel: 'London',
  streakConfig: { timeZone: 'Europe/London', restDays: [5, 6], graceDays: 1, graceWindowDays: 7 },
  todaySummary: {
    day: '2026-12-31',
    landedWork: 0,
    landedLines: 0,
    repos: [],
    prs: [],
  },
  streak: 16,
  weekSoFar: {
    days: [
      { day: '2026-12-28', landedWork: 3, landedLines: 400, isToday: false, isFuture: false },
      { day: '2026-12-29', landedWork: 2, landedLines: 300, isToday: false, isFuture: false },
      { day: '2026-12-30', landedWork: 0, landedLines: 0, isToday: false, isFuture: false },
      { day: '2026-12-31', landedWork: 0, landedLines: 0, isToday: true, isFuture: false },
      { day: '2027-01-01', landedWork: 0, landedLines: 0, isToday: false, isFuture: true },
      { day: '2027-01-02', landedWork: 0, landedLines: 0, isToday: false, isFuture: true },
      { day: '2027-01-03', landedWork: 0, landedLines: 0, isToday: false, isFuture: true },
    ],
    landedWork: 5,
    landedLines: 700,
  },
  goal: { target: 20, landedWork: 5 },
}

describe('widget today payload', () => {
  it('carries goal, risk and check-in fields', () => {
    expect(widgetTodayResponse(source, { days: {} })).toEqual({
      generatedAt: '2026-12-31T09:00:00.000Z',
      day: '2026-12-31',
      timeZone: 'Europe/London',
      timeZoneLabel: 'London',
      streakConfig: { timeZone: 'Europe/London', restDays: [5, 6], graceDays: 1, graceWindowDays: 7 },
      landedWork: 0,
      landedLines: 0,
      repos: [],
      prs: [],
      streak: 16,
      weekSoFar: source.weekSoFar,
      goal: { target: 20, landedWork: 5 },
      checkedIn: false,
      checkedInAt: null,
      streakAtRisk: true,
    })
  })

  it('reports a check-in for today and risk cleared by landed work', () => {
    const worked: WidgetTodaySource = {
      ...source,
      todaySummary: { ...source.todaySummary, landedWork: 1, landedLines: 120 },
      goal: { target: 20, landedWork: 6 },
    }
    const payload = widgetTodayResponse(worked, { days: { '2026-12-31': '2026-12-31T08:00:00.000Z' } })
    expect(payload.checkedIn).toBe(true)
    expect(payload.checkedInAt).toBe('2026-12-31T08:00:00.000Z')
    expect(payload.streakAtRisk).toBe(false)
    expect(payload.landedWork).toBe(1)
    expect(payload.goal).toEqual({ target: 20, landedWork: 6 })
  })
})

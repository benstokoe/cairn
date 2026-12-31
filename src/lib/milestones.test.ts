import { describe, expect, it } from 'vitest'
import { crossedToday, milestonesFor } from './milestones'

const STRICT = { timeZone: 'Europe/London', restDays: [], graceDays: 0, graceWindowDays: 7 }

function day(day: string, landedWork: number, landedLines = landedWork * 100) {
  return { day, landedWork, landedLines }
}

describe('milestonesFor', () => {
  it('dates each PR and line threshold on the day cumulative totals reach it', () => {
    const result = milestonesFor({
      today: '2026-01-04',
      earliestDay: '2026-01-01',
      days: [
        day('2026-01-01', 30, 600),
        day('2026-01-02', 25, 500),
        day('2026-01-03', 55, 1000),
        day('2026-01-04', 0, 0),
      ],
      streak: 0,
    })
    const pr50 = result.crossed.find((entry) => entry.id === 'prs-50')
    expect(pr50?.achievedDay).toBe('2026-01-02')
    const pr100 = result.crossed.find((entry) => entry.id === 'prs-100')
    expect(pr100?.achievedDay).toBe('2026-01-03')
    const lines1k = result.crossed.find((entry) => entry.id === 'lines-1000')
    expect(lines1k?.achievedDay).toBe('2026-01-02')
    expect(result.crossed.some((entry) => entry.id === 'lines-10000')).toBe(false)
  })

  it('reports next milestone progress and projections from pace', () => {
    const result = milestonesFor({
      today: '2026-01-05',
      earliestDay: '2026-01-01',
      days: [
        day('2026-01-01', 20, 2000),
        day('2026-01-02', 20, 2000),
        day('2026-01-03', 20, 2000),
        day('2026-01-04', 10, 1000),
        day('2026-01-05', 3, 300),
      ],
      streak: 2,
    })
    expect(result.totals).toEqual({ prs: 73, lines: 7300 })
    expect(result.next.prs.threshold).toBe(100)
    expect(result.next.prs.from).toBe(50)
    expect(result.next.prs.remaining).toBe(27)
    expect(result.next.prs.progress).toBeCloseTo(23 / 50)
    expect(result.next.lines.threshold).toBe(10000)
    expect(result.next.lines.remaining).toBe(2700)
    expect(result.next.streak.threshold).toBe(3)
    expect(result.next.streak.remaining).toBe(1)
    expect(result.next.streak.projectedDay).toBeNull()
    expect(result.next.prs.projectedDay).toBe('2026-01-07')
    expect(result.nextUp.kind).toBe('lines')
  })

  it('records a streak threshold once, on the first run that reaches it', () => {
    const days = []
    for (let date = 1; date <= 9; date++) {
      days.push(day(`2026-01-0${date}`, 1, 100))
    }
    days.push(day('2026-01-10', 0, 0))
    for (let date = 11; date <= 18; date++) {
      days.push(day(`2026-01-${date}`, 1, 100))
    }
    const result = milestonesFor({
      today: '2026-01-18',
      earliestDay: '2026-01-01',
      days,
      streak: 8,
      streakConfig: STRICT,
    })
    const streakCrossings = result.crossed.filter((entry) => entry.kind === 'streak')
    expect(streakCrossings.map((entry) => entry.id)).toEqual(['streak-3', 'streak-7'])
    expect(streakCrossings[0].achievedDay).toBe('2026-01-03')
    expect(streakCrossings[1].achievedDay).toBe('2026-01-07')
    expect(result.next.streak.threshold).toBe(14)
    expect(result.next.streak.from).toBe(7)
    expect(result.next.streak.progress).toBeCloseTo(1 / 7)
  })

  it('extends the ladder past the largest threshold and handles a quiet day', () => {
    const result = milestonesFor({
      today: '2026-01-02',
      earliestDay: '2026-01-01',
      days: [day('2026-01-01', 60000, 12000000), day('2026-01-02', 0, 0)],
      streak: 0,
    })
    expect(result.next.prs.threshold).toBe(100000)
    expect(result.next.lines.threshold).toBe(20000000)
    expect(crossedToday(result)).toEqual([])
    expect(result.nextUp).not.toBeNull()
  })

  it('flags milestones crossed today', () => {
    const result = milestonesFor({
      today: '2026-01-02',
      earliestDay: '2026-01-01',
      days: [day('2026-01-01', 9, 900), day('2026-01-02', 1, 100)],
      streak: 2,
    })
    expect(crossedToday(result).map((entry) => entry.id)).toEqual(['prs-10', 'lines-1000'])
  })
})

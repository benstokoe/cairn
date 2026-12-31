import { describe, expect, it } from 'vitest'
import { newRecords, personalRecords, type RecordsInput } from './records'

const STRICT = { timeZone: 'Europe/London', restDays: [], graceDays: 0, graceWindowDays: 7 }

function day(day: string, landedWork: number, landedLines = landedWork * 100) {
  return { day, landedWork, landedLines }
}

function input(days: RecordsInput['days'], today: string, earliestDay: string): RecordsInput {
  const weeks: RecordsInput['weeks'] = []
  const byStart = new Map<string, { startDay: string; landedWork: number; landedLines: number }>()
  for (const entry of days) {
    const [year, month, date] = entry.day.split('-').map(Number)
    const weekday = (new Date(Date.UTC(year, month - 1, date)).getUTCDay() + 6) % 7
    const start = new Date(Date.UTC(year, month - 1, date - weekday)).toISOString().slice(0, 10)
    const current = byStart.get(start) ?? { startDay: start, landedWork: 0, landedLines: 0 }
    current.landedWork += entry.landedWork
    current.landedLines += entry.landedLines
    byStart.set(start, current)
  }
  weeks.push(...byStart.values())
  return { today, earliestDay, days, weeks, streakConfig: STRICT }
}

describe('personalRecords', () => {
  it('picks best day by PRs and by lines, best week, best month and longest streak', () => {
    const data = input(
      [
        day('2026-11-30', 3, 50),
        day('2026-12-01', 5, 900),
        day('2026-12-02', 0, 0),
        day('2026-12-03', 2, 250),
        day('2026-12-04', 4, 600),
        day('2026-12-07', 1, 80),
        day('2026-12-08', 0, 0),
        day('2026-12-09', 0, 0),
        day('2026-12-10', 0, 0),
        day('2026-12-11', 0, 0),
        day('2026-12-12', 0, 0),
        day('2026-12-13', 0, 0),
        day('2026-12-14', 2, 140),
        day('2026-12-15', 1, 60),
      ],
      '2026-12-15',
      '2026-11-30',
    )
    const records = personalRecords(data)
    expect(records.bestDay).toEqual({ day: '2026-12-01', landedWork: 5, landedLines: 900 })
    expect(records.bestDayLines).toEqual({ day: '2026-12-01', landedWork: 5, landedLines: 900 })
    expect(records.bestWeek).toEqual({
      startDay: '2026-11-30',
      endDay: '2026-12-06',
      landedWork: 14,
      landedLines: 1800,
      inProgress: false,
    })
    expect(records.bestMonth).toMatchObject({ month: '2026-12', landedWork: 15, landedLines: 2030 })
    expect(records.longestStreak).toEqual({
      length: 2,
      startDay: '2026-12-14',
      endDay: '2026-12-15',
      current: true,
    })
  })

  it('returns empty records when nothing has landed', () => {
    const today = '2026-12-15'
    const records = personalRecords({
      today,
      earliestDay: today,
      days: [day(today, 0, 0)],
      weeks: [{ startDay: '2026-12-14', landedWork: 0, landedLines: 0 }],
    })
    expect(records).toEqual({
      bestDay: null,
      bestDayLines: null,
      bestWeek: null,
      bestMonth: null,
      longestStreak: null,
    })
  })
})

describe('newRecords', () => {
  it('claims a day record only when prior all-time days exist and today beats them', () => {
    const quiet = input([day('2026-12-10', 3, 900), day('2026-12-15', 0, 0)], '2026-12-15', '2026-12-10')
    expect(newRecords(quiet)).toEqual([])

    const first = input([day('2026-12-15', 4, 400)], '2026-12-15', '2026-12-15')
    expect(newRecords(first)).toEqual([])

    const tied = input([day('2026-12-10', 4, 900), day('2026-12-15', 4, 400)], '2026-12-15', '2026-12-10')
    expect(newRecords(tied)).toEqual([])

    const beaten = input([day('2026-12-10', 4, 900), day('2026-12-15', 5, 1200)], '2026-12-15', '2026-12-10')
    expect(newRecords(beaten)).toEqual([
      { kind: 'day', value: 5, priorValue: 4, priorDay: '2026-12-10' },
      { kind: 'day-lines', value: 1200, priorValue: 900, priorDay: '2026-12-10' },
      { kind: 'week', value: 5, priorValue: 4, priorDay: '2026-12-07' },
    ])
  })

  it('claims a week record mid-week only when it already beats the best completed week', () => {
    const days = [
      day('2026-12-07', 4, 400),
      day('2026-12-08', 4, 400),
      day('2026-12-14', 3, 300),
      day('2026-12-15', 3, 300),
    ]
    const short = newRecords(input(days, '2026-12-15', '2026-12-07'))
    expect(short.filter((record) => record.kind === 'week')).toEqual([])

    const longer = [...days, day('2026-12-16', 3, 300)]
    const beaten = newRecords(input(longer, '2026-12-16', '2026-12-07'))
    expect(beaten).toContainEqual({ kind: 'week', value: 9, priorValue: 8, priorDay: '2026-12-07' })
  })

  it('claims a streak record when the current run beats the longest earlier run', () => {
    const days = [
      day('2026-12-01', 1),
      day('2026-12-02', 1),
      day('2026-12-05', 1),
      day('2026-12-06', 1),
      day('2026-12-07', 1),
    ]
    const records = newRecords(input(days, '2026-12-07', '2026-12-01'))
    expect(records).toContainEqual({
      kind: 'streak',
      value: 3,
      priorValue: 2,
      priorDay: '2026-12-02',
    })
  })
})

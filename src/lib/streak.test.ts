import { describe, expect, it } from 'vitest'
import { startOfDayUtc, toDayString } from './domain'
import {
  currentStreak,
  currentStreakFromHasWork,
  DEFAULT_STREAK_CONFIG,
  GRACE_DAYS_ERROR,
  GRACE_WINDOW_ERROR,
  longestStreak,
  normalizeRestDays,
  normalizeStreakConfig,
  REST_DAYS_ERROR,
  restDaysLabel,
  type StreakConfig,
  streakConfigCopy,
  streakConfigSignature,
  streakRuns,
  TIME_ZONE_ERROR,
  validateStreakConfig,
  WEEKDAY_LABELS,
} from './streak'

const strict: StreakConfig = { timeZone: 'Europe/London', restDays: [], graceDays: 0, graceWindowDays: 7 }

describe('time zone day boundaries', () => {
  it('buckets the same instant by the configured zone', () => {
    const instant = new Date('2026-01-05T00:30:00Z')
    expect(toDayString(instant, 'Europe/London')).toBe('2026-01-05')
    expect(toDayString(instant, 'America/New_York')).toBe('2026-01-04')
  })

  it('handles summer offset and starts days at local midnight', () => {
    const instant = new Date('2026-07-01T23:30:00Z')
    expect(toDayString(instant, 'Europe/London')).toBe('2026-07-02')
    expect(toDayString(instant, 'America/New_York')).toBe('2026-07-01')
    expect(startOfDayUtc('2026-07-01', 'Europe/London').toISOString()).toBe('2026-06-30T23:00:00.000Z')
    expect(startOfDayUtc('2026-01-05', 'Europe/London').toISOString()).toBe('2026-01-05T00:00:00.000Z')
  })
})

describe('streak config validation and copy', () => {
  it('normalizes and validates a config without dropping explicit empty rest days', () => {
    expect(
      validateStreakConfig({
        timeZone: ' Europe/Paris ',
        restDays: [6, 5, 5],
        graceDays: 2,
        graceWindowDays: 14,
      }),
    ).toEqual({
      config: { timeZone: 'Europe/Paris', restDays: [5, 6], graceDays: 2, graceWindowDays: 14 },
      error: null,
    })
    expect(validateStreakConfig({ ...strict, timeZone: 'UTC', restDays: [] }).config?.restDays).toEqual([])
    expect(normalizeStreakConfig({ restDays: [] })).toMatchObject({ restDays: [], timeZone: 'Europe/London' })
  })

  it('reports the exact validation errors', () => {
    expect(validateStreakConfig(null)).toEqual({ config: null, error: 'Streak settings are missing.' })
    expect(validateStreakConfig({ ...strict, timeZone: 'Mars/Olympus' })).toEqual({
      config: null,
      error: TIME_ZONE_ERROR,
    })
    expect(validateStreakConfig({ ...strict, restDays: [7] })).toEqual({
      config: null,
      error: REST_DAYS_ERROR,
    })
    expect(validateStreakConfig({ ...strict, restDays: 'Sat' })).toEqual({
      config: null,
      error: REST_DAYS_ERROR,
    })
    for (const graceDays of [-1, 8, 1.5, '1']) {
      expect(validateStreakConfig({ ...strict, graceDays })).toEqual({
        config: null,
        error: GRACE_DAYS_ERROR,
      })
    }
    for (const graceWindowDays of [0, 31, 1.5, '7']) {
      expect(validateStreakConfig({ ...strict, graceWindowDays })).toEqual({
        config: null,
        error: GRACE_WINDOW_ERROR,
      })
    }
  })

  it('falls back to defaults when normalizing stored or malformed values', () => {
    expect(normalizeStreakConfig(undefined)).toEqual(DEFAULT_STREAK_CONFIG)
    expect(
      normalizeStreakConfig({ timeZone: 'Bad/Zone', restDays: ['Sat'], graceDays: 99, graceWindowDays: 0 }),
    ).toEqual(DEFAULT_STREAK_CONFIG)
    expect(normalizeRestDays([2, 2, 0])).toEqual([0, 2])
    expect(normalizeRestDays([-1])).toBeNull()
  })

  it('labels rest days and summaries', () => {
    expect(WEEKDAY_LABELS).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
    expect(restDaysLabel([])).toBe('No rest days')
    expect(restDaysLabel([0, 1, 2, 3, 4, 5, 6])).toBe('Every day is a rest day')
    expect(restDaysLabel([6, 5])).toBe('Sat, Sun')
    expect(streakConfigCopy(DEFAULT_STREAK_CONFIG)).toBe('rest days Sat, Sun · 1 grace day per 7 days')
    expect(streakConfigCopy({ ...DEFAULT_STREAK_CONFIG, restDays: [], graceDays: 0 })).toBe(
      'no rest days · no grace days',
    )
    expect(streakConfigCopy({ ...DEFAULT_STREAK_CONFIG, restDays: [], graceDays: 2 })).toBe(
      'no rest days · 2 grace days per 7 days',
    )
    expect(streakConfigCopy({ ...DEFAULT_STREAK_CONFIG, graceDays: 1, graceWindowDays: 1 })).toBe(
      'rest days Sat, Sun · 1 grace day per 1 day',
    )
  })

  it('signs normalized config changes', () => {
    expect(streakConfigSignature({ ...DEFAULT_STREAK_CONFIG, restDays: [6, 5] })).toBe(
      streakConfigSignature(DEFAULT_STREAK_CONFIG),
    )
    expect(streakConfigSignature({ ...DEFAULT_STREAK_CONFIG, timeZone: 'UTC' })).not.toBe(
      streakConfigSignature(DEFAULT_STREAK_CONFIG),
    )
    expect(streakConfigSignature({ ...DEFAULT_STREAK_CONFIG, graceDays: 0 })).not.toBe(
      streakConfigSignature(DEFAULT_STREAK_CONFIG),
    )
    expect(streakConfigSignature({ ...DEFAULT_STREAK_CONFIG, graceWindowDays: 14 })).not.toBe(
      streakConfigSignature(DEFAULT_STREAK_CONFIG),
    )
    expect(streakConfigSignature({ ...DEFAULT_STREAK_CONFIG, restDays: [5] })).not.toBe(
      streakConfigSignature(DEFAULT_STREAK_CONFIG),
    )
  })
})

describe('streakRuns fairness rules', () => {
  it('skips quiet rest days without burning grace', () => {
    const config = { ...strict, restDays: [5, 6] }
    const runs = streakRuns(['2026-12-04', '2026-12-07'], '2026-12-08', config)
    expect(runs).toHaveLength(1)
    expect(runs[0]).toMatchObject({
      startDay: '2026-12-04',
      endDay: '2026-12-07',
      length: 2,
      activeDays: ['2026-12-04', '2026-12-07'],
      current: true,
    })
    expect(currentStreak(runs)).toBe(2)
  })

  it('counts work landed on a rest day as an active day', () => {
    const config = { ...strict, restDays: [5, 6] }
    const runs = streakRuns(['2026-12-05', '2026-12-06'], '2026-12-06', config)
    expect(runs[0]).toMatchObject({
      length: 2,
      activeDays: ['2026-12-05', '2026-12-06'],
      current: true,
    })
  })

  it('bridges one quiet day with grace without counting it active', () => {
    const config: StreakConfig = { ...strict, graceDays: 1 }
    const runs = streakRuns(['2026-12-07', '2026-12-09'], '2026-12-09', config)
    expect(runs).toHaveLength(1)
    expect(runs[0]).toMatchObject({
      startDay: '2026-12-07',
      endDay: '2026-12-09',
      length: 2,
      activeDays: ['2026-12-07', '2026-12-09'],
      current: true,
    })
  })

  it('breaks the run when misses exceed the grace allowance', () => {
    const config: StreakConfig = { ...strict, graceDays: 1 }
    const runs = streakRuns(['2026-12-07', '2026-12-10'], '2026-12-10', config)
    expect(runs.map((run) => run.length)).toEqual([1, 1])
    expect(runs.map((run) => run.current)).toEqual([false, true])
    expect(currentStreak(runs)).toBe(1)
    expect(longestStreak(runs)?.length).toBe(1)
  })

  it('treats a quiet today as pending, not missed', () => {
    const config = { ...strict, graceDays: 0 }
    const runs = streakRuns(['2026-12-07', '2026-12-08'], '2026-12-09', config)
    expect(runs[0]).toMatchObject({ length: 2, current: true })
    expect(currentStreak(runs)).toBe(2)
    const broken = streakRuns(['2026-12-07', '2026-12-08'], '2026-12-10', config)
    expect(broken[0]).toMatchObject({ length: 2, current: false })
    expect(currentStreak(broken)).toBe(0)
  })

  it('keeps a weekend rest gap alive before a quiet today', () => {
    const config = { ...strict, restDays: [5, 6], graceDays: 0 }
    const pending = streakRuns(['2026-12-04'], '2026-12-07', config)
    expect(pending[0]).toMatchObject({ length: 1, current: true })
    const missedMonday = streakRuns(['2026-12-04'], '2026-12-08', config)
    expect(missedMonday[0]).toMatchObject({ length: 1, current: false })
    expect(currentStreak(missedMonday)).toBe(0)
  })

  it('spends grace on the newest gap first', () => {
    const config: StreakConfig = { ...strict, graceDays: 1 }
    const runs = streakRuns(['2026-12-07', '2026-12-09'], '2026-12-11', config)
    expect(runs.map((run) => run.activeDays)).toEqual([['2026-12-07'], ['2026-12-09']])
    expect(runs.map((run) => run.current)).toEqual([false, true])
    expect(currentStreak(runs)).toBe(1)
  })

  it('shares one grace window across gaps in the same week', () => {
    const weekly: StreakConfig = { ...strict, graceDays: 1, graceWindowDays: 7 }
    const runs = streakRuns(['2026-12-07', '2026-12-09', '2026-12-11'], '2026-12-11', weekly)
    expect(runs.map((run) => run.activeDays)).toEqual([['2026-12-07'], ['2026-12-09', '2026-12-11']])
    expect(currentStreak(runs)).toBe(2)
  })

  it('resets the grace allowance for each rolling window and run', () => {
    const daily: StreakConfig = { ...strict, graceDays: 1, graceWindowDays: 1 }
    const runs = streakRuns(['2026-12-07', '2026-12-09', '2026-12-11'], '2026-12-11', daily)
    expect(runs).toHaveLength(1)
    expect(runs[0]).toMatchObject({
      length: 3,
      activeDays: ['2026-12-07', '2026-12-09', '2026-12-11'],
      current: true,
    })
  })

  it('lets a fresh run use its own grace budget after a break', () => {
    const config: StreakConfig = { ...strict, graceDays: 1, graceWindowDays: 7 }
    const runs = streakRuns(['2026-12-01', '2026-12-03', '2026-12-09', '2026-12-11'], '2026-12-11', config)
    expect(runs.map((run) => run.activeDays)).toEqual([
      ['2026-12-01', '2026-12-03'],
      ['2026-12-09', '2026-12-11'],
    ])
    expect(runs.map((run) => run.current)).toEqual([false, true])
  })

  it('ignores future days beyond today and returns no runs without work', () => {
    expect(streakRuns([], '2026-12-11', strict)).toEqual([])
    expect(streakRuns(['2026-12-15'], '2026-12-11', strict)).toEqual([])
    expect(streakRuns(['2026-12-11', '2026-12-15'], '2026-12-11', strict)[0].activeDays).toEqual([
      '2026-12-11',
    ])
  })

  it('tracks start, end, active days and the longest historical run', () => {
    const config = { ...strict, graceDays: 0 }
    const runs = streakRuns(
      ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-07', '2026-12-08', '2026-12-11'],
      '2026-12-11',
      config,
    )
    expect(
      runs.map((run) => ({ start: run.startDay, end: run.endDay, length: run.length, current: run.current })),
    ).toEqual([
      { start: '2026-12-01', end: '2026-12-03', length: 3, current: false },
      { start: '2026-12-07', end: '2026-12-08', length: 2, current: false },
      { start: '2026-12-11', end: '2026-12-11', length: 1, current: true },
    ])
    expect(longestStreak(runs)).toMatchObject({ length: 3, startDay: '2026-12-01', endDay: '2026-12-03' })
  })

  it('handles every day as a rest day', () => {
    const allRest: StreakConfig = {
      ...strict,
      restDays: [0, 1, 2, 3, 4, 5, 6],
      graceDays: 0,
    }
    const runs = streakRuns(['2026-12-07'], '2026-12-11', allRest)
    expect(runs[0]).toMatchObject({ length: 1, current: true })
  })
})

describe('currentStreakFromHasWork matches streakRuns', () => {
  const cases: { label: string; worked: string[]; today: string; config: StreakConfig }[] = [
    {
      label: 'quiet today pending with no grace',
      worked: ['2026-12-07', '2026-12-08'],
      today: '2026-12-09',
      config: { ...strict, graceDays: 0 },
    },
    {
      label: 'quiet today pending with rest days',
      worked: ['2026-12-04', '2026-12-07'],
      today: '2026-12-08',
      config: { ...strict, restDays: [5, 6], graceDays: 0 },
    },
    {
      label: 'trailing miss spends shared grace before older internal gap',
      worked: ['2026-12-07', '2026-12-09'],
      today: '2026-12-11',
      config: { ...strict, graceDays: 1, graceWindowDays: 7 },
    },
    {
      label: 'trailing miss breaks current streak',
      worked: ['2026-12-07', '2026-12-08'],
      today: '2026-12-10',
      config: { ...strict, graceDays: 0 },
    },
    {
      label: 'worked today starts a new current run',
      worked: ['2026-12-07', '2026-12-08', '2026-12-11'],
      today: '2026-12-11',
      config: { ...strict, graceDays: 0 },
    },
    {
      label: 'grace bridges trailing and internal misses in separate windows',
      worked: ['2026-12-07', '2026-12-09', '2026-12-11'],
      today: '2026-12-11',
      config: { ...strict, graceDays: 1, graceWindowDays: 1 },
    },
  ]

  for (const testCase of cases) {
    it(testCase.label, () => {
      const worked = new Set(testCase.worked)
      const hasWork = (day: string) => worked.has(day)
      const expected = currentStreak(streakRuns(testCase.worked, testCase.today, testCase.config))
      expect(currentStreakFromHasWork(hasWork, testCase.today, testCase.config)).toBe(expected)
    })
  }
})

import { addDays, weekStart } from './domain'

export type RecordsDay = { day: string; landedWork: number; landedLines: number }
export type RecordsWeek = { startDay: string; landedWork: number; landedLines: number }

export type RecordsInput = {
  today: string
  earliestDay: string
  days: RecordsDay[]
  weeks: RecordsWeek[]
}

export type DayBest = { day: string; landedWork: number; landedLines: number }

export type WeekBest = {
  startDay: string
  endDay: string
  landedWork: number
  landedLines: number
  inProgress: boolean
}

export type MonthBest = {
  month: string
  landedWork: number
  landedLines: number
  days: number
  totalDays: number
}

export type StreakBest = {
  length: number
  startDay: string
  endDay: string
  current: boolean
}

export type PersonalRecords = {
  bestDay: DayBest | null
  bestDayLines: DayBest | null
  bestWeek: WeekBest | null
  bestMonth: MonthBest | null
  longestStreak: StreakBest | null
}

export type NewRecordKind = 'day' | 'day-lines' | 'week' | 'streak'

export type NewRecord = {
  kind: NewRecordKind
  value: number
  priorValue: number
  priorDay: string
}

function daysInMonth(month: string): number {
  const [year, m] = month.split('-').map(Number)
  return new Date(Date.UTC(year, m, 0)).getUTCDate()
}

function compareScores(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

type Run = { startDay: string; endDay: string; length: number }

function streaks(days: RecordsDay[]): Run[] {
  const worked = [...days].filter((day) => day.landedWork > 0).sort((a, b) => a.day.localeCompare(b.day))
  const runs: Run[] = []
  let run: Run | null = null
  for (const day of worked) {
    if (run && day.day === addDays(run.endDay, 1)) {
      run.endDay = day.day
      run.length += 1
    } else {
      run = { startDay: day.day, endDay: day.day, length: 1 }
      runs.push(run)
    }
  }
  return runs
}

function currentRun(runs: Run[], today: string): Run | null {
  const yesterday = addDays(today, -1)
  for (const run of runs) {
    if (run.startDay <= today && (run.endDay === today || run.endDay === yesterday)) return run
  }
  return null
}

export function personalRecords(input: RecordsInput): PersonalRecords {
  const workedDays = input.days.filter((day) => day.landedWork > 0)
  const workedWeeks = input.weeks.filter((week) => week.landedWork > 0)

  const bestDay = pickEarliest(workedDays, (day) => [day.landedWork, day.landedLines])
  const bestDayLines = pickEarliest(workedDays, (day) => [day.landedLines, day.landedWork])

  const week = pickEarliest(workedWeeks, (candidate) => [candidate.landedWork, candidate.landedLines])
  const currentWeekStart = weekStart(input.today)
  const bestWeek: WeekBest | null = week
    ? {
        startDay: week.startDay,
        endDay: addDays(week.startDay, 6),
        landedWork: week.landedWork,
        landedLines: week.landedLines,
        inProgress: week.startDay === currentWeekStart,
      }
    : null

  const monthMap = new Map<string, MonthBest>()
  for (const day of input.days) {
    if (day.landedWork <= 0) continue
    const month = day.day.slice(0, 7)
    const current = monthMap.get(month) ?? {
      month,
      landedWork: 0,
      landedLines: 0,
      days: 0,
      totalDays: daysInMonth(month),
    }
    current.landedWork += day.landedWork
    current.landedLines += day.landedLines
    current.days += 1
    monthMap.set(month, current)
  }
  const bestMonth = pickEarliest(
    [...monthMap.values()],
    (candidate) => [candidate.landedWork, candidate.landedLines],
    (a, b) => a.month.localeCompare(b.month),
  )

  const runs = streaks(input.days)
  const current = currentRun(runs, input.today)
  const longest = pickEarliest(
    runs,
    (run) => [run.length],
    (a, b) => b.endDay.localeCompare(a.endDay),
  )
  const longestStreak: StreakBest | null = longest
    ? {
        length: longest.length,
        startDay: longest.startDay,
        endDay: longest.endDay,
        current:
          current !== null && longest.startDay === current.startDay && longest.endDay === current.endDay,
      }
    : null

  return { bestDay, bestDayLines, bestWeek, bestMonth, longestStreak }
}

function pickEarliest<T>(items: T[], score: (item: T) => number[], order?: (a: T, b: T) => number): T | null {
  let best: T | null = null
  let bestScores: number[] = []
  for (const item of items) {
    const scores = score(item)
    const cmp = compareScores(scores, bestScores)
    if (best === null || cmp > 0 || (cmp === 0 && order !== undefined && order(item, best) < 0)) {
      best = item
      bestScores = scores
    }
  }
  return best
}

export function newRecords(input: RecordsInput): NewRecord[] {
  const today = input.today
  const current = input.days.find((day) => day.day === today)
  const priorDays = input.days.filter((day) => day.day < today && day.landedWork > 0)
  const records: NewRecord[] = []

  if (current && current.landedWork > 0 && priorDays.length > 0) {
    const priorWork = pickEarliest(priorDays, (day) => [day.landedWork, day.landedLines])
    if (priorWork && current.landedWork > priorWork.landedWork) {
      records.push({
        kind: 'day',
        value: current.landedWork,
        priorValue: priorWork.landedWork,
        priorDay: priorWork.day,
      })
    }
    const priorLines = pickEarliest(priorDays, (day) => [day.landedLines, day.landedWork])
    if (priorLines && priorLines.landedLines > 0 && current.landedLines > priorLines.landedLines) {
      records.push({
        kind: 'day-lines',
        value: current.landedLines,
        priorValue: priorLines.landedLines,
        priorDay: priorLines.day,
      })
    }
  }

  const currentWeekStart = weekStart(today)
  const currentWeek = input.weeks.find((week) => week.startDay === currentWeekStart)
  const priorWeeks = input.weeks.filter((week) => week.startDay < currentWeekStart && week.landedWork > 0)
  if (currentWeek && currentWeek.landedWork > 0 && priorWeeks.length > 0) {
    const priorWeek = pickEarliest(priorWeeks, (week) => [week.landedWork, week.landedLines])
    if (priorWeek && currentWeek.landedWork > priorWeek.landedWork) {
      records.push({
        kind: 'week',
        value: currentWeek.landedWork,
        priorValue: priorWeek.landedWork,
        priorDay: priorWeek.startDay,
      })
    }
  }

  const runs = streaks(input.days)
  const active = currentRun(runs, today)
  if (active) {
    const priorRuns = runs.filter(
      (run) => !(run.startDay === active.startDay && run.endDay === active.endDay),
    )
    const priorBest = pickEarliest(priorRuns, (run) => [run.length])
    if (priorBest && active.length > priorBest.length) {
      records.push({
        kind: 'streak',
        value: active.length,
        priorValue: priorBest.length,
        priorDay: priorBest.endDay,
      })
    }
  }

  return records
}
